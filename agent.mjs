// SPDX-License-Identifier: MIT
import {parentPort as port,threadId,workerData} from 'node:worker_threads'
import {modes,labs,checks,need,slices,perturb,reference,audit,select} from './engine/council.mjs'
import {research} from './engine/research.mjs'
import {fitCandidate,assess,checkValidation} from './engine/training.mjs'
import {trace} from './engine/trace.mjs'

const actor=workerData.actor,mode=modes[actor]
const send=payload=>port.postMessage({...payload,actor,thread:threadId})
const emit=(task,stats={})=>send({task,...stats})
let resolveChoice
function plan(options,goal){
  return new Promise((resolve,reject)=>{
    if(resolveChoice||!options.length)return reject(Error('Invalid decision'))
    resolveChoice=id=>options.includes(id)?resolve(id):reject(Error('Unsupported choice'))
    send({options,goal})
  })
}
const pct=n=>Math.round(n*100)+'%'
const count=o=>Object.entries(o).map(([k,v])=>k+' '+v.length).join(', ')
function recent(memory){
  return memory.slice(-3).map(x=>x.action+' '+x.correct+'/'+x.total+(x.reason?' '+x.reason+' +'+x.gained+' -'+x.lost:'')).join(', ')||'none'
}
function explore(options,memory){
  // Give an agent a different choice on a revisit. Never constrain the
  // model to a single action when there are only two eligible tools.
  const fresh=options.length>2?options.filter(k=>k!==memory.at(-1)?.action):options
  const candidates=fresh.filter(k=>memory.filter(x=>x.action===k&&['lost','fragile','risk'].includes(x.reason)).length<2)
  return candidates.length>=2?candidates:fresh
}
async function observe(job){
  const {task,train,val,seed,dataset,memory=[]}=job
  if(actor==='Echo'&&task==='field'){
    const {choices}=job
    const options=choices.flatMap(({code})=>[code+'_balanced',code+'_safe'])
    const action=await plan(options,'Choose one research task and objective. Safe avoids additional routing errors. Balanced optimizes overall utility. Favor underexplored tasks with more mistakes. '+choices.map(c=>c.code+' '+c.topic+' '+c.summary).join('. '))
    return {action,dataset:choices.find(c=>action.startsWith(c.code+'_')).id,goal:action.endsWith('_safe')?'safe':'balanced'}
  }
  if(actor==='Echo'&&task==='prioritize'){
    const {ledger}=job
    const frequency=id=>ledger[id]?.visits||0
    const min=Math.min(...labs.map(frequency))
    const unmet=id=>ledger[id]?.total?1-ledger[id].correct/ledger[id].total:1
    const candidates=labs.filter(id=>frequency(id)===min).sort((a,b)=>unmet(b)-unmet(a))
    const options=candidates.flatMap(id=>[id+'_balanced',id+'_safe'])
    const evidence=candidates.map(id=>{
      const entry=ledger[id]
      return id+' '+need(entry)
    }).join('. ')
    const action=await plan(options,'Pick a dataset for the next experiment. Favor unmet validation needs. Safe rejects extra wrong routes, balanced optimizes utility. '+evidence)
    return {action,dataset:action.split('_')[0],goal:action.split('_')[1]}
  }
  if(actor==='Echo'&&task==='baseline'){
    emit('baseline')
    const result=job.prior||reference(train,val)
    const {metrics}=checkValidation(val,result.model)
    return {...result,metrics}
  }
  if(actor==='Pip'&&task==='inspect'){
    emit('profile',{rows:train.length})
    const {sets,vocabulary}=slices(train,val)
    if(Object.values(sets).filter(rows=>rows.length).length<2){
      const sorted=val.map(([s],i)=>[i,s.length]).sort((a,b)=>b[1]-a[1])
      sets.length=sorted.slice(0,Math.ceil(sorted.length/3)).map(([i])=>i)
    }
    if(job.weak?.errors)sets.weak_slice=val.flatMap(([,y],i)=>y===job.weak.label?[i]:[])
    const options=explore(Object.keys(sets).filter(k=>sets[k].length),memory)
    const action=await plan(options,'Choose a validation slice to prioritize on '+dataset+'. Unseen words, brief messages, or outside requests.'+(sets.weak_slice?' Weak_slice covers the label with the most misses ('+job.weak.errors+').':'')+' Counts: '+count(sets)+'. Recent slice results: '+recent(memory))
    const indices=sets[action]
    emit('slice',{action,done:indices.length,total:val.length,vocabulary})
    return {indices,action}
  }
  if(mode&&task==='inspect'){
    emit('probe',{mode,rows:train.length})
    const trial=fitCandidate(train,val,mode,{epochs:8,seed},()=>{})
    const {best}=trial
    emit('measured',{mode,accuracy:best.accuracy,done:best.correct,total:best.total,sample:trace(train[0][0],trial.model)})
    const techniques=['focus','average','replay']
    if(job.weak&&job.weak.errors>0)techniques.push('rebalance')
    if(job.parent)techniques.push('refine')
    if(job.parent||job.weak?.errors)techniques.unshift('contrast')
    const options=explore(techniques,memory)
    const fit=(strategy,onProgress)=>research({train,val,mode,seed,epochs:8,strategy,parent:job.parent,weak:job.weak?.index,onProgress})
    // Precompute real proposals for small jobs. Each worker keeps its
    // models locally until the language model chooses one. No refit, no
    // simulated progress, and no test data in a model prompt.
    const trials=new Map()
    let evidence=''
    if(job.anchor&&trial.model.weights.length<=80000){
      for(const strategy of options){
        emit('fit',{mode,action:strategy})
        const candidate=fit(strategy)
        trials.set(strategy,candidate)
        emit('measured',{mode,action:strategy,accuracy:candidate.metrics.accuracy,done:candidate.metrics.correct,total:val.length})
      }
      const comparison=audit(val,[job.anchor,...Array.from(trials.values(),r=>r.model)],[],[],true)
      select(comparison,job.goal)
      evidence=' Prefer an eligible fit. Validation counts, lost answers and eligibility: '+comparison.rows.map((r,i)=>
        options[i]+' '+r.correct+'/'+r.total+' lost '+r.lost+' '+(['promoted','alternate'].includes(r.reason)?'eligible':'blocked '+r.reason)
      ).join(', ')+'. If none qualify, choose the most promising trial for review.'
    }
    const action=await plan(options,'Improve '+mode+' on '+dataset+'. Validation '+pct(best.accuracy)+', false accepts '+best.unknownSent+'/'+best.unknown+', holds '+best.review+'. Prior trials: '+recent(memory)+'. Focus discriminates labels and penalizes unseen features. Average stabilizes order. Replay emphasizes hard rows.'+(techniques.includes('contrast')?' Contrast blends class frequency evidence with a checkpoint.':'')+' Goal: '+job.goal+'.'+(job.parent?' Refine continues training the selected saved model with small updates.':'')+(techniques.includes('rebalance')?' Rebalance repeats training examples of the weakest label. It missed '+job.weak.errors+' of '+job.weak.total+' validation cases.':'')+evidence)
    let last=0
    if(!trials.size)emit('fit',{action,mode,...(action==='rebalance'?{label:job.weak.label,missed:job.weak.errors,total:job.weak.total}:{})})
    const result=trials.get(action)??fit(action,(p,model)=>{
      if(p.done!==p.total&&performance.now()-last<180)return
      last=performance.now()
      emit('fit',{action,mode,done:p.done,total:p.total,accuracy:p.accuracy,sample:trace(train[0][0],model)})
    })
    emit('candidate',{mode,action,done:result.metrics.correct,total:val.length,accuracy:result.metrics.accuracy,
      curve:result.steps.map(e=>e.accuracy),sample:trace(train[0][0],result.model)})
    return {action,model:result.model,steps:result.steps}
  }
  if(actor==='Kip'&&task==='inspect'){
    emit('prepare',{rows:val.length})
    const tests=Object.fromEntries(checks.map(k=>[k,perturb(val,k)]))
    const options=explore(Object.keys(tests).filter(k=>tests[k].length),memory)
    const action=await plan(options,'Pick the most informative robustness check on '+dataset+'. Affected validation messages: '+count(tests)+'. Last stress scores: '+recent(memory))
    emit('prepared',{action,rows:tests[action].length})
    return {action,stress:tests[action]}
  }
  if(actor==='Kip'&&task==='diagnose'){
    const {model}=job
    const {correct}=checkValidation(val,model)
    const labels=model.labels.map((label,index)=>{
      let total=0,errors=0
      for(let i=0;i<val.length;i++)if(val[i][1]===label){total++;if(!correct[i])errors++}
      return {label,index,total,errors}
    })
    return labels.sort((a,b)=>b.errors-a.errors||a.total-b.total)[0]
  }
  if(actor==='Kip'&&task==='audit'){
    emit('audit',{rows:val.length})
    return audit(val,job.models,job.indices,job.stress,job.full)
  }
  if(actor==='Echo'&&task==='admit'){
    emit('admit')
    const result=job.evidence
    const pick=select(result,job.goal)
    return {pick,result}
  }
  if(actor==='Kip'&&task==='test'){
    emit('test',{rows:job.data.test.length})
    return assess(job.data,job.model)
  }
  throw Error('Unknown task')
}
port.on('message',msg=>{
  if(Object.hasOwn(msg,'choice')){
    if(!resolveChoice)return
    const resolve=resolveChoice
    resolveChoice=null
    return resolve(msg.choice)
  }
  observe(msg).then(result=>send({result}),()=>send({error:'worker'}))
})
