// SPDX-License-Identifier: MIT
// One CPU-only Tool router comparison. Run on the queue's worker thread.
// No write access to the autonomous lab or its selected checkpoints.
import {checkWeights} from '../broadcast/projection.mjs'
import {load} from '../engine/data.mjs'
import {experiment,partition,recipes,selectCandidate,teachers,verifyCandidates} from '../engine/experiment.mjs'
import {predict} from '../engine/features.mjs'
import {checkValidation,fitCandidate} from '../engine/training.mjs'
import {examine} from '../public/field-test.mjs'

const epochs=8,orders=2
const actors=Object.keys(teachers)
const reference={mode:'Pieces',epochs,seed:42,rate:1.3,replay:.15}

// Only inference fields travel to the browser. Rebuild the object in a fixed
// order so the downloadable JSON and Field 01 use the same fingerprint.
function weights({format,mode,labels,vocab,scale,novelty,weights,cut}){
  return {format,mode,labels,vocab:{...vocab},scale,novelty,weights,cut}
}

function fromGallery(value,train){
  const dataset={id:'tools',labels:[...new Set(train.map(row=>row[1]))].sort()}
  if(!value||!Object.values(teachers).includes(value.mode)||!Array.isArray(value.labels)||
    !Array.isArray(value.weights)||!Array.isArray(value.scale)||!value.scale.length||value.scale.length>90000||
    !value.vocab||typeof value.vocab!=='object'||Array.isArray(value.vocab)||value.cut<0||value.cut>1)
    throw Error('Invalid Tool router checkpoint')
  checkWeights(value,dataset)
  const ids=Object.values(value.vocab)
  if(ids.length!==value.scale.length||new Set(ids).size!==ids.length||ids.some(i=>i<0||i>=ids.length))
    throw Error('Invalid checkpoint vocabulary')
  return structuredClone(weights(value))
}

// Only pass train and validation into the search. One repetition holds out
// every training row once. Each specialist tests the same nine recipes.
function search(train,val,seed,preference,emit){
  emit('Pip','split',0,1)
  const {folds,stats}=partition(train,epochs,seed)
  const splits=folds.slice(0,stats.k)
  emit('Pip','split',1,1)
  const configs=recipes(1)
  const fits=actors.map(actor=>{
    emit(actor,'search',0,splits.length*orders*configs.length)
    const fit=experiment(actor,{train,val,config:{seed,epochs},configs,folds:splits,orders,round:1,privateData:true},
      ({task,done,total})=>emit(actor,task,done,total))
    emit(actor,'fit',epochs,epochs)
    return fit
  })
  emit('Kip','validate',0,fits.length)
  const checks=verifyCandidates(val,fits.map(f=>f.model))
  emit('Kip','validate',fits.length,fits.length)
  // A requested specialist is fixed before seeing any test outcome.
  const pick=preference==='Auto'?selectCandidate(checks):actors.indexOf(preference)
  const challenger=weights(fits[pick].model)
  const candidates=fits.map(({stats},i)=>({
    actor:actors[i],mode:stats.mode,rate:stats.rate,replay:stats.replay,epoch:stats.epoch,
    cut:checks[i].metrics.cut,validationCorrect:checks[i].metrics.correct,
    validationScore:checks[i].metrics.score,cvAccuracy:stats.cv
  }))
  emit('Echo','lock',1,1)
  return {challenger,candidates,actor:actors[pick],folds:splits.length,fits:fits.reduce((n,f)=>n+f.stats.fits,0)}
}

export async function runTrial({baseline,seed,preference='Auto',onProgress=()=>{}}={}){
  if(!Number.isInteger(seed)||seed<1||seed>0xffffffff)throw Error('Use a positive 32-bit seed.')
  if(preference!=='Auto'&&!actors.includes(preference))throw Error('Invalid specialist preference.')
  const {train,val,test}=load('tools')
  const supplied=baseline!==undefined
  if(supplied)baseline=fromGallery(baseline,train)
  const emit=(actor,stage,step,total)=>onProgress({actor,stage,step,total})
  emit('Echo','plan',0,1)
  if(!supplied){
    const fit=fitCandidate(train,val,reference.mode,reference,
      ({epoch})=>emit('Zip','fit',epoch,epochs))
    baseline=weights(fit.model)
  }
  emit('Echo','plan',1,1)
  const {challenger,...study}=search(train,val,seed,preference,emit)
  const pair=[baseline,challenger]
  emit('Kip','test',0,2)
  const results=pair.map((model,i)=>{
    const {metrics}=checkValidation(test,model)
    emit('Kip','test',i+1,2)
    return metrics
  })
  emit('Kip','field',0,1)
  const field=await examine('tools',pair,predict)
  emit('Kip','field',1,1)
  const checkpoints=results.map((m,i)=>({
    sha256:field.checkpoints[i].sha256,mode:m.mode,cut:m.cut,correct:m.correct,
    routed:m.knownCorrect,wrong:m.wrong,held:m.known-m.knownCorrect-m.wrong,falseForwards:m.unknownSent
  }))
  const [a,b]=checkpoints
  const pass=b.falseForwards<a.falseForwards&&b.routed>=a.routed&&b.wrong<=a.wrong&&b.correct>=a.correct
  return {baseline,challenger,report:{
    seed,preference,pass,epochs,orders,trainCount:train.length,validationCount:val.length,...study,
    baselineSource:supplied?'provided':'builtin',baselineRecipe:supplied?null:{...reference},
    test:{total:test.length,inScope:results[0].known,outside:results[0].unknown,checkpoints},field
  }}
}
