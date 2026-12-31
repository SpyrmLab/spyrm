// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {inspectDraft,validateRules} from '../engine/draft.mjs'
import {checkNotation,displayEquation} from '../public/notation.mjs'

const plain=text=>({text,stats:inspectDraft(text,validateRules(),true)})
const review=text=>checkNotation(plain(text))
const T=String.raw

test('show the original math, evaluate LaTeX fractions and keep exact selection offsets',()=>{
  const text=T`🐟 The last box contains \( 3 \times 7 = 21 \) pieces.
\[ \frac{180}{5} = 35 \]
\text{Left over} = 12 - 3 = 9
\( \frac{1}{3} = 0.33 \)
5 + 4 = 9
x = 11`.replaceAll('\n','\r\n')
  const before=plain(text),snapshot=structuredClone(before)
  const r=checkNotation(before)
  assert.deepEqual(before,snapshot)
  assert.equal(r.text,text)
  const {checks,estimates,unchecked,failed}=r.stats
  assert.deepEqual(checks.map(c=>[c.row,c.ok]),[[1,true],[2,false],[3,true],[5,true]])
  assert.equal(checks[1].mismatch,'36 ≠ 35')
  assert.equal(failed,1)
  assert.equal(estimates.length,1)
  assert.equal(unchecked,1)
  assert.equal(estimates[0].row,4)
  assert.deepEqual(checks.map(c=>text.slice(c.start,c.end)),['3 \\times 7 = 21','\\frac{180}{5} = 35','12 - 3 = 9','5 + 4 = 9'])
  assert.equal(checkNotation(r),r)
})

test('match complete numeric steps, including grouped and negative numbers',()=>{
  const text=[
    '\\[\\text{Cost per box} = 6 \\cdot 4 = 24\\]',
    '   4 \\div 2 = 2',
    '\\[ -12 + 3 = -9 \\]',
    '\\left(18 - 2\\right) \\times 4 = 64',
    '\\frac{12 + 8}{2} = 10',
    '\\[ 1,024 - 1 = 1,023 \\]',
    '\\( \\frac{1}{2} + \\frac{3}{2} = 2 \\)',
    'The board shows \\(2 \\times 9 = 18\\).'
  ].join('\n')
  const {checks,unchecked}=review(text).stats
  assert.equal(unchecked,0)
  assert.equal(checks.length,8)
  assert(checks.every(v=>v.ok))
})

test('do not peel units, operators, variables, unsupported expressions or malformed wrappers',()=>{
  const lines=[
    'x + 2 \\times 3 = 6','\\[ 20 \\times 2 = 40% \\]',
    '\\( 2 + 2 = 4 \\) * 5','x + \\( 2 + 2 = 4 \\)','2 + \\( 2 * 3 = 6 \\)',
    '\\( 2 + 2 = 4 \\) squared.','3 \\times 4 = 12 kg / h',
    '4kg \\times 2 = 8 lb','5 \\text{km} + 4 \\text{m} = 9 \\text{m}',
    '\\frac{12}{0}=3','\\( 2^2 \\times 3 = 12 \\)','\\frac{a}{4}=2',
    '\\text{2 + x} = 3 \\times 2 = 6','\\[ 2 + 3 = 5 \\)','= 4 \\times 2 = 8',
    '\\text{Price} = \\$10 \\times 5 = €50','\\( \\sqrt{9} = 3 \\)',
    '2 \\times 3 = 6 \\approx 7','\\( 2 \\times 3 = 6 \\) = 9',
    '5 + \\frac{1}{2} = 5 \\frac{1}{2}','2.3e5 \\times 9 = 7',
    '\\[2 \\times 3 = 6 \\] plus four','\\( 2 \\times 3 = 6',
    '\\( 2 = 2 \\)','\\( 4 \\times 2 = 8 \\) and \\( x=7 \\)',
    '\\( 3 \\times 4 = 12 \\)\\u202E'.replace('\\u202E','\u202E'),
    '\\( 6 \\times 2 = 12 \\) per second','\\[ \\frac{12}{3} = 4 \\] × 2'
  ]
  for(const line of lines){
    const {checks,unchecked,estimates}=review(line).stats
    assert.deepEqual(checks,[],line)
    assert.deepEqual(estimates,[],line)
    assert.equal(unchecked,1,line)
  }
})

test('respect the total limit, existing constraints and drafts with nothing left to check',()=>{
  const text='\\[4 \\times 5 = 20\\]\n'.repeat(100)
  const d={text,stats:inspectDraft(text,validateRules({must:['zebra']}),true)}
  const r=checkNotation(d)
  assert.equal(r.stats.failed,1)
  assert.equal(r.stats.checks.length,33)
  assert.equal(r.stats.checks[0].id,'must')
  assert.equal(r.stats.unchecked,68)
  const x=plain('2 + 2 = 4')
  assert.equal(checkNotation(x),x)
  assert.equal(checkNotation(null),null)
  const huge=plain('4 \\times 3 = 12'+' '.repeat(33000))
  assert.equal(checkNotation(huge),huge)
})

test('recognize a trailing noun while declining the meaning of units and scale factors',()=>{
  const lines=[
    '\\[ \\text{Total eggs} = 48 + 2 = 50 \\text{ eggs} \\]',
    '12 + 6 = 18 \\text{ flamingos}',
    '\\text{Total cost of 5 tickets} = 20 \\times 5 = 90 \\text{ dollars}',
    '\\( 1.25 \\times 2 = 2.50 \\, \\mathrm{kg}\\)',
    '\\[ 7 \\text{ beads} + 3 \\text{ beads} = 10 \\text{ beads} \\]'
  ]
  const text=lines.join('\n')
  const r=review(text).stats
  assert.deepEqual(r.checks.map(c=>c.ok),[true,true,false,true,true])
  assert.equal(r.unchecked,0)
  assert.equal(text.slice(r.checks[0].start,r.checks[0].end),'48 + 2 = 50')
  assert.equal(text.slice(r.checks[4].start,r.checks[4].end),'7 \\text{ beads} + 3 \\text{ beads} = 10 \\text{ beads}')
  const skip=[
    '2 \\times 3 = 6 \\text{ hundred}','\\frac{30}{100} = 0.3 \\text{ percent}',
    '\\frac{4}{5} = 0.8 \\text{ times a number}','2 \\times 5 = 10 \\text{ per cent}',
    '2 \\times 5 = 10 \\text{ per person}', '3 \\text{ m} + 9 \\text{ cm} = 12 \\text{ cm}',
    '2 \\text{ m} \\times 3 \\text{ m} = 6 \\text{ m}',
    '8 \\text{ days} + 2 \\text{ days} = 10 \\text{ hours}',
    '5.3 \\times 1$2 = 63.6','\\$20 \\times 5 = 100 \\text{ euros}',
    '\\(2 \\times 3 = 6\\) thousand', '\\(5 \\times 100 = 500\\) percent',
    '\\frac{35}{10} = 3.5 \\text{ minus one}','\\[ 5., \\times 9 = 45 \\]',
    '4 \\times 3 = 12 \\text{ kg/m}'
  ]
  for(const line of skip)assert.equal(review(line).stats.unchecked,1,line)
})

test('labels preserve fraction boundaries and the sign of every operation',()=>{
  assert.equal(displayEquation('((14.40)/(1)) = 14.4'),'14.40 ÷ 1 = 14.4')
  assert.equal(displayEquation('5/((1)/(2)) = 10'),'5 ÷ (1 ÷ 2) = 10')
  assert.equal(displayEquation('((1)/(2))*5 = 2.5'),'(1 ÷ 2) × 5 = 2.5')
  assert.equal(displayEquation('((12 + 8)/(2)) = 10'),'((12 + 8) ÷ (2)) = 10')
  assert.equal(displayEquation('-6*-3 = 18'),'-6 × -3 = 18')
})
