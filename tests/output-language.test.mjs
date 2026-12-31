// SPDX-License-Identifier: MIT
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {outputGuide,guessLanguage} from '../engine/output-language.mjs'

test('output guidance follows an explicit choice and abstains on uncertain requests',()=>{
  const samples={
    en:'Write a short letter to a lighthouse keeper. Thank her for the light.',
    id:'Buatkan surat untuk teman saya yang akan datang ke acara ini.',
    de:'Schreibe einen Brief für die Gäste aus der Stadt über das Haus.',
    pt:'Escreva uma história para os meus amigos sobre uma carta da escola.',
    fr:'Écris une lettre pour mon ami avec des détails sur cette maison.',
    es:'Escribe una carta para mi hermana en la ciudad con dos preguntas.',
    ja:'静かな湖で暮らしている動物の物語を書いてください。',
    zh:'写一个关于湖边小房子的简短故事。',
    ko:'호수 근처에 있는 작은 집에 관한 편지를 써 주세요.'
  }
  for(const [language,input] of Object.entries(samples)){
    assert.equal(guessLanguage(input),language)
    assert.equal(outputGuide('writing',input,'auto')?.language,language)
    assert.equal(outputGuide('writing',input,'pt').language,'pt')
    assert.equal(outputGuide('writing',input,'prompt'),null)
    assert.equal(outputGuide('writing',input),null)
    assert.equal(outputGuide('brief',input,'auto'),null)
  }
  for(const input of ['Write a story about the moon in French.','Translate this letter into Spanish.',
    'Write a reply for our guest in Swedish.', 'Buatkan surat dalam bahasa Jepang untuk teman saya.',
    'この文章を中国語に翻訳してください。','Hello?','A','42'])
    assert.equal(outputGuide('writing',input,'auto'),null)
  for(const lang of ['unknown','__proto__','constructor','EN',['en'],true,{}])
    assert.throws(()=>outputGuide('dialogue','hello',lang),/language/)
})

import {validateRules,inspectDraft} from '../engine/draft.mjs'
import {reviewRequest} from '../compose.mjs'

test('a finished letter warns about invented mail merge fields without rewriting the original',()=>{
  const audit=(text,brief='Invite a neighbor.')=>inspectDraft(text,validateRules(),false,brief,'letter')
  const text="Dear [Recipient’s Name],\nPlease visit [location]."
  const stats=audit(text)
  assert.equal(stats.failed,1)
  assert.equal(stats.checks[0].id,'unfilled')
  assert.match(reviewRequest('Invite a neighbor.',{stats,text},validateRules()),/Remove all placeholders/)
  for(const s of ['[Nama penerima]','[Nombre]','[Ihr Name]','[お名前]','[성명]','[姓名]'])assert.equal(audit(s).failed,1)
  for(const [s,p] of [['[Recipient name]','Make a template'],['Dear [NAME]','Keep [NAME]'],['[1]','Keep citation [1]'],['[a,b]','Send a list']])
    assert.equal(audit(s,p).failed,0)
})
