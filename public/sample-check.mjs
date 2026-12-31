// SPDX-License-Identifier: MIT
// Narrow observations on the six fixed gallery requests. These checks
// run only on the recorded text. They never feed a model or select one.
const es=typeof Intl.Segmenter==='function'?new Intl.Segmenter('es',{granularity:'sentence'}):null
const items=(text,pattern)=>text.split(pattern).filter(part=>part.trim()).length
const jsonObject=text=>{
  try{const o=JSON.parse(text);return !!o&&typeof o==='object'&&!Array.isArray(o)}
  catch{return false}
}
export function observations(agent,answer){
  const text=answer.trim()
  const count=(name,actual,expected)=>({name,value:actual+' / '+expected,ok:actual===expected})
  switch(agent){
    case 'Echo':
      return [count('twoParagraphs',items(text,/(?:\r?\n[ \t]*){2,}|\u2029/u),2),
        {name:'firstPronoun',ok:/\b(?:I|me|my|mine|myself|we|us|our|ours|ourselves)\b/iu.test(text)}]
    case 'Pip': {
      const stops=text.split(',').map(v=>v.trim())
      return [count('threeItems',stops.filter(Boolean).length,3),
        {name:'stops',ok:stops.join(',')==='North Key,Pelican Point,Reed Island'}]
    }
    case 'Mist': {
      // Recognize the literal fields inside a code fence separately.
      const body=text.replace(/^\x60{3}(?:json)?\s*([\s\S]*?)\s*\x60{3}$/i,'$1')
      const exact=/^\{\s*"year"\s*:\s*1964\s*,\s*"work"\s*:\s*"Harbour in Winter"\s*\}$/
      return [{name:'rawJson',ok:jsonObject(text)},{name:'orderedFields',ok:exact.test(body)}]
    }
    case 'Zip': {
      const token=text.match(/[-+−]?\d+(?:[.,]\d+)?/g)?.at(-1)
      return [{name:'lastValue',value:token||'—',ok:!!token&&Number(token)===45}]
    }
    case 'Drift':
      return [count('oneQuestion',text.match(/[?？]/gu)?.length||0,1),
        {name:'englishThanks',ok:/\b(?:thank|thanks|grateful|gratitude|appreciate)\b/iu.test(text)}]
    case 'Kip':
      return [count('threeSentences',(es?Array.from(es.segment(text)):text.split(/[.!?]+/u).map(segment=>({segment}))).filter(s=>/\p{L}/u.test(s.segment)).length,3)]
    default:return []
  }
}

// Keep the six public briefs fixed. The independent exam is optional
// and can fail to load without making these recordings unreadable.
export const briefs=[
  ['Echo','writing','en','Write a short story about the last light in an underwater city. Tell it in the first person, in two short paragraphs.'],
  ['Pip','lists','en','List only the three stops on the afternoon ferry, separated by commas.\n\nThe morning ferry runs to Finch Pier and Sail Bay. The afternoon ferry serves North Key, Pelican Point and Reed Island.'],
  ['Mist','brief','en','Title: Harbour in Winter\nArtist: Elena Ash\nDate: 1964\nMedium: Ink on paper\nClassification: Drawing\n\nOutput one JSON object. Use keys "year" and "work" in that order for Date and Title. The year must be a number. Omit the artist.'],
  ['Zip','math','en','A boat carries 6 boxes of 12 lanterns. At the first stop the crew unloads 18 lanterns. At the second stop they unload 9 more. How many lanterns are left on the boat?'],
  ['Drift','writing','en','Write a short letter to a lighthouse keeper. Thank her for guiding your boat through the fog. Ask her one question about the light.'],
  ['Kip','dialogue','es','En español, explica en tres frases por qué la Luna se ve diferente a lo largo del mes. Usa palabras sencillas.']
]
export function readSamples(data){
  const check=ok=>{if(!ok)throw Error('Invalid samples.')}
  const fields=(o,expected)=>check(o&&typeof o==='object'&&!Array.isArray(o)&&
    Object.keys(o).length===expected.length&&expected.every(k=>Object.hasOwn(o,k)))
  check(data?.format===1&&data.model==='Qwen2.5-0.5B-Instruct'&&data.reviewer==='Qwen3.5-4B'&&
    data.limit===768&&data.reviewLimit===768&&Array.isArray(data.rows)&&data.rows.length===briefs.length)
  const names=['format','model','reviewer','limit','reviewLimit','rows']
  if(Object.hasOwn(data,'outputLanguage')){
    check(data.outputLanguage==='auto')
    names.push('outputLanguage')
  }
  if(Object.hasOwn(data,'exam'))names.push('exam')
  fields(data,names)
  const cycles=new Set()
  for(const [i,row] of data.rows.entries()){
    fields(row,['name','task','lang','prompt','cycle','selected','answers'])
    const [name,task,lang,prompt]=briefs[i]
    check(row.name===name&&row.task===task&&row.lang===lang&&row.prompt===prompt&&
      Number.isSafeInteger(row.cycle)&&row.cycle>0&&!cycles.has(row.cycle)&&
      typeof row.selected==='boolean'&&Array.isArray(row.answers)&&row.answers.length===3)
    cycles.add(row.cycle)
    for(const a of row.answers){
      fields(a,['text','tokens','words','clipped','hash'])
      check(typeof a.text==='string'&&a.text.trim()&&a.text.length<=16000&&
        !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\uFFFD]|\p{Cs}|<\||\/Users\/|\.spyrm\//u.test(a.text)&&
        Number.isInteger(a.tokens)&&a.tokens>0&&a.tokens<=data.limit&&
        Number.isSafeInteger(a.words)&&a.words>=0&&typeof a.clipped==='boolean'&&(!a.clipped||a.tokens===data.limit)&&
        typeof a.hash==='string'&&/^[a-f0-9]{64}$/u.test(a.hash))
    }
  }
  return data
}

// A separate held-out exam is bound to the same six model choices as the
// recordings. Only summaries are shareable. In particular, never pass
// through the private batch files, prompts or free-text model responses.
export const examTasks = {
  writing:[48,'prose'], dialogue:[32,'prose'], external:[48,'exact'],
  brief:[112,'format'], math:[192,'number'], lists:[32,'exact'], reading:[128,'exact']
}
const focuses={Echo:'writing',Pip:'lists',Mist:'brief',Zip:'math',Drift:'writing',Kip:'dialogue'}
const baseHash='fdf756fa7fcbe7404d5c60e26bff1a0c8b8aa1f72ced49e7dd0210fe288fb7fe'
export function readExam({exam,rows}){
  function check(ok){if(!ok)throw Error('Incomplete or inconsistent agent exam.')}
  function keys(obj,names){
    check(obj&&typeof obj==='object'&&!Array.isArray(obj))
    check(Object.keys(obj).length===names.length&&names.every(n=>Object.hasOwn(obj,n)))
  }
  const digest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)
  const tasks=Object.keys(examTasks)
  const names=['Base',...Object.keys(focuses)]
  keys(exam,['inputs','answers','runs','fingerprint'])
  check(digest(exam.fingerprint)&&exam.inputs===592&&exam.answers===exam.inputs*names.length)
  check(Array.isArray(rows)&&rows.length===names.length-1)
  check(Array.isArray(exam.runs)&&exam.runs.length===names.length)
  const cycles=new Set(),weights=new Set()
  for(const [index,run] of exam.runs.entries()){
    keys(run,index?['name','cycle','selected','focus','weights','config','scores']:['name','weights','scores'])
    check(run.name===names[index]&&digest(run.weights)&&!weights.has(run.weights))
    weights.add(run.weights)
    if(index===0)check(run.weights===baseHash)
    else{
      const sample=rows[index-1]
      check(sample&&typeof sample==='object'&&!Array.isArray(sample))
      check(digest(run.config)&&run.weights!==baseHash&&Number.isSafeInteger(run.cycle)&&run.cycle>0)
      check(!cycles.has(run.cycle)&&typeof run.selected==='boolean')
      cycles.add(run.cycle)
      check(run.focus===focuses[run.name]&&run.name===sample.name&&run.cycle===sample.cycle&&
        run.focus===sample.task&&run.selected===sample.selected)
    }
    keys(run.scores,tasks)
    for(const task of tasks){
      const [count,metric]=examTasks[task],score=run.scores[task]
      const fields=['count','metric','passed','gained','lost','capped','same']
      if(metric==='prose')fields.push('nll')
      if(task==='math'||task==='brief')fields.push('strict')
      keys(score,fields)
      check(score.count===count&&score.metric===metric)
      if(metric==='prose')check(Number.isFinite(score.nll)&&score.nll>=0)
      for(const key of fields.slice(2)){
        if(key!=='nll')check(Number.isSafeInteger(score[key])&&score[key]>=0&&score[key]<=count)
      }
      if(Object.hasOwn(score,'strict'))check(score.strict<=score.passed)
      const base=exam.runs[0].scores[task]
      check(base.passed+score.gained-score.lost===score.passed)
      check(score.gained<=count-base.passed&&score.lost<=base.passed)
      check(score.same+score.gained+score.lost<=count)
      if(!index)check(score.same===count)
    }
  }
  return exam
}

// Repeat the release check in browsers that support Web Crypto. This
// detects stale or damaged text. It cannot attest to the model's origin.
export async function checkRecordedText(answers,subtle=globalThis.crypto?.subtle){
  if(!subtle)return false
  const encoder=new TextEncoder()
  const seen=new Map()
  for(const {hash,text} of answers){
    if(seen.has(hash)&&seen.get(hash)!==text)throw Error('Conflicting answer recording.')
    seen.set(hash,text)
  }
  const entries=Array.from(seen)
  for(let i=0;i<entries.length;i+=16){
    await Promise.all(entries.slice(i,i+16).map(async([hash,text])=>{
      const bytes=await subtle.digest('SHA-256',encoder.encode(text))
      const hex=Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('')
      if(hex!==hash)throw Error('Invalid answer recording.')
    }))
  }
  return true
}
