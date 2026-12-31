// SPDX-License-Identifier: MIT
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {markChanges,pairsFor,sparseChanges} from '../public/draft-diff.mjs'

function checked(a,b,mode){
  const {mode:actual,left,right}=markChanges(a,b)
  assert.equal(actual,mode)
  for(const [raw,parts] of [[a,left],[b,right]]){
    assert.equal(parts.map(([text])=>text).join(''),raw)
    for(const [index,[text,marked]] of parts.entries()){
      assert.ok(text||marked)
      assert.equal(typeof marked,'boolean')
      assert.notEqual(marked,parts[index-1]?.[1])
      if(mode!=='changed')assert.equal(marked,false)
    }
  }
  assert.equal(left.filter(([,mark])=>mark).length,right.filter(([,mark])=>mark).length)
  const changed=parts=>parts.filter(([,mark])=>mark).map(([text])=>text).join('')
  return [changed(left),changed(right)]
}

test('an exact comparison of stored text catches changed numbers and omitted words',()=>{
  assert.deepEqual(checked('We have 25 boxes of tea.','We have 26 boxes of tea.','changed'),['25','26'])
  assert.deepEqual(checked('She is very happy.','She is happy.','changed'),['very ',''])
  checked('A\nB','A\n\nB','spacing')
  checked('The blue pond','Theblue pond','changed')
  assert.deepEqual(checked('<img>\nabc','<img>\nabc','identical'),['',''])
})

test('keep graphemes whole and preserve Unicode, tabs, markup and bidirectional text',()=>{
  assert.deepEqual(checked('Echo 🧑🏽‍💻 ready','Echo 👩‍🎓 ready','changed'),['🧑🏽‍💻','👩‍🎓'])
  assert.deepEqual(checked('Café à Paris','Cafe\u0301 à Paris','changed'),['Café','Cafe\u0301'])
  checked('この町には5人います。','この町には8人います。','changed')
  checked('يرى\t\n<svg>\r\nواحد','يرى\t\n<script>\r\nواحد','changed')
})

test('use plain drafts for unrelated, lengthy or densely rewritten documents',()=>{
  checked('Hello there.','Another example.','plain')
  checked('','again','plain')
  checked('a '.repeat(2500),'b '.repeat(2500),'plain')
  checked('p a '.repeat(104),'p b '.repeat(104),'plain')
  checked('a'.repeat(40960)+' 5','a'.repeat(40960)+' 7','plain')
  const end=' end'.repeat(1300)
  assert.deepEqual(checked('5'+end,'7'+end,'changed'),['5','7'])
})

test('pair change stops across replacements, one-sided cuts and end insertions',()=>{
  const a='A deep blue pond near the high ridge.',b='A blue pool near the ridge. Go!'
  const {left,right}=markChanges(a,b)
  const stops=parts=>parts.filter(([,mark])=>mark).map(([text])=>text.trim())
  assert.deepEqual(stops(left),['deep','pond','high',''])
  assert.deepEqual(stops(right),['','pool','','Go!'])
})

test('the comparison uses meaningful stored drafts and keeps the current version in view',()=>{
  const first={text:'A'},edit={text:'A'},coach={text:'B'}
  assert.deepEqual(pairsFor(null),[])
  assert.deepEqual(pairsFor({first}),[])
  assert.deepEqual(pairsFor({first,edit:{text:'   '}}),[])
  assert.deepEqual(pairsFor({first,edit}),[['first','edit']])
  assert.deepEqual(pairsFor({first,coach}),[['first','coach']])
  assert.deepEqual(pairsFor({first,coach,edit},'coach'),[['first','coach'],['first','edit'],['edit','coach']])
  assert.deepEqual(pairsFor({first,coach,edit},'edit'),[['first','edit'],['first','coach'],['edit','coach']])
})

test('literal mismatches underline extra whitespace, missing text and combined characters',async()=>{
  const {markLiteral}=await import('../public/draft-diff.mjs')
  for(const [a,b,old,inserted] of [
    ['Nesting Tables',' Nesting Tables','',' '],
    ['A, B','A',', B',''],
    ['1997',1998,'"1997"','1998'],
    ['Museum, north','Museum, south','nor','sou'],
    ['Ø'.repeat(180),'Ø'.repeat(180)+'?','','?'],
    ['a e\u0301 b','a è b','e\u0301','è']
  ]){
    const [left,right]=markLiteral(a,b)
    assert.equal(left.join(''),JSON.stringify(a))
    assert.equal(right.join(''),JSON.stringify(b))
    assert.deepEqual([left[1],right[1]],[old,inserted])
  }
})

test('training comparison starts unmarked for extensive rewrites and marks a small edit',()=>{
  assert.equal(sparseChanges(markChanges('The crab waved at dawn.','The crab waved at dusk.')),true)
  assert.equal(sparseChanges(markChanges('The idea is simple.','The idea is simple.')),false)
  assert.equal(sparseChanges(markChanges('A   B','A B')),false)
  assert.equal(sparseChanges(markChanges('Try the red garden tonight','Try the old harbor tomorrow')),false)
  assert.equal(sparseChanges(markChanges('Sea','Sea and plenty more')),false)
  const edits={mode:'changed',left:[['𩸽',true],['えび',false]],right:[['魚',true],['えび',false]]}
  assert.equal(sparseChanges(edits),true)
  assert.equal(sparseChanges({...edits,left:[['  \n\t啊 ',false],['魚',true]]}),false)
})
