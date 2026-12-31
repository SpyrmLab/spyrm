// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {load} from '../engine/data.mjs'
import {core,predict} from '../engine/features.mjs'
import {reference} from '../engine/council.mjs'
import {fieldKey,examine} from '../public/field-test.mjs'
import {packs} from '../public/field-pack.mjs'
import {scoreBreakdown,testCounts,weekly} from '../public/weekly.mjs'

test('field examples stay distinct from one another and all bundled splits',()=>{
  const normalize=s=>core.words(s).join(' ')
  const seen=new Set()
  for(const id of ['tools','inbox','travel']){
    const {train,val,test}=load(id)
    for(const [text] of [...train,...val,...test])seen.add(normalize(text))
  }
  for(const [key,rows] of Object.entries(packs)){
    assert.equal(rows.length,24)
    assert.equal(rows.filter(r=>r[1]==='oos').length,8)
    const labels=[...new Set(rows.map(r=>r[1]))].filter(v=>v!=='oos')
    assert.equal(fieldKey({source:{key:key==='card'?'cards':key},id:key,labels}),key)
    assert.equal(fieldKey({id:key,labels:labels.slice(1)}),null)
    for(const [text] of rows){
      assert(!seen.has(normalize(text)),text)
      seen.add(normalize(text))
    }
  }
})
test('local field reports reproduce every route and identify both exact models',async()=>{
  const {train,val}=load('tools')
  const model=reference(train,val).model
  const models=[model,{...model,cut:1}]
  const r=await examine('tools',models,predict)
  assert.deepEqual(await examine('tools',models,predict),r)
  assert.equal(r.cases.length,r.total)
  assert.equal(r.inScope,16)
  for(const [i,item] of r.checkpoints.entries()){
    assert.equal(item.sha256,createHash('sha256').update(JSON.stringify(models[i])).digest('hex'))
    assert.equal(item.correct,item.routed+r.outside-item.falseForwards)
    assert.equal(item.routed+item.wrong+item.held,r.inScope)
    assert.equal(item.correct,r.cases.filter(c=>c.expected===c.routes[i]).length)
    for(const c of r.cases)assert.equal(predict(c.text,models[i]).route,c.routes[i])
  }
  await assert.rejects(examine('travel',models,predict))
  await assert.rejects(examine('constructor',models,predict))
})
test('daily results separate actual evaluations, reused results and rejected messages',()=>{
  assert.deepEqual(scoreBreakdown({correct:1175,total:1240,wrongOutside:39,outside:1000}),
    {knownCorrect:214,known:240,wrongOutside:39,outside:1000})
  assert.equal(scoreBreakdown({total:5,correct:4,outside:3}),null)
  assert.equal(scoreBreakdown({total:5,correct:4,outside:3,wrongOutside:3}),null)
  const day={date:'2026-06-04',promoted:0,retained:2}
  const time=Date.parse(day.date+'T14:00:00Z')
  const cycles=[{cycle:1,time,test:{fresh:true}},{cycle:2,time,test:{fresh:false}}]
  assert.deepEqual(testCounts(day,cycles),{fresh:1,reused:1})
  assert.equal(testCounts(day,cycles.slice(0,1)),null)
  assert.equal(testCounts(day,[cycles[0],cycles[0]]),null)
  assert.equal(testCounts(day,[cycles[0],{...cycles[1],test:{}}]),null)
})

test('weekly notes expose gaps and use only the latest test per task, never private run IDs',()=>{
  const d={id:'tools',name:'Tools',model:'private-id',correct:11,total:12,wrongOutside:1,outside:4,lastCycle:15}
  const day={date:'2027-01-02',promoted:0,retained:2,fresh:1,reused:1,cycles:2,decisions:12,failed:0,interrupted:0,discovered:0,datasets:[d]}
  const previous={...day,date:'2026-12-31',datasets:[{...d,correct:10,lastCycle:11}]}
  const note=weekly({reports:[day,previous,{...previous,date:'2026-12-11'}],cycles:[]},day.date)
  assert.match(note,/2 of 7 days recorded. Partial coverage/)
  assert.match(note,/4 cycles, 24 agent decisions/)
  assert.match(note,/2 held-out evaluations and 2 reused/)
  assert.match(note,/Tools \| 15 \| 8\/8 \| 1\/4 \| 11\/12/)
  assert.doesNotMatch(note,/10\/12|private-id/)
})
