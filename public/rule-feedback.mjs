// SPDX-License-Identifier: MIT
import {validateRules} from '../engine/draft.mjs'

// Only explain rules that the service itself would reject. The UI has
// already parsed the lists and removed checks hidden by the JSON switch.
export function draftConflict(r){
  try{validateRules(r);return null}catch{}
  const problem=(key,...fields)=>({key,fields})
  const fold=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim()
  if(r.max&&r.min>r.max)return problem('wordBounds','max','min')
  if(!!r.at!==!!r.place?.trim())return problem('placeBoth',...r.at?['place','at']:['at','place'])
  if(r.paragraphs&&r.at>r.paragraphs)return problem('placeBounds','at','paragraphs')
  if(!!r.uses!==!!r.term?.trim())return problem('termBoth',...r.uses?['term','uses']:['uses','term'])
  for(const name of ['must','avoid','keys','from','numbers']){
    const items=r[name]||[]
    if(items.length>6||items.some(x=>x.length>48))return problem('listBounds',name)
    const exact=name==='keys'||name==='numbers'
    if(new Set(items.map(x=>exact?x.trim():fold(x))).size!==items.length)return problem('repeatedItem',name)
  }
  if(r.heading&&r.paragraphs)return problem('headingConflict','heading','paragraphs')
  if(r.quoted){
    if(r.start?.trim()&&!r.start.trim().startsWith('"'))return problem('quoteConflict','start','quoted')
    if(r.end?.trim()&&!r.end.trim().endsWith('"'))return problem('quoteConflict','end','quoted')
  }
  if(r.from?.some(x=>/[:：]/u.test(x)))return problem('fieldPunct','from')
  if(r.from?.length&&r.from.length!==r.keys?.length)return problem('fieldOrder','from','keys')
  if(r.numbers?.some(x=>!r.keys?.includes(x)))return problem('numberName','numbers','keys')
  if(r.max&&r.uses>r.max&&r.termMode!=='max')return problem('termLimit','uses','max')
  for(const field of ['must','start','end','place','term','keys']){
    const words=[].concat(r[field]||[])
    if(r.noComma&&words.some(x=>/[,，、]/u.test(x)))return problem('commaConflict',field,'noComma')
    if(r.avoid?.some(a=>words.some(b=>fold(b).includes(fold(a)))))return problem('blockedText','avoid',field)
  }
  return problem('invalid')
}
