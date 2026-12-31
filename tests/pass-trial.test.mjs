// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {runTrial} from '../pass/trial.mjs'
import {load} from '../engine/data.mjs'
import {fitCandidate} from '../engine/training.mjs'
import {predict} from '../engine/features.mjs'
import {checkWeights} from '../broadcast/projection.mjs'
import {examine} from '../public/field-test.mjs'

const data=load('tools')
const dataset={id:'tools',labels:['docs','human','releases','status']}
function zip(){
  const {model}=fitCandidate(data.train,data.val,'Pieces',{seed:42,epochs:8},()=>{})
  const {epoch,...weights}=model
  return JSON.parse(JSON.stringify(weights))
}

test('Lab Pass runs six CPU roles and evaluates only after validation and lock',async()=>{
  const steps=[]
  const {baseline,challenger,report}=await runTrial({seed:42,onProgress:event=>steps.push(event)})
  assert.deepEqual(new Set(steps.map(e=>e.actor)),new Set(['Echo','Pip','Mist','Zip','Drift','Kip']))
  assert.ok(steps.every(e=>Number.isInteger(e.step)&&Number.isInteger(e.total)&&e.step>=0&&e.step<=e.total))
  for(const actor of ['Mist','Zip','Drift']){
    assert.ok(steps.some(e=>e.actor===actor&&e.stage==='search'&&e.step===e.total))
    assert.ok(steps.some(e=>e.actor===actor&&e.stage==='fit'&&e.step===report.epochs))
  }
  const lock=steps.findIndex(e=>e.stage==='lock')
  assert.ok(lock>steps.findIndex(e=>e.stage==='validate'))
  assert.ok(steps.findIndex(e=>e.stage==='test')>lock)
  assert.ok(steps.findIndex(e=>e.stage==='field')>lock)
  assert.equal(report.baselineSource,'builtin')
  assert.deepEqual(baseline,zip())
  assert.equal(report.seed,42)
  assert.equal(report.folds,5)
  assert.equal(report.orders,2)
  assert.equal(report.fits,3*(5*2*9+1))
  assert.equal(report.trainCount,160)
  assert.equal(report.validationCount,60)
  assert.equal(report.candidates.length,3)
  const winner=report.candidates.find(c=>c.actor===report.actor)
  assert.equal(winner.validationScore,Math.max(...report.candidates.map(c=>c.validationScore)))
  // Rebuild the exact released challenger using only training and validation.
  const replay=fitCandidate(data.train,data.val,winner.mode,{...winner,seed:42,epochs:report.epochs},()=>{}).model
  assert.deepEqual(challenger.weights,replay.weights)
  assert.equal(challenger.cut,replay.cut)
  assert.equal(winner.epoch,replay.epoch)
  assert.deepEqual(report.field,await examine('tools',[baseline,challenger],predict))
  assert.equal(report.field.total,24)
  assert.equal(report.test.total,60)
  assert.equal(report.test.inScope,40)
  assert.equal(report.test.outside,20)
  for(const [index,model] of [baseline,challenger].entries()){
    checkWeights(model,dataset)
    const digest=createHash('sha256').update(JSON.stringify(model)).digest('hex')
    const metrics={sha256:digest,mode:model.mode,cut:model.cut,correct:0,routed:0,wrong:0,held:0,falseForwards:0}
    for(const [text,label] of data.test){
      const {route}=predict(text,model)
      if(route===label)metrics.correct++
      if(label==='oos'){if(route!=='oos')metrics.falseForwards++}
      else if(label===route)metrics.routed++
      else if(route==='oos')metrics.held++
      else metrics.wrong++
    }
    assert.deepEqual(report.test.checkpoints[index],metrics)
  }
  const [a,b]=report.test.checkpoints
  assert.equal(report.pass,b.falseForwards<a.falseForwards&&b.routed>=a.routed&&b.wrong<=a.wrong&&b.correct>=a.correct)
})

test('a supplied reference is isolated and a different comparator never changes the fitted weights',async()=>{
  const seed=4294967295
  const old=zip()
  old.cut=1
  old.source={private:'never export this'}
  const snapshot=structuredClone(old)
  const a=await runTrial({seed,baseline:old})
  const b=await runTrial({seed})
  assert.deepEqual(old,snapshot)
  assert.equal(a.report.baselineSource,'provided')
  assert.equal(a.baseline.cut,1)
  assert.equal(a.report.test.checkpoints[0].falseForwards,0)
  assert.equal(a.report.pass,false)
  assert.ok(!JSON.stringify(a).includes('never export this'))
  assert.deepEqual(a.challenger,b.challenger)
  assert.deepEqual(a.report.candidates,b.report.candidates)
})

test('Lab Pass rejects malformed inputs and stops when progress is cancelled',async()=>{
  for(const seed of [0,-1,1.5,2**32,NaN,'1',null,undefined]){
    await assert.rejects(runTrial({seed}),/seed/i)
  }
  const good=zip()
  for(const baseline of [null,{}, {...good,mode:'Custom'}, {...good,labels:['invalid']},
      {...good,weights:[NaN]}, {...good,cut:-1}, {...good,vocab:{x:99999}}, {...good,memory:['private']}]){
    await assert.rejects(runTrial({baseline,seed:1}),/checkpoint/i)
  }
  await assert.rejects(runTrial({seed:1,onProgress(){throw Error('cancel')}}),/cancel/)
})

test('a preset specialist directs the lock while all three still train',async()=>{
  const seed=42
  const automatic=await runTrial({seed})
  assert.equal(automatic.report.preference,'Auto')
  for(const preference of ['Mist','Zip','Drift']){
    const {report,challenger}=await runTrial({seed,preference})
    assert.equal(report.preference,preference)
    assert.equal(report.actor,preference)
    assert.deepEqual(report.candidates,automatic.report.candidates)
    const expected=report.candidates.find(row=>row.actor===preference)
    assert.equal(challenger.mode,expected.mode)
    assert.equal(challenger.cut,expected.cut)
    assert.equal(report.test.checkpoints[1].mode,expected.mode)
  }
  for(const preference of ['Echo','zip','constructor',null,['Mist'],42]){
    await assert.rejects(runTrial({seed,preference}),/preference/i)
  }
})
