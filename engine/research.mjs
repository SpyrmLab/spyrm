// SPDX-License-Identifier: MIT
import {core} from './features.mjs'
import {encodeSplit,fitSplit,checkValidation,better,calibrate} from './training.mjs'

const strategies={
  contrast:{smoothing:2,maxBlend:.5},
  refine:{rate:.18,replay:.12},
  rebalance:{rate:1.3,replay:.2},
  average:{rate:1.3,replay:.15},
  focus:{rate:1.3,replay:.15},
  replay:{rate:2.1,replay:.38}
}

function observations({samples,m}){
  const k=m.labels.length
  const sizes=new Uint32Array(k),counts=new Uint32Array(m.weights.length)
  for(const {v,target} of samples){
    sizes[target]++
    for(const [i] of v)counts[i*k+target]++
  }
  return {k,sizes,counts}
}

// Shrink class counts toward the training priors. A common feature that
// occurs equally across classes carries little information. Keep a floor
// so that an uncommon word can still contribute to a later prediction.
function focus(split,train,val){
  const {samples,m}=split
  const {k,sizes,counts}=observations(split)
  for(let i=0;i<m.scale.length;i++){
    let n=0,divergence=0
    for(let j=0;j<k;j++)n+=counts[i*k+j]
    for(let j=0;j<k;j++){
      const prior=sizes[j]/samples.length
      const p=(counts[i*k+j]+2*prior)/(n+2)
      divergence+=p*Math.log(p/prior)
    }
    m.scale[i]*=.25+Math.min(1,Math.sqrt(Math.max(0,divergence)/Math.log(k)))
  }
  // A mostly unseen input should carry less confidence. Increase the
  // magnitude of unseen features only in the normalization denominator.
  m.novelty*=1.5
  // Re-use the original feature extractor for modified training scales.
  for(const [rows,encoded] of [[train,samples],[val,split.validation]]){
    for(const [i,[text]] of rows.entries())encoded[i].v=core.vector(text,m)
  }
}

export function research({train,val,mode,seed=42,epochs=8,strategy='average',weak,parent,onProgress}){
  if(!Object.hasOwn(strategies,strategy))throw Error('Unknown research strategy.')
  if(!['Words','Pieces','Mixed'].includes(mode))throw Error('Unknown classifier.')
  if(!Number.isInteger(epochs)||epochs<1||epochs>40)throw Error('Choose 1–40 epochs.')
  if(!Number.isInteger(seed)||seed<0||seed>0xffffffff)throw Error('Invalid research seed.')
  const split=encodeSplit(train,val,mode),{m}=split
  if(strategy==='focus')focus(split,train,val)
  if(strategy==='refine'||(strategy==='contrast'&&parent)){
    // Only the selected, unedited checkpoint from this exact dataset is
    // eligible. Preserve its feature scales, including a previous focus fit.
    if(!parent||parent.mode!==mode||parent.memory?.length||
       JSON.stringify(parent.labels)!==JSON.stringify(m.labels)||
       JSON.stringify(parent.vocab)!==JSON.stringify(m.vocab)||
       parent.scale?.length!==m.scale.length||!parent.scale.every(n=>Number.isFinite(n)&&n>0)||
       !Number.isFinite(parent.novelty)||parent.novelty<=0||!Array.isArray(parent.weights)||!Number.isFinite(parent.cut))
      throw Error('Incompatible parent checkpoint.')
    if(parent.weights.length!==m.weights.length||!parent.weights.every(Number.isFinite))throw Error('Invalid warm start.')
    m.scale=parent.scale.slice()
    m.novelty=parent.novelty
    for(const [rows,encoded] of [[train,split.samples],[val,split.validation]])
      for(const [i,[text]] of rows.entries())encoded[i].v=core.vector(text,m)
  }
  const recipe={...strategies[strategy],strategy}
  if(strategy==='contrast')return contrast(split,val,parent,epochs,seed,recipe,onProgress)
  if(strategy==='rebalance'){
    // Use the diagnostic label index, never the text or examples from
    // validation. Cap extra exposure at one quarter of the training set.
    if(!Number.isInteger(weak)||!m.labels[weak])throw Error('Missing diagnostic label.')
    const limit=Math.ceil(split.samples.length/4)
    const extra=split.samples.filter(x=>x.target===weak).slice(0,limit)
    recipe.weak=weak
    recipe.repeated=extra.length
    split.samples=[...split.samples,...extra]
  }
  // Cap the extra working set on very large imported vocabularies. When
  // one complete set of sum buffers would exceed 24 MB, use a single fit.
  const orders=m.weights.length*epochs>3000000?1:5
  const total=orders*epochs+(orders>1?epochs:0)
  const sums=orders>1?Array.from({length:epochs},()=>new Float64Array(m.weights.length)):null
  const counts=new Array(epochs).fill(0),steps=[]
  let best,model,done=0
  function consider(candidate,trial){
    steps.push({...trial,validationRows:val.length})
    if(better(trial,best)){best=trial;model=candidate}
  }
  for(let order=0;order<orders;order++){
    const shuffled=(seed+Math.imul(order,0x9e3779b1))>>>0
    fitSplit(split,{...recipe,epochs,seed:shuffled,initial:strategy==='refine'?parent.weights:undefined},(trial,rehearsal,checkpoint,current)=>{
      const {epoch,accuracy}=trial
      if(sums){
        const sum=sums[epoch-1]
        for(let i=0;i<sum.length;i++)sum[i]+=current.weights[i]
        counts[epoch-1]+=trial.rehearsed
      }else consider(checkpoint,trial)
      done++
      if(epoch===epochs)onProgress?.({phase:'fit',done,total,epoch,accuracy},
        {...current,cut:trial.cut,epoch,weights:current.weights.slice()})
    })
  }
  if(sums)for(let epoch=1;epoch<=epochs;epoch++){
    const weights=Array.from(sums[epoch-1],x=>x/orders)
    const candidate={...m,weights,epoch}
    const metrics=calibrate(split.validation,candidate)
    candidate.cut=metrics.cut
    consider(candidate,{...metrics,mode,epoch,rehearsed:counts[epoch-1]})
    done++
  }
  model={...model,epochs,seed,recipe:{...recipe,orders},memory:[],attempts:[best]}
  if(sums)onProgress?.({phase:'calibrate',done,total,epoch:best.epoch,accuracy:best.accuracy},model)
  return {model,steps,...checkValidation(val,model)}
}

// Learn a second linear classifier from document frequencies. Shrink
// P(label | feature) toward P(label) with two pseudo-observations and
// divide by the prior, so a large class gets no unconditional advantage.
// Centering removes an offset common to every softmax logit.
function classLift({samples,m},smoothing){
  const {k,sizes,counts}=observations({samples,m})
  const weights=new Float64Array(counts.length)
  for(let i=0;i<weights.length;i+=k){
    let docs=0,mean=0
    for(let j=0;j<k;j++)docs+=counts[i+j]
    for(let j=0;j<k;j++){
      // Subtract integer counts before dividing. Exact independence
      // must stay at zero when the class-lift vector is normalized.
      const excess=counts[i+j]*samples.length-docs*sizes[j]
      weights[i+j]=excess/(sizes[j]*(docs+smoothing))
      mean+=weights[i+j]
    }
    for(let j=0;j<k;j++)weights[i+j]-=mean/k
  }
  return weights
}

// Protect the anchor's correct decisions when a feasible cut exists on
// the ordinary 1% grid. Validation may select a cut and a checkpoint but
// never changes the feature counts, training weights or proposed blends.
function protect(validation,candidate,correct){
  let lo=Math.floor(100/candidate.labels.length)+1,hi=100
  for(const [i,{v,label}] of validation.entries()){
    if(!correct[i])continue
    const {best,score}=core.classify(v,candidate)
    // The engine accepts equality, so a hold needs a strictly higher cut.
    if(label==='oos')lo=Math.max(lo,Math.floor(score*100)+1)
    else if(label!==best)return false
    else hi=Math.min(hi,Math.floor(score*100))
  }
  if(lo>hi)return false
  candidate.cut=Math.max(lo/100,Math.min(hi/100,candidate.cut))
  return true
}

// Evaluate a bounded path between the anchor and the count classifier.
// Normalize their weight lengths before blending. A stronger blend also
// increases the unseen-feature penalty in the vector denominator.
function contrast(split,val,parent,epochs,seed,recipe,onProgress){
  const {m}=split
  const anchor=parent??fitSplit(split,{epochs,seed}).model
  if(!parent)anchor.cut=calibrate(split.validation,anchor).cut
  const {correct}=checkValidation(val,anchor)
  const lift=classLift(split,recipe.smoothing)
  const norm=v=>v.reduce((sum,x)=>sum+x*x,0)
  const power=norm(lift),factor=power?Math.sqrt(norm(anchor.weights)/power):0
  const steps=[]
  let best,model,protectedBest=false
  for(let epoch=1;epoch<=epochs;epoch++){
    const blend=recipe.maxBlend*epoch/epochs
    const weights=anchor.weights.map((w,i)=>(1-blend)*w+blend*factor*lift[i])
    const candidate={...m,weights,novelty:m.novelty*(1+blend),epoch}
    const validation=split.validation.map((r,i)=>({...r,v:core.vector(val[i][0],candidate)}))
    candidate.cut=calibrate(validation,candidate).cut
    const feasible=protect(validation,candidate,correct)
    const {metrics,correct:after}=checkValidation(val,candidate)
    const preserved=feasible&&correct.every((ok,i)=>!ok||after[i])
    const trial={...metrics,blend,preserved,rehearsed:0,validationRows:val.length}
    steps.push(trial)
    if(!best||(preserved&&!protectedBest)||(preserved===protectedBest&&better(trial,best))){
      best=trial
      model=candidate
      protectedBest=preserved
    }
    onProgress?.({phase:'fit',done:epoch,total:epochs+1,epoch,accuracy:metrics.accuracy},candidate)
  }
  model={...model,epochs,seed,recipe:{...recipe,orders:1,warm:!!parent,blend:best.blend},memory:[],attempts:[best]}
  onProgress?.({phase:'calibrate',done:epochs+1,total:epochs+1,epoch:best.epoch,accuracy:best.accuracy},model)
  return {model,steps,...checkValidation(val,model)}
}
