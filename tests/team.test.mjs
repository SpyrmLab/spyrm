// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Lab} from '../lab.mjs'
import {partition,selectCandidate,recipes} from '../engine/experiment.mjs'
import {load,train} from '../engine/index.mjs'
import {checkValidation,fitCandidate} from '../engine/training.mjs'

function fixture(t){
  const home=mkdtempSync(join(tmpdir(),'spyrm-team-'))
  const lab=new Lab(home,false)
  t.after(async()=>{
    if(lab.busy)lab.stop(lab.busy.id)
    await lab.finished
    rmSync(home,{recursive:true,force:true})
  })
  return lab
}
test('Pip builds repeatable disjoint held-out folds, Echo responds to measured difficulty',()=>{
  const rows=load('tools').train
  const {stats,folds}=partition(rows,8,42)
  assert.deepEqual(folds,partition(rows,8,42).folds)
  assert.notDeepEqual(folds,partition(rows,8,43).folds)
  for(let i=0;i<folds.length;i+=stats.k){
    const indices=folds.slice(i,i+stats.k).flat()
    assert.equal(new Set(indices).size,rows.length)
    assert.equal(indices.length,rows.length)
  }
  const recipe={rate:1,replay:.2}
  assert.notDeepEqual(recipes(2,recipe,{hard:30,rows:100}),recipes(2,recipe,{hard:0,rows:100}))
  const checks=[{metrics:{score:.9},lost:1},{metrics:{score:.7},lost:0}]
  assert.equal(selectCandidate(checks,{score:.6}),1)
  assert.equal(selectCandidate(checks,{score:.7}),-1)
})
test('the single-mode optimizer uses only train and validation and still matches the original report',()=>{
  const data=load('inbox'),options={seed:28,epochs:3,mode:'Mixed'}
  const {model}=fitCandidate(data.train,data.val,options.mode,options,()=>{})
  const fit=train(data,options)
  assert.deepEqual(model.weights,fit.model.weights)
  assert.equal(model.cut,fit.model.cut)
  assert.equal(checkValidation(data.val,model).metrics.score,fit.report.attempts[0].score)
})
test('six worker threads publish real measurements, keep private text local and protect the last selection', {timeout:30000},async t=>{
  const lab=fixture(t)
  const rows=['PrivateAlpha','PrivateBeta'].flatMap(label=>Array.from({length:6},(_,i)=>({text:'HiddenPhrase '+label+' '+i,label})))
  const dataset=lab.import('Personal',JSON.stringify(rows)).id
  const conf={team:true,seed:12,epochs:1,dataset,observe:true}
  assert.throws(()=>lab.start({...conf,mode:'Pieces'}),/Auto/)
  assert.throws(()=>lab.start({...conf,mentor:true}),/Auto/)
  const events=[]
  lab.on('tick',msg=>events.push(msg))
  const {id}=lab.start(conf)
  await lab.finished
  const r=lab.ready(id),team=r.team
  assert.equal(r.config.observe,false)
  assert.equal(team.generation,1)
  assert.equal(team.parent,null)
  assert.equal(new Set(team.events.map(e=>e.thread)).size,6)
  assert.deepEqual(new Set(team.events.map(e=>e.actor)),new Set(['Echo','Pip','Mist','Zip','Drift','Kip']))
  assert.doesNotMatch(JSON.stringify(events),/HiddenPhrase|PrivateAlpha|PrivateBeta/)
  assert.ok(!('team' in lab.status().runs[0]))
  assert.equal(events.filter(m=>m.kind==='team').length,team.events.length)
  assert.equal(team.study.rounds.length,3)
  assert.deepEqual(team.events.map(e=>e.seq),team.events.map((_,i)=>i+1))
  const fits=team.events.filter(e=>e.curve)
  assert.equal(fits.length,9)
  for(const e of fits){
    assert.equal(e.curve.length,conf.epochs)
    assert.equal(e.curve[e.epoch-1].accuracy,e.accuracy)
    assert.equal(e.curve[e.epoch-1].mode,e.mode)
  }
  const testAt=team.events.findIndex(e=>e.task==='test')
  assert.ok(testAt>team.events.findIndex(e=>e.task==='lock'))
  assert.equal(team.events.filter(e=>e.task==='test'&&e.state==='done').length,1)
  assert.equal(team.study.fitCount,team.events.filter(e=>e.fits&&e.actor!=='Echo').reduce((n,e)=>n+e.fits,0))
  const model=lab.model(r),before=checkValidation(lab.data(dataset).val,model)
  assert.equal(before.metrics.score,team.study.after.score)
  assert.ok(team.samples.Echo.sample.private)
  assert.deepEqual((await lab.verify(id)).correct,r.report.correct)
  const probe=await lab.classify(id,['HiddenPhrase PrivateAlpha'],true)
  const best=probe.network.outputs[0]
  assert.equal(best.probability,probe.predictions[0].scores[best.name])
  const next=lab.start(conf).id
  await lab.finished
  const kept=lab.ready(next)
  assert.equal(kept.team.parent,id)
  assert.equal(kept.team.generation,2)
  const after=checkValidation(lab.data(dataset).val,lab.model(kept))
  assert.ok(after.metrics.score>=before.metrics.score)
  assert.ok(after.correct.every((ok,i)=>ok||!before.correct[i]))
  assert.deepEqual(new Lab(lab.dir,false).run(next).team,JSON.parse(JSON.stringify(kept.team)))
})
test('stopping an active search cancels the team without publishing weights', {timeout:15000}, async t=>{
  const lab=fixture(t)
  const {id}=lab.start({team:true,dataset:'tools'})
  let ticks=0
  lab.on('tick',e=>{
    if(e.kind!=='team')return
    ticks++
    if(e.work.task==='search'&&e.work.done)lab.stop(id)
  })
  await lab.finished
  assert.ok(ticks>0)
  assert.equal(lab.busy,null)
  assert.equal(lab.run(id).status,'stopped')
  assert.equal(existsSync(join(lab.dir,id,'0.json')),false)
  const next=lab.start({dataset:'tools',epochs:1}).id
  await lab.finished
  assert.equal(lab.ready(next).steps.length,3)
})
