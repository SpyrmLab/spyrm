// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {readCpuCheck,readGpuCheck,readPrevious} from '../public/cpu-check.mjs'

const read=()=>JSON.parse(readFileSync(new URL('../public/cpu-check.json',import.meta.url)))
test('the download page rescored 432 CPU replies and includes errors on both sides',()=>{
  const groups=readCpuCheck(read())
  assert.deepEqual(groups.map(x=>x.totals),[{spyrm:53,pythia:32},{spyrm:72,pythia:72},{spyrm:54,pythia:45}])
  assert.deepEqual(groups.map(x=>x.rows.length),[72,72,72])
  for(const group of [groups[0],groups[2]]){
    assert(group.rows.some(row=>row.spyrm.correct&&!row.pythia.correct))
    assert(group.rows.some(row=>!row.spyrm.correct&&row.pythia.correct))
  }
})
test('Metal has two Spyrm backends and no imputed Pythia scores',()=>{
  const gpu=JSON.parse(readFileSync(new URL('../public/gpu-check.json',import.meta.url)))
  assert.throws(()=>readCpuCheck(gpu))
  assert.throws(()=>readGpuCheck(read()))
  const groups=readGpuCheck(gpu)
  assert.deepEqual(groups.map(x=>Object.values(x.totals)),[[52,52],[72,72],[55,56]])
  assert.equal(groups[0].times.spyrm,2.727)
  assert.equal(groups[0].times['spyrm-torch'],7.967)
  assert.equal(groups.flatMap(s=>s.rows).length,216)
  gpu.tasks.tickets.summary['spyrm-torch'].medianTrainSeconds-=1
  assert.throws(()=>readGpuCheck(gpu))
})
test('a changed answer, missing seed, different version or adjusted score stops the comparison',()=>{
  for(const damage of [d=>d.engines.pythia='1.3.1',d=>d.seeds.pop(),d=>d.tasks.tickets.cases.pop(),
     d=>d.tasks.notice.cases[0].predictions.spyrm[91]='',d=>d.tasks.travel.runs[0].scores.exact++,
     d=>d.tasks.tickets.summary.pythia.exact++,d=>d.tasks.travel.cases[0].prompt=d.tasks.travel.cases[1].prompt]){
    const data=read();damage(data)
    assert.throws(()=>readCpuCheck(data))
  }
})
test('paired controls keep both versions, including individual Metal differences',()=>{
  const metal=JSON.parse(readFileSync(new URL('../public/gpu-check.json',import.meta.url)))
  const prev=JSON.parse(readFileSync(new URL('../public/previous-check.json',import.meta.url)))
  for(const data of [read(),metal]){
    const groups=readPrevious(prev,data)
    assert(groups.every(s=>s.times.current<s.times.spyrm&&s.totals.current===s.totals.spyrm))
    assert.equal(groups.flatMap(s=>s.rows).filter(r=>r.spyrm.text!==r.current.text).length,data.device==='cpu'?0:2)
  }
  prev.cpu.notice[0].seed=0
  assert.throws(()=>readPrevious(prev,read()))
})
