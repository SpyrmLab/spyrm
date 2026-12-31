// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {inspectDraft,validateRules} from '../engine/draft.mjs'
import {editSource,editShelf,editLimit} from '../public/edit-session.mjs'
import {inspectCopy} from '../public/edit-check.mjs'
import {draftWords} from '../public/lang/draft.mjs'
import {readFileSync} from 'node:fs'

function record(){
  return {task:'writing',style:'letter',mode:'agent:Echo',cycle:37,
    brief:{prompt:'Write a two-paragraph postcard ending with Warmly.',rules:{paragraphs:2,end:'Warmly.',max:20}},
    first:{text:'Hi Amy,\r\nWe arrived on Sunday.'},coach:{text:'Hi Amy,\n\nThe room is lovely.'}}
}
test('A personal edit has a fixed brief. Nothing writes through to the model or a live form.',()=>{
  const result=record(),shelf=editShelf(),source=editSource(result,'first')
  const version=shelf.open(source)
  assert.equal(version.text,'Hi Amy,\nWe arrived on Sunday.')
  assert.equal(shelf.list().length,0)
  result.brief.rules.max=1
  result.brief.prompt='New question'
  assert.equal(version.source.rules.max,20)
  assert.equal(shelf.open(editSource(result,'first')),version)
  const edited='Hi Amy,\n\nWe saw the harbor. Warmly.'
  shelf.write(version,edited)
  const different=shelf.open(editSource(result,'coach'))
  assert.equal(shelf.list().length,1)
  assert.equal(different.text,result.coach.text)
  assert.equal(version.source.prompt,record().brief.prompt)
  assert.equal(version.text,edited)
  assert.equal(result.first.text,record().first.text)
  assert(!Object.hasOwn(result.first,'edit'))
  shelf.write(version,version.source.original)
  assert.equal(shelf.list().length,0)
})
test('Empty versions are preserved. Replacing the draft does not invalidate the previous copy.',()=>{
  const r=record(),shelf=editShelf(),opener=()=>shelf.open(editSource(r,'first'))
  const a=opener()
  shelf.write(a,'')
  assert.equal(opener().text,'')
  r.first={text:'New answer'}
  const b=opener()
  assert.notEqual(b,a)
  shelf.write(b,'My note')
  assert.deepEqual(shelf.list(),[b,a])
  shelf.write(a,'Hi')
  assert.deepEqual(shelf.list(),[a,b])
  assert.throws(()=>shelf.write(a,'y'.repeat(editLimit+1)))
  assert.equal(a.text,'Hi')
  shelf.remove(b)
  assert.deepEqual(shelf.list(),[a])
  assert.equal(opener().text,'New answer')
  assert.throws(()=>shelf.write(b,'restored'))
})
test('No manual edit pretends to be a fresh source excerpt, structured output or a calculation.',()=>{
  for(const task of ['math','reading','unknown'])assert.equal(editSource({...record(),task},'first'),null)
  for(const task of ['lists','writing','dialogue','brief'])assert(editSource({...record(),task},'first'))
  for(const r of [null,{}, {...record(),first:{text:' '}}, {...record(),first:{text:'x'.repeat(editLimit+1)}},
    {...record(),brief:{rules:{json:true}}}])assert.equal(editSource(r,'first'),null)
  assert.equal(editSource(record(),'edit'),null)
})
test('Personal work uses exactly the original local format checker, including unsupported additions',()=>{
  const s=editSource(record(),'first')
  const value='Hi, Amy,\n\nWe will arrive at 16:35. Warmly.'
  const result=inspectCopy(s,value)
  assert.deepEqual(result,inspectDraft(value,validateRules(s.rules),false,s.prompt,s.style))
  assert(result.checks.some(c=>c.id==='unsourced'&&!c.ok))
  assert.equal(inspectCopy(s,'Hi Amy,\n\nWe arrived. Warmly.').failed,0)
  assert.throws(()=>inspectCopy(s,'x'.repeat(editLimit+1)))
  assert.throws(()=>inspectCopy({...s,rules:{json:true}},'{}'))
})
test('Every edit action has nine language variants and the same keyboard route.',()=>{
  const page=readFileSync(new URL('../public/compose.html',import.meta.url),'utf8')
  for(const key of ['editCopy','openCopy','myCopies','copyMemory','removeCopy','editPending','editNoChecks','editFailed','editOriginal','copyChanged','removeQuestion','keepCopy','formatOnly','reviewGreeting','editCharacters','editRange','countMethod']){
    assert.equal(new Set(draftWords[key]?.split('|').map(v=>Boolean(v.trim()))).has(false),false,key)
    assert.equal(draftWords[key]?.split('|').length,9,key)
  }
  assert.match(page,/id="edit-copy"[^>]*aria-controls="edit-dialog"/)
  assert.match(page,/<dialog id="edit-dialog"[^>]*aria-labelledby="edit-title"/)
  assert.match(page,/<label for="edit-text"/)
  assert.match(page,/<textarea id="edit-text"[^>]*spellcheck="false"/)
})

test('Spot when an explicit sender is used to greet the reader, including all nine interface languages',async()=>{
  const {recipientWarning}=await import('../public/edit-session.mjs')
  const examples=[
    ['Write an invitation from Mira to friends.','Dear Mira,','Hi everyone,','Mira'],
    ['Una carta de Lucía para sus colegas.','Hola, Lucía:','Queridos colegas,','Lucía'],
    ['Une lettre de Léa à ses collègues.','Chère Léa,','Bonjour à tous,','Léa'],
    ['Eine Einladung von Tom an seine Klasse.','Lieber Tom,','Guten Tag,','Tom'],
    ['Escreva uma carta de João para a turma.','Olá, João!','Olá, turma!','João'],
    ['ユキから友達への手紙を書いてください。','ユキさんへ','皆さんへ','ユキ'],
    ['지민이 보낸 편지.','지민 님께','친구들에게','지민'],
    ['请写一封由小雨写给同学的邀请函。','亲爱的小雨：','同学们好，','小雨'],
    ['Tulis undangan dari Sari untuk teman-temannya.','Halo Sari,','Halo semua,','Sari']
  ]
  for(const [prompt,wrong,correct,expected] of examples){
    const source={prompt,style:'letter',rules:{}}
    assert.equal(recipientWarning(source,wrong+'\n\n...'),expected)
    assert.equal(recipientWarning(source,correct+'\n\n'+wrong),null)
    assert.equal(recipientWarning({...source,style:'fiction'},wrong),null)
    assert.equal(recipientWarning({...source,rules:{json:true}},wrong),null)
  }
})
test('Distinguish sender, recipient and body text conservatively',async()=>{
  const {recipientWarning}=await import('../public/edit-session.mjs')
  const reader=(prompt,value,style='letter')=>recipientWarning({prompt,style,rules:{}},value)
  assert.equal(reader('From: Mira\nTo: Carol','Subject: Sunday outing\n\nDear Mira,'),'Mira')
  assert.equal(reader('Send a card from Mira to Owen.','**Hi Mira,**'),'Mira')
  for(const prompt of ['A letter to Mira from Alex.','Write about a letter from Mira.','From Mira to Mira.','For Mira.','Everyone has a name.']){
    assert.equal(reader(prompt,'Hi Mira,'),null,prompt)
  }
  assert.equal(reader('From Mira to Pol.','Hello Mirabel,'),null)
  assert.equal(reader('From Mira to Pol.','Hi Sol,\n\nMira'),null)
  assert.equal(reader('From Imelda to Dora.','Hi Dora!'),null)
  assert.equal(reader('From John Paul to Lena.','Dear John Paul,'),'John Paul')
})
