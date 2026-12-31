// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {training,validation} from '../datasets/places.mjs'
import {tests} from '../datasets/places-test.mjs'
import {checkRows} from '../engine/examples.mjs'
import {predict} from '../engine/features.mjs'
import {rowsFor,trainPlaces} from '../scripts/places-train.mjs'
import {packs} from '../public/field-pack.mjs'
import {examine,fieldKey} from '../public/field-test.mjs'
import {examinePlaces,summarizeLocalPlaces} from '../public/places-check.mjs'
import {fingerprint} from '../public/market-core.mjs'
import {checkedModel,placesModel,withPlaces,selectPair} from '../public/play-models.mjs'

const read = name => JSON.parse(readFileSync(new URL('../public/'+name+'.json',import.meta.url),'utf8'))
const model=read('places')

test('four-language Places training reproduces both public copies and selection metadata',async()=>{
  const fitted=trainPlaces()
  assert.equal(fitted.epoch,1)
  assert.deepEqual(model,fitted.model)
  assert.equal(await fingerprint(model),placesModel.id)
  assert.equal(fitted.metrics.correct,placesModel.correct)
  assert.equal(fitted.metrics.total,placesModel.total)
  assert.deepEqual(read('market').find(entry=>entry.id===placesModel.id).model,model)
  for(const [text,target] of [['Di mana restoran terdekat?','SearchPlace'],
    ['Where is the nearest restaurant?','SearchPlace'],['Bagaimana cara ke stasiun dari sini?','GetDirections'],
    ['How do I get to the train station?','GetDirections'],['🛤️','oos']])
    assert.equal(predict(text,model).route,target)
})

test('no normalized overlap between training, validation, four-language test and both legacy Places sets',async()=>{
  const rows=[...training.map(([text,label])=>[text,label]),
    ...Object.values(validation).flatMap(rowsFor),...Object.values(tests).flatMap(rowsFor),...packs.places]
  for(const lang of ['id','en']){
    const report=await examinePlaces(lang,[model],predict)
    rows.push(...report.cases.map(({text,expected})=>[text,expected]))
  }
  assert.equal(checkRows(rows).length,1632+110+128+24+160)
})

test('count supported, held and incorrectly sent examples separately for each language',async()=>{
  function results({checkpoints:[c]}){
    return [c.correct,c.routed,c.wrong,c.held,c.directionsCorrect,c.ambiguousHeld,c.falseForwards]
  }
  assert.deepEqual(results(await examinePlaces('id',[model],predict)),[58,33,0,17,8,14,4])
  assert.deepEqual(results(await examinePlaces('en',[model],predict)),[55,29,0,21,6,13,2])
  const field=await examine('places',[model],predict)
  assert.equal(field.checkpoints[0].correct,17)
  const targets={id:[24,14,0,6,4,6,2],en:[24,14,0,6,2,4,0],es:[24,14,0,6,2,4,0],fr:[21,12,0,8,0,4,1]}
  for(const [lang,expected] of Object.entries(targets)){
    const report=await summarizeLocalPlaces(rowsFor(tests[lang]),[model],predict)
    assert.deepEqual([report.total,report.inScope,report.directions,report.ambiguous,report.outside],[32,20,4,6,6])
    assert.deepEqual(results(report),expected)
  }
})

test('Places stays available without a gallery task and preserves legacy comparisons',()=>{
  const [standalone]=withPlaces([],fieldKey)
  assert.equal(fieldKey(standalone),'places')
  assert.equal(checkedModel(model,placesModel,standalone.labels),model)
  const before={...standalone,models:[{id:'x'},{id:'y',champion:true}]}
  const [after]=withPlaces([before],fieldKey)
  assert.deepEqual(selectPair(after.models,[placesModel.id]),[placesModel.id,'y'])
  assert.deepEqual(selectPair(after.models,['x','y']),['x','y'])
  assert.deepEqual(before.models.map(m=>m.id),['x','y'])
  assert.deepEqual(withPlaces([after],fieldKey),[after])
})
