// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {core,predict} from '../engine/features.mjs'
import {research} from '../engine/research.mjs'
import {better,checkValidation,fitCandidate} from '../engine/training.mjs'

const train=['refund','delivery','payment'].flatMap(label=>
  Array.from({length:8},(_,i)=>['order '+label+' request '+i,label]))
const val=[['order refund now','refund'],['a delivery question','delivery'],
  ['request my payment','payment'],['order request','oos'],['completely unfamiliar','oos']]

test('a one-epoch research checkpoint is the exact mean of independent fits',()=>{
  const seed=0xffffffff,mode='Mixed',epochs=1
  const {model}=research({train,val,mode,seed,epochs,strategy:'average'})
  const mean=new Array(model.weights.length).fill(0)
  assert.equal(model.recipe.orders,5)
  for(let i=0;i<5;i++){
    const orderSeed=(seed+Math.imul(i,0x9e3779b1))>>>0
    const fit=fitCandidate(train,val,mode,{seed:orderSeed,epochs},()=>{})
    fit.model.weights.forEach((w,j)=>{mean[j]+=w})
  }
  assert.deepEqual(model.weights,mean.map(w=>w/5))
})

test('all research strategies replay identically from JSON and report measured progress',()=>{
  for(const [mode,strategy] of [['Words','average'],['Pieces','focus'],['Mixed','replay']]){
    const args={train,val,mode,seed:83,epochs:5,strategy}
    const events=[]
    const result=research({...args,onProgress:(point,m)=>events.push({point,m}),
      get test(){throw Error('No evaluation input may be read')}})
    assert.deepEqual(result,research(args))
    const {model,metrics,correct,steps}=result
    const saved=JSON.parse(JSON.stringify(model))
    assert.deepEqual(checkValidation(val,saved),{metrics,correct})
    assert.deepEqual(val.map(([text,label])=>predict(text,saved).route===label),correct)
    assert.equal(steps.length,args.epochs)
    for(const [i,step] of steps.entries()){
      assert.equal(step.epoch,i+1)
      assert.equal(step.mode,mode)
      assert.ok(Number.isFinite(step.loss)&&Number.isFinite(step.coverage))
      assert.ok(!better(step,metrics))
    }
    assert.equal(events.length,model.recipe.orders+1)
    let done=0
    for(const {point,m} of events){
      assert.ok(point.done>done&&point.done<=point.total)
      assert.equal(point.accuracy,checkValidation(val,m).metrics.accuracy)
      done=point.done
    }
    assert.equal(done,events.at(-1).point.total)
    assert.equal(events.at(-1).point.phase,'calibrate')
    assert.deepEqual(events.at(-1).m,model)
  }
})

test('focus uses only training labels for scaling and fitting',()=>{
  const args={train,val,mode:'Words',epochs:1,strategy:'focus'}
  const {model}=research(args)
  const alt=research({...args,val:val.map(([text,label])=>[text+' unseen',label])})
  assert.deepEqual(alt.model.scale,model.scale)
  assert.deepEqual(alt.model.weights,model.weights)
  assert.ok(!Object.hasOwn(model.vocab,'w.unseen'))
  const base=research({...args,strategy:'average'}).model
  const multiplier=word=>model.scale[model.vocab[word]]/base.scale[base.vocab[word]]
  assert.ok(multiplier('w.refund')>multiplier('w.order'))
  const [known]=core.vector('refund',model),[novel]=core.vector('refund unseen',model)
  assert.ok(known[1]>novel[1])
})

test('unsupported requests are rejected before fitting',()=>{
  const args={train,val,mode:'Words'}
  assert.throws(()=>research({...args,strategy:'constructor'}),/strategy/)
  assert.throws(()=>research({...args,mode:'Auto'}),/classifier/)
  assert.throws(()=>research({...args,epochs:0}),/epochs/)
  assert.throws(()=>research({...args,seed:-1}),/seed/)
})

test('refinement resumes a compatible checkpoint without mutating it or reading the test split',()=>{
  const args={train,val,mode:'Mixed',seed:24,epochs:2}
  const parent=research({...args,strategy:'focus'}).model
  const saved=structuredClone(parent)
  const run=p=>research({...args,strategy:'refine',parent:p,get test(){throw Error('Test leakage')}})
  const {model}=run(parent)
  assert.deepEqual(model,run(parent).model)
  assert.deepEqual(structuredClone(parent),saved)
  assert.deepEqual(model.scale,saved.scale)
  assert.notDeepEqual(model.weights,saved.weights)
  assert.notDeepEqual(model.weights,run({...parent,weights:parent.weights.map(()=>0)}).model.weights)
  assert.throws(()=>run({...parent,memory:[{}]}),/parent/)
  assert.throws(()=>run({...parent,mode:'Words'}),/parent/)
  assert.throws(()=>run({...parent,weights:[]}),/warm start/)
  assert.throws(()=>run({...parent,vocab:{}}),/parent/)
})

test('contrast learns a reproducible lift from training counts without exposing validation rows',()=>{
  for(const mode of ['Words','Pieces','Mixed']){
    const args={train,val,mode,strategy:'contrast',seed:57,epochs:1}
    const a=research({...args,get test(){throw Error('Unexpected evaluation input')}})
    const b=research({...args,val:val.map(([s,label])=>[s+' additionalunseen',label])})
    assert.deepEqual(a.model.weights,b.model.weights)
    assert.deepEqual(a.model.scale,b.model.scale)
    assert.equal(a.model.recipe.warm,false)
    assert.ok(!Object.hasOwn(b.model.vocab,'w.additionalunseen'))
    assert.ok(a.model.weights.every(Number.isFinite))
    assert.deepEqual(checkValidation(val,JSON.parse(JSON.stringify(a.model))),{metrics:a.metrics,correct:a.correct})
  }
})

test('contrast protects the anchored decisions when feasible and reports real progress',()=>{
  const args={train,val,mode:'Mixed',epochs:8}
  const parent=research({...args,strategy:'focus'}).model
  const original=JSON.stringify(parent)
  const events=[]
  const fit=research({...args,strategy:'contrast',parent,onProgress:(progress,m)=>events.push([progress,m])})
  assert.equal(JSON.stringify(parent),original)
  assert.equal(fit.model.recipe.warm,true)
  assert.notDeepEqual(fit.model.weights,parent.weights)
  assert.ok(fit.steps.some(step=>step.preserved))
  const baseline=checkValidation(val,parent)
  assert.ok(baseline.correct.every((ok,i)=>!ok||fit.correct[i]))
  assert.equal(events.length,args.epochs+1)
  for(const [i,[event,m]] of events.entries()){
    assert.equal(event.done,i+1)
    assert.equal(event.total,events.length)
    assert.equal(event.accuracy,checkValidation(val,m).metrics.accuracy)
    if(i<args.epochs)assert.equal(fit.steps[i].accuracy,event.accuracy)
  }
  assert.equal(events.at(-1)[1],fit.model)
  assert.throws(()=>research({...args,strategy:'contrast',parent:{...parent,memory:[{}]}}),/parent/)
  assert.throws(()=>research({...args,strategy:'contrast',parent:{...parent,weights:[NaN]}}),/warm start/)
})

test('class-neutral training features and imbalanced classes stay finite during contrast fitting',()=>{
  const train=['a','b'].flatMap(label=>Array.from({length:label==='a'?5:10},()=>['identical',label]))
  const val=[['identical','a'],['same','b'],['outside','oos']]
  const result=research({train,val,mode:'Words',strategy:'contrast',epochs:3})
  assert.ok(result.model.weights.every(Number.isFinite))
  assert.equal(predict('outside',result.model).route,'oos')
})
