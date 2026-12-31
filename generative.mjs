// SPDX-License-Identifier: MIT
// Local workspace only. Neither inference nor training accepts a path or a command.
import {defaultDevice,engineKeys,torchPython,torchScript,requireDevice} from './accelerators.mjs'
import {spawn} from 'node:child_process'
import {ChatWorker} from './chat-worker.mjs'
import {adapterZip,members as fields} from './adapter-zip.mjs'
import {randomUUID,createHash} from 'node:crypto'
import {createInterface} from 'node:readline'
import {join} from 'node:path'
import {mkdirSync,writeFileSync,renameSync,readFileSync,readdirSync,rmSync,lstatSync} from 'node:fs'
import {python,base,hasBase,qwen,hasQwen} from './local.mjs'
import {focus} from './engine/members.mjs'
import {chatPrompt,proseOptions,availableTasks as fieldTasks,lessonRate} from './engine/field-lessons.mjs'

const writes=(path,body)=>writeFileSync(path,body,{mode:0o600})
const ensure=(ok,msg)=>{if(!ok)throw Error(msg)}
const integer=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max
const qwenTask=r=>r?.personalTask||(r?.auto?.track==='member'?r.auto.focus:r?.auto?.track==='field'?r.auto.task:null)
const script=join(import.meta.dirname,'scripts/generate.py')
const jsonl=rows=>rows.map(row=>JSON.stringify(row)).join('\n')+'\n'
const mlxDevices=Object.freeze(engineKeys.filter(key=>key.startsWith('mlx-')))
const structured=Object.freeze({targets:'all',layers:30,rank:8,batch:4,lr:.0006,seed:42,
  warmup:4,schedule:'cosine',order:'balanced',select:'best'})
const presets=Object.freeze({structured,'structured-qwen':Object.freeze({...structured,layers:24,lr:.0002})})
export const mlxOnly=r=>Object.hasOwn(presets,r?.preset)||r?.recipe?.targets==='all'

const fingerprint=(id,text)=>createHash('sha256').update(id+' '+text.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim()).digest('hex')
// Only repeated, distinct class names from the training split qualify.
// Retain the original spelling and whitespace for the model's tokenizer.
function trainingLabels(train){
  const counts=new Map()
  for(const {completion:text} of train){
    if([...text].length>80||/[\p{C}\p{Zl}\p{Zp}]|<\||\|>|<\/?s>/iu.test(text))return
    counts.set(text,(counts.get(text)||0)+1)
  }
  if(!integer(counts.size,2,32)||[...counts.values()].some(n=>n<2))return
  const labels=[...counts.keys()]
  const keys=labels.map(text=>text.normalize('NFKC').trim().toUpperCase().toLowerCase())
  if(new Set(keys).size===labels.length)return labels
}
export function checkExamples({train,validation,epochs}){
  ensure(integer(epochs,1,8),'Choose 1–8 epochs.')
  const seen=new Set()
  for(const [rows,min,max] of [[train,8,128],[validation,2,32]]){
    ensure(Array.isArray(rows)&&integer(rows.length,min,max),'Use 8–128 training and 2–32 validation examples.')
    for(const pair of rows){
      ensure(pair&&Object.keys(pair).length===2&&typeof pair.prompt==='string'&&typeof pair.completion==='string'&&
        pair.prompt.trim()&&pair.completion.trim()&&pair.prompt.length<=4096&&pair.completion.length<=4096,'Use 1–4096 characters per field.')
      const key=fingerprint('',pair.prompt)
      ensure(!seen.has(key),'Keep prompts distinct across both sets.')
      seen.add(key)
    }
  }
}
function modelJob(args,ctrl,report,model=base,device=defaultDevice){
  requireDevice(device)
  return new Promise((resolve,reject)=>{
    const worker=args[0]==='quote'?'quote.py':args[0]==='structure'?'structure.py':args[0]==='source'?'evidence_model.py':null
    const torch=!worker&&device.startsWith('torch-')
    const command=worker?[join(import.meta.dirname,'scripts',worker),'predict',...args.slice(1)]:
      [torch?torchScript:script,...args,...(device==='mlx-default'?[]:['--device',device.split('-')[1]])]
    const child=spawn(torch?torchPython:python,['-B',...command,'--base',model],{
      windowsHide:true,
      stdio:['ignore','pipe','ignore'],env:{...process.env,HF_HUB_OFFLINE:'1',TOKENIZERS_PARALLELISM:'false'}})
    let done,error
    const abort=()=>child.kill('SIGTERM')
    ctrl.signal.addEventListener('abort',abort,{once:true})
    // A slow CPU epoch can outlast the idle timeout while still reporting
    // steady progress. Keep the inactivity deadline and a hard upper bound.
    const timeout=setTimeout(()=>ctrl.abort(),900000)
    const deadline=setTimeout(()=>ctrl.abort(),3*60*60*1000)
    child.once('error',()=>{error=torch?'Could not start PyTorch. Check the selected runtime.':'Could not start the local MLX runtime.'})
    createInterface({input:child.stdout}).on('line',line=>{
      try{
        const obj=JSON.parse(line)
        if(['start','step','progress','decode','partial'].includes(obj.kind))timeout.refresh()
        if(obj.kind==='error'){
          error=/^Each example must fit|^Duplicate prompt|^Tokenized prompts|^Do not include the end token/.test(obj.error)
            ?obj.error:torch?'The PyTorch job failed. Check the selected device, local model and memory.':'The MLX job failed. Check the model, dependencies and training data.'
        }else if(obj.kind==='done')done=obj
        else if(['progress','start','step','decode','partial'].includes(obj.kind))report?.(obj)
      }catch{error='Could not record training progress.';abort()}
    })
    child.once('close',code=>{
      clearTimeout(timeout)
      clearTimeout(deadline)
      ctrl.signal.removeEventListener('abort',abort)
      if(error||code!==0||ctrl.signal.aborted||!done)reject(Error(error||'Local generation stopped before completion.'))
      else resolve(done)
    })
  })
}
export class Generation{
  #labels=new Map()
  constructor(lab,{run=modelJob,available=hasBase,field=null,structuredQwen=hasQwen?qwen:null}={}){
    this.field=field
    this.structuredQwen=structuredQwen
    this.lab=lab
    this.chat=new ChatWorker()
    this.lab.releaseChat=()=>this.chat.stop()
    this.available=available
    this.run=run
    this.root=join(lab.dir,'generations')
    mkdirSync(this.root,{recursive:true,mode:0o700})
    this.runs=[]
    for(const id of readdirSync(this.root)){
      if(/^draft-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)){
        const dir=join(this.root,id)
        if(lstatSync(dir).isDirectory()){
          // Constrained decoding can encode an entire passage in the
          // grammar. Treat it as a private draft on crash recovery too.
          for(const name of ['input','input.gbnf','prompts.jsonl'])rmSync(join(dir,name),{force:true})
          if(!readdirSync(dir).length)rmSync(dir,{recursive:true,force:true})
        }
        continue
      }
      if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id))continue
      const folder=join(this.root,id)
      if(!lstatSync(folder).isDirectory())continue
      // A crash may leave inputs behind even when the status record is unreadable.
      this.clean(id)
      let r
      try{r=JSON.parse(readFileSync(join(folder,'status.json')))}catch{continue}
      if(r?.id!==id)continue
      if(r.status==='training'){
        r.status='stopped'
        try{this.save(r)}catch{r.error='Could not save the interrupted job status.'}
      }else if(r.status==='ready'){
        try{this.files(r)}catch{r.status='failed';r.error='Incomplete adapter.'}
      }
      this.runs.push(r)
    }
    this.runs.sort((a,b)=>b.created-a.created)
  }
  clean(id){
    for(const name of ['train.jsonl','validation.jsonl','prompts.jsonl','review.jsonl','labels.json'])rmSync(join(this.root,id,name),{force:true})
  }
  save(r){
    const path=join(this.root,r.id,'status.json')
    writes(path+'.tmp',JSON.stringify(r))
    renameSync(path+'.tmp',path)
  }
  get busy(){return !!(this.active||this.lab.busy||this.lab.talking||this.lab.verifying)}
  status(){return {available:this.available,busy:this.busy,structuredDevices:this.available?mlxDevices:[],
    structuredQwen:!!(this.available&&mlxDevices.length&&this.structuredQwen),
    personalTasks:[...(hasQwen?['instruct']:[]),...fieldTasks.filter(t=>this.field?.pack.lessons?.[t])],
    runs:this.runs.map(({seen,seenKey,...run})=>{
      const labels=this.#labels.get(run.id)
      return labels?{...run,labelCount:labels.length}:run
    })}}
  acquire(id,teacherOnly=false,library=false){
    ensure(this.available||teacherOnly,'Set up the local MLX or PyTorch model first.')
    ensure(!this.busy,'The local worker is busy.')
    if(!library)this.chat.stop()
    this.active={id,ctrl:new AbortController()}
    this.lab.talking=true
    return this.active.ctrl
  }
  release(id){
    this.active=null
    this.lab.talking=false
    this.clean(id)
  }
  model(r){
    // The structured Qwen task uses raw prompts, without the chat template.
    if(r.preset==='structured-qwen'){
      ensure(this.structuredQwen,'Install the original Qwen2.5 model to use this adapter.')
      return this.structuredQwen
    }
    if(!qwenTask(r))return base
    if(r.personalTask==='instruct'&&hasQwen)return qwen
    ensure(this.field,'Install the Qwen2.5 model and field lessons first.')
    return this.field.base
  }
  prompt(r,text){
    const task=qwenTask(r)
    if(!task)return text
    if(task==='instruct'&&hasQwen)return chatPrompt({system:{writing:'You are a helpful assistant.'}},'writing',text)
    ensure(this.field?.pack?.system?.[task],'Install the same local Qwen model and lessons first.')
    return chatPrompt(this.field.pack,task,text)
  }
  // Options are supplied only by the local scheduler, never the HTTP body.
  start(data,auto=null){
    checkExamples(data)
    const {epochs,personalTask,preset}=data,id=randomUUID(),folder=join(this.root,id)
    const device=requireDevice(auto?defaultDevice:data.device??defaultDevice)
    if(preset!==undefined){
      ensure(typeof preset==='string'&&Object.hasOwn(presets,preset)&&!auto&&personalTask===undefined&&mlxDevices.includes(device)&&
        (preset!=='structured-qwen'||this.structuredQwen)&&
        (data.device===undefined||data.device===device)&&
        Object.keys(data).every(key=>['preset','device','epochs','train','validation'].includes(key)),
        'Structured requires a supported local model, manual MLX training and the built-in settings.')
    }
    let {train,validation}=data
    if(personalTask!==undefined){
      ensure(!auto&&(personalTask==='instruct'?hasQwen:fieldTasks.includes(personalTask)&&this.field?.pack.lessons?.[personalTask]),
        'Choose an installed Qwen task.')
      const pair=({prompt,completion})=>{
        ensure(!/[\0\uD800-\uDFFF]/u.test(prompt+completion)&&!/<\||\|>/.test(completion),'Invalid chat training text.')
        return {prompt:this.prompt({personalTask},prompt),completion}
      }
      train=train.map(pair)
      validation=validation.map(pair)
      checkExamples({train,validation,epochs})
    }
    const initial=auto?.initial?this.runs.find(r=>r.id===auto.initial):null
    if(auto?.initial){
      const shared=auto.track==='field'&&fieldTasks.includes(auto.task)
      const own=auto.track==='member'&&Object.hasOwn(focus,auto.task)&&auto.focus===focus[auto.task]&&
        initial?.auto?.focus===auto.focus&&initial.auto.expanded===auto.expanded&&auto.rank===8
      ensure(auto.owner==='team-v1'&&(shared||own)&&
        initial?.status==='ready'&&initial.auto?.owner==='team-v1'&&initial.auto.track===auto.track&&
        initial.auto.task===auto.task&&initial.auto.rank===auto.rank&&initial.auto.cycle===auto.parentCycle&&
        initial.auto.cycle<auto.cycle&&Array.isArray(initial.seen)&&
        auto.depth===(initial.auto.depth??0)+1&&integer(auto.depth,1,3),'Incompatible starting adapter.')
      this.ready(initial.id)
    }
    const ctrl=this.acquire(id)
    // Keep all ancestor fingerprints under the same salt. Removing a
    // superseded adapter must not make its training prompts valid tests.
    const seenKey=initial?.seenKey??initial?.id??id
    const r={id,status:'training',epoch:0,epochs,loss:null,validationLoss:null,created:Date.now(),
      trainCount:train.length,validationCount:validation.length,seenKey,
      seen:[...new Set([...(initial?.seen||[]),...[...train,...validation].map(p=>fingerprint(seenKey,p.prompt))])]}
    if(device!=='mlx-default'||preset)r.device=device
    if(preset){r.preset=preset;r.recipe=presets[preset]}
    if(auto)r.auto={...auto}
    if(personalTask){
      r.personalTask=personalTask
      r.recipe={rank:8,lr:personalTask==='instruct'?.0001:lessonRate(personalTask,8,epochs,'steady'),seed:42,batch:2}
    }
    try{
      mkdirSync(folder,{mode:0o700})
      this.save(r)
      writes(join(folder,'train.jsonl'),jsonl(train))
      writes(join(folder,'validation.jsonl'),jsonl(validation))
      this.runs.unshift(r)
    }catch(e){this.release(id);throw e}
    // This work continues after the HTTP response. A final disk error must not
    // escape as an unhandled rejection and take the local lab down with it.
    const labels=preset&&trainingLabels(train)
    this.finished=this.train(r,folder,ctrl).then(()=>{
      if(labels&&r.status==='ready')this.#labels.set(id,labels)
    }).catch(()=>{
      r.status='failed'
      r.error='Could not finalize the job. Check disk space and local files.'
    })
    return {id}
  }
  async train(r,folder,ctrl){
    try{
      const recipe=r.auto||r.recipe
      const manual=r.preset?r.recipe:null
      const out=await this.run(['train','--train',join(folder,'train.jsonl'),'--validation',join(folder,'validation.jsonl'),
        '--out',join(folder,'adapter'),'--epochs',String(r.epochs),'--batch',String(recipe?.batch??4),
        '--layers',String(manual?.layers??(qwenTask(r)?24:30)),'--targets',manual?.targets??'attn',
        ...(manual?['--order',manual.order]:[]),
        ...(r.auto?.initial?['--initial',this.ready(r.auto.initial)]:[]),
        ...(recipe?['--rank',String(recipe.rank),'--lr',String(recipe.lr),'--seed',String(recipe.seed)]:[]),
        '--schedule',manual?.schedule??'cosine','--warmup',String(manual?.warmup??(r.auto?5:Math.min(4,Math.ceil(r.trainCount/(recipe?.batch??4))))),
        '--select',manual?.select??'best'],ctrl,p=>{
        if(p.kind==='step'){
          r.step=p.step
          r.totalSteps=p.totalSteps
          return
        }
        if(p.kind==='start'){
          if(p.device&&r.device?.startsWith('torch-'))r.device=requireDevice('torch-'+p.device)
          r.totalSteps=p.totalSteps
          if(Number.isFinite(p.baseLoss))r.baseLoss=p.baseLoss
          return
        }
        if(!integer(p.epoch,1,r.epochs)||![p.loss,p.validationLoss].every(Number.isFinite))return
        ;(r.curve??=[]).push({epoch:p.epoch,loss:p.loss,validationLoss:p.validationLoss})
        if(Number.isSafeInteger(p.step))r.step=p.step
        Object.assign(r,{epoch:p.epoch,loss:p.loss,validationLoss:p.validationLoss,bestEpoch:p.bestEpoch})
        this.save(r)
      },this.model(r),r.device)
      ctrl.signal.throwIfAborted()
      ensure(integer(out.epoch,1,r.epochs)&&[out.loss,out.validationLoss].every(Number.isFinite),'Invalid training result.')
      this.files(r)
      Object.assign(r,{status:'ready',epoch:r.epochs,bestEpoch:out.epoch,loss:out.loss,validationLoss:out.validationLoss,
        baseLoss:out.baseLoss,parameters:out.parameters,steps:out.steps,seconds:out.seconds})
    }catch(e){
      r.status=ctrl.signal.aborted?'stopped':'failed'
      if(r.status==='failed')r.error=e.code?'Local training files are unavailable.':e.message
    }finally{
      try{this.save(r)}finally{this.release(r.id)}
    }
  }
  files(r){
    const folder=join(this.root,r.id),dir=join(folder,'adapter')
    ensure(lstatSync(folder).isDirectory()&&lstatSync(dir).isDirectory()&&fields.every(name=>lstatSync(join(dir,name)).isFile()),'Incomplete adapter.')
    return dir
  }
  ready(id,localPrediction=false){
    const r=this.runs.find(r=>r.id===id&&r.status==='ready')
    ensure(r,'Choose a finished generative model.')
    // A saved MLX job must stay private even after reopening on a PyTorch host.
    if(mlxOnly(r))ensure(localPrediction&&mlxDevices.includes(r.device)&&!qwenTask(r)&&!r.auto,
      'Structured adapters are available only for local MLX predictions and comparisons.')
    return this.files(r)
  }
  fresh(id,prompt){
    const r=this.runs.find(row=>row.id===id)
    return !!r?.seen&&!r.seen.includes(fingerprint(r.seenKey??id,prompt))
  }
  #choices(r,closed){
    const labels=this.#labels.get(r.id)
    ensure(closed===false||closed===true&&labels&&mlxOnly(r),'Choose a Structured run with repeated training labels in this session.')
    return closed?labels:null
  }
  #labelArgs(id,labels,first=true){
    if(!labels)return []
    const file=join(this.root,id,'labels.json'),text=JSON.stringify(labels)
    try{
      if(first)writeFileSync(file,text,{flag:'wx',mode:0o600})
      const info=lstatSync(file)
      ensure(info.isFile()&&info.size===Buffer.byteLength(text)&&readFileSync(file,'utf8')===text)
    }catch{throw Error('The temporary training labels are unavailable.')}
    return ['--labels',file]
  }
  async evaluate({id,examples,maxTokens=128,closedLabels=false},reference=null,onProgress,topics=[]){
    const dir=this.ready(id,true)
    const r=this.runs.find(row=>row.id===id)
    const labels=this.#choices(r,closedLabels)
    const audit=['field','member'].includes(r.auto?.track)&&typeof onProgress==='function'
    ensure(Array.isArray(r.seen)&&Array.isArray(examples)&&integer(examples.length,1,audit?26:24),'Use 1–24 test cases on a new run.')
    // Only a scheduler-owned review can request the extended budget.
    // 18 × 768 for writing and dialogue or up to 26 × 512 for a mixed adapter.
    const allowance=audit?18*768:3072
    ensure(integer(maxTokens,1,1024)&&examples.length*maxTokens<=allowance,'Use 1–1024 tokens and up to '+allowance+' per batch.')
    if(!audit&&qwenTask(r))examples=examples.map(p=>({...p,prompt:this.prompt(r,p?.prompt)}))
    const model=this.model(r)
    const beforeOptions=reference?['--adapter',this.ready(reference)]:[]
    const seen=new Set(r.seen)
    const raw=new Set()
    for(const pair of examples){
      ensure(pair&&typeof pair.prompt==='string'&&pair.prompt.trim()&&typeof pair.completion==='string'&&
        pair.completion.trim()&&pair.prompt.length<=4096&&pair.completion.length<=4096,'Use 1–4096 characters per field.')
      const key=fingerprint(r.seenKey??id,pair.prompt)
      // Internal audits add two spacing variants of held-out prompts.
      // Training and validation fingerprints are always excluded.
      const variant=r.auto&&!audit&&onProgress&&this.fresh(id,pair.prompt)
      ensure(!raw.has(pair.prompt)&&(!seen.has(key)||variant)&&(!reference||this.fresh(reference,pair.prompt)),'Use distinct test prompts outside training and validation.')
      raw.add(pair.prompt)
      seen.add(key)
    }
    const mixed=audit&&r.auto.track==='member'
    if(mixed)ensure(topics.length===examples.length&&topics.every(k=>fieldTasks.includes(k)),'Invalid mix.')
    const sampler=mixed?topics.flatMap((k,i)=>proseOptions(k).length?['--prose-row',String(i)]:[]):proseOptions(qwenTask(r))
    const ctrl=this.acquire(id)
    const path=join(this.root,id,'prompts.jsonl')
    try{
      writes(path,jsonl(examples.map(({prompt})=>({prompt}))))
      const score=async (options,side)=>{
        const labelArgs=this.#labelArgs(id,labels,side==='before')
        const {predictions,tokens}=await this.run(['predict',...sampler,...options,...labelArgs,'--prompts',path,'--max-tokens',String(maxTokens)],ctrl,p=>onProgress?.(side,p),model,r.device)
        ctrl.signal.throwIfAborted()
        ensure(Array.isArray(predictions)&&predictions.length===examples.length&&predictions.every(v=>typeof v==='string'),'Incomplete predictions.')
        if(labels)ensure(predictions.every(text=>labels.includes(text)),'Expected a training label.')
        const exact=predictions.filter((text,i)=>text.trim()===examples[i].completion.trim()).length
        const lengths=Array.isArray(tokens)&&tokens.length===examples.length&&tokens.every(n=>integer(n,0,maxTokens))?tokens:null
        return {exact,predictions,...(audit&&lengths?{lengths}:{})}
      }
      const before=await score(beforeOptions,'before')
      const after=await score(['--adapter',dir],'after')
      if(audit){
        // Native predictions finish before any held-out completion is
        // written locally. The final two rows are separate stress probes.
        const review=join(this.root,id,'review.jsonl')
        writes(review,jsonl(examples.slice(0,-2)))
        const measure=async(options,side)=>{
          const {loss,rows}=await this.run(['assess',...options,'--examples',review],ctrl,undefined,model,r.device)
          ctrl.signal.throwIfAborted()
          ensure(Number.isFinite(loss)&&loss>=0,'Invalid reference loss.')
          if(r.auto.task==='dialogue'||r.auto.track==='member'){
            ensure(Array.isArray(rows)&&rows.length===examples.length-2,'Missing language measurements.')
            ;(side==='before'?before:after).losses=rows
          }
          onProgress(side,{kind:'assessment',loss})
          return loss
        }
        before.nll=await measure(beforeOptions,'before')
        after.nll=await measure(['--adapter',dir],'after')
      }
      return {id,total:examples.length,before,after}
    }finally{this.release(id)}
  }
  async predict({id,prompt,maxTokens=128,closedLabels=false}){
    const dir=this.ready(id,true)
    ensure(typeof prompt==='string'&&prompt.trim()&&prompt.length<=4096&&integer(maxTokens,1,1024),'Use a prompt up to 4096 characters and 1–1024 tokens.')
    const r=this.runs.find(row=>row.id===id),model=this.model(r)
    const labels=this.#choices(r,closedLabels)
    prompt=this.prompt(r,prompt)
    const ctrl=this.acquire(id)
    const file=join(this.root,id,'prompts.jsonl')
    try{
      writes(file,jsonl([{prompt}]))
      const result=await this.run(['predict',...proseOptions(qwenTask(r)),...this.#labelArgs(id,labels),'--adapter',dir,'--prompts',file,'--max-tokens',String(maxTokens)],ctrl,undefined,model,r.device)
      ctrl.signal.throwIfAborted()
      ensure(typeof result?.predictions?.[0]==='string','Invalid prediction result.')
      if(labels)ensure(labels.includes(result.predictions[0]),'Expected a training label.')
      return {text:result.predictions[0]}
    }finally{this.release(id)}
  }
  stop(id){
    ensure(this.active&&this.active.id===id,'No matching active job.')
    this.active.ctrl.abort()
    return {ok:true}
  }
  close(){this.active?.ctrl.abort();this.#labels.clear();this.chat.stop()}
  async export(id){
    return adapterZip(this.ready(id))
  }
}
