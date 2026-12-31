// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {Worker} from 'node:worker_threads'
import {core,predict} from '../engine/features.mjs'
import {audit,labs,modes,names,perturb,reference,select,slices} from '../engine/council.mjs'
import {checkValidation} from '../engine/training.mjs'

const train=['refund','delivery'].flatMap(label=>
  Array.from({length:8},(_,i)=>['request '+label+' order '+i,label]))
const val=[['request refund','refund'],['delivery request please','delivery'],
  ['send the customer to another department','oos'],['ski trip','oos']]

test('Pip slices real validation rows and each Kip stress test changes the input tokens',()=>{
  const original=structuredClone(val)
  const {sets}=slices(train,val)
  assert.deepEqual(sets,{unseen:[1,2,3],brief:[0,1,3],outside:[2,3]})
  for(const action of ['joined','typo','spacing']){
    const stress=perturb(val,action)
    assert.ok(stress.length>0)
    assert.equal(stress[0][1],val[0][1])
    assert.notDeepEqual(core.words(stress[0][0]),core.words(val[0][0]))
  }
  assert.deepEqual(val,original)
})

test('Kip counts gained and lost decisions independently of an unchanged aggregate score',()=>{
  const {model}=reference(train,val)
  const predictions=val.map(([s])=>predict(s,model).route)
  assert.notEqual(predictions[0],predictions[1])
  const comparison=val.map(([text],i)=>[text,predictions[0]])
  const flipped={...model,labels:[...model.labels].reverse()}
  const evidence=audit(comparison,[model,flipped],[1],perturb(val,'joined'))
  const row=evidence.rows[0]
  assert.equal(evidence.before.score,row.score)
  assert.equal(evidence.before.correct,row.correct)
  assert.equal(row.lost,1)
  assert.equal(row.gained,1)
  assert.equal(row.slice,1)
  assert.equal(evidence.before.slice,0)
  assert.equal(row.total,val.length)
  assert.equal(select(evidence,'balanced'),-1)
  assert.equal(row.reason,'lost')
})

test('Echo requires positive evidence, protects prior decisions and applies the chosen guard',()=>{
  const before={score:.4,wrong:0,unknownSent:1,stress:10}
  const candidate=changes=>({...before,score:.6,lost:0,slice:4,...changes})
  const rows=[candidate({lost:1}),candidate({score:.4+1e-14}),candidate({stress:9}),
    candidate({wrong:1,slice:5}),candidate({score:.65,slice:3}),candidate({score:.62})]
  assert.equal(select({before,rows},'safe'),5)
  assert.deepEqual(rows.map(r=>r.reason),['lost','flat','fragile','risk','alternate','promoted'])
  assert.equal(select({before,rows},'balanced'),3)
  assert.equal(select({before,rows:rows.slice(0,3)},'balanced'),-1)
  assert.equal(select({before,rows:[]},'safe'),-1)
})

// Exercise the worker protocol with explicit choices. No model invocation
// is needed to check the allowed actions or the measured results.
function agent(t,actor){
  const worker=new Worker(new URL('../agent.mjs',import.meta.url),{workerData:{actor}})
  t.after(()=>worker.terminate())
  const run=(job,choice)=>new Promise((resolve,reject)=>{
    const log=[]
    function finish(error){
      worker.off('message',receive)
      worker.off('error',finish)
      if(error)reject(error)
      else resolve({log,result:log.at(-1).result})
    }
    function receive(msg){
      if(msg.actor!==actor||msg.thread!==worker.threadId)return finish(Error('Wrong worker'))
      log.push(msg)
      if(msg.options)worker.postMessage({choice})
      if(msg.error)return finish(Error(msg.error))
      if(msg.result)finish()
    }
    worker.on('message',receive).once('error',finish)
    worker.postMessage(job)
  })
  return {worker,run}
}

test('Echo rotates among least-visited datasets and rejects unavailable actions',{timeout:5000},async t=>{
  const {worker,run}=agent(t,'Echo')
  const ledger={tools:{visits:1}}
  const job={task:'prioritize',ledger}
  await assert.rejects(run(job,'tools_safe'),/worker/)
  worker.postMessage({choice:'tools_safe'}) // A late duplicate cannot start another job.
  const first=await run(job,'inbox_safe')
  assert.deepEqual(first.log[0].options,['inbox_balanced','inbox_safe','travel_balanced','travel_safe'])
  assert.deepEqual(first.result,{action:'inbox_safe',dataset:'inbox',goal:'safe'})
  ledger.inbox={visits:1}
  const last=await run(job,'travel_balanced')
  assert.deepEqual(last.log[0].options,['travel_balanced','travel_safe'])
  ledger.travel={visits:1}
  const next=await run(job,'tools_safe')
  assert.equal(next.log[0].options.length,labs.length*2)
  await assert.rejects(run({task:'inspect',train,val}),/worker/)
})

test('six agents stay in role, exclude recent actions and report reproducible measurements',{timeout:10000},async t=>{
  const team=Object.fromEntries(names.map(actor=>[actor,agent(t,actor)]))
  assert.equal(new Set(Object.values(team).map(a=>a.worker.threadId)).size,6)
  const job={task:'inspect',train,val,dataset:'tools',seed:42,goal:'safe'}
  const {result:base}=await team.Echo.run({...job,task:'baseline'})
  const {result:pip}=await team.Pip.run(job,'unseen')
  const {result:kip}=await team.Kip.run(job,'joined')
  assert.deepEqual(pip.indices,slices(train,val).sets.unseen)
  assert.deepEqual(kip.stress,perturb(val,'joined'))
  const memory=[{action:'average',correct:1,total:4}]
  const candidates=await Promise.all(Object.entries(modes).map(async([actor,mode])=>{
    const {result,log}=await team[actor].run({...job,memory},'focus')
    const proposal=log.find(e=>e.options)
    assert.deepEqual(proposal.options,['focus','replay'])
    assert.ok(!proposal.goal.includes(train[0][0])&&!proposal.goal.includes(val[0][0]))
    const {model,steps}=result
    assert.equal(model.mode,mode)
    assert.equal(model.recipe.strategy,'focus')
    const {metrics}=checkValidation(val,model)
    const event=log.find(e=>e.task==='candidate')
    assert.equal(event.done,metrics.correct)
    assert.deepEqual(event.curve,steps.map(s=>s.accuracy))
    assert.ok(log.some(e=>e.task==='fit'&&e.done>0&&e.done===e.total))
    return model
  }))
  const models=[base.model,...candidates]
  const {result:evidence}=await team.Kip.run({task:'audit',models,val,indices:pip.indices,stress:kip.stress})
  assert.deepEqual(evidence,audit(val,models,pip.indices,kip.stress))
  const {result:verdict}=await team.Echo.run({task:'admit',goal:'safe',evidence})
  assert.equal(verdict.pick,select(evidence,'safe'))
  assert.deepEqual(verdict.result,evidence)
  await assert.rejects(team.Mist.run({task:'admit',goal:'safe',evidence}),/worker/)
  await assert.rejects(team.Pip.run(job,'focus'),/worker/)
})

test('Kip checks all four perturbations and Echo vetoes a regression outside the selected probe',()=>{
  const {model}=reference(train,val)
  const before={...model,cut:1}
  const evidence=audit(val,[before,model],[],perturb(val,'joined'),true)
  const row=evidence.rows[0]
  assert.deepEqual(Object.keys(row.probes),['typo','spacing','joined','trim'])
  assert.ok(Object.values(row.probes).every(p=>Number.isInteger(p.before)&&Number.isInteger(p.after)&&p.total>0))
  row.fragile=true
  assert.equal(select(evidence,'safe'),-1)
  assert.equal(row.reason,'fragile')
})

test('small jobs compare real fits before selection and reuse the selected checkpoint',async t=>{
  const {model}=reference(train,val)
  const weak={errors:1,total:2,label:'refund',index:model.labels.indexOf('refund')}
  const job={task:'inspect',train,val,weak,anchor:model,dataset:'example',goal:'safe',seed:42}
  const {result:pip}=await agent(t,'Pip').run(job,'weak_slice')
  assert.deepEqual(pip.indices,[0])
  const {log,result}=await agent(t,'Mist').run(job,'contrast')
  const plan=log.find(m=>m.options)
  const scored=log.filter(m=>m.task==='measured'&&m.action)
  assert.deepEqual(scored.map(m=>m.action),plan.options)
  assert.ok(scored.every(m=>log.indexOf(m)<log.indexOf(plan)))
  assert.equal(result.model.recipe.strategy,'contrast')
  assert.equal(scored.find(m=>m.action==='contrast').done,checkValidation(val,result.model).metrics.correct)
  assert.ok(!plan.goal.includes(train[0][0]))
  const memory=[{action:'focus',reason:'lost'},{action:'focus',reason:'fragile'},{action:'average'}]
  const {log:next}=await agent(t,'Zip').run({...job,memory},'replay')
  const options=next.find(m=>m.options).options
  assert.ok(!options.includes('focus')&&!options.includes('average')&&options.length>=2)
})
