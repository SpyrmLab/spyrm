// SPDX-License-Identifier: MIT
import {writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {training,validation} from '../datasets/places.mjs'
import {core} from '../engine/features.mjs'
import {shuffle,checkRows} from '../engine/examples.mjs'
import {calibrate,better,checkValidation} from '../engine/training.mjs'
import {portableModel,fingerprint} from '../public/market-core.mjs'

export const rowsFor = groups => Object.entries(groups).flatMap(([label,texts]) =>
  texts.map(text => [text, label]))
const valid = Object.values(validation).flatMap(rowsFor)
const train = training.map(([text,label]) => [text,label])

// Fit one portable classifier. Uniform targets on review examples discourage
// overconfident predictions without turning "oos" into a sixth route.
export function trainPlaces() {
  const word=3, char=0.6, bigram=1.8, novel=0.4, reviews=3
  checkRows([...train, ...valid])
  const labels = [...new Set(train.map(row=>row[1]).filter(x=>x!=='oos'))].sort()
  const counts = new Map()
  for(const [text] of train) for(const feature of core.features(text,'Mixed'))
    counts.set(feature,(counts.get(feature)||0)+1)
  const vocab = Object.create(null), scale = []
  for(const [feature,n] of counts){
    if(n<2)continue
    vocab[feature] = scale.length
    scale.push(feature.startsWith('w.') ? word : feature.startsWith('b.') ? bigram : char)
  }
  const k=labels.length
  const model={format:'spyrm-router-v1',mode:'Mixed',labels,vocab,scale,novelty:novel,
    weights:new Array(scale.length*k).fill(0),cut:1}
  const encode=([text,label])=>({label,target:labels.indexOf(label),v:core.vector(text,model)})
  // Rehearse positive examples with one in five features masked, so
  // unseen words and proper names need not suppress familiar cues.
  const samples=train.flatMap((row,i)=>{
    const example=encode(row)
    if(example.target<0)return Array(reviews).fill(example)
    return [example,{...example,v:example.v.filter((_,j)=>(i+j)%5!==0)}]
  })
  const calibration=valid.map(encode)
  let best,saved
  for(let epoch=1;epoch<=20;epoch++){
    const rate=1.5/Math.sqrt(epoch)
    for(const {target,v} of shuffle(samples,42+epoch)){
      const scores=core.scores(v,model)
      for(const [i,x] of v)for(let j=0;j<k;j++){
        const goal=target<0 ? 1/k : Number(j===target)
        model.weights[i*k+j]+=rate*x*(goal-scores[j])
      }
    }
    const result=calibrate(calibration,model)
    if(better(result,best)){
      best={...result,epoch}
      saved=portableModel({...model,cut:best.cut,weights:model.weights.map(x=>Number(x.toFixed(6)))})
    }
  }
  const metrics=checkValidation(valid,saved).metrics
  return {model:saved,epoch:best.epoch,metrics}
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const {model,epoch,metrics}=trainPlaces()
  if(process.argv[2]==='--write')
    writeFileSync(new URL('../public/places.json',import.meta.url),JSON.stringify(model))
  if(process.argv[2]==='--html'){
    const {portable}=await import('../engine/portable.mjs')
    process.stdout.write(portable(model,'places'))
  }else console.log({sha256:await fingerprint(model),train:train.length,...metrics,epoch})
}
