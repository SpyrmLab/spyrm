// SPDX-License-Identifier: MIT
import {markChanges} from './draft-diff.mjs'

// Detect explicit addresses in the original answer before adding differences.
export const containsWebAddress=s=>typeof s==='string'&&/(?:https?:\/\/|mailto:|\bwww\.)/iu.test(s)

export function readingPair(answers,highlight){
  const [a,b]=answers.map(s=>s.trim())
  const {mode,left,right}=markChanges(a,b)
  const canMark=mode==='changed'
  if(canMark&&highlight)return {canMark,left,right}
  return {canMark,left:[[a,false]],right:[[b,false]]}
}

export const agents=['Echo','Pip','Mist','Zip','Drift','Kip']
const tasks=['writing','lists','brief','math','writing','dialogue']
export const languages=['en','es','fr','de','pt','ja','ko','zh','id']
export const engines=['Spyrm','Pythia']
const exactly=(obj,...keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&
  Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k))
const same=(a,b)=>Array.isArray(a)&&a.length===b.length&&b.every((v,i)=>a[i]===v)
const hex=(s,n=64)=>typeof s==='string'&&s.length===n&&/^[0-9a-f]+$/.test(s)
const text=(s,n)=>typeof s==='string'&&s.length<=n&&!/\p{Cs}/u.test(s)&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/u.test(s)
function check(pass){
  if(!pass)throw Error('Incomplete reading exercise')
}
export function room(d){
  check(exactly(d,'format','model','pythia','train','questions','seeds','languages','limit','runs','cards',...(d?.studio?['studio']:[]),...(d?.school?['school']:[]))&&
    d.format==='spyrm-reading-1'&&hex(d.model)&&hex(d.pythia,40)&&hex(d.train)&&hex(d.questions)&&
    same(d.seeds,[42,91])&&same(d.languages,languages)&&d.limit===256&&exactly(d.cards,...agents)&&
    Array.isArray(d.runs)&&d.runs.length===12)
  agents.forEach((name,i)=>{
    const card=d.cards[name]
    check(exactly(card,'task',...languages)&&card.task===tasks[i]&&
      languages.every(lang=>text(card[lang],1200)&&card[lang].trim()))
    for(const [j,seed] of d.seeds.entries()){
      const r=d.runs[2*i+j]
      check(exactly(r,'member','seed','spyrm','pythia')&&r.member===name&&r.seed===seed)
      for(const run of [r.spyrm,r.pythia]){
        check(exactly(run,'checkpoint','answers')&&hex(run.checkpoint)&&Array.isArray(run.answers)&&
          run.answers.length===languages.length&&Array.from(run.answers).every(a=>
            exactly(a,'text','hash')&&text(a.text,8192)&&hex(a.hash)))
      }
    }
  })
  if(d.school){
    const models=d.school.models
    check(d.studio&&d.school.weights===d.model&&Array.isArray(models)&&models.length===agents.length)
    for(const [i,m] of models.entries())check(exactly(m,'name','cycle','weights','config','selected')&&
      m.name===agents[i]&&Number.isSafeInteger(m.cycle)&&m.cycle>0&&hex(m.weights)&&hex(m.config)&&typeof m.selected==='boolean')
    check(new Set(models.map(m=>m.cycle)).size===agents.length)
  }
  for(const [s,kind,extra] of [[d.studio,'Qwen3.5-4B',[]],[d.school,'Qwen2.5-0.5B-Instruct',['models']]]){
    if(!s)continue
    check(exactly(s,'model','limit','outputLanguage','questions','weights','runner','rows',...extra)&&
      s.model===kind&&s.limit===d.limit&&s.outputLanguage==='auto'&&s.questions===d.questions&&
      hex(s.weights)&&hex(s.runner)&&Array.isArray(s.rows)&&s.rows.length===agents.length*languages.length)
    for(const [i,r] of s.rows.entries())check(exactly(r,'member','lang','text','hash','tokens','clipped')&&
      r.member===agents[Math.floor(i/languages.length)]&&r.lang===languages[i%languages.length]&&
      text(r.text,8192)&&r.text.trim()&&hex(r.hash)&&typeof r.clipped==='boolean'&&
      Number.isInteger(r.tokens)&&r.tokens>0&&r.tokens<=s.limit)
  }
  return d
}

// Nothing leaves this object except the current pair and a local count.
// The public JSON includes every label. This hides names during reading,
// it does not try to prevent a visitor from inspecting the source data.
export function round(data,language,seed,flip=()=>Math.random()<.5){
  const locale=languages.indexOf(language)
  check(locale>=0&&data.seeds.includes(seed))
  const pairs=agents.map((name,i)=>{
    const r=data.runs[2*i+data.seeds.indexOf(seed)]
    const order=flip()?engines.slice():engines.slice().reverse()
    const answers=order.map(key=>r[key.toLowerCase()].answers[locale].text)
    const same=answers[0].trim()===answers[1].trim()
    const instructor=data.studio?.rows[i*languages.length+locale]
    return {prompt:data.cards[name][language],answers,same,member:name,engines:order,instructor}
  })
  return decisions(pairs,{Spyrm:0,Pythia:0})
}

export function challenge(data,language,flip=()=>Math.random()<.5){
  const locale=languages.indexOf(language)
  check(locale>=0&&data.school&&data.studio)
  const pairs=agents.map((name,i)=>{
    const index=i*languages.length+locale
    const rows={student:data.school.rows[index],teacher:data.studio.rows[index]}
    const order=flip()?['student','teacher']:['teacher','student']
    const answers=order.map(key=>rows[key].text)
    const clipped=order.map(key=>rows[key].clipped)
    const same=answers[0].trim()===answers[1].trim()
    return {prompt:data.cards[name][language],answers,same,member:name,engines:order,clipped,model:data.school.models[i]}
  })
  return decisions(pairs,{student:0,teacher:0})
}

function decisions(pairs,counts){
  const picked=pairs.map(()=>null)
  const score={done:0,...counts,tie:0,skipped:0,same:0}
  function view(i){
    const {prompt,answers,same,member,engines}=pairs[i]
    const front={prompt,same,answers:answers.slice()}
    if(!picked[i])return front
    const {instructor,model,clipped}=pairs[i]
    return {...front,member,engines:engines.slice(),picked:picked[i],instructor,
      ...(model?{model:{...model},clipped:clipped.slice()}:{})}
  }
  function decide(i,key){
    if(!Number.isInteger(i)||!pairs[i]||picked[i]||!['a','b','tie','show'].includes(key))return false
    const {same,engines}=pairs[i]
    if(same&&key!=='show')return false
    picked[i]=key
    const category=same?'same':key==='show'?'skipped':key==='tie'?'tie':engines[Number(key==='b')]
    score[category]++
    score.done++
    return true
  }
  function next(i){
    for(let n=1;n<=pairs.length;n++){
      const slot=(i+n)%pairs.length
      if(!picked[slot])return slot
    }
    return -1
  }
  return {view,decide,next,totals:()=>({...score})}
}

// A short recording ID is enough to detect a link from a different release.
// Its components never depend on the browser's answer order or local choices.
export function comparisonKey(data,lang,edition,index){
  const locale=languages.indexOf(lang)
  check(locale>=0&&['42','91','school'].includes(edition)&&
    Number.isInteger(index)&&index>=0&&index<agents.length)
  let rows
  if(edition==='school'){
    if(!data.school)return null
    rows=[data.school,data.studio].map(d=>d.rows[index*languages.length+locale])
  }else{
    const r=data.runs[2*index+data.seeds.indexOf(Number(edition))]
    rows=[r.spyrm,r.pythia].map(d=>d.answers[locale])
  }
  const id=[data.questions,...rows.map(a=>a.hash).sort()].map(h=>h.slice(0,12)).join('')
  return '#compare='+[lang,edition,index+1,id].join('.')
}

export function decodeComparison(hash){
  if(typeof hash!=='string')return null
  const m=/^#compare=([a-z]{2})\.(42|91|school)\.([1-6])\.[a-f0-9]{36}$/.exec(hash)
  return m&&languages.includes(m[1])?{lang:m[1],edition:m[2],index:Number(m[3])-1}:null
}
