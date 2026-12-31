// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {readPair} from '../public/pair-events.mjs'
import {pairWords} from '../public/lang/pair.mjs'
const steps=[
  {kind:'start',side:'before'},
  {kind:'partial',side:'before',text:'魚',tokens:1},
  {kind:'answer',side:'before',text:'魚を見た。',tokens:5,ms:101},
  {kind:'start',side:'after'},
  {kind:'answer',side:'after',text:'',tokens:0,ms:40},
  {kind:'done'}]
function feed(items,part=''){
  const data=new TextEncoder().encode(items.map(row=>JSON.stringify(row)+'\n').join('')+part)
  return new ReadableStream({start(controller){
    for(const byte of data)controller.enqueue(Uint8Array.of(byte))
    controller.close()
  }})
}
test('paired streams keep exact text through arbitrary Unicode splits, including empty answers',async()=>{
  const updates=[]
  const pair=await readPair(feed(steps),8,e=>updates.push(e))
  assert.deepEqual(updates,steps.slice(0,-1))
  assert.deepEqual(pair,{before:{text:'魚を見た。',tokens:5,ms:101},after:{text:'',tokens:0,ms:40}})
})
test('a cut, corrupt, misordered or extra answer never yields a complete comparison',async()=>{
  const bad=[[],steps.slice(0,5),steps.slice(2),steps.toReversed(),[...steps,steps[4]],
    steps.with(1,{...steps[1],text:[]}),steps.with(4,{...steps[4],tokens:9}),steps.with(0,{kind:'error'}),
    steps.with(1,{...steps[1],side:'after'}),steps.with(2,{...steps[2],ms:-1}),
    steps.with(3,{...steps[3],side:'before'}),steps.with(2,{...steps[2],tokens:0}),steps.with(5,{})]
  for(const items of bad)await assert.rejects(readPair(feed(items),8,()=>{}))
  await assert.rejects(readPair(feed(steps,'{"kind":'),8,()=>{}))
})
test('all comparison copy has nine language choices',()=>{
  for(const [name,line] of Object.entries(pairWords)){
    assert.equal(line.split('|').filter(s=>s.trim()).length,9,name)
  }
})

import {compareText} from '../public/pair-check.mjs'

test('one set of private checks applies to both untouched answers and keeps the closing punctuation',()=>{
  const texts=['Dear Vera,\n\nBlue light ahead!\n\nKip','Dear Vera,\n\nCan you see the blue light?']
  const rules={must:'BLUE light',avoid:'Kip',start:'dear Vera',end:'?',max:'7',paragraphs:'2',bullets:'2'}
  const [a,b]=compareText(texts,rules)
  assert.deepEqual(a,{words:6,ok:{max:true,paragraphs:false,bullets:false,must:true,avoid:false,start:true,end:false}})
  assert.deepEqual(b,{words:8,ok:{max:false,paragraphs:true,bullets:false,must:true,avoid:true,start:true,end:true}})
  assert.equal(texts[0],'Dear Vera,\n\nBlue light ahead!\n\nKip')
  assert.equal(rules.must,'BLUE light')
  assert.deepEqual(compareText(['- Red\n- Blue','• 열\n• 빛'],{bullets:'2',min:'1'})[0].ok,{min:true,bullets:true})
  assert.equal(compareText(['会いましたか？','会いました。'],{end:'?'})[0].ok.end,true)
})
test('a blank model answer gets no marks and unrelated or contradictory checks fail closed',()=>{
  assert.deepEqual(compareText(['X','    '],{end:'',must:' '}),[{words:1,ok:{}},null])
  for(const fields of [{min:'1.5'},{min:'2',max:'1'},{min:'0'},{max:'801'},{end:'bad\nvalue'},
    {bullets:'33'},{must:'yes',avoid:'YeS'},{must:['yes']},{unknown:'1'},{paragraphs:'-1'}]){
    assert.throws(()=>compareText(['hi','there'],fields))
  }
  for(const pair of [['first'],['first',null],['B','x'.repeat(32001)]]){
    assert.throws(()=>compareText(pair,{end:'?'}))
  }
})
