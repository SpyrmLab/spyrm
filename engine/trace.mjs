// SPDX-License-Identifier: MIT
import {core} from './features.mjs'

// One sparse linear layer followed by softmax. Keep the same input order
// and normalization as inference, including the penalty for unseen features.
export function trace(text, model, privateInput=false){
  if(!['Words','Pieces','Mixed'].includes(model.mode))throw Error('Trace needs a CPU classifier.')
  const vector=core.vector(text,model)
  const {probabilities,route}=core.classify(vector,model)
  const classes=model.labels.length
  const logits=new Array(classes).fill(0)
  for(const [i,x] of vector){
    for(let j=0;j<classes;j++)logits[j]+=x*model.weights[i*classes+j]
  }
  const max=Math.max(...logits)
  const logNormalizer=max+Math.log(logits.reduce((sum,z)=>sum+Math.exp(z-max),0))
  const ranked=logits.map((_,i)=>i).sort((a,b)=>probabilities[b]-probabilities[a]).slice(0,4)
  const impact=([i,x])=>Math.abs(x*model.weights[i*classes+ranked[0]])
  // Rank once by contribution to the highest-scoring label. All visible
  // outputs share these inputs, even when a different output is selected.
  const names=new Map()
  if(!privateInput){
    for(const key of core.features(text,model.mode))names.set(model.vocab[key],key)
  }
  const features=vector.sort((a,b)=>impact(b)-impact(a)).slice(0,5).map(([index,value])=>{
    const item={index,value}
    if(!privateInput){
      const chars=Array.from(names.get(index))
      item.name=chars.length>40?chars.slice(0,39).join('')+'…':chars.join('')
    }
    return item
  })
  // The remainder is an aggregate contribution, never a synthetic weight.
  const outputs=ranked.map(index=>{
    const weights=features.map(f=>model.weights[f.index*classes+index])
    const logit=logits[index]
    const visible=features.reduce((sum,f,i)=>sum+f.value*weights[i],0)
    const residual=vector.length>features.length?logit-visible:0
    const output={index,logit,probability:probabilities[index],weights,residual}
    if(!privateInput)output.name=model.labels[index]
    return output
  })
  return {mode:model.mode,count:vector.length,classes,cut:model.cut,private:!!privateInput,
    features,outputs,logNormalizer,held:route==='oos'}
}
