// SPDX-License-Identifier: MIT
// One adapter per agent. A round uses six different sets of examples.
// Every member studies all five skills. Review prompts stay the same
// between rounds so an incumbent and candidate see the same questions.
import {spanText} from './reading.mjs'
import {chatPrompt,fieldTasks,fieldSettings,matchField,numericAnswer,lastNumber} from './field-lessons.mjs'

export const focus={Echo:'writing',Pip:'lists',Mist:'brief',Zip:'math',Drift:'writing',Kip:'dialogue'}
export const members=Object.keys(focus)
const quota=(name,task)=>name==='Echo'?20:focus[name]===task?36:16
const bank=(pack,task)=>[...pack.lessons[task].train,...pack.library?.[task]??[]]

export function hasMembers(pack){
  return pack?.format===1&&fieldTasks.every(task=>{
    const part=pack.lessons?.[task]
    return part?.train?.length&&bank(pack,task).length>=120&&part.validation?.length>=4&&part.review?.length>=4
  })
}

// Distribute the four languages proportionally for the mixed experiments.
function order(rows,task){
  if(task!=='dialogue')return rows
  const groups=['en','es','fr','de'].map(lang=>rows.filter(r=>r.lang===lang))
  if(groups.some(a=>!a.length)||groups.flat().length!==rows.length)throw Error('Missing language examples.')
  return groups.flatMap(a=>a.map((row,i)=>({row,position:(i+.5)/a.length})))
    .sort((a,b)=>a.position-b.position).map(x=>x.row)
}

// Once all six have covered a pool, move the boundary by one swimmer.
// Without this shift every agent would see the same Japanese example
// forever, even though the six prompts differ within a given rotation.
function rotate(rows,n,index,visit){
  const laps=rows.length/(n*members.length)
  if(!Number.isInteger(laps)||!laps)throw Error('Incomplete practice pool.')
  const seat=(index+Math.floor(visit/laps))%members.length
  const offset=(visit%laps*members.length+seat)*n
  return rows.slice(offset,offset+n)
}

function workshop(raw,index,round){
  const exchanges=lang=>raw.languages.filter(r=>r.lang===lang)
  const second=round%2?'pt-BR':'fr'
  return {
    writing:[...rotate(raw.writing,2,index,round),...rotate(raw.instructions,2,index,round)],
    math:rotate(raw.math,4,index,round),
    dialogue:[...rotate(exchanges('es'),1,index,round),...rotate(exchanges(second),1,index,Math.floor(round/2))]
  }
}

// Borrow four writing slots and eight dialogue slots from each
// profile without changing the step budget. Within one rotation each
// member gets four distinct long pieces, four native-language reading
// questions and four additional human-authored exchanges.
function supplement(part,task,index,visit){
  if(!part)return []
  const take=(rows,n)=>rotate(rows,n,index,visit)
  if(task==='writing')return take(part.writing,4)
  if(task!=='dialogue')return []
  const {reading,languages}=part
  // Alternate the extra exchange. Shift the six-item windows on the
  // smaller passes so that every conversation circulates.
  const short=visit%2?'pt-BR':'zh'
  const longer=visit%2?'zh':'pt-BR'
  const other=rotate(languages[short],1,index,Math.floor(visit/2))[0]
  return [...take(reading.id,2),...take(reading.ko,2),...take(languages.ja,1),other,...take(languages[longer],2)]
}

export function memberSplit(pack,name,visit){
  const index=members.indexOf(name)
  if(index<0||!Number.isSafeInteger(visit)||visit<0||!hasMembers(pack))throw Error('Unknown mixed training request.')
  const train=[],validation=[],review=[],probes=[],counts={}
  // Keep first visits identical to the matched CPU comparison. Later
  // visits exchange slots within each task instead of adding work.
  const harder=visit>0&&pack.workshop?workshop(pack.workshop,index,visit-1):null
  // The first seven visits have already been measured. Later visits
  // exchange four ordinary writing slots, keeping workshop and long rows.
  const briefs=visit>=7&&pack.notebooks?rotate(pack.notebooks,4,index,visit-7):[]
  let articleCount=0,workshopCount=0
  for(const task of fieldTasks){
    const part=pack.lessons[task]
    const rows=order(bank(pack,task),task)
    const extra=supplement(pack.supplement,task,index,visit)
    const stride=120-extra.length*members.length
    const offset=members.slice(0,index).reduce((n,m)=>n+quota(m,task)-extra.length,
      (visit%rows.length)*stride+(task==='dialogue'&&extra.length?1:0))
    const example=r=>({prompt:chatPrompt(pack,task,r.question),completion:r.answer})
    const labeled=r=>({...example(r),task,mode:r.mode})
    const group=[]
    counts[task]=quota(name,task)
    for(let i=0;i<counts[task]-extra.length;i++){
      let row=rows[(offset+i)%rows.length]
      // Retain the reproducible first-round comparison. On two out of
      // three later visits replace two English exchanges with a bridge
      // and a comparison question. The dialogue budget stays constant.
      if(task==='dialogue'&&pack.articles&&visit%3!==0&&row.lang==='en'&&articleCount<2){
        const block=visit-Math.floor(visit/3)-1
        const cursor=block*12+index*2+articleCount++
        row=pack.articles.train[cursor%pack.articles.train.length]
      }
      group.push(row)
    }
    group.push(...extra)
    for(const [i,row] of (harder?.[task]||[]).entries()){
      // Keep the same language coverage and all four long prompts.
      const target=task==='dialogue'?group.findIndex(r=>r.lang===row.lang):i
      if(target<0)throw Error('Missing language in the practice batch.')
      group[target]=row
      workshopCount++
    }
    if(task==='writing'&&briefs.length)group.splice(4,4,...briefs)
    train.push(...group.map(example))
    validation.push(...order(part.validation,task).slice(0,4).map(example))
    const check=order(part.review,task).slice(0,4)
    review.push(...check.map(labeled))
    if(task===focus[name])for(const r of check.slice(0,2))
      probes.push(labeled({...r,question:r.question+'\nReply directly.'}))
  }
  if(pack.supplement){
    const format=r=>({prompt:chatPrompt(pack,'dialogue',r.question),completion:r.answer})
    for(const lang of ['id','ko']){
      validation.push(format(pack.supplement.validation[lang][index]))
      review.push({...format(pack.supplement.review[lang][index]),task:'dialogue',mode:'span',lang})
    }
    // Give each agent one bridge and one comparison to check, even
    // during rotations without English articles in the training batch.
    // Keep these prompts fixed, separate from validation and training.
    if(pack.articles)for(const kind of ['bridge','comparison']){
      const article=pack.articles.review.filter(r=>r.kind===kind)[index]
      if(!article)throw Error('Missing two-source review.')
      review.push({...format(article),task:'dialogue',mode:'span',lang:'en',kind})
    }
  }
  return {train,validation,review,probes,counts,articleCount,workshopCount,notebookCount:briefs.length,expanded:!!pack.supplement}
}

function measure(row,text){
  if(row.mode==='span')return spanText(text)===spanText(row.completion)
  if(row.task==='math'){
    const target=lastNumber(row.completion)
    return target!==null&&numericAnswer(text)===target
  }
  return matchField(row.task,row.completion,text,row.mode)
}

function groupScore(rows,comparison,match){
  const side=part=>rows.map((r,i)=>match(r,i)&&measure(r,part.predictions[i]))
  const a=side(comparison.before),b=side(comparison.after)
  return {before:a.filter(Boolean).length,after:b.filter(Boolean).length,total:rows.filter(match).length,
    gained:b.filter((v,i)=>v&&!a[i]).length,lost:a.filter((v,i)=>v&&!b[i]).length}
}

export function memberVerdict(name,split,comparison,model){
  const {review,probes}=split
  const rows=[...review,...probes]
  const core=(r,task)=>r?.task===task&&r.mode!=='span'
  if([comparison.before,comparison.after].some(s=>s.predictions?.length!==rows.length||
    s.predictions.some(t=>typeof t!=='string')||s.losses?.length!==review.length||
    s.losses.some(r=>!Number.isSafeInteger(r.tokens)||r.tokens<=0||!Number.isFinite(r.nll)||r.nll<0)))
    throw Error('Incomplete evaluation.')
  const parts={}
  for(const task of fieldTasks){
    const loss=side=>{
      const samples=side.losses.filter((_,i)=>core(review[i],task))
      const value=samples.reduce((s,x)=>s+x.nll,0)
      const tokens=samples.reduce((s,x)=>s+x.tokens,0)
      if(samples.length!==4||!Number.isSafeInteger(tokens)||tokens<1||!Number.isFinite(value)||value<0)
        throw Error('Incomplete evaluation.')
      return value/tokens
    }
    parts[task]={...groupScore(review,comparison,r=>core(r,task)),
      nll:{before:loss(comparison.before),after:loss(comparison.after)}}
  }
  const reading=groupScore(review,comparison,r=>r.mode==='span')
  const byLanguage=Object.fromEntries([...new Set(review.filter(r=>r.mode==='span').map(r=>r.lang))]
    .map(lang=>[lang,groupScore(review,comparison,r=>r.mode==='span'&&r.lang===lang)]))
  const stress={...groupScore(rows,comparison,(_,i)=>i>=review.length),probe:'direct'}
  const nll={before:comparison.before.nll,after:comparison.after.nll}
  const primary=focus[name],all=Object.values(parts)
  let reason='selected'
  if(![nll.before,nll.after,model.validationLoss,model.baseLoss].every(x=>Number.isFinite(x)&&x>=0)||
    model.validationLoss>=model.baseLoss)reason='validation'
  else if(all.some(g=>g.lost>0))reason='regression'
  else if(stress.lost||reading.lost)reason='probe'
  else if(nll.after>=nll.before*.995||all.some(g=>g.nll.after>g.nll.before*1.03))reason='likelihood'
  // Only the focus skill supplies a headline count. Never add checks
  // across unlike tasks. NLL covers every review example, excluding probes.
  const metric=primary==='math'?'numeric':fieldSettings[primary].metric
  return {...parts[primary],metric,focus:primary,stress,parts,...(reading.total?{reading,byLanguage}:{}),nll,reason,accepted:reason==='selected'}
}
