// SPDX-License-Identifier: MIT
// Optional second, one-way observation feed. Every field is reconstructed.
// Never copy an arbitrary object, message, prompt, path or model ID across.
import {timingRecord} from '../engine/lesson-time.mjs'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {mkdir,writeFile,rename} from 'node:fs/promises'
import {setTimeout as wait} from 'node:timers/promises'

const names=['Echo','Pip','Mist','Zip','Drift','Kip']
const subjects=['writing','brief','math','dialogue','lists']
const shared=['long','multi','logic',...subjects,'reading']
const tasks=[...shared,...names]
const choicesFor=(task,actor)=>names.includes(task)?task===actor?['gentle','steady']:[]:options[actor]
const phases=['planning','preparing','training','evaluating','reviewing','waiting','scheduled','error','paused']
const reasons=['validation','regression','floor','noGain','likelihood','probe','noNumberGain','languageDrop','moreClipped','selected']
const options={
  Echo:shared.flatMap(t=>[t+'_standard',t+'_strict']),
  Pip:['full','compact','variety'],
  Mist:['rank_eight','rank_sixteen','continue_fit'],
  Zip:['gentle','steady','fast'],
  Drift:['short','longer','six','eight'],
  Kip:['direct','polite','spacing','line_breaks']
}
const one=(x,set)=>set.includes(x)?x:null
const count=(x,max=10000000)=>Number.isSafeInteger(x)&&x>=0&&x<=max?x:null
const when=x=>count(x,8640000000000000)
const decimal=x=>Number.isFinite(x)&&x>=0&&x<=100000?+x.toPrecision(7):null
function result(row){
  if(!row||!count(row.total,128)||count(row.before,row.total)==null||count(row.after,row.total)==null)return null
  const clean={before:row.before,after:row.after,total:row.total}
  if(count(row.lost,row.before)!==null&&count(row.gained,row.total-row.before)!==null&&row.before+row.gained-row.lost===row.after)
    Object.assign(clean,{lost:row.lost,gained:row.gained})
  return clean
}
function reading(v){
  if(!v||!one(v.side,['before','after'])||!count(v.total,128)||!count(v.row,v.total)||count(v.tokens,1024)===null)return null
  return {side:v.side,row:v.row,total:v.total,tokens:v.tokens}
}
function losses(row){
  if(!row||decimal(row.before)===null||decimal(row.after)===null)return null
  return {before:decimal(row.before),after:decimal(row.after)}
}
function experiment(row,champions){
  const score=result(row)
  if(!score||!one(row.task,tasks)||!count(row.cycle)||!when(row.time))return null
  const languages={}
  for(const lang of ['en','fr','es','de']){
    const pair=losses(row.languages?.[lang])
    if(pair)languages[lang]=pair
  }
  const parts={},counts={}
  if(names.includes(row.task))for(const task of subjects){
    const stats=result(row.parts?.[task]),nll=losses(row.parts?.[task]?.nll)
    if(stats&&nll)parts[task]={...stats,nll}
    if(count(row.counts?.[task],100))counts[task]=row.counts[task]
  }
  const times=timingRecord(row.task,row.times)
  return {...score,parts,counts,...(times?{times}:{}),focus:one(row.focus,subjects),cycle:row.cycle,task:row.task,time:row.time,accepted:row.accepted===true,
    selected:champions?!!row.id&&champions[row.task]===row.id:row.selected===true,
    reason:one(row.reason,reasons),rank:one(row.rank,[8,16]),lr:decimal(row.lr),epochs:count(row.epochs,8),
    extracted:result(row.extracted),formatted:result(row.formatted),
    notebookCount:names.includes(row.task)&&row.notebookCount===4?4:null,
    workshopCount:names.includes(row.task)&&row.workshopCount===10?10:null,
    articleCount:names.includes(row.task)?count(row.articleCount,2):null,
    byLanguage:row.task==='reading'||names.includes(row.task)&&row.byLanguage?{id:result(row.byLanguage?.id),ko:result(row.byLanguage?.ko),en:result(row.byLanguage?.en)}:null,
    reading:names.includes(row.task)&&[2,4].includes(row.reading?.total)?result(row.reading):null,
    capped:result(row.capped)?{...result(row.capped),limit:one(row.capped.limit,[64,96,192,384,512,768])}:null,parentCycle:count(row.parentCycle,row.cycle-1),newExamples:count(row.newExamples,128),
    bank:count(row.bank,4096),trainCount:count(row.trainCount,128),nll:losses(row.nll),languages,stress:result(row.stress),numeric:result(row.numeric),transfer:result(row.transfer),
    choices:Object.fromEntries(names.map(n=>[n,one(row.choices?.[n],choicesFor(row.task,n))]))}
}

export function projection(state,runs=[],fromLab=true){
  if(!state||!one(state.phase,phases)||count(state.cycle)===null||!Array.isArray(state.history))throw Error('Missing trail')
  const run=fromLab?runs.find(r=>r?.auto?.owner==='team-v1'&&r.auto.cycle===state.cycle&&r.auto.task===state.task):state.progress
  const progress=run?{
    notebookCount:names.includes(state.task)&&(fromLab?run.auto.notebookCount:run.notebookCount)===4?4:null,
    workshopCount:names.includes(state.task)&&(fromLab?run.auto.workshopCount:run.workshopCount)===10?10:null,
    expanded:names.includes(state.task)&&(fromLab?run.auto.expanded:run.expanded)===true,
    epoch:count(run.epoch,8),epochs:count(run.epochs,8),step:count(run.step),totalSteps:count(run.totalSteps),
    bank:count(fromLab?run.auto.bank:run.bank,4096),trainCount:count(run.trainCount,128),validationCount:count(run.validationCount,32),
    rank:one(fromLab?run.auto.rank:run.rank,[8,16]),lr:decimal(fromLab?run.auto.lr:run.lr),
    baseLoss:decimal(run.baseLoss),validationLoss:decimal(run.validationLoss)
  }:null
  const history=state.history.slice(0,24).map(r=>experiment(r,fromLab?state.champions||{}:null)).filter(Boolean)
  const activities={}
  for(const name of names){
    const row=state.activities?.[name]
    if(!row||row.cycle!==state.cycle||!one(row.phase,phases)||!when(row.time))continue
    const decision=row.decision??(fromLab?String(row.action||'').replaceAll(' ','_'):null)
    activities[name]={phase:row.phase,time:row.time,cycle:state.cycle,decision:one(decision,choicesFor(state.task,name)),
      decode:(name==='Kip'||state.task===name)&&row.phase==='evaluating'?reading(row.decode):null}
  }
  const enabled=state.enabled===true
  return {cycle:state.cycle,task:one(state.task,tasks),actor:enabled?one(state.actor,names):null,
    phase:enabled?state.phase:'paused',started:when(state.started),next:enabled?when(state.next):null,
    enabled,activities,progress,history}
}
export function researchFrame(bytes,now=Date.now()){
  try{
    if(!bytes||bytes.length>100000)throw Error()
    const {updated,frame}=JSON.parse(bytes)
    if(!when(updated)||updated>now+5000)throw Error()
    const stale=now-updated>45000
    const data=projection(frame,[],false)
    if(stale){data.actor=null;data.next=null;data.progress=null}
    return {updated,stale,frame:data}
  }catch{return {stale:true,updated:null,frame:null}}
}

// Keep the homepage synchronized with the same evaluator as the lab.
// Kip evaluates a shared run. Each member evaluates its own local adapter.
export function researchPulse({updated,frame:s,stale}){
  const pulse=s&&!stale&&s.actor?{actor:s.actor,phase:s.phase,task:s.task,step:s.progress?.step,
    total:s.progress?.totalSteps,decode:s.activities[s.actor]?.decode??undefined}:null
  return {updated,pulse}
}

export async function shareResearch(folder,port,stop){
  if(!Number.isInteger(port)||port<1||port>65535)throw Error('Specify a loopback port.')
  const url='http://127.0.0.1:'+port+'/api/research'
  const file=join(folder,'research.json')
  await mkdir(folder,{recursive:true})
  let failed=false
  while(!stop.aborted){
    let active=false
    try{
      const res=await fetch(url,{redirect:'error',signal:AbortSignal.any([stop,AbortSignal.timeout(7000)])})
      if(!res.ok)throw Error()
      const body=await res.text()
      if(body.length>100000)throw Error()
      const {frame,updated,stale}=researchFrame(body)
      if(stale||!frame)throw Error()
      active=!!frame.actor
      await writeFile(file+'.tmp',JSON.stringify({updated,frame}),{mode:0o640})
      await rename(file+'.tmp',file)
      failed=false
    }catch{
      // Keep the last measurement. The reader expires its live indicator.
      if(!failed&&!stop.aborted)console.warn('Generative lab unavailable. Keeping the last observation.')
      failed=true
    }
    if(!stop.aborted)await wait(active?1800:7000,undefined,{signal:stop}).catch(()=>{})
  }
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const ctrl=new AbortController()
  for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>ctrl.abort())
  await shareResearch(process.env.SPYRM_FEED,Number(process.env.SPYRM_RESEARCH_PORT),ctrl.signal)
}
