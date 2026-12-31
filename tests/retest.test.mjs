// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {readStudy} from '../public/study.mjs'
import {readRetest,pairedStats,metricFor} from '../public/retest.mjs'
const field=readStudy(JSON.parse(readFileSync(new URL('../public/field-benchmark.json',import.meta.url))),'field')

test('Version checks require matching prompts, both seeds and complete artwork pairs',()=>{
  const rows=engine=>[42,91].map(seed=>field.results.find(r=>r.engine===engine&&r.seed===seed&&r.task==='brief'))
  const a=rows('spyrm'),b=rows('pythia')
  const stats=pairedStats('brief',a,b)
  assert.equal(stats.clusters,24)
  assert.equal(stats.n,96)
  assert.equal(stats.delta,(stats.wins-stats.losses)/96)
  assert.throws(()=>pairedStats('brief',a,b.slice(1)))
  assert.throws(()=>pairedStats('brief',a,b.slice().reverse()))
  const wrong=structuredClone(b)
  wrong[0].cases.reverse()
  assert.throws(()=>pairedStats('brief',wrong,a))
  assert.equal(metricFor('math'),'number')
  assert.equal(metricFor('external'),'exact')
  assert.equal(metricFor('writing'),'prose')
  assert.equal(metricFor('dialogue'),'prose')
  assert.throws(()=>readRetest({},field))
})
test('Retest keeps frozen scores distinct from both training runs',()=>{
 const evidence=JSON.parse(readFileSync(new URL('../public/retest.json',import.meta.url)))
 const {version,answers,adapters}=evidence
 assert.deepEqual([version,answers,adapters],['1.5.0',1056,8])
 const report=readRetest(evidence,field)
 for(const task of ['math','brief','writing','dialogue','external']){
   const n=field.results.find(row=>row.task===task).cases.length
   for(const seed of [0,42,91]){
     const view=report(task,seed)
     assert.equal(view.rows.length,4)
     assert.equal(view.rows[0].engine,'Spyrm')
     for(const row of view.rows){
       assert.equal(row.n,seed?n:n*2)
       assert.equal(row.base.n,n)
     for(const group of [row,row.base]){
       if(metricFor(task)==='prose'){
         assert(group.capped>=0&&group.capped<=group.n)
         assert(group.below>=0&&group.below<=Math.min(group.ok,group.n-group.capped))
       }else assert(!Object.hasOwn(group,'capped'))
     }
       assert(row.base.ok>=0&&row.base.ok<=n&&row.ok>=0&&row.ok<=row.n)
     }
     assert.equal(Boolean(view.gap),!seed)
   }
 }
 for(const breakIt of [
   d=>d.version='1.3.1',d=>d.results.pop(),d=>d.results[0].cases[0].id='new',
   d=>d.results[0].limit=999,d=>d.training[0].meta.steps++,
   d=>d.results[0].passed++,d=>d.results[0].cases[0].capped=!d.results[0].cases[0].capped,
   d=>d.results[0].cases[0].hash='bad',d=>d.results[0].same++,
   d=>d.results[0].repeat='1.1',d=>d.results[0].checkpoint=d.results.at(-1).checkpoint,
   d=>d.referenceLengths.results.pop(),d=>d.referenceLengths.limit=257,
   d=>d.referenceLengths.results[1].cases[0].hash='a'.repeat(64),
   d=>d.referenceLengths.results.at(-1).cases[0].generated=-1,
   d=>d.gaps.brief.primary.wins++,d=>d.gaps.external.penalty.delta=.200012,
   d=>d.gaps.writing.learning.high=1.4,d=>d.protocol.cpu=false,
 ]){
   const bad=structuredClone(evidence)
   breakIt(bad)
   assert.throws(()=>readRetest(bad,field),String(breakIt))
 }
})

test('Version comparison authenticates the reference before loading it',async()=>{
 const {readEvidence}=await import('../public/retest.mjs')
 const input=readFileSync(new URL('../public/field-benchmark.json',import.meta.url),'utf8')
 assert.equal((await readEvidence('field',input)).format,1)
 await assert.rejects(readEvidence('field',input+' '))
 await assert.rejects(readEvidence('missing',input))
 await assert.rejects(readEvidence('retest',input))
})
