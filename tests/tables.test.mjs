// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict'
import test from 'node:test'
import {recipe,operations,checkTables} from '../public/library/tables.mjs'
import {words} from '../public/library/words.mjs'
import {extract} from '../public/library/extract.mjs'
import {packParts,partAt} from '../public/library/parts.mjs'
const doc=async(raw,id='x',ext='csv')=>({id,...await extract(new File([raw],id+'.'+ext))})
const run=async(raw,question='sum samples')=>checkTables([await doc(raw)],question).items[0]
test('nine languages map each selection to the exact operation',async()=>{
  for(let i=0;i<9;i++){
    const t=k=>words[k].split('|')[i]
    const sheets=[await doc('Name,'+t('sampled')+'\nAtoll,12\nBay,6')]
    for(const [idx,op] of operations.entries()){
      const query=t(op)+' "'+t('sampled')+'"'
      const out=checkTables(sheets,query)
      assert.equal(out?.operation,op,query)
      assert.equal(out.items[0].value,['18','9','6','12','2'][idx],query)
    }
  }
})
test('match rows by a unique key after reordering, never by position',async()=>{
  const one=await doc('Name,Samples\nLagoon,3\nReef,20\nCove,7','a')
  const two=await doc('Name,Samples\nCove,5\nLagoon,3\nShoal,35','b')
  const report=checkTables([one,two],'What is the total for Samples?')
  assert.deepEqual(report.items.map(r=>[r.value,r.delta]),[['30',undefined],['43','+13']])
  const {list,total}=report.items[1].changes
  assert.equal(total,3)
  assert.equal(list[0].after,null)
  assert.equal(two.parts[list[1].after.index].n,2)
  assert.equal(list[1].before.value,'7')
  assert.equal(list[2].before,null)
  assert.equal(checkTables([one],'sum samples').items.length,1)
  const duplicate=await doc('Name,Samples\nCove,2\nCove,8','c')
  assert.equal(checkTables([one,duplicate],'sum samples').items[1].changes,undefined)
})
test('show hidden changes even when the totals tie, including arbitrary precision',async()=>{
  const a=await doc('Hub,Cost\nA,9007199254740993.01\nB,0.90','a')
  const b=await doc('Hub,Cost\nA,9007199254740992.01\nB,1.90','b')
  const row=checkTables([a,b],'total of cost').items[1]
  assert.equal(row.value,'9007199254740993.91')
  assert.equal(row.delta,'0')
  assert.equal(row.changes.total,2)
})
test('an exact filter is applied before sum and average, rows remain traceable',async()=>{
  const raw='Station,Water,Cost\nReef,Sea,USD 13.90\nDelta,River,USD 4\nCove,Sea,USD 2.10'
  const r=await run(raw,'Berapa rata-rata Cost dengan Water = Sea?')
  assert.equal(r.value,'USD 8')
  assert.deepEqual([...r.indices],[1,3])
  assert.equal((await run(raw,'average cost where water = sea bird')).error,'noRows')
  assert.equal((await run(raw,'Sum cost where Station = Delta')).value,'USD 4')
  assert.equal((await run(raw,'Sum cost where Harbour = Reef')).error,'columnMissing')
  assert.equal((await run(raw,'Sum cost when Station is Reef')).error,'columnMissing')
  assert.equal(recipe('Summarize the report'),undefined)
  assert.equal(checkTables([await doc(raw,'z','txt')],'sum cost'),null)
})
test('reject ambiguous input and never evaluate formulas',async()=>{
  for(const [raw,error] of [
    ['Name,Samples\nLagoon,12\nTOTAL,12','subtotal'],
    ['Name,Samples\nReef,"12,55"','invalidCell'],
    ['Name,Samples\nReef,12g','invalidCell'],
    ['Name,Samples\nReef,2 g\nOther,3 kg','mixedUnits'],
    ['Name,Samples,SAMPLES\nReef,2,1','columnMissing'],
    ['Name,Samples\nReef,=A2*12','invalidCell'],
    ['Name,Samples\nReef,10\nCove,','invalidCell'],
    ['Name,Samples\nReef,0x10','invalidCell']]){
    assert.equal((await run(raw)).error,error,raw)
  }
  assert.equal((await run('Name,Samples\nA,0\nB,\nC,12','count samples')).value,'2')
  assert.equal((await run('Name,Samples\nA,0\nB,0\nC,2','average samples')).value,'≈ 0.666666667')
})
test('large tabular imports retain compact source indexes',async()=>{
  const d=await doc('Station\tMass\n'+Array.from({length:1000},(_,i)=>i+'\t1.05 g').join('\n'),'sample','tsv')
  const result=checkTables([d],'sum mass').items[0]
  assert.equal(result.value,'1050 g')
  assert.equal(partAt(packParts(d.parts),result.indices.at(-1)).n,1001)
  assert.doesNotMatch(JSON.stringify(result),/1\.05 g/)
})
