// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {load} from '../engine/data.mjs'
import {predict} from '../engine/features.mjs'
import {runTrial} from '../pass/trial.mjs'
import {manifest} from '../scripts/package.mjs'
import {assets, endpoints} from '../broadcast/assets.mjs'

test('Lab Pass ships only the public record, frontend and explicit source dependencies',()=>{
  assert.equal(endpoints.get('/pass'), 'pass.html')
  for(const name of assets.filter(s=>s.includes('pass')))assert(manifest.includes('public/'+name))
  assert(manifest.includes('pass/package-lock.json'))
  assert(!manifest.some(n=>n.includes('node_modules/')||n.endsWith('ledger.json')))
  assert(![...endpoints.keys()].some(k=>k.startsWith('/pass/')))
})

test('the recorded trial reproduces the weights, scores and completed stages',async()=>{
  const sample=JSON.parse(readFileSync(new URL('../public/pass-sample.json',import.meta.url)))
  const {id,created,finished,status,events,...saved}=sample
  assert.match(id,/^[0-9a-f]{32}$/)
  assert.equal(status,'done')
  assert.equal(events.length,35)
  assert.ok(created<=finished)
  let last=created
  const trace=events.map(({time,...item})=>{
    assert.ok(time>=last&&time<=finished)
    last=time
    return item
  })
  const replay=[]
  const result=await runTrial({seed:42,preference:'Auto',onProgress:e=>replay.push(e)})
  // Intermediate progress is rate limited by wall time. Stage boundaries
  // and the complete weights, cases and scorecard must be reproducible.
  function milestones(list){
    for(const [i,event] of list.entries()){
      assert.ok(event.step>=0&&event.step<=event.total)
      const prev=list[i-1]
      if(prev&&event.actor===prev.actor&&event.stage===prev.stage)assert.ok(prev.step<=event.step)
      else if(i>1)assert.equal(prev.step,prev.total)
    }
    return list.filter((e,i)=>e.stage!==list[i+1]?.stage||e.actor!==list[i+1]?.actor)
  }
  assert.deepEqual(milestones(trace),milestones(replay))
  const replayed=JSON.parse(JSON.stringify(result))
  const data=load('tools')
  for(const [i,key] of ['baseline','challenger'].entries()){
    // Each digest must match its own exact bytes. CPUs can evaluate exp/log
    // slightly differently while fitting. Compare only the refit coefficients
    // numerically, and require identical decisions on all 84 messages.
    for(const run of [saved,replayed]){
      const digest=createHash('sha256').update(JSON.stringify(run[key])).digest('hex')
      for(const study of [run.report.field,run.report.test]){
        const row=study.checkpoints[i]
        assert.equal(row.sha256,digest)
        delete row.sha256
      }
    }
    for(const [text] of data.test)assert.equal(predict(text,saved[key]).route,predict(text,replayed[key]).route)
    for(const {text,routes} of saved.report.field.cases)assert.equal(predict(text,saved[key]).route,routes[i])
    const a=saved[key].weights,b=replayed[key].weights
    assert.equal(a.length,b.length)
    assert.ok(a.every((weight,k)=>Math.abs(weight-b[k])<=1e-12))
    delete saved[key].weights
    delete replayed[key].weights
  }
  assert.deepEqual(saved,replayed)
})
