// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {load} from '../engine/data.mjs'
import {predict} from '../engine/features.mjs'
import {distributed,gradient,remoteArgs} from '../compute/shards.mjs'
import {schedule,batch} from '../compute/pool.mjs'
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const sample=JSON.parse(readFileSync(new URL('../compute/example.json',import.meta.url)))
const workers=['one','two'].map(host=>({host,model:sample.model,device:sample.device}))
test('gradients and rounds are independent of the number of processes',async()=>{
  const data=load('inbox')
  const trace=[]
  const one=await distributed(data,['local'],()=>{},6)
  const two=await distributed(data,['local','local'],e=>trace.push(e),6)
  assert.equal(trace.length,6)
  assert.ok(trace.every(e=>e.workers===2))
  assert.ok(trace.at(-1).validationLoss<trace[0].validationLoss)
  assert.equal(one.correct,two.correct)
  assert.equal(one.epoch,two.epoch)
  assert.ok(one.model.weights.every((x,i)=>Math.abs(x-two.model.weights[i])<1e-10))
  assert.equal(two.correct,data.test.filter(([text,y])=>predict(text,two.model).route===y).length)
  assert.ok(two.correct>data.test.length/2)
})
test('test labels have no influence on the fitted classifier or threshold',async()=>{
  const data=load('inbox')
  const a=await distributed(data,['local'],undefined,2)
  const labels=data.test.map(r=>r[1]).reverse()
  data.test.forEach((row,i)=>{row[1]=labels[i]})
  const b=await distributed(data,['local'],undefined,2)
  assert.deepEqual(a.model,b.model)
})
test('invalid data and invalid SSH alias fail closed',async()=>{
  const good={weights:[0,0],classes:2,rows:[[0,[[0,1]]]]}
  assert.deepEqual(gradient(good),[0.5,-0.5])
  for(const invalid of [{weights:[Infinity,0]},{rows:[[0,[[1,1]]]]},{rows:[[2,[[0,1]]]]}])
    assert.throws(()=>gradient({...good,...invalid}))
  assert.throws(()=>remoteArgs('-invalid'))
  assert.throws(()=>remoteArgs('host name'))
  assert.deepEqual(remoteArgs('train-A').slice(-3),['--','train-A','spyrm-gradients'])
  await assert.rejects(distributed(load('inbox'),[],()=>{}))
})
test('pool matches model/device, balances load and refuses unapproved hosts',async t=>{
  const jobs=[{...sample,epochs:3},sample,sample]
  const plan=schedule(workers,jobs)
  assert.deepEqual(plan.map(p=>p.jobs.map(j=>j.index)),[[1],[2,3]])
  assert.throws(()=>schedule([...workers,workers[0]],jobs))
  assert.throws(()=>schedule(workers,[{...sample,device:'other'}]))
  assert.throws(()=>schedule(workers,[{...sample,host:'elsewhere'}]))
  assert.throws(()=>schedule(workers.map(w=>({...w,model:'qwen'})),jobs))
  const dir=mkdtempSync(join(tmpdir(),'spyrm-pool-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const config=join(dir,'pool'),job=join(dir,'job')
  writeFileSync(config,JSON.stringify(workers))
  writeFileSync(job,JSON.stringify(sample))
  assert.equal((await batch(config,'-',[job]))[0].host,'one')
  const stopped=await batch(config,join(dir,'cancel'),[job,job,job],AbortSignal.abort(),['one','two'])
  assert.deepEqual(stopped.map(r=>r.status),['stopped','stopped','skipped'])
  assert.deepEqual(JSON.parse(readFileSync(join(dir,'cancel','summary.json'))),stopped)
  await assert.rejects(batch(config,join(dir,'out'),[job],new AbortController().signal),/--allow/)
})

test('Studio worker inventories and pool plans share one validation contract',async()=>{
  const {validateWorkers}=await import('../public/compute-job.mjs')
  const entry=host=>({...workers[0],host})
  const valid=[entry('local'),entry('train-A'),...Array.from({length:6},(_,i)=>entry('worker'+i))]
  assert.deepEqual(validateWorkers(valid),valid)
  assert.equal(schedule(valid,[sample])[0].host,'local')
  for(const bad of [[],null,[...valid,entry('extra')],[entry('one'),entry('ONE')],[entry('-host')],
    [entry('a'.repeat(64))],[entry('user@host')],[entry('two words')],[{...entry('a'),password:'x'}],
    [{...entry('a'),model:'invalid'}],[{...entry('a'),device:'invalid'}]]){
    assert.throws(()=>validateWorkers(bad))
    assert.throws(()=>schedule(bad,[sample]))
  }
})
