// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict'
import test from 'node:test'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'
import {ChatWorker} from '../chat-worker.mjs'
import {members} from '../adapter-zip.mjs'

// A small executable exercises the pipe protocol without weights or Python.
const protocol=String.raw`
const rl=require('node:readline').createInterface({input:process.stdin})
rl.on('line',line=>{
  const data=JSON.parse(line)
  if(Object.keys(data).sort().join(',')!=='limit,prompt')process.exit(7)
  if(data.prompt==='hold')return
  if(data.prompt==='broken')return console.log('{')
  if(data.prompt==='exit')return process.exit(1)
  if(data.prompt==='long')return console.log(JSON.stringify({kind:'error',error:'Each example must fit in 2048 tokens.'}))
  console.log(JSON.stringify({kind:'partial',text:data.prompt.slice(0,2),tokens:1}))
  console.log(JSON.stringify({kind:'done',predictions:[data.prompt],tokens:[2]}))
})
`

function fixture(t,idle=45000){
  const base=mkdtempSync(join(tmpdir(),'spyrm-weights-'))
  for(const name of ['model.safetensors','tokenizer.json','tokenizer_config.json','config.json',...members]){
    writeFileSync(join(base,name),'initial')
  }
  const launches=[],pieces=[]
  const worker=new ChatWorker({idle,start:()=>{
    const child=spawn(process.execPath,['-e',protocol])
    launches.push(child)
    return child
  }})
  t.after(async()=>{
    worker.stop()
    await worker.retired
    rmSync(base,{recursive:true,force:true})
  })
  const ask=(prompt,options={},signal=new AbortController().signal)=>worker.answer({
    base,device:'mlx-cpu',limit:128,prompt,...options},signal,item=>pieces.push(item.text))
  return {worker,base,ask,launches,pieces}
}

test('a single backend reuses only identical model files, device and adapter',async t=>{
  const {ask,launches,base,pieces}=fixture(t)
  assert.deepEqual((await ask('one\n雪')).predictions,['one\n雪'])
  assert.deepEqual((await ask('two')).predictions,['two'])
  assert.deepEqual(pieces,['on','tw'])
  assert.equal(launches.length,1)
  await ask('three',{device:'torch-cpu'})
  await ask('four',{adapter:base,device:'torch-cpu'})
  writeFileSync(join(base,'adapters.safetensors'),'replacement')
  await ask('five',{adapter:base,device:'torch-cpu'})
  writeFileSync(join(base,'tokenizer.json'),'changed vocabulary')
  await ask('six',{adapter:base,device:'torch-cpu'})
  assert.equal(launches.length,5)
})

test('an abort stops the whole child, and a late partial cannot reach a new caller',async t=>{
  const {ask,launches,worker}=fixture(t)
  const ctrl=new AbortController()
  await ask('begin')
  const pending=ask('hold',{},ctrl.signal)
  await assert.rejects(ask('interloper'),/busy/)
  ctrl.abort()
  await assert.rejects(pending,/stopped/)
  await worker.retired
  assert.equal(worker.worker,null)
  assert.deepEqual((await ask('fresh')).predictions,['fresh'])
  assert.equal(launches.length,2)
})

test('a corrupt response, overlong context or unexpected process exit never leaves a busy worker',async t=>{
  const {ask,worker}=fixture(t)
  await assert.rejects(ask('broken'),/loadError/)
  await assert.rejects(ask('long'),/tooLong/)
  await assert.rejects(ask('exit'),/loadError/)
  assert.equal(worker.worker,null)
  await ask('recovered')
})

test('an idle worker expires and zero retention stops it immediately',async t=>{
  const {ask,worker}=fixture(t,25)
  await ask('short')
  await delay(100)
  assert.equal(worker.worker,null)
  const fresh=fixture(t,0)
  await fresh.ask('private')
  assert.equal(fresh.worker.worker,null)
})

test('stale tabs cannot release a new or active model',async t=>{
  const {ask,worker}=fixture(t)
  const old=await ask('turn one')
  const current=await ask('turn two')
  assert.notEqual(old.lease,current.lease)
  assert.equal(worker.release(undefined),false)
  assert.equal(worker.release(old.lease),false)
  const inFlight=ask('turn three')
  assert.equal(worker.release(current.lease),false)
  const result=await inFlight
  assert.equal(worker.release(result.lease),true)
  assert.equal(worker.release(result.lease),false)
  assert.equal(worker.worker,null)
})
