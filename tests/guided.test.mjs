// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readdirSync,readFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Composer} from '../compose.mjs'
import {Generation} from '../generative.mjs'
import {exactValue} from '../engine/calculation.mjs'
import {validateRules} from '../engine/draft.mjs'
import {calculateProposal,guidedCount,sectionPrompt} from '../engine/guided.mjs'
import {draftWords} from '../public/lang/draft.mjs'

function scope(t,teach){
  const dir=mkdtempSync(join(tmpdir(),'spyrm-guide-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const gen=new Generation({dir})
  const composer=new Composer({gen},{available:true,teach})
  const events=[],ctrl=new AbortController()
  const run=(values={})=>composer.draft({mode:'echo',guided:true,task:'writing',prompt:'Describe the shore.',...values},e=>events.push(e),ctrl.signal)
  return {gen,run,events,ctrl}
}

test('guided arithmetic evaluates a bounded numeric language exactly',()=>{
  assert.equal(exactValue('(13.6-12.99)*10'),'6.1')
  assert.equal(exactValue('(-13 + 5) / 3'),'-8/3')
  assert.equal(exactValue('1 / 3 * 3'),'1')
  for(const item of [undefined,'','1/0','1/(-5+5)','2**3','(2+3','3 * 12.','1 + process.exit()','1e3','1.1 + .2','(1)2','1 2','2+2=5','1+'.repeat(32)+'1','9'.repeat(121)])
    assert.equal(exactValue(item),null,item)
  assert.equal(calculateProposal('Sell 42 of 57.','57 - 42'),'57 - 42 = 15')
  assert.equal(calculateProposal('15% of 450','450 * 15 / 100'),'450 * 15 / 100 = 67.5')
  for(const item of ['57 - 1','57','57 / 0','57.0 - 42','57 + 42 = 99','?','57\n- 42'])
    assert.equal(calculateProposal('Sell 42 of 57.',item),null,item)
  for(const ambiguous of ['1,200','1.200','1 200','1e200'])assert.equal(calculateProposal(ambiguous,'1+200'),null)
})

test('formula mode exposes chosen operations while withholding invalid or clipped proposals',async t=>{
  const answers=['11*9+7','11+9','?','9/5']
  const {run,events,gen}=scope(t,async(kind,question,file,limit,ctrl,progress,prefix,usage,grammar)=>{
    assert.equal(kind,'formula')
    assert.equal(limit,96)
    assert.equal(question,'11 boxes of 9 and 7 loose')
    assert.ok(grammar.includes('root ::='))
    usage.clipped=answers.length===3
    return answers.shift()
  })
  for(let i=0;i<4;i++){
    await run({task:'math',prompt:'11 boxes of 9 and 7 loose'})
    const output=events.at(-1).first
    assert.equal(output.text,i?'∅':'11*9+7 = 106')
    assert.equal(output.guidance,i?'noFormula':'formula')
    assert.equal(output.stats.checks.length,i?0:1)
    if(!i)assert.equal(output.stats.checks[0].ok,true)
    assert.equal(gen.busy,false)
    assert.deepEqual(readdirSync(gen.root),[])
  }
})

test('section prompt carries recent text, outstanding requirements and bounded context',()=>{
  const r=validateRules({paragraphs:3,place:'bell',at:2,min:210,max:270,end:'Home.',must:['dune','sea']})
  const options={r,kind:'fiction',prompt:'Write about a walk.'}
  const first=sectionPrompt(options,[])
  assert.match(first.request,/paragraph 1 of 3.*80 words/)
  assert.match(first.request,/Do not use "bell" yet/)
  const next=sectionPrompt(options,['A dune stood guard.'])
  assert.match(next.request,/A dune stood guard\./)
  assert.match(next.request,/Introduce the phrase "bell"/)
  assert.match(next.request,/Still needed in this piece: \["sea"\]/)
  const last=sectionPrompt(options,['A dune stood guard.','🌊'.repeat(2450)+' Last line.'])
  assert.equal(last.trimmed,true)
  assert.match(last.request,/Last line\./)
  assert.doesNotMatch(last.request,/\uFFFD/)
  assert.match(last.request,/End exactly with "Home\."/)
  assert.ok(Buffer.byteLength(last.request)<4850)
  assert.equal(guidedCount(validateRules({min:800})),6)
  assert.equal(guidedCount(validateRules({})),4)
  assert.throws(()=>sectionPrompt({...options,prompt:'🏕'.repeat(1300)},[]))
})

test('paragraph calls share a lock and report final checks on complete text',async t=>{
  let calls=0
  const {run,events,gen}=scope(t,async(kind,q,file,limit,ctrl,progress,prefix,usage)=>{
    assert.equal(gen.busy,true)
    calls++
    assert.equal(limit,384)
    assert.match(q,/Tulis seluruh jawaban dalam bahasa Indonesia/)
    if(calls===2)assert.ok(q.includes('Air mengalir.'))
    const text=calls===1?'Air\nmengalir.':'Batu diam.'
    progress(text)
    usage.tokens=3
    return text
  })
  await run({outputLanguage:'id',limit:1024,rules:{paragraphs:2,end:'diam.'}})
  assert.deepEqual(events.map(e=>e.kind),['start','partial','partial','done'])
  assert.deepEqual(events.slice(1,3).map(e=>e.section),[1,2])
  const answer=events.at(-1).first
  assert.equal(answer.text,'Air mengalir.\n\nBatu diam.')
  assert.equal(answer.tokens,6)
  assert.equal(answer.stats.failed,0)
  assert.equal(gen.busy,false)
})

test('a quota stops the sequence, cancellation cleans private inputs, no mixed modes',async t=>{
  let calls=0
  const {run,events,gen,ctrl}=scope(t,async(kind,q,file,limit,c,progress,prefix,usage)=>{
    if(++calls===2)ctrl.abort()
    usage.clipped=true
    return 'Half'
  })
  for(const options of [{task:'reading'},{mode:'base'},{guided:1},{rules:{paragraphs:7}},{repair:true},
    {prefix:'A'},{rules:{bullets:3}},{rules:{json:true}},{task:'math',rules:{max:5}}])
    await assert.rejects(run(options))
  assert.equal(calls,0)
  await run()
  assert.equal(calls,1)
  assert.equal(events.at(-1).first.clipped,true)
  await assert.rejects(run())
  assert.equal(gen.busy,false)
  assert.deepEqual(readdirSync(gen.root),[])
})

test('guidance copy covers all supported locales',()=>{
  for(const key of ['sectionMode','sectionGuide','formulaMode','formulaGuide','guidedConflict','noFormula'])
    assert.equal(draftWords[key].split('|').filter(s=>s.trim()).length,9)
})

test('saved checks keep development, confirmation and missing-information results separate',()=>{
  const record=JSON.parse(readFileSync(new URL('../docs/guided.json',import.meta.url)))
  const {ordinary,guided,controls,confirmation,prototype}=record
  assert.equal(ordinary.questions,guided.questions)
  assert.equal(confirmation.single.questions,confirmation.guided.questions)
  assert.equal(new Set([ordinary.questions,confirmation.single.questions,controls.questions]).size,3)
  for(const arm of [ordinary,guided,confirmation.single,confirmation.guided,controls]){
    assert.equal(arm.model,ordinary.model)
    assert.match(arm.model,/^[0-9a-f]{64}$/u)
    for(const row of arm.writing){
      assert.equal(row.correct,!row.clipped&&!row.failed.length&&(!row.languageGuess||row.language===row.languageGuess))
      assert.match(row.sha,/^[0-9a-f]{64}$/u)
    }
  }
  assert.equal(ordinary.math.length,12)
  assert.equal(guided.math.length,12)
  for(const [i,row] of guided.math.entries()){
    assert.equal(row.expected,ordinary.math[i].expected)
    assert.equal(row.language,ordinary.math[i].language)
    assert.equal(row.correct,!row.clipped&&row.expected===row.value)
    assert.equal(ordinary.math[i].correct,!ordinary.math[i].clipped&&ordinary.math[i].value===row.expected)
    if(row.method==='formula')assert.equal(exactValue(row.lastLine.split('=')[0]),String(row.value))
  }
  for(const row of controls.math){
    assert.equal(row.expected,null)
    assert.equal(row.correct,!row.clipped&&row.method==='noFormula')
  }
  assert.equal(prototype.writing.length,6)
  assert.equal(confirmation.single.writing.length,4)
  assert.equal(confirmation.guided.writing.length,4)
  assert.equal(controls.math.length,4)
})
