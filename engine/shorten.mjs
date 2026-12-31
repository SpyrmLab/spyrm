// SPDX-License-Identifier: MIT
import {inspectDraft} from './draft.mjs'

const sentences=new Intl.Segmenter('en',{granularity:'sentence'})
const words=new Intl.Segmenter('en',{granularity:'word'})
const count=s=>Array.from(words.segment(s)).filter(x=>x.isWordLike).length
const split=/(\r?\n(?:[ \t]*\r?\n)*|\u2029)/u

// A final period can break a literal ending. Offer only the removal
// of that period and ask the instructor to review the meaning. Do not
// alter ellipses, quotes, numbers, code, or any other characters.
function ending(request,first,r){
  if(!r.end||!first.stats.checks.some(c=>c.id==='end'&&!c.ok)||
     !/[\p{L}\p{M}]$/u.test(r.end)||!/[.。]$/u.test(first.text)||first.text.includes('`'))return null
  const text=first.text.slice(0,-1)
  const stats=inspectDraft(text,r)
  if(stats.failed||!text.toLowerCase().endsWith(r.end.toLowerCase()))return null
  const prompt='Check the literal ending of this draft. A removes only the final period to meet the exact ending. Choose A if that preserves the intended meaning, or X to keep the draft unchanged.\n'+
    JSON.stringify({request,draft:first.text,requiredEnding:r.end})+'\nChoose A or X.'
  if(Buffer.byteLength(prompt)>5300)return null
  return {prompt,grammar:'root ::= [AX]',pick:key=>key==='A'?{text,stats,period:true}:null}
}

// Sometimes the requested closing is already the penultimate sentence.
// Only consider dropping a short trailing sentence when every check holds.
function afterQuestion(request,first,r){
  if(!/^[?？]$/u.test(r.end)||!first.stats.checks.some(c=>c.id==='end'&&!c.ok)||r.bullets||first.text.includes('`'))return null
  const parts=Array.from(sentences.segment(first.text))
  if(parts.length<3)return null
  const last=parts.at(-1)
  const text=first.text.slice(0,last.index).trimEnd()
  if(!text.endsWith(r.end)||last.segment.length>Math.min(450,text.length/3)||/["“”«»「」]/u.test(last.segment))return null
  const stats=inspectDraft(text,r)
  if(stats.failed)return null
  const prompt='A writer was asked to end with a question. The draft adds a sentence after the final question. Choose A to remove just that trailing sentence if the text will still meet the brief and retain its meaning. Choose X to keep it if important facts would be lost.\n'+
    JSON.stringify({request,proposed:text,remove:last.segment})+'\nA or X'
  if(Buffer.byteLength(prompt)>5300)return null
  const removed=[{sentence:parts.length,text:last.segment.trim()}]
  return {prompt,grammar:'root ::= [AX]',pick:key=>key==='A'?{text,stats,removed}:key==='X'?{text,stats,removed,optional:true}:null}
}

// Offer complete, rule-preserving edits to the instructor. Only a single
// letter is generated. Never interpret model output as an index or code.
export function shortening(task,request,first,r){
  const {text,stats}=first
  if(!first.clipped&&!r.json&&['writing','dialogue'].includes(task)&&stats.failed===1){
    const offer=ending(request,first,r)??afterQuestion(request,first,r)
    if(offer)return offer
  }
  if(!['writing','dialogue'].includes(task)||r.json||r.bullets||first.clipped||
    stats.failed!==1||!stats.checks.some(c=>c.id==='max'&&!c.ok)||
    stats.words>r.max*1.4||stats.words<24||Buffer.byteLength(request+text)>4800||
    /^(?:[ \t]*[-*•#]|[ \t]*\d+\.[ \t])|\x60{3}/m.test(text))return null
  const parts=text.split(split)
  const source=[],lines=[]
  for(const [line,s] of parts.entries()){
    if(line%2)continue
    const row=Array.from(sentences.segment(s),({segment})=>{
      const item={id:source.length+1,segment,n:count(segment),line}
      source.push(item)
      return item
    })
    lines[line]=row
  }
  if(source.length<3||source.length>48)return null
  const eligible=source.slice(1,-1).filter(x=>x.n>1&&lines[x.line].length>1&&
    !/["“”«»「」『』]|https?:\/\//u.test(x.segment)&&/[.!?。！？]\s*$/u.test(x.segment))
  const need=stats.words-r.max,limit=stats.words-Math.max(r.min,Math.floor(r.max*.72))
  const options=[]
  // Bounded search keeps work on the server event loop small. A removed
  // sentence may never be the last surviving sentence on its line.
  let pool=[{cuts:[],n:0,cost:0}]
  for(const item of eligible){
    const added=[]
    for(const entry of pool){
      const n=entry.n+item.n
      if(entry.cuts.length>=6||n>limit)continue
      const line=lines[item.line]
      const taken=entry.cuts.filter(s=>s.line===item.line).length
      if(line.length<=taken+1)continue
      const cost=entry.cost+1+(item===line[0]?3:0)+taken*2
      const next={cuts:[...entry.cuts,item],n,cost}
      if(n>=need)options.push(next)
      else added.push(next)
    }
    pool=pool.concat(added).sort((a,b)=>a.cost-b.cost||b.n-a.n).slice(0,128)
  }
  if(!options.length)return null
  const score=o=>o.cost+(o.n-need)*.08
  const edits=new Map()
  for(const {cuts} of options.sort((a,b)=>score(a)-score(b)).slice(0,36)){
    const value=parts.map((p,i)=>i%2?p:lines[i].filter(x=>!cuts.includes(x)).map(x=>x.segment).join('').trimEnd()).join('')
    const measured=inspectDraft(value,r)
    if(measured.failed)continue
    const key='ABCDEF'[edits.size]
    edits.set(key,{text:value,stats:measured,removed:cuts.map(x=>({sentence:x.id,text:x.segment.trim()}))})
    if(edits.size===6)break
  }
  if(!edits.size)return null
  const prompt='Select one edit that preserves the meaning, facts, voice and ending. '+
    'Avoid dangling references. Each option removes only the listed sentences. Every option meets the word count. '+
    'Reply with just its letter, or X to keep the original if every edit breaks the meaning.\nOriginal brief\n'+
    request+'\nNumbered draft\n'+parts.map((p,i)=>i%2?p:lines[i].map(x=>'['+x.id+'] '+x.segment).join('')).join('')+
    '\nOptions\n'+Array.from(edits,([key,e])=>key+' remove '+e.removed.map(x=>x.sentence).join(', ')).join('\n')+
    '\nX keep original\nLetter'
  if(Buffer.byteLength(prompt)>5300)return null
  const grammar='root ::= ['+Array.from(edits.keys()).join('')+'X]'
  return {prompt,grammar,pick:key=>edits.get(key.trim())||null}
}
