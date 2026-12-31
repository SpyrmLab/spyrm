// SPDX-License-Identifier: MIT
import {better, fitCandidate} from './training.mjs'
import {teachSplit} from './teach.mjs'

// The agents have different fixed recipes in a short browser contest.
// The long-running research lab uses its own adaptive strategies.
export const recipes = [
  ['Echo','Balanced hybrid','Mixed',1.3,.15,'Explain the experiment and suggest a useful next step.'],
  ['Pip','Word replay','Words',.85,.4,'Look for gaps in the training examples.'],
  ['Mist','Word baseline','Words',1.3,0,'Explain the word baseline in simple terms.'],
  ['Zip','Word fragments','Pieces',1.3,0,'Explore typos, inflections and language differences.'],
  ['Drift','Hybrid replay','Mixed',.8,.35,'Suggest examples that distinguish similar labels.'],
  ['Kip','Fragment replay','Pieces',.9,.3,'Check failure cases and when a person should review a decision.']
].map(([name,title,mode,rate,replay,role])=>Object.freeze({name,title,mode,rate,replay,role}))
export const rounds = 12
export function parseLesson(text){
  if(typeof text!=='string'||text.length>128000)throw Error('Keep the lesson under 128,000 characters.')
  const rows=[]
  for(const line of text.trim().split(/\r?\n/)){
    if(!line.trim())continue
    const split=line.search(/[,\t]/)
    if(split<1)throw Error('Use label, message on each line. Check example '+(rows.length+1)+'.')
    rows.push([line.slice(split+1).trim(),line.slice(0,split).trim()])
  }
  return teachSplit(rows)
}
export function fitLane(id,{train,val},progress=()=>{}){
  if(!Number.isInteger(id)||!recipes[id])throw Error('Unknown lane.')
  const {mode,rate,replay}=recipes[id]
  const seed=42, curve=[]
  const {model,best}=fitCandidate(train,val,mode,{epochs:rounds,seed,rate,replay},trial=>{
    const {epoch,correct,total,loss,score,rehearsed}=trial
    const point={epoch,correct,total,loss,score,rehearsed}
    curve.push(point)
    progress(point)
  })
  return {id,curve,best,model:{...model,seed,epochs:rounds,attempts:[best],memory:[]}}
}
export function choose(lanes){
  if(lanes.length!==recipes.length||recipes.some((_,id)=>lanes[id]?.id!==id||!lanes[id].best))
    throw Error('Wait until all six runs finish.')
  return lanes.reduce((leader,run)=>better(run.best,leader.best)?run:leader).id
}
export function brief(id,run){
  const {name,role}=recipes[id]
  const context=run?'Your browser classifier ('+run.model.mode+') selected epoch '+run.best.epoch+
    '. Original validation '+run.best.correct+'/'+run.best.total+'. Current test '+run.report.correct+
    '/'+run.report.total+', '+run.report.wrong+' wrong known routes, '+run.report.unknownSent+
    ' unrelated messages accepted. Corrections applied: '+run.model.memory.length+'.':'No completed run is attached.'
  return 'You are '+name+' in Spyrm Studio. '+role+' Answer in the user’s language. You have no tools. '+
    'Never claim to run jobs, view private messages or access a server. '+context
}

// The current cycle ID and the count of decisions inside it are distinct.
export function feedLabel(snapshot){
  if(!snapshot?.agents||snapshot.offline)return 'Feed offline'
  const running=snapshot.enabled&&snapshot.phase==='running'
  const state=snapshot.enabled?snapshot.phase||'Waiting':'Paused'
  const cycle=Number.isSafeInteger(snapshot.cycle)?' · Cycle '+snapshot.cycle:''
  const decisions=running&&Number.isSafeInteger(snapshot.completed)?' · '+snapshot.completed+'/6 decisions':''
  return state+cycle+decisions
}
