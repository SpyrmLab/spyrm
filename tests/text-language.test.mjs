// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {paragraphLanguage,switches} from '../public/text-language.mjs'
import {assets} from '../broadcast/assets.mjs'

const en='On the last morning of the trip we watched the boats drift through the harbor while we waited for the ferry.'
const id='Kakakku mengirim surat dari sekolahnya di Surabaya. Dia bercerita tentang teman baru dan kegiatan mereka setelah pulang sekolah.'
const ja='雨が止むと、女の子は静かに家を出て、駅まで歩きながら、まだ眠っている小さな町を眺めました。'
const ko='주말이 되면 우리는 바다에 가서 모래성을 만들고 따뜻한 햇살 아래에서 온 가족이 책을 읽었어요.'
const zh='昨天晚上，孩子们终于等到了从海边回来的爷爷，每个人都想知道他在远方经历了什么故事。'

test('the editor identifies prose and abstains on short, mixed or unfamiliar text',()=>{
  for(const [code,t] of Object.entries({en,id,ja,ko,zh}))assert.equal(paragraphLanguage(t),code)
  for(const t of ['', 'a few words', '123 '.repeat(500), 'abc '.repeat(30),
    'Коллекция хранится в старой библиотеке на верхнем этаже здания.',ko+id])assert.equal(paragraphLanguage(t),null)
})
test('switches mark real textarea offsets and do not infer a requested language',()=>{
  const t='  🌊 '+id+' \n\n'+en+'\n\n'+en+'\n\n'+ko+'  '
  const items=switches(t)
  assert.deepEqual(items.map(({from,to,number,start,end})=>[from,to,number,t.slice(start,end)]),
    [['id','en',2,en],['en','ko',4,ko]])
  assert.deepEqual(switches(en+'\n\n…\n\n'+en),[])
  assert.deepEqual(switches(ja+'\n\n'+ja),[])
})
test('skip code blocks and block quotes, handle line breaks and keep paragraph numbers',()=>{
  assert.deepEqual(switches(en+'\n\n> '+id+'\n\n~~~text\n'+zh+'\n\n'+ja+'\n~~~\n\n'+en),[])
  const text=en+'\r\n \r\n  '+id
  const [hint]=switches(text)
  assert.equal(text.slice(hint.start,hint.end),id)
  assert.equal(hint.number,2)
  assert.equal(switches(en+'\n'+en+'\n\n'+ja).length,1)
  assert.deepEqual(switches(en+'\n\n'+'\x60'.repeat(3)+'\n\n'+ja),[])
})
test('only the private copy worker loads the compact model',()=>{
  const read=name=>readFileSync(new URL('../public/'+name,import.meta.url),'utf8')
  assert.match(read('edit-check.mjs'),/text-language.mjs/)
  assert.doesNotMatch(read('edit-view.mjs')+read('compose.mjs'),/text-language.mjs|language-profile.mjs/)
  assert.ok(Buffer.byteLength(read('language-profile.mjs'))<=24576)
  for(const file of ['text-language.mjs','language-profile.mjs','edit-check.mjs']){
    assert.ok(!assets.includes(file))
    assert.doesNotMatch(read(file),/\b(?:fetch|localStorage|sessionStorage|XMLHttpRequest|sendBeacon)\b/)
  }
})
