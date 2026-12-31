// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {spawnSync} from 'node:child_process'
import {devices,normalize} from '../public/compute-job.mjs'
import {digest,verify,readResponse} from '../compute/jobs.mjs'
import {checkExamples} from '../generative.mjs'
import {chatPrompt} from '../engine/field-lessons.mjs'
import {lockWorkspace} from '../workspace.mjs'

const root=resolve(import.meta.dirname,'..')
const example=join(root,'compute/example.json')
const job=JSON.parse(readFileSync(example,'utf8'))
const sha=data=>createHash('sha256').update(data).digest('hex')
function temp(t){
  const dir=mkdtempSync(join(tmpdir(),'compute-test-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  return dir
}
const cli=(args,env={},input='')=>spawnSync(process.execPath,[join(root,'compute/cli.mjs'),...args],{
  encoding:'utf8',input,timeout:7000,env:{PATH:'',SystemRoot:process.env.SystemRoot,...env}
})

test('browser and CLI bind the same portable job while preserving whitespace',()=>{
  assert.deepEqual(normalize(job),job)
  for(const device of devices)checkExamples(normalize({...job,device}))
  const reversed=Object.fromEntries(Object.entries(job).reverse())
  reversed.train=job.train.map(({prompt,completion})=>({completion,prompt}))
  assert.equal(digest(reversed),sha(JSON.stringify(job)))
  reversed.train[0].completion=reversed.train[0].completion.trim()
  assert.notEqual(digest(reversed),digest(job))
  const res=cli(['check',example])
  assert.equal(res.status,0,res.stderr)
  assert.equal(JSON.parse(res.stdout).digest,digest(job))
  assert.doesNotMatch(res.stdout,/Billing|Shipping/)
})

test('compute jobs cannot select a path, executable, SSH option or a fallback device',()=>{
  for(const fields of [
    {schema:'other'},{epochs:0},{epochs:'1'},{epochs:9},{epochs:1.1},{device:'torch-auto'},
    {model:'../smollm'},{device:'--help'},{cmd:'python'},{host:'host'},{base:'/model'},
    {train:job.train.slice(1)},{validation:[]},{train:Array(129)},{validation:Array(33)},
    {train:Array(8)},{validation:[job.train[1],job.validation[0]]}
  ])assert.throws(()=>normalize({...job,...fields}))
  for(const bad of [{prompt:'  '},{completion:'x'.repeat(4097)},{prompt:'\ud800'},
    {completion:'<|im_end|>'},{prompt:'a\0b'},{completion:123},{file:'task.json'},
    {prompt:'  ＲＯＵＴＥ: my card was charged twice.  Team: '}])
    assert.throws(()=>normalize({...job,validation:[{...job.validation[0],...bad},job.validation[1]]}))
  const train=Array.from({length:128},(_,i)=>({prompt:'Row '+i,completion:'界'.repeat(4096)}))
  assert.throws(()=>normalize({...job,train}),/MiB/)
})

test('Qwen validation leaves space for the real Studio chat template',()=>{
  const packed={system:{writing:'You are a helpful assistant.'}}
  const length=4096-(chatPrompt(packed,'writing','x').length-1)
  const qwen={...job,model:'qwen',validation:[{prompt:'x'.repeat(length),completion:'ok'},job.validation[1]]}
  normalize(qwen)
  qwen.validation[0].prompt+='x'
  assert.throws(()=>normalize(qwen),/template/)
})

test('CLI refuses invalid host aliases and pre-existing outputs before starting a process',t=>{
  const dir=temp(t),out=join(dir,'output')
  writeFileSync(join(dir,'keep'),'unchanged')
  const invalid=cli(['submit',example,out,'--host','-oProxyCommand=unsafe'])
  assert.equal(invalid.status,1)
  assert.match(invalid.stderr,/alias/)
  assert.equal(cli(['local',example,dir]).status,1)
  assert.deepEqual(readdirSync(dir),['keep'])
  assert.equal(readFileSync(join(dir,'keep'),'utf8'),'unchanged')
})

test('worker is opt-in, requires a matching policy and leaves an occupied workspace alone',t=>{
  const home=temp(t),input=JSON.stringify(job)
  const env={SPYRM_COMPUTE_ENABLED:'1',SPYRM_COMPUTE_HOME:home,
    SPYRM_COMPUTE_DEVICE:job.device,SPYRM_COMPUTE_MODEL:job.model,
    SPYRM_ENGINE:'torch',SPYRM_BASE:home}
  writeFileSync(join(home,'model.safetensors'),'')
  const release=lockWorkspace(home)
  try{
    for(const settings of [{},{...env,SSH_ORIGINAL_COMMAND:'other'},{...env,SPYRM_COMPUTE_MODEL:'qwen'},env]){
      const result=cli(['worker'],settings,input)
      assert.equal(result.status,1)
      assert.equal(result.stdout,'')
      assert.doesNotMatch(result.stderr,/Team|Billing|Shipping/)
    }
    assert.throws(()=>lockWorkspace(home),/already in use/)
  }finally{release()}
  assert.deepEqual(readdirSync(home),['model.safetensors'])
})

const start={kind:'start',baseLoss:4,totalSteps:2}
const step={kind:'step',step:1,totalSteps:2,epoch:1}
const progress={kind:'progress',step:2,epoch:1,validationLoss:2,loss:3}
const bytes=Buffer.from('invalid zip')
const receipt={schema:'spyrm-compute-receipt-v1',model:job.model,device:job.device,
  trainRows:8,validationRows:2,epochs:1,digest:digest(job),steps:2,bestEpoch:1,
  baseLoss:4,loss:3,validationLoss:2,seconds:1,parameters:921600,sha256:sha(bytes)}
const result={kind:'result',receipt,archive:bytes.toString('base64')}

test('remote events are strictly ordered and checked across arbitrary byte boundaries',async()=>{
  const run=(rows,fn=()=>{})=>{
    const line=Buffer.from(rows.map(x=>JSON.stringify(x)+'\n').join(''))
    return readResponse(job,[line.subarray(0,7),line.subarray(7)],fn)
  }
  const observed=[]
  await assert.rejects(run([start,step,progress],e=>observed.push(e)),/Incomplete/)
  assert.deepEqual(observed,[start,step,progress])
  for(const rows of [
    [start,start],[start,step,step],[start,{...step,step:3}],
    [start,{...progress,prompt:'private'}],[start,{...progress,step:1}],
    [start,{...progress,validationLoss:null}],[start,result],
    [start,progress,{...result,receipt:{...receipt,loss:0}}],
    [start,progress,result,start]
  ])await assert.rejects(run(rows),/Invalid Compute/)
})

test('an adapter needs matching job, checksum, training shape and actual supported weights',async()=>{
  await assert.rejects(verify({...job,model:'qwen'},{bytes,receipt}),/match the job/)
  await assert.rejects(verify(job,{bytes:Buffer.from('changed'),receipt}),/checksum/)
  await assert.rejects(verify(job,{bytes,receipt:{...receipt,steps:3}}),/Invalid Compute/)
  await assert.rejects(verify(job,{bytes,receipt}),/badAdapter/)
})
