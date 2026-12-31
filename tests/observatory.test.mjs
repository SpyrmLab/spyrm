// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {series,frame,actors} from '../public/agents-observe.mjs'
import {lensText} from '../public/agents-words.mjs'
test('observatory progress uses each role’s measurement, same dataset, and chosen checkpoint',()=>{
 const base={cycle:4,dataset:'A',before:{correct:3,total:6,slice:1,stress:8},sliceSize:3,stressSize:9,
   rows:[{correct:2,total:6},{correct:4,total:6,slice:2,stress:9,reason:'promoted'},{correct:1,total:6}],test:{correct:8,total:10}}
 const cycles=[base,{...base,cycle:3,dataset:'B'},{dataset:'A',cycle:2,outcome:'error'},
   {...base,cycle:1,rows:base.rows.map(r=>({...r,reason:'lost'}))}]
 const scores=name=>series(cycles,'A',name).map(x=>x.ratio)
 assert.deepEqual(scores('Echo'),[3/6,4/6])
 assert.deepEqual(scores('Pip'),[1/3,2/3])
 assert.deepEqual(scores('Kip'),[8/9,1])
 assert.deepEqual(scores('Mist'),[2/6,2/6])
 assert.deepEqual(scores('Zip'),[4/6,4/6])
 assert.deepEqual(scores('Drift'),[1/6,1/6])
 assert.deepEqual(series([{...base,stressSize:0}],'A','Kip'),[])
})
test('the event player shows exactly the recorded prefix, including when seeking backwards',()=>{
 const events=[{actor:'Pip',task:'collecting'},{actor:'Echo',task:'thinking'},{actor:'Pip',task:'validating'}]
 assert.deepEqual(frame(events,2),{Echo:'thinking',Pip:'validating'})
 assert.deepEqual(frame(events,0),{Pip:'collecting'})
 assert.deepEqual(frame([],0),{})
 assert.equal(actors.length,6)
})
test('the observatory has a non-empty label in all nine languages',()=>{
 for(const [key,text] of Object.entries(lensText)){
  assert.equal(text.split('|').length,9,key)
  assert.ok(text.split('|').every(v=>v.trim()),key)
 }
})
