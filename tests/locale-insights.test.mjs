// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {passCopy} from '../public/lang/pass.mjs'
import {researchWords} from '../public/lang/research.mjs'
import {lessonWords} from '../public/lang/lessons.mjs'
import {draftWords} from '../public/lang/draft.mjs'
import {languages,translate} from '../public/play-text.mjs'
import {localLabel} from '../public/play-labels.mjs'

const read=file=>readFileSync(new URL('../public/'+file,import.meta.url),'utf8')

test('Lab Pass and Language lab controls have text in each visitor language',()=>{
  for(const [page,words] of [['pass',passCopy],['research',{...draftWords,...lessonWords,...researchWords}]]){
    const controls=[...read(page+'.html').matchAll(/data-(?:text|label|hint)="([^"]+)"/g)]
    assert.ok(controls.length)
    for(const [,key] of controls){
      for(const [i,lang] of languages.entries()){
        const text=Object.hasOwn(words,key)?words[key].split('|')[i]:translate(lang,key)
        assert.ok(text?.trim(),page+' '+lang+' '+key)
        if(!words[key]&&lang!=='en')assert.notEqual(text,key,page+' '+lang+' '+key)
      }
    }
  }
})

test('Indonesian Lab Pass labels preserve every decision in the archived failed trial',()=>{
  const {report}=JSON.parse(read('pass-sample.json'))
  const localized=raw=>localLabel(raw,'id')
  const ids=new Set(report.field.cases.flatMap(({expected,routes})=>[expected,...routes]))
  assert.equal(new Set([...ids].map(localized)).size,ids.size)
  for(const id of ids)assert.notEqual(localized(id),id)
  for(const [i,model] of report.field.checkpoints.entries()){
    const matches=report.field.cases.filter(c=>localized(c.expected)===localized(c.routes[i]))
    assert.equal(matches.length,model.correct)
  }
  const [a,b]=report.test.checkpoints
  assert.ok(b.correct>a.correct&&b.routed<a.routed)
  assert.equal(report.pass,false)
  for(const model of [a,b]){
    assert.equal(model.routed+model.wrong+model.held,report.test.inScope)
    assert.equal(model.routed+report.test.outside-model.falseForwards,model.correct)
  }
})
