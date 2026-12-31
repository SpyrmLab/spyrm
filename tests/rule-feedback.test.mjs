// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {draftConflict} from '../public/rule-feedback.mjs'
import {validateRules} from '../engine/draft.mjs'
import {draftWords} from '../public/lang/draft.mjs'

const problems=[
  [{min:5,max:4},'wordBounds','max','min'],
  [{at:2},'placeBoth','place','at'],
  [{place:'rain',at:4,paragraphs:3},'placeBounds','at','paragraphs'],
  [{place:'rain'},'placeBoth','at','place'],
  [{uses:1,term:'  '},'termBoth','term','uses'],
  [{term:'Laut'},'termBoth','uses','term'],
  [{uses:5,term:'Laut',max:2},'termLimit','uses','max'],
  [{must:['alpha','beta','hi','A','green','end','another']},'listBounds','must'],
  [{avoid:['ban'.repeat(17)]},'listBounds','avoid'],
  [{must:['FOO  Bar','Ｆoo bar']},'repeatedItem','must'],
  [{heading:'markdown',paragraphs:1},'headingConflict','heading','paragraphs'],
  [{start:'Hi',quoted:true},'quoteConflict','start','quoted'],
  [{end:'Bye',quoted:true},'quoteConflict','end','quoted'],
  [{start:'Hello, Marie',noComma:true},'commaConflict','start','noComma'],
  [{end:'東京、京都',noComma:true},'commaConflict','end','noComma'],
  [{avoid:['mañana'],must:['para mañana']},'blockedText','avoid','must'],
  [{avoid:['ny'],term:'NYC',uses:2},'blockedText','avoid','term'],
  [{avoid:['ai'],json:true,keys:['detail']},'blockedText','avoid','keys'],
  [{json:true,keys:['year','year']},'repeatedItem','keys'],
  [{json:true,keys:['year'],from:['Date','Title']},'fieldOrder','from','keys'],
  [{json:true,keys:['year'],from:['Year：']},'fieldPunct','from'],
  [{json:true,keys:['Year'],numbers:['year']},'numberName','numbers','keys']
]

test('each refused check points to its controls with help in all nine languages',()=>{
  for(const [rules,key,...fields] of problems){
    const input=structuredClone(rules)
    assert.throws(()=>validateRules(rules),Error)
    assert.deepEqual(draftConflict(input),{key,fields})
    assert.deepEqual(input,rules)
    for(const k of [key,...fields.map(f=>f==='from'?'sourceFields':f)]){
      assert.equal(draftWords[k]?.split('|').filter(s=>s.trim()).length,9,k)
    }
  }
})
test('a valid request is never blocked by extra guesses about meaning or case',()=>{
  for(const rules of [
    {},{termMode:'max',term:'note',uses:8,max:5},{min:2,max:2},{quoted:true,start:'"once',end:'done"'},
    {heading:'markdown',highlights:2},{json:true,keys:['Year','year'],numbers:['year'],from:['Created','Published']},
    {term:'tax',uses:2,avoid:['taxes']},{place:'light',paragraphs:2,at:2}
  ]){
    validateRules(rules)
    assert.equal(draftConflict(rules),null)
  }
})
