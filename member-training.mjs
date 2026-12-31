// SPDX-License-Identifier: MIT
import {mixedLimit,checkLength} from './engine/field-lessons.mjs'
import {memberSplit,memberVerdict,members,focus} from './engine/members.mjs'

export function candidateFor(team,name){
  if(!members.includes(name))return null
  const id=team.state.champions[name]||team.state.history.find(h=>h.task===name&&h.track==='member')?.id
  if(!id)return null
  return team.gen.runs.find(r=>r.id===id&&r.status==='ready'&&r.auto?.owner==='team-v1'&&
    r.auto.track==='member'&&r.auto.task===name)||null
}

// A mixed round follows a full round of shared training. Busy, cancelled
// and failed jobs never advance an agent's cursor.
export function nextMember(tasks,personal,visits){
  if(!personal.length)return null
  const count=t=>visits[t]||0
  const min=Math.min(...personal.map(count))
  return min<Math.min(...tasks.map(count))?personal.find(m=>count(m)===min):null
}

// Let a held trial inform the next attempt without exposing the answers.
// Smaller updates are tried after a lost pass. A likelihood-only hold can
// return to the normal schedule. A continuation always uses half the rate.
export function memberRates(previous,resume){
  const cautious=['regression','probe','moreClipped'].includes(previous?.reason)
  const base=cautious?[.00001,.000015]:[.00002,.00004]
  return resume?base.map(lr=>lr/2):base
}

export async function memberExperiment(team,ask,name,choices,signal){
  const {gen,state:s}=team,cycle=s.cycle
  const reference=s.champions[name]||null
  const visit=s.visits[name]||0
  const data=memberSplit(gen.field.pack,name,visit)
  // Each member can continue only its own selected model. Replay a
  // bounded batch, require substantial novelty and preserve the prior.
  const parent=reference&&team.gen.runs.find(r=>r.id===reference&&r.status==='ready'&&r.auto?.track==='member'&&
    r.auto.task===name&&r.auto.rank===8&&r.auto.expanded===data.expanded&&(r.auto.depth??0)<3)
  const fresh=parent?data.train.filter(r=>gen.fresh(parent.id,r.prompt)).length:0
  const resume=fresh>=25
  const lineage=resume?{newExamples:fresh,parentCycle:parent.auto.cycle,depth:(parent.auto.depth??0)+1}:{}
  const old=s.history.find(h=>h.task===name&&h.track==='member')
  const prior=old?' Last personal attempt used '+old.lr+' and changed review loss from '+old.nll.before.toFixed(4)+
    ' to '+old.nll.after.toFixed(4)+'. Decision: '+old.reason+'.':' This is your first individual adapter.'
  const [gentle,steady]=memberRates(old,resume)
  const losses=old?Object.entries({...old.parts,reading:old.reading,probe:old.stress})
    .filter(([,v])=>v?.lost).map(([task,v])=>task+' '+v.lost):[]
  const rate=await ask(name,'planning',['gentle','steady'],
    'Choose the learning rate for your rank-eight Qwen adapter. One epoch, 100 distinct human and catalog examples. '+
    'The mix is '+Object.entries(data.counts).map(([k,n])=>k+' '+n).join(', ')+
    (data.expanded?'. Includes four longer pieces and all nine languages.':'.')+
    (data.workshopCount?' Ten examples cover varied writing, multiple instructions, languages and multi-step arithmetic.':'')+
    (data.notebookCount?' Four slots are writing assignments in four languages.':'')+
    (data.articleCount?' Includes two questions using evidence from two articles.':'')+
    (resume?' Continue your selected weights with '+fresh+' unseen examples.':' Start from the base weights.')+
    ' Gentle uses '+gentle+' and steady '+steady+'.'+prior+
    (losses.length?' Lost checks last time: '+losses.join(', ')+'. Prefer a small change.':''))
  const lr=rate==='gentle'?gentle:steady
  const info={owner:'team-v1',track:'member',task:name,cycle,visit,focus:focus[name],counts:data.counts,expanded:data.expanded,articleCount:data.articleCount,workshopCount:data.workshopCount,notebookCount:data.notebookCount,
    rank:8,lr,seed:(cycle*31)>>>0,batch:2,...lineage,...(resume?{initial:parent.id}:{})}
  team.log(name,'training','Qwen2.5 · r8 · 1 × 100')
  const {id}=gen.start({train:data.train,validation:data.validation,epochs:1},info)
  team.runId=id
  await gen.finished
  signal.throwIfAborted()
  const model=gen.runs.find(r=>r.id===id)
  if(model?.status!=='ready')throw Error('training')
  team.log(name,'evaluating')
  const examples=[...data.review,...data.probes].map(({prompt,completion})=>({prompt,completion}))
  const compared=await gen.evaluate({id,examples,maxTokens:mixedLimit},reference,(side,p)=>{
    if(signal.aborted)return
    if(p.kind==='decode')team.log(name,'evaluating',side+' · '+p.row+'/'+p.total+' · '+p.tokens+' tok',
      {decode:{side,row:p.row,total:p.total,tokens:p.tokens}})
    if(p.kind==='assessment')team.log(name,'evaluating',side+' · NLL '+p.loss.toFixed(4))
  },[...data.review,...data.probes].map(row=>row.mode==='span'?'reading':row.task))
  signal.throwIfAborted()
  const verdict=memberVerdict(name,data,compared,model)
  checkLength(verdict,compared,data.review.length,mixedLimit)
  return {id,task:name,cycle,visit,track:'member',reference,choices,epochs:1,rank:8,lr,trainCount:100,
    counts:data.counts,articleCount:data.articleCount,workshopCount:data.workshopCount,notebookCount:data.notebookCount,...lineage,...verdict}
}
