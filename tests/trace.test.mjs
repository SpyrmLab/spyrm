// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {core} from '../engine/features.mjs'
import {load,train} from '../engine/index.mjs'
import {trace} from '../engine/trace.mjs'

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-12,a+' ≠ '+b)

test('trace reconstructs actual signed input contributions, logits and all-class softmax',()=>{
  const data=load('travel')
  for(const mode of ['Words','Pieces','Mixed']){
    const {model}=train(data,{mode,epochs:2})
    const text=data.train[0][0]+' '+data.train[1][0]+' unseen987654'
    const result=trace(text,model)
    const scores=core.predict(text,model)
    const vector=core.vector(text,model)
    const k=model.labels.length
    assert.equal(result.classes,k)
    assert.equal(result.count,vector.length)
    assert.ok(result.features.length===5&&result.count>5)
    assert.equal(result.outputs.length,4)
    assert.equal(result.outputs[0].name,scores.best)
    assert.equal(result.held,scores.route==='oos')
    const ids=new Set(result.features.map(f=>f.index))
    const top=result.outputs[0].index
    const impact=([i,x])=>Math.abs(x*model.weights[i*k+top])
    assert.deepEqual([...ids],vector.slice().sort((a,b)=>impact(b)-impact(a)).slice(0,5).map(([i])=>i))
    for(const output of result.outputs){
      assert.equal(output.name,model.labels[output.index])
      assert.equal(output.probability,scores.scores[output.name])
      let partial=0
      for(const [i,f] of result.features.entries()){
        assert.equal(f.index,model.vocab[f.name])
        assert.equal(new Map(vector).get(f.index),f.value)
        assert.equal(output.weights[i],model.weights[f.index*k+output.index])
        partial+=f.value*output.weights[i]
      }
      const omitted=vector.filter(([i])=>!ids.has(i))
      close(output.residual,omitted.reduce((acc,[i,x])=>acc+x*model.weights[i*k+output.index],0))
      close(output.logit,partial+output.residual)
      close(Math.exp(output.logit-result.logNormalizer),output.probability)
    }
  }
})

test('private traces retain the numbers but omit all label names and feature strings',()=>{
  const {model}=train(load('tools'),{mode:'Mixed',epochs:2})
  const text=load('tools').train[0][0]
  const pub=trace(text,model)
  const hidden=trace(text,model,true)
  assert.ok(hidden.private)
  const omitName=({name,...rest})=>rest
  assert.deepEqual(hidden.features,pub.features.map(omitName))
  assert.deepEqual(hidden.outputs,pub.outputs.map(omitName))
  const json=JSON.stringify(hidden,(key,value)=>{
    if(typeof value==='string')assert.equal(key,'mode')
    return value
  })
  assert.ok(json.length<4096)
})

test('a message with no known features has no edges and cannot route',()=>{
  const {model}=train(load('inbox'),{mode:'Words',epochs:1})
  const snap=trace('qQQ456qxyz987',model)
  assert.equal(snap.count,0)
  assert.equal(snap.held,true)
  assert.deepEqual(snap.features,[])
  for(const output of snap.outputs){
    assert.deepEqual(output.weights,[])
    assert.equal(output.logit,0)
    assert.equal(output.residual,0)
    close(output.probability,1/model.labels.length)
  }
  assert.throws(()=>trace('anything',{mode:'LoRA'}),/CPU/)
})
