// SPDX-License-Identifier: MIT
// When a single bullet has to change, keep the rest byte-for-byte.
// The model still writes the replacement. Nothing appends the keyword.
import {occurrences} from './draft.mjs'

export function repairLine(task,request,first,r){
  if(!['writing','dialogue','lists'].includes(task)||first.clipped||!r.uses||r.bullets<2||
     first.stats.failed!==1||!first.stats.checks.some(c=>c.id==='term'&&!c.ok))return null
  const {text}=first
  const diff=r.uses-occurrences(text,r.term)
  if(Math.abs(diff)!==1)return null
  const lines=[...text.matchAll(/^([ \t]*[-*•][ \t]+)(\S[^\r\n]*)$/gm)]
  if(lines.length!==r.bullets)return null
  const eligible=lines.filter(([full,marker,value])=>{
    const present=occurrences(value,r.term)
    if(diff>0?present!==0:present===0)return false
    if(r.start&&text.trimStart().startsWith(full.trimStart()))return false
    if(r.end&&text.trimEnd().endsWith(full.trimEnd()))return false
    return true
  })
  if(!eligible.length)return null
  const line=eligible.at(-1)
  const index=lines.indexOf(line)+1
  const start=line.index+line[1].length
  const value=line[2]
  const end=start+value.length
  const wanted=occurrences(value,r.term)+diff
  const prompt='Edit just item '+index+' in this draft. Use the same language, meaning and tone. '+
    'Return the replacement sentence on one line, with no list marker, quotes or explanation. '+
    'The other items cannot change.\nOriginal request\n'+request+'\nFull draft\n'+text+
    '\nItem to replace\n'+value+'\nIn your one-line response, include the exact expression '+
    JSON.stringify(r.term)+' '+wanted+' time(s). Only the literal form counts. Preserve all other details.'
  if(Buffer.byteLength(prompt)>5200)return null
  return {prompt,index,apply(answer){
    const replacement=answer.trim()
    if(!replacement||/[\n\r\u2028\u2029]|^[-*•]\s|^\d+[.)]\s/.test(replacement)||
       occurrences(replacement,r.term)!==wanted||replacement.length>Math.max(160,value.length*2))
      throw Error('Keep the original line.')
    return text.slice(0,start)+replacement+text.slice(end)
  }}
}

// Ask for a replacement question, never append punctuation to a statement.
const sentences=new Intl.Segmenter('en',{granularity:'sentence'})
export function repairClosing(task,request,first,r){
  if(!['writing','dialogue'].includes(task)||first.clipped||r.json||r.bullets||
     !/^[?？]$/u.test(r.end)||first.stats.failed!==1||
     !first.stats.checks.some(c=>c.id==='end'&&!c.ok))return null
  const text=first.text.trimEnd()
  const item=Array.from(sentences.segment(text)).at(-1)
  if(!item?.index||item.segment.length>640||/[\r\n\x60"“”「」«»]|^\s*(?:[-*•]|\d+[.)])\s/u.test(item.segment))return null
  const before=text.slice(0,item.index)
  const prompt='Do not repeat a question that already appears. Replace only the last sentence of this text with one natural, relevant question in the same language and voice. The rest of the text is fixed. Return only the new question, no quotes or explanation. End it with '+r.end+
    '\nContext\n'+before.slice(-2700)+'\nSentence to replace\n'+item.segment+'\nOne question in the original language:'
  if(Buffer.byteLength(prompt)>5200)return null
  return {prompt,closing:true,apply(answer){
    const next=answer.trim()
    if(before.toLowerCase().includes(next.toLowerCase())||!next.endsWith(r.end)||!/\p{L}/u.test(next)||/[\r\n\u2028\u2029]|^[-*•]\s/u.test(next)||
       next.length>Math.max(200,item.segment.length*2)||Array.from(sentences.segment(next)).length!==1)
      throw Error('Keep the original ending.')
    return before+next
  }}
}
