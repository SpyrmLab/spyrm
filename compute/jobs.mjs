// SPDX-License-Identifier: MIT
// The wire format contains only text and finite, bounded training choices.
// Model locations, interpreter, work directory and policy belong to the worker.
import {createHash} from 'node:crypto'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {mkdtemp,rm} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {Generation,checkExamples} from '../generative.mjs'
import {hasBase,hasQwen,python} from '../local.mjs'
import {requireDevice,torchPython,torchScript} from '../accelerators.mjs'
import {adapterZip} from '../adapter-zip.mjs'
import {convertAdapter} from '../public/library/adapter.mjs'
import {archive} from '../public/library/archive.mjs'
import {normalize,ensure,exact,maxJob} from '../public/compute-job.mjs'
export {normalize,ensure,exact,maxJob}

const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
export const digest=job=>sha(JSON.stringify(normalize(job)))
export const maxArchive=32*1024**2

export function configured(job){
  checkExamples(job)
  requireDevice(job.device)
  ensure(job.model==='qwen'?hasQwen:hasBase,'Install the requested base model on this worker.')
}

// Reuse the Studio recipe and trainer. Limit the child environment
// to its runtime and operator-selected devices.
function trainer(device){
  const [backend,target]=device.split('-'),torch=backend==='torch'
  const env={HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1',HF_HUB_DISABLE_TELEMETRY:'1',
    TOKENIZERS_PARALLELISM:'false',PYTHONNOUSERSITE:'1'}
  for(const key of ['HOME','PATH','SystemRoot','TMP','TEMP','TMPDIR','LD_LIBRARY_PATH','PYTHONPATH',
    'CUDA_VISIBLE_DEVICES','HIP_VISIBLE_DEVICES','ROCR_VISIBLE_DEVICES','ZE_AFFINITY_MASK','SPYRM_LOW_MEMORY'])
    if(process.env[key])env[key]=process.env[key]
  const script=torch?torchScript:resolve(import.meta.dirname,'../scripts/generate.py')
  return (args,ctrl,report,model)=>new Promise((accept,reject)=>{
    const child=spawn(torch?torchPython:python,['-B',script,...args,'--device',target,'--base',model],
      {env,windowsHide:true,stdio:['ignore','pipe','ignore'],timeout:3*3600000,killSignal:'SIGKILL'})
    const stop=()=>child.kill('SIGKILL')
    ctrl.signal.addEventListener('abort',stop,{once:true})
    if(ctrl.signal.aborted)stop()
    let done,failed=false
    child.once('error',()=>{failed=true})
    createInterface({input:child.stdout}).on('line',line=>{
      try{
        const event=JSON.parse(line)
        ensure(!done&&['start','step','progress','done'].includes(event.kind))
        if(torch&&['start','done'].includes(event.kind))ensure(event.device===target)
        if(event.kind==='done')done=event
        else report(event)
      }catch{failed=true;stop()}
    })
    child.once('close',code=>{
      ctrl.signal.removeEventListener('abort',stop)
      if(failed||code!==0||!done||ctrl.signal.aborted)reject(Error('Training stopped. Check device, memory and row token lengths.'))
      else accept(done)
    })
  })
}

function describe(job){
  return {schema:'spyrm-compute-receipt-v1',digest:digest(job),device:job.device,model:job.model,
    epochs:job.epochs,trainRows:job.train.length,validationRows:job.validation.length}
}
const metric=x=>Number.isFinite(x)&&x>=0
export async function verify(job,{receipt,bytes}){
  const expected=describe(job)
  ensure(exact(receipt,[...Object.keys(expected),'steps','bestEpoch','baseLoss','loss','validationLoss',
    'parameters','seconds','sha256']))
  for(const [k,v] of Object.entries(expected))ensure(receipt[k]===v,'Receipt does not match the job.')
  ensure(bytes.length>0&&bytes.length<=maxArchive&&sha(bytes)===receipt.sha256,'Adapter checksum mismatch.')
  ensure(receipt.steps===job.epochs*Math.ceil(job.train.length/(job.model==='qwen'?2:4))&&
    Number.isSafeInteger(receipt.bestEpoch)&&receipt.bestEpoch>=1&&receipt.bestEpoch<=job.epochs&&
    receipt.parameters===(job.model==='qwen'?1081344:921600)&&
    [receipt.baseLoss,receipt.loss,receipt.validationLoss,receipt.seconds].every(metric))
  // Validate published base fingerprints, config and weights hashes, shape,
  // tensor layout and compatibility using the same reader as the browser.
  const {id}=await convertAdapter(new Blob([bytes]))
  ensure(id===(job.model==='qwen'?'qwen05':'smol135'),'Unexpected adapter base.')
  const zip=archive(bytes)
  const meta=JSON.parse(await zip.text('generative.json'))
  const config=JSON.parse(await zip.text('adapter_config.json'))
  ensure(config.num_layers===(job.model==='qwen'?24:30)&&config.lora_parameters.rank===8&&
    config.lora_parameters.keys.length===4&&meta.seed===42&&!meta.parent)
  ensure(meta.epoch===receipt.bestEpoch&&meta.validationLoss===receipt.validationLoss&&meta.loss===receipt.loss)
}

export async function train(job,home,signal,onProgress){
  configured(job)
  const dir=await mkdtemp(join(home,'job-'))
  try{
    const run=trainer(job.device)
    const gen=new Generation({dir},{available:true,run:(args,ctrl,report,...rest)=>{
      return run(args,ctrl,event=>{
        report(event)
        const {kind,epoch,step,totalSteps,loss,validationLoss,baseLoss}=event
        onProgress({kind,epoch,step,totalSteps,loss,validationLoss,baseLoss})
      },...rest)
    }})
    signal.throwIfAborted()
    const {id}=gen.start({...job,...(job.model==='qwen'?{personalTask:'instruct'}:{})})
    const stop=()=>gen.active?.ctrl.abort()
    signal.addEventListener('abort',stop,{once:true})
    try{await gen.finished}finally{signal.removeEventListener('abort',stop)}
    signal.throwIfAborted()
    const r=gen.runs[0]
    ensure(r.status==='ready','Training failed. Check runtime, model, device, memory and the 1024 token limit.')
    const bytes=await adapterZip(gen.ready(id))
    const {steps,bestEpoch,baseLoss,loss,validationLoss,parameters,seconds}=r
    const receipt={...describe(job),steps,bestEpoch,baseLoss,loss,validationLoss,parameters,seconds,sha256:sha(bytes)}
    await verify(job,{receipt,bytes})
    return {receipt,bytes}
  }finally{
    await rm(dir,{recursive:true,force:true})
  }
}

// Bound the entire response before decoding. The worker sends one progress
// record per line, then a single archive and receipt, followed by EOF.
export async function readResponse(job,stream,onProgress){
  const batches=Math.ceil(job.train.length/(job.model==='qwen'?2:4))
  const steps=job.epochs*batches
  let result,size=0,start,best,epoch=0,step=0
  const lines=[],decoder=new TextDecoder('utf-8',{fatal:true})
  function receive(line){
    ensure(!result)
    let item
    try{item=JSON.parse(decoder.decode(line))}catch{throw Error('Invalid Compute response.')}
    ensure(item&&typeof item==='object')
    if(item.kind==='result'){
      ensure(exact(item,['kind','receipt','archive'])&&typeof item.archive==='string'&&
        epoch===job.epochs&&step===steps)
      const {receipt}=item
      ensure(receipt.baseLoss===start.baseLoss&&receipt.bestEpoch===best.epoch&&
        receipt.loss===best.loss&&receipt.validationLoss===best.validationLoss)
      const bytes=Buffer.from(item.archive,'base64')
      ensure(bytes.toString('base64')===item.archive)
      result={bytes,receipt}
      return
    }
    ensure(line.length<=2048)
    if(!start){
      ensure(exact(item,['kind','totalSteps','baseLoss'])&&item.kind==='start'&&
        item.totalSteps===steps&&metric(item.baseLoss))
      start=item
    }else{
      ensure(item.epoch===epoch+1&&item.epoch<=job.epochs&&Number.isSafeInteger(item.step))
      if(item.kind==='step'){
        ensure(exact(item,['kind','epoch','step','totalSteps'])&&item.totalSteps===steps&&
          item.step>step&&item.step<=item.epoch*batches)
      }else{
        ensure(exact(item,['kind','epoch','step','loss','validationLoss'])&&item.kind==='progress'&&
          item.step===item.epoch*batches&&metric(item.loss)&&metric(item.validationLoss))
        epoch=item.epoch
        if(!best||item.validationLoss<best.validationLoss)best=item
      }
      step=item.step
    }
    onProgress(item)
  }
  for await(const chunk of stream){
    size+=chunk.length
    ensure(size<=46*1024**2,'Worker response too large.')
    let offset=0
    for(let i=chunk.indexOf(10);i>=0;i=chunk.indexOf(10,offset)){
      lines.push(chunk.subarray(offset,i))
      receive(Buffer.concat(lines))
      lines.length=0
      offset=i+1
    }
    if(offset<chunk.length)lines.push(chunk.subarray(offset))
  }
  ensure(lines.length===0&&result,'Incomplete worker response.')
  await verify(job,result)
  return result
}
