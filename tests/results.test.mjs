// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {table,overview,markdown} from '../scripts/results.mjs'

const read=key=>JSON.parse(readFileSync(new URL('../public/'+key+'-benchmark.json',import.meta.url)))
test('counts paired seed outputs and keeps the two baselines distinct',()=>{
  const field=table('field',read('field'))
  const catalog=field.find(s=>s.task==='brief')
  assert.equal(catalog.units,24)
  assert.equal(catalog.frozen.spyrm,'0/48')
  assert.equal(catalog.frozen.pythia,'0/48')
  assert.equal(catalog.spyrm,'96/96')
  assert.equal(catalog.pythia,'94/96')
  const math=field.find(s=>s.task==='math'&&s.metric==='number')
  assert.deepEqual([math.spyrm,math.pythia],['49/128','46/128'])
  assert.equal(field.filter(s=>s.task==='math').length,2)
  const words=table('transfer',read('transfer')).find(s=>s.task==='writing')
  assert.equal(words.direction,'lower')
  assert(words.delta>0&&words.low>0)
  assert.equal(words.frozen.spyrm,'2.89674')
})
test('each of six mixtures counts twice, their shared questions remain paired',()=>{
  const members=table('members',read('members'))
  const indonesian=members.find(s=>s.task==='idQA')
  assert.equal(indonesian.units,32)
  assert.equal(indonesian.spyrm,'173/384')
  assert.equal(indonesian.pythia,'172/384')
  assert.equal(members.find(s=>s.metric==='prose').spyrm,'59/96')
})
test('invalid evidence stops the comparison',()=>{
  const data=read('passages')
  data.results.pop()
  assert.throws(()=>table('passages',data))
})

test('the published result tables come directly from all eight studies and the closed exam',()=>{
  const result=overview()
  const metrics=Object.values(result.groups).flat()
  assert.equal(Object.keys(result.groups).length,8)
  assert.equal(metrics.length,32)
  assert.equal(result.models.length,7)
  assert.equal(result.models[0].status,'Frozen')
  for(const row of metrics){
    assert(Number.isFinite(row.delta)&&row.low<=row.high)
    assert.doesNotMatch(row.description,/undefined/)
    if(row.direction==='lower')assert.match(row.spyrm,/^\d+\.\d{5}$/)
    else assert.match(row.spyrm,/^\d+\/\d+$/)
  }
  const expected=readFileSync(new URL('../docs/results.md',import.meta.url),'utf8').replaceAll('\r\n','\n')
  assert.equal(markdown(result),expected)
  assert.doesNotMatch(expected,/NaN|undefined|null/)
})
