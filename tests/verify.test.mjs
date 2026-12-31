// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,readFileSync,writeFileSync,rmSync,readdirSync} from 'node:fs'
import {Lab} from '../lab.mjs'
import {verify} from '../scripts/verify.mjs'

function fixture(t){
  const home=mkdtempSync(join(tmpdir(),'spyrm-verify-'))
  const lab=new Lab(home,false)
  t.after(()=>rmSync(home,{recursive:true,force:true}))
  return {lab,home}
}
function cli(home,id,env=false){
  const script=join(import.meta.dirname,'..','scripts','verify.mjs')
  return spawnSync(process.execPath,[script,id,...env?[]:[home]],{
    encoding:'utf8',env:{...process.env,SPYRM_HOME:env?home:''}
  })
}

test('CPU verifier uses the current edited checkpoint and leaves active records untouched',async t=>{
  const {lab,home}=fixture(t)
  const {id}=lab.start({dataset:'tools'})
  await lab.finished
  const run=lab.ready(id)
  const source=lab.catalog().find(d=>d.id==='tools')
  const edit=lab.teach(id,{revision:0,text:source.correctionSample,label:source.correctionLabel})
  assert.ok(edit.accepted)
  const file=join(home,'runs',id+'.json')
  const untouched=join(home,'runs','aaaabbbb-cccc-dddd-eeee-ffffffffffff.json')
  const pending=JSON.stringify({...run,id:'aaaabbbb-cccc-dddd-eeee-ffffffffffff',status:'training'})
  writeFileSync(untouched,pending)
  const before=readdirSync(home,{recursive:true}).sort()
  writeFileSync(join(home,id,'0.json'),'not the current revision')
  const result=cli(home,id)
  assert.equal(result.status,0,result.stderr)
  const report=JSON.parse(result.stdout)
  assert.deepEqual(verify(id,home),report)
  assert.equal(report.ok,true)
  assert.equal(report.revision,1)
  assert.equal(report.fingerprint,run.fingerprint)
  for(const key of ['accuracy','coverage','total','correct','review','known','unknown','wrong','unknownSent','knownCorrect'])
    assert.equal(report[key],run.report[key])
  assert.equal(readFileSync(untouched,'utf8'),pending)
  assert.equal(readFileSync(file,'utf8'),JSON.stringify(run))
  assert.deepEqual(readdirSync(home,{recursive:true}).sort(),before)
  assert.throws(()=>verify('../'+id,home),/run ID/)
  assert.throws(()=>verify(JSON.parse(pending).id,home),/completed/)
})

test('benchmark verification detects altered data, predictions, totals, baseline and checkpoint with safe output',async t=>{
  const {lab,home}=fixture(t)
  const rows=['PrivateAlpha','PrivateBeta'].flatMap(label=>Array.from({length:12},(_,i)=>({label,text:'Confidential phrase '+label+' '+i})))
  const {id:dataset}=lab.import('SensitiveName',JSON.stringify(rows))
  const {id}=lab.start({dataset,mode:'Mixed',epochs:3})
  await lab.finished
  const run=lab.ready(id)
  const file=join(home,'runs',id+'.json')
  const model=join(home,id,'0.json')
  const examples=join(home,'examples',dataset+'.json')
  const safe=result=>assert.doesNotMatch(result.stdout+result.stderr,/PrivateAlpha|PrivateBeta|Confidential|SensitiveName|spyrm-verify-/)
  const result=cli(home,id,true)
  assert.equal(result.status,0,result.stderr)
  safe(result)
  for(const [path,change,pattern] of [
    [examples,item=>{item.data.train[0][0]+=' extra'},/fingerprint/],
    [file,item=>{item.report.details[0].score=-1},/prediction/],
    [file,item=>{item.report.correct++},/totals/],
    [file,item=>{item.report.baselineMetrics.correct++},/report/],
    [model,item=>{item.weights.fill(0)},/prediction/],
    [file,item=>{item.mode='LoRA'},/CPU/]
  ]){
    const original=readFileSync(path,'utf8')
    const value=JSON.parse(original)
    change(value)
    writeFileSync(path,JSON.stringify(value))
    assert.throws(()=>verify(id,home),pattern)
    writeFileSync(path,original)
  }
  run.report.details[0].route='SensitiveName'
  writeFileSync(file,JSON.stringify(run))
  const wrong=cli(home,id)
  assert.equal(wrong.status,1)
  safe(wrong)
  assert.match(wrong.stderr,/prediction/)
  writeFileSync(file,'{"SensitiveName":Confidential}')
  const invalid=cli(home,id)
  assert.equal(invalid.status,1)
  safe(invalid)
})
