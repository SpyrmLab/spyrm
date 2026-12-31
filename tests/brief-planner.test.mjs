// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readdirSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {plan,suggestions,ground} from '../engine/brief-planner.mjs'
import {validateRules,inspectDraft} from '../engine/draft.mjs'

test('explicit source evidence is required and contradictory fields never enter the form',()=>{
  const a='Write under 90 words. Include "reefs" and "rays". End with a question mark (?). No commas.'
  const list=suggestions(a,[
    ['max','89','under 90 words'],['min','300','under 90 words'],['start','Reef','Write under 90 words'],
    ['must','reefs','Include "reefs"'],['must','rays','"rays"'],['avoid','rays','"rays"'],
    ['must','reefs','"reefs"'],['end','?','question mark (?)'],['noComma','yes','No commas.'],
    ['key','other','under 90 words'],['upper','yes','UPPERCASE'],['__proto__','hi','Write'],
    null,32
  ])
  assert.deepEqual(list.map(v=>v.kind),['max','must','must','end','noComma'])
  const rules=validateRules(Object.assign({},...list.map(v=>v.change)))
  assert.equal(inspectDraft('How many rays swim over reefs?',rules).failed,0)
  assert.equal(inspectDraft('Where, now?',rules).failed,3)
  assert.deepEqual(suggestions(a,{}),[])
  assert.deepEqual(suggestions(a,Array(90).fill(list[0])),[])
})
test('structured suggestions respect numeric field membership and cannot bypass limits',()=>{
  const p='Return one JSON object with year, title. Make year numeric.'
  const list=suggestions(p,[['numbers','year','Make year numeric.'],['keys','year,title','year, title'],
    ['json','yes','JSON object'],['keys','other','title'],['bullets','3','title']])
  assert.deepEqual(list.map(v=>v.kind),['json','keys','numbers'])
  const rules=validateRules(Object.assign({},...list.map(v=>v.change)))
  assert.equal(inspectDraft('{"year":2018,"title":"Up"}',rules).failed,0)
  const rep=suggestions('Tulis kata lampu dua kali dalam 2 paragraf.',[
    ['frequency','lampu|2','kata lampu dua kali'],['paragraphs','2','2 paragraf'],
    ['max','3.5','paragraf'],['frequency','lampu|1|3','lampu']])
  assert.deepEqual(rep.map(x=>x.change),[{term:'lampu',uses:2},{paragraphs:2}])
})
test('a brief is ephemeral and an interrupted planner releases the same worker',async t=>{
  const root=mkdtempSync(join(tmpdir(),'spyrm-brief-'))
  t.after(()=>rmSync(root,{force:true,recursive:true}))
  let running
  const gen={root,acquire(id,teacher){assert.ok(teacher&&!running);running=id;return new AbortController()},
    release(id){assert.equal(running,id);running=null}}
  const prompt='Give two bullet points.'
  const planFor=async (teach,signal=new AbortController().signal)=>plan({team:{},gen,teacher:true,teach},{prompt},signal)
  const response=await planFor(async (task,text,file,cap,ctrl,send,prefix,stats,grammar)=>{
    assert.equal(task,'brief')
    assert(text.includes(prompt)&&grammar.includes('evidence'))
    return '[["bulletCount","2",1]]'
  })
  assert.deepEqual(response.items.map(i=>i.change),[{bullets:2}])
  const abort=new AbortController()
  await assert.rejects(planFor(async()=>{abort.abort();return '[]'},abort.signal),{name:'AbortError'})
  await assert.rejects(planFor(async()=>'{'),/read checks/)
  assert(!running)
  assert.deepEqual(readdirSync(root),[])
})

test('grounding distinguishes strict bounds, translated counts, and numbers in source facts',()=>{
  const lines=['Use between 50 and 70 words.','Describe 5 parks.','Moins de 99 mots.','Pakai kata “sejuk” tepat dua kali.','不要提到“车站”。','Termina con «saludos».']
  const rows=ground(lines,[['atMostWords','69',1],['atLeastWords','50',1],['bulletCount','5',2],['includePhrase','车站',5],['includePhrase','saludos',6]])
  assert.deepEqual(rows.map(x=>x.slice(0,2)),[['frequency','sejuk|2'],['min','50'],['max','70'],['avoid','车站'],['end','saludos']])
  assert.equal(ground(lines,[['atLeastWords','99',3]])[1][1],'98')
  assert.deepEqual(ground(['A festival for 129 guests.'],[['atLeastWords','129',1]]),[])
  assert.deepEqual(ground(['A story about the sea.'],[['atLeastWords','55',12]]),[])
  assert.equal(ground(['「旅」を二回使ってください。'],[])[0][1],'旅|2')
  assert.deepEqual(ground(['Use “flowers” at least 2 times.'],[]),[])
})
