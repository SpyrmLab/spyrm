// SPDX-License-Identifier: MIT
import {shuffle} from './data.mjs'
import {core} from './features.mjs'
import {fitCandidate,checkValidation,encodeSplit,fitSplit,better} from './training.mjs'
import {trace} from './trace.mjs'

export const teachers={Mist:'Words',Zip:'Pieces',Drift:'Mixed'}

// Each row is held out exactly once per repetition. All candidates in a
// round get the same folds, but the refinement round gets fresh partitions.
export function partition(train,epochs,seed){
  const groups=new Map(),words=new Set()
  let tokens=0
  for(const [i,[text,label]] of train.entries()){
    if(!groups.has(label))groups.set(label,[])
    groups.get(label).push(i)
    for(const t of core.words(text)){words.add(t);tokens++}
  }
  const counts=Array.from(groups.values(),g=>g.length)
  const min=Math.min(...counts)
  if(min<2)throw Error('Team training needs two or more training rows in every class.')
  // Bound the amount of repeated cross-validation for long inputs or many labels.
  const load=Math.max(train.length,tokens/10)*Math.max(1,groups.size/6)*epochs
  const k=Math.min(load>18000?2:5,min)
  const repeats=Math.max(1,Math.min(10,Math.floor(54300/(load*k))))
  // Small corpora can be sensitive to presentation order. Measure several
  // optimizer seeds on the same folds, reducing the budget for larger fits.
  const orders=Math.max(1,Math.min(5,Math.floor(300000/(load*k*repeats))))
  const folds=[]
  for(let i=0;i<repeats;i++){
    const split=Array.from({length:k},()=>[])
    let j=0
    for(const rows of groups.values()){
      const order=shuffle(rows,(seed+Math.imul(i+1,0x9e3779b1)+j++)>>>0)
      order.forEach((row,n)=>split[n%k].push(row))
    }
    folds.push(...split)
  }
  return {folds,stats:{rows:train.length,classes:counts.length,min,max:Math.max(...counts),vocab:words.size,k,repeats,orders}}
}

// Count errors on examples that were absent from that fit. Row indices,
// not text, are the only example identifiers in the experiment journal.
export function diagnose(votes,repeats){
  const misses=votes[0].map((_,i)=>votes.reduce((a,v)=>a+v[i],0))
  const peak=Math.max(...misses)
  const hard=misses.filter(x=>x>=1.5*repeats).length
  return {hard,rows:misses.length,row:peak?misses.indexOf(peak):null,misses:peak,seen:votes.length*repeats}
}

export function recipes(round,anchor,weakness){
  if(!round)return [{rate:1.3,replay:.15}]
  const rates=round===1?[.65,1.3,2.4]:[.72,1,1.32].map(x=>+(anchor.rate*x).toFixed(3))
  const extra=weakness?.hard/weakness?.rows>.1?.15:.075
  const fractions=round===1?[0,.15,.32]:[anchor.replay,Math.max(0,anchor.replay-extra),Math.min(.5,anchor.replay+extra)]
  return rates.flatMap(rate=>[...new Set(fractions)].map(replay=>({rate,replay:+replay.toFixed(3)})))
}

export function experiment(actor,{train,val,folds,configs,config,privateData,round,orders},update){
  const mode=teachers[actor]
  const total=configs.length*folds.length*orders
  const totalRows=folds.reduce((n,rows)=>n+rows.length,0)*orders
  const scores=configs.map(recipe=>({recipe,correct:0,seen:0,error:0,
    misses:new Array(train.length).fill(0),byOrder:new Array(orders).fill(0)}))
  let done=0,stamp=-Infinity
  const probe=0
  for(const [i,indices] of folds.entries()){
    const held=new Set(indices)
    // Encode once per fold. All orderings and recipes reuse the same
    // vocabulary, never the learned weights. Only one fold stays in RAM.
    const encoded=encodeSplit(train.filter((_,row)=>!held.has(row)),indices.map(row=>train[row]),mode)
    for(let order=0;order<orders;order++){
      const seed=(config.seed+Math.imul(i+1+order*folds.length,2654435761))>>>0
      for(const s of scores){
        const {predictions,loss,model}=fitSplit(encoded,{...config,...s.recipe,seed})
        for(const [j,p] of predictions.entries()){
          if(p.label===p.best){s.correct++;s.byOrder[order]++}
          else s.misses[indices[j]]++
        }
        s.error+=loss*indices.length
        s.seen+=indices.length
        done++
        if(performance.now()-stamp>=145||done===total){
          stamp=performance.now()
          update({task:'search',round,mode,done,total,...s.recipe,accuracy:s.correct/s.seen,loss:s.error/s.seen,
            row:probe,fold:i+1,order:order+1,sample:trace(train[probe][0],model,privateData)})
        }
      }
    }
  }
  const summary=[]
  let winner
  for(const {recipe,correct,seen,error,misses,byOrder} of scores){
    if(seen!==totalRows)throw Error('Incomplete cross-validation')
    const floor=Math.min(...byOrder)*orders/seen
    const trial={...recipe,correct,seen,accuracy:correct/seen,floor,loss:error/seen}
    summary.push(trial)
    // Prefer a stable result when mean top-1 accuracy ties.
    if(!winner||correct>winner.correct||correct===winner.correct&&
        (floor>winner.floor||floor===winner.floor&&trial.loss<winner.loss))winner={...trial,misses}
  }
  const {rate,replay,misses}=winner
  const steps=[]
  update({task:'fit',round,mode,rate,replay,done:0,total:config.epochs})
  const {model,best}=fitCandidate(train,val,mode,{...config,rate,replay},(epoch,rehearsal,bestSoFar,current)=>{
    steps.push({...epoch,rehearsal,validationRows:val.length})
    if(performance.now()-stamp>=135){
      stamp=performance.now()
      update({task:'fit',round,mode,rate,replay,done:epoch.epoch,total:config.epochs,
        accuracy:epoch.accuracy,loss:epoch.loss,row:probe,sample:trace(train[probe][0],{...current,cut:epoch.cut},privateData)})
    }
  })
  const stats={mode,round,rate,replay,done:config.epochs,total:config.epochs,
    accuracy:best.accuracy,epoch:best.epoch,loss:best.loss,fits:total+1,cv:winner.accuracy,row:probe}
  model.recipe={rate,replay}
  return {model,best,steps,misses,summary,stats,sample:trace(train[probe][0],model,privateData)}
}

// Compare the exact stored weights again in a separate worker. A higher
// aggregate score cannot trade away an individual previously correct route.
export function verifyCandidates(val,models,reference){
  return models.map(model=>{
    const {metrics,correct}=checkValidation(val,model)
    let lost=0,gained=0
    if(reference)for(let i=0;i<correct.length;i++){
      if(reference[i]&&!correct[i])lost++
      if(!reference[i]&&correct[i])gained++
    }
    return {metrics,correct,lost,gained}
  })
}

export function selectCandidate(checks,incumbent){
  let pick=-1
  for(const [i,c] of checks.entries()){
    if(c.lost||incumbent&&c.metrics.score<=incumbent.score+1e-12)continue
    if(pick<0||better(c.metrics,checks[pick].metrics))pick=i
  }
  return pick
}
