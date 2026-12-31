// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {predict} from '../engine/features.mjs'
import {load} from '../engine/data.mjs'
import {train} from '../engine/training.mjs'
import {checkedModel,selectPair,compare,modelUrl} from '../public/play-models.mjs'
import {translate,languages} from '../public/play-text.mjs'

test('playground selects distinct checkpoints in one task, including after a catalog update',()=>{
  const models=[{id:'m1'},{id:'m2',champion:true},{id:'m3'}]
  assert.deepEqual(selectPair(models),['m2','m1'])
  assert.deepEqual(selectPair(models,['old','m3'],1),['m2','m3'])
  assert.deepEqual(selectPair(models,['m3','m3']),['m3','m2'])
  assert.deepEqual(selectPair(models.slice(0,1)),['m1'])
  assert.deepEqual(selectPair([]),[])
})

test('playground predictions match the engine and do not invent scores for unseen features',()=>{
  const data=load('tools')
  const models=['Words','Mixed'].map(mode=>train(data,{mode,epochs:2}).model)
  const text=data.test[1][0]
  const {results,list}=compare(text,models,predict)
  assert.deepEqual(results,models.map(model=>predict(text,model)))
  assert.equal(list.length,models[0].labels.length)
  const model=models[0]
  assert.equal(checkedModel(model,model,model.labels),model)
  assert.throws(()=>checkedModel(model,model,['other']))
  assert.throws(()=>checkedModel(model,{...model,cut:-1},model.labels))
  const unknown=compare('⛵',[model],predict)
  assert.equal(unknown.results[0].route,'oos')
  assert.ok(unknown.list.every(r=>r.scores[0]===null))
})

test('playground model requests only contain the chosen identifier and optional export format',()=>{
  assert.equal(modelUrl('x'),'/api/playground/model?id=x')
  assert.equal(modelUrl('x&download=app','weights'),'/api/playground/model?id=x%26download%3Dapp&download=weights')
  const code=readFileSync(new URL('../public/playground.mjs',import.meta.url),'utf8')
  assert.doesNotMatch(code,/\/api\/(?!playground)|XMLHttpRequest|sendBeacon|\.innerHTML\s*=/)
  for(const lang of languages){
    const shell=readFileSync(new URL('../public/playground.html',import.meta.url),'utf8')
    for(const [,key] of shell.matchAll(/data-text="([^"]+)"/g))assert.notEqual(translate(lang,key),key)
  }
})

test('standalone exports resolve only model files within the static data directory',()=>{
  const id='0a'.repeat(32)
  assert.equal(modelUrl(id,undefined,true),'/data/'+id+'.json')
  assert.equal(modelUrl(id,'app',true),'/data/'+id+'.html')
  assert.equal(modelUrl(id,'weights',true),'/data/'+id+'.json')
  assert.throws(()=>modelUrl('../admin','app',true))
})

test('Playground and the live view translate the authored catalog and preserve actual labels',async()=>{
  const {liveText}=await import('../public/lang/live.mjs')
  const discovery=readFileSync(new URL('../discovery.mjs',import.meta.url),'utf8')
  const tasks=Array.from(discovery.matchAll(/^\s+\['\w+','([^']+)','([^']+\.)',/gm),m=>m.slice(1))
  assert.equal(tasks.length,10)
  const approved=tasks.flat().concat(['Tool router','Support inbox','Travel desk','Words','Pieces','Mixed'])
  for(const lang of languages){
    for(const key of approved){
      const label=translate(lang,key)
      assert.ok(label&&!label.includes('|'))
      if(tasks.some(pair=>pair.includes(key)))assert.equal(label,liveText(lang,key))
    }
    assert.equal(translate(lang,'delivery'),'delivery')
    assert.equal(translate(lang,'pending_card_payment'),'pending_card_payment')
  }
  assert.equal(translate('id','Places & directions'),'Tempat dan rute')
  assert.equal(translate('id','Support inbox'),'Kotak bantuan')
})

test('Indonesian guidance explains review without altering the raw route or example',async()=>{
  const {localLabel,sampleTexts}=await import('../public/play-labels.mjs')
  const {guideText}=await import('../public/play-guide.mjs')
  const shell=readFileSync(new URL('../public/playground.html',import.meta.url),'utf8')
  for(const [,key] of shell.matchAll(/data-guide="([^"]+)"/g)){
    for(const lang of ['id','en'])assert.ok(guideText(key,lang)?.trim(),key)
  }
  assert.match(guideText('hold','id'),/manual/)
  assert.match(guideText('score','id'),/80 dari 100/)
  const group={source:{key:'places'},sample:'Original'}
  assert.equal(sampleTexts(group,'id')[0],'Di mana restoran terdekat?')
  assert.equal(sampleTexts(group,'en')[0],'Where is the nearest restaurant?')
  assert.equal(group.sample,'Original')
  assert.equal(localLabel('oos','id'),translate('id','review'))
  assert.equal(localLabel('SearchPlace','id'),'Cari tempat')
  assert.equal(localLabel('GetDirections','id'),'Petunjuk jalan')
  assert.equal(localLabel('SearchPlace','en'),'SearchPlace')
  assert.equal(localLabel('constructor','id'),'constructor')
  for(const name of ['Card requests','Top up requests','Time off requests','Transfer requests','List requests'])
    assert.notEqual(translate('id',name),name)
})
