// SPDX-License-Identifier: MIT
// All scores use the actual decoded text. A writing diagnostic cannot tell
// whether a story is original or a letter persuasive.
import {readingBatch,readingExample,readingRequest,spanText} from './reading.mjs'
import {listCheck,listScores} from './list-check.mjs'
export const fieldTasks=['writing','brief','math','dialogue','lists']
export const availableTasks=[...fieldTasks,'reading']
export const fieldSettings={
  reading:{source:'TyDi QA',epochs:[1,2],rates:[.00006,.0001],limit:64,metric:'exact'},
  lists:{source:'Databricks Dolly 15k',epochs:[1,2],rates:[.00004,.000075],limit:192,metric:'structure'},
  dialogue:{source:'OpenAssistant',epochs:[1,2],rates:[.000012,.00002],limit:768,metric:'prose'},
  writing:{source:'Databricks Dolly 15k',epochs:[1,2],rates:[.000015,.000025],limit:768,metric:'prose'},
  brief:{source:'MoMA',epochs:[2,3],rates:[.0001,.0002],limit:96,metric:'exact'},
  math:{source:'GSM8K',epochs:[1,2],rates:[.00006,.0001],limit:384,metric:'number'}
}

export const mixedLimit=512
// Count only the independent review answers. A better likelihood cannot
// rescue a model that exhausts its output budget more often than the incumbent.
export function checkLength(verdict,result,total,limit){
  if(!result.before.lengths||!result.after.lengths)return
  const count=side=>side.lengths.slice(0,total).filter(n=>n===limit).length
  const before=count(result.before),after=count(result.after)
  verdict.capped={before,after,total,limit}
  if(verdict.accepted&&after>before){
    verdict.accepted=false
    verdict.reason='moreClipped'
  }
}

export const proseOptions=task=>['writing','dialogue'].includes(task)?['--prose']:[]

// Keep the stronger prose updates bounded when a wider adapter or a
// second pass is chosen. The exact rate is recorded with each trial.
export function lessonRate(task,rank,epochs,choice){
  const settings=fieldSettings[task]
  const peak=settings.rates[Number(choice==='steady')]
  return settings.metric==='prose'?Number((peak*Math.sqrt(8/rank)/epochs).toPrecision(5)):peak
}

export const fieldExamples={
  reading:readingRequest(readingExample.question,readingExample.passage),
  lists:'List only the three towns on the morning route, separated by commas.\n\nThe morning train calls at Ivy Bay, Driftwood and Cliff End. The evening service also stops at Fern Park.',
  dialogue:'En français, écris un message à un voisin qui aime observer les étoiles. Propose deux dates pour une sortie et termine par une question.',
  writing:'Write a warm note from a lighthouse keeper to a neighbor who kept the light on during a storm. Mention an unexpected gift. Keep it under 100 words.',
  brief:'Title: Lanterns at Dusk\nArtist: Mira Lake\nDate: 1984\nMedium: Ink on paper\nClassification: Drawing\n\nOutput one JSON object. Use keys "year" and "work" in that order for Date and Title. The year must be a number. Omit the artist.',
  math:'A crew packs 4 crates of 18 lamps. They send 15 lamps to one harbor and 9 to another. How many lamps do they have left?'
}

export function chatPrompt(pack,task,text){
  if(!availableTasks.includes(task)||!pack?.system?.[task])throw Error('Field lessons unavailable.')
  if(typeof text!=='string'||!text.trim()||text.length>4096)throw Error('Enter a shorter prompt.')
  const result='<|im_start|>system\n'+pack.system[task]+'<|im_end|>\n<|im_start|>user\n'+
    text.trim().replaceAll('<|','‹|').replaceAll('|>','|›')+'<|im_end|>\n<|im_start|>assistant\n'
  if(result.length>4096)throw Error('Leave room for the task instructions.')
  return result
}

export function trainingSplit(pack,task,choice,cycle,visit=0){
  const data=pack.lessons[task]
  const pair=r=>({prompt:chatPrompt(pack,task,r.question),completion:r.answer})
  // Advance on a completed visit to this task. A retry uses the same pool.
  // Each source gets a proportional share, with both instructions for
  // an artwork together before the shorter subset is selected.
  const extra=pack.library?.[task]||[]
  const bank=data.train.length+extra.length
  const take=(list,n)=>{
    const first=(n*visit)%list.length
    return list.slice(first).concat(list.slice(0,first)).slice(0,n)
  }
  let pool
  if(task==='reading')pool=readingBatch(data.train,choice,visit)
  else if(extra.length){
    const n=Math.min(bank,128)
    const count=Math.min(data.train.length,Math.round(n*data.train.length/bank))
    pool=take(data.train,count).concat(take(extra,n-count))
  }else{
    const first=(cycle*37)%data.train.length
    pool=data.train.slice(first).concat(data.train.slice(0,first)).slice(0,128)
  }
  if(choice==='compact'&&task!=='reading'){
    const length=r=>r.question.length+r.answer.length
    pool.sort((a,b)=>length(a)-length(b))
    pool=pool.slice(0,Math.ceil(pool.length*.8))
  }
  return {bank,train:pool.map(pair),validation:data.validation.slice(0,32).map(pair),review:data.review.map(r=>({...pair(r),...(r.mode?{mode:r.mode}:{})}))}
}

export function lastNumber(s){
  const match=s.trim().match(/(?:^|\n)\s*####\s*(-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.0+)?)\s*$/)
  if(!match||s.split('####').length!==2)return null
  const n=Number(match[1].replaceAll(',',''))
  return Number.isSafeInteger(n)?n:null
}

export function numericAnswer(s){
  const last=s.match(/-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/g)?.at(-1)
  if(!last||/\.\d*[1-9]/.test(last))return null
  const n=Number(last.replaceAll(',',''))
  return Number.isSafeInteger(n)?n:null
}

export function countNumbers(rows,comparison){
  const hits=part=>rows.map((row,i)=>{
    const expected=lastNumber(row.completion)
    return expected!==null&&numericAnswer(part.predictions[i])===expected
  })
  const a=hits(comparison.before),b=hits(comparison.after)
  return {before:a.filter(Boolean).length,after:b.filter(Boolean).length,total:rows.length,
    lost:a.filter((v,i)=>v&&!b[i]).length,gained:b.filter((v,i)=>v&&!a[i]).length}
}

export function proseCheck(s){
  const words=s.toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]
  if(words.length<12||/<\|(?:im_|end)|\uFFFD/.test(s))return false
  const grams=new Set()
  for(let i=0;i<=words.length-4;i++)grams.add(words.slice(i,i+4).join(' '))
  return grams.size/(words.length-3)>=.85
}

export function matchField(task,target,text,mode){
  if(task==='reading')return spanText(target)===spanText(text)
  if(task==='lists')return listCheck(mode,target,text)
  if(task==='writing'||task==='dialogue')return proseCheck(text)
  if(task==='math')return lastNumber(target)!==null&&lastNumber(text)===lastNumber(target)
  if(task==='brief')return target.trim()===text.trim()
  throw Error('Unknown lesson.')
}

// A separate reference likelihood pass runs after inference. It never feeds
// held-out answers into decoding. Never sum writing checks with math scores.
export function reviewField(task,rows,comparison,model,objective){
  const {before,after}=comparison
  const check=result=>rows.map((row,i)=>matchField(task,row.completion,result.predictions[i],row.mode))
  const a=check(before),b=check(after)
  const gained=b.filter((ok,i)=>ok&&!a[i]).length,lost=a.filter((ok,i)=>ok&&!b[i]).length
  const total=rows.length,strict=objective==='strict',metric=fieldSettings[task].metric
  const clean={before:a.filter(Boolean).length,after:b.filter(Boolean).length,total,gained,lost}
  if(task==='lists')Object.assign(clean,listScores(rows,before.predictions,after.predictions))
  if(task==='math')clean.numeric=countNumbers(rows,comparison)
  const finite=[before.nll,after.nll,model.validationLoss,model.baseLoss].every(x=>Number.isFinite(x)&&x>=0)
  let reason='selected'
  if(!finite||model.validationLoss>=model.baseLoss)reason='validation'
  else if(lost>0)reason='regression'
  else if(metric==='prose'){
    if(clean.after<Math.ceil(total*(strict ? .875:.75)))reason='floor'
    else if(after.nll>=before.nll*(strict ? .99:1))reason='likelihood'
  }else if(clean.after<=clean.before)reason='noGain'
  else if(clean.numeric&&clean.numeric.after<=clean.numeric.before)reason='noNumberGain'
  else if(clean.numeric?.lost>0)reason='regression'
  else if(task==='reading'&&clean.after<Math.ceil(total*(strict ? .75:.5)))reason='floor'
  else if(task==='reading'&&after.nll>=before.nll)reason='likelihood'
  else if(task==='lists'&&[clean.extracted,clean.formatted].some(g=>!g.total||g.after<Math.ceil(g.total*(strict ? .75:.5))))reason='floor'
  else if(task==='lists'&&after.nll>=before.nll)reason='likelihood'
  else if(task==='brief'&&clean.after<Math.ceil(total*(strict ? .9:.75)))reason='floor'
  else if(task==='math'&&clean.after<Math.ceil(total*(strict ? .5:.25)))reason='floor'
  else if(strict&&after.nll>before.nll)reason='likelihood'
  return {...clean,metric,nll:{before:before.nll,after:after.nll},accepted:reason==='selected',reason}
}
