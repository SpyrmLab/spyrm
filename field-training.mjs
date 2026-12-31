// SPDX-License-Identifier: MIT
import {createHash} from 'node:crypto'
import {lstatSync,readFileSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {readingLesson} from './engine/reading.mjs'
import {fieldSettings,fieldTasks,trainingSplit,reviewField,chatPrompt,matchField,countNumbers,lessonRate,checkLength} from './engine/field-lessons.mjs'

const runtime=join(import.meta.dirname,'runtime')
const checksum='82ad858b48856e60a16f05c47d8cb60ae4ebc8342e0e7bdbfd805f548bf56943'

export function loadField(base=process.env.SPYRM_WORLD_BASE||join(runtime,'qwen2.5'),
                          file=process.env.SPYRM_LESSONS||join(runtime,'practice.json')){
  try{
    const meta=lstatSync(file)
    const weights=lstatSync(join(base,'model.safetensors'))
    if(!meta.isFile()||meta.size!==262034||!weights.isFile()||weights.size!==988097824)return null
    const raw=readFileSync(file)
    if(createHash('sha256').update(raw).digest('hex')!==checksum)return null
    const pack=JSON.parse(raw)
    const optional=[
      ['dialogue',65301,'5c8a1369c0203e879babf8c34ee714d6324c3b61c843e560ba1b1a0d6a73371c'],
      ['lists',87541,'ee3d437ba4504af88a54399e1b3d0588caf920cc2f4420cf14aab6347f7cba85']
    ]
    for(const [task,size,sha] of optional){
      try{
        const path=join(dirname(file),task+'.json')
        const stat=lstatSync(path)
        if(!stat.isFile()||stat.size!==size)continue
        const bytes=readFileSync(path)
        if(createHash('sha256').update(bytes).digest('hex')!==sha)continue
        const extra=JSON.parse(bytes)
        pack.lessons[task]=extra.lessons[task]
        pack.system[task]=extra.system[task]
      }catch{/* Earlier local packs can still run without this lesson. */}
    }
    if(pack.external||pack.format!==1||fieldTasks.some(k=>{
      if(!pack.lessons[k])return !optional.some(([task])=>task===k)
      return !pack.lessons[k].review||pack.lessons[k].test
    }))return null
    // Optional, pinned training-only extension. Older installations can
    // still use the original splits, never an unverified replacement.
    const path=join(dirname(file),'library.json')
    try{
      const info=lstatSync(path)
      if(info.isFile()&&info.size===582725){
        const bytes=readFileSync(path)
        if(createHash('sha256').update(bytes).digest('hex')==='6f6bccfc7036e7369463ff865932aefaeed6361e403c9ad441e9ffb6e5eaaace')
          pack.library=JSON.parse(bytes).train
      }
    }catch{/* Optional extension. */}
    try{
      const path=join(dirname(file),'member-lessons.json')
      const info=lstatSync(path)
      if(info.isFile()&&info.size===268901){
        const bytes=readFileSync(path)
        if(createHash('sha256').update(bytes).digest('hex')==='3c925ec65e27faa064b3c1ddd5df60a9822cb501d6c945b1f403fdb383afe82a')
          pack.supplement=JSON.parse(bytes)
      }
    }catch{/* Optional member lessons. The sealed pack is never loaded. */}
    if(pack.supplement&&pack.lessons.dialogue){
      try{
        const p=join(dirname(file),'bridge-lessons.json')
        const info=lstatSync(p)
        if(info.isFile()&&info.size===155700){
          const b=readFileSync(p)
          if(createHash('sha256').update(b).digest('hex')==='4b9cccaf5674e31500cbe6f4dbe96e8524b75195382c7ae6db5ef3c506c94afc')
            pack.articles=JSON.parse(b)
        }
      }catch{/* The original reading course remains available. */}
      try{
        const path=join(dirname(file),'workshop.json')
        const info=lstatSync(path)
        if(info.isFile()&&info.size===139665){
          const buf=readFileSync(path)
          if(createHash('sha256').update(buf).digest('hex')==='0ec0cf254c6772bd3b63f9f48c28046efbc17ecd3c7596b2bcd69fabd6827f9e')
            pack.workshop=JSON.parse(buf)
        }
      }catch{/* Installations without the workshop retain their earlier curriculum. */}
      // Never load the independent writing evaluation on a training host.
      try{
        const path=join(dirname(file),'writing-lessons.json')
        const info=lstatSync(path)
        if(info.isFile()&&info.size===101629){
          const buf=readFileSync(path)
          if(createHash('sha256').update(buf).digest('hex')==='69535922bb4150be839247a239312098d5cbf865b275fe04e9bde06bd80cd01c')
            pack.notebooks=JSON.parse(buf).train
        }
      }catch{/* Original courses work without the optional writing set. */}
      pack.lessons.reading=readingLesson(pack.supplement,pack.articles)
      pack.system.reading=pack.system.dialogue
    }
    return {base,pack}
  }catch{return null}
}

export async function fieldExperiment(team,ask,task,objective,choices,signal){
  const {gen,state:s}=team,cycle=s.cycle
  const cfg={...fieldSettings[task]}
  if(task==='reading'&&gen.field.pack.articles)cfg.source='TyDi QA + HotpotQA'
  const reference=s.champions[task]||null
  const recent=s.history.filter(h=>h.task===task).slice(0,3)
  const history=recent.map(h=>{
    const metric=h.numeric||h
    return [h.choices?.Pip,'r'+h.rank,h.lr,h.epochs+' epochs',metric.before+' to '+metric.after+'/'+metric.total,
      h.choices?.Kip,h.reason].join(' ')
  }).join('. ')
  const evidence=' Source '+cfg.source+'. Recent pool, rank, actual rate, epochs, checks, probe and decision: '+(history||'none')+'.'
  const prior=gen.runs.find(r=>r.id===reference&&r.status==='ready'&&r.auto?.track==='field'&&r.auto.task===task)
  const feedback=recent[0]&&!recent[0].accepted?
    ' The last trial was held. Try a different configuration. Loss of a previous pass calls for a smaller update.':''
  const pool=await ask('Pip','preparing',['full','compact'],
    'Choose full coverage or the shorter 80% of the current training pool. Prefer coverage unless examples are too long.'+evidence+feedback)
  const visit=s.visits[task]||0
  const {train,validation,review,bank}=trainingSplit(gen.field.pack,task,pool,cycle,visit)
  team.log('Pip','preparing',cfg.source+' · '+train.length+' / '+validation.length+' / '+review.length)
  // A continuation is useful only when this rotation adds genuinely new
  // training prompts. The selected adapter stays frozen in its own folder.
  const fresh=prior?train.filter(row=>gen.fresh(prior.id,row.prompt)).length:0
  const allowInitial=fresh>0&&(prior.auto.depth??0)<3
  const options=['rank_eight','rank_sixteen']
  if(allowInitial)options.unshift('continue_fit')
  const capacity=await ask('Mist','planning',options,
    'Set capacity for a Qwen2.5 attention adapter. Eight reduces overfit on small samples and sixteen allows more changes.'+
    (allowInitial?' You can continue the selected rank '+prior.auto.rank+' model at half rate with '+fresh+' new examples, or start from scratch. Prefer continuing when adding new examples.':'')+evidence+feedback)
  const resume=capacity==='continue_fit'
  const origin=resume?{parentCycle:prior.auto.cycle,depth:(prior.auto.depth??0)+1,newExamples:fresh}:{}
  const rank=resume?prior.auto.rank:capacity==='rank_eight'?8:16
  const factor=resume ? .5:1
  const rate=await ask('Zip','planning',['gentle','steady'],
    'Choose gentle '+cfg.rates[0]*factor+' or steady '+cfg.rates[1]*factor+' peak learning rate for '+task+' with rank '+rank+'.'+evidence+feedback)
  const peak=cfg.rates[Number(rate==='steady')]*factor
  const passes=await ask('Drift','planning',['short','longer'],
    'Train '+cfg.epochs[0]+' (short) or '+cfg.epochs[1]+' (longer) epochs. Avoid overfitting. Nominal peak rate '+peak+'.'+
      (cfg.metric==='prose'?' Wide or multi-pass prose training automatically scales down this rate.':'')+evidence+feedback)
  const epochs=cfg.epochs[Number(passes==='longer')]
  const lr=lessonRate(task,rank,epochs,rate)*factor
  const seed=cycle*31>>>0
  team.log('Drift','training','Qwen2.5 · r'+rank+' · '+epochs+' × '+train.length)
  const {id}=gen.start({train,validation,epochs},{owner:'team-v1',track:'field',task,cycle,rank,lr,seed,batch:2,bank,visit,...origin,...(resume?{initial:prior.id}:{})})
  team.runId=id
  await gen.finished
  signal.throwIfAborted()
  const model=gen.runs.find(r=>r.id===id)
  if(model?.status!=='ready')throw Error('training')
  const probe=await ask('Kip','evaluating',['polite','direct'],
    'Pick a robustness check. Polite adds a courtesy to the brief. Direct adds a direct-answer request. Both add two cases to the same review, with reference scoring. Validation loss '+model.baseLoss.toFixed(4)+' to '+model.validationLoss.toFixed(4)+'.'+evidence)
  const rows=review.concat(gen.field.pack.lessons[task].review.slice(0,2).map(r=>({
    prompt:chatPrompt(gen.field.pack,task,r.question+(probe==='polite'?'\nThank you.':'\nReply directly.')),
    completion:r.answer,...(r.mode?{mode:r.mode}:{})
  })))
  const result=await gen.evaluate({id,examples:rows.map(({prompt,completion})=>({prompt,completion})),maxTokens:cfg.limit},reference,(side,p)=>{
    if(signal.aborted)return
    if(p.kind==='decode')team.log('Kip','evaluating',side+' · '+p.row+'/'+p.total+' · '+p.tokens+' tok',
      {decode:{side,row:p.row,total:p.total,tokens:p.tokens}})
    if(p.kind==='assessment')team.log('Kip','evaluating',side+' · NLL '+p.loss.toFixed(4))
  })
  signal.throwIfAborted()
  const verdict=reviewField(task,review,result,model,objective)
  checkLength(verdict,result,review.length,cfg.limit)
  const hits=part=>rows.slice(-2).filter((row,i)=>matchField(task,row.completion,part.predictions[review.length+i],row.mode)).length
  verdict.stress={before:hits(result.before),after:hits(result.after),total:2,probe}
  if(task==='dialogue'){
    const labels=gen.field.pack.lessons.dialogue.review.map(row=>row.lang)
    const grouped=side=>Object.fromEntries(Array.from(new Set(labels),language=>{
      const group=side.losses.filter((v,i)=>labels[i]===language)
      const tokens=group.reduce((n,v)=>n+v.tokens,0)
      const nll=group.reduce((n,v)=>n+v.nll,0)
      if(!group.length||!Number.isSafeInteger(tokens)||tokens<1||!Number.isFinite(nll))throw Error('audit')
      return [language,nll/tokens]
    }))
    const before=grouped(result.before),after=grouped(result.after)
    verdict.languages=Object.fromEntries(Object.keys(before).map(lang=>[lang,{before:before[lang],after:after[lang],
      cases:labels.filter(v=>v===lang).length}]))
    if(Object.values(verdict.languages).some(pair=>pair.after>pair.before*1.02)){
      verdict.accepted=false
      verdict.reason='languageDrop'
    }
  }
  if(task==='reading'){
    const languages=gen.field.pack.lessons.reading.review.map(r=>r.lang)
    verdict.byLanguage={}
    for(const code of new Set(languages)){
      const group=side=>review.filter((r,i)=>languages[i]===code&&matchField(task,r.completion,side.predictions[i])).length
      verdict.byLanguage[code]={before:group(result.before),after:group(result.after),total:languages.filter(x=>x===code).length}
    }
  }
  if(task==='math'){
    const tail=side=>({predictions:result[side].predictions.slice(-2)})
    verdict.stress.numeric=countNumbers(rows.slice(-2),{before:tail('before'),after:tail('after')})
  }
  if(verdict.stress.after<verdict.stress.before||verdict.stress.numeric?.lost>0){
    verdict.accepted=false
    verdict.reason='probe'
  }
  team.log('Kip','reviewing',verdict.before+' → '+verdict.after+' / '+verdict.total)
  return {id,cycle,task,reference,choices,rank,lr,epochs,source:cfg.source,bank,trainCount:train.length,visit,track:'field',...origin,...verdict}
}
