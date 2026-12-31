// SPDX-License-Identifier: MIT
// Extend the visible arithmetic review in the private Studio. Preserve the
// original stream, automatic repair decisions and historical benchmark metrics.
import {calculations} from '../engine/calculation.mjs'

const label=/^\\(?:text|mathrm)\{[\p{L}\p{M}][\p{L}\p{M}\p{N} '’]{0,72}\}\s*(?:=|:)\s*/u
const prose=/^(?:\p{Extended_Pictographic}\uFE0F?\s+)?(?:[-•*]\s+|\d{1,2}[.)]\s+)?(?:[\p{L}\p{M}][\p{L}\p{M} '’,.-]*[\p{L}\p{M}][.:,!?]?\s+)?$/u
const operator=/\b(?:times|per|plus|minus|by|to the power of|over|of|negative|positive|mod|squared|multiplied by|divided by|divided|square root of|percent|cubed|x)\s*$/iu
const tail=/^(?:[.!?,;])?(?:\s+[\p{L}\p{M}][\p{L}\p{M} '’,.-]*)?$/u
const continuation=/^\s*(?:tens?|hundreds?|thousands?|millions?|billions?|trillions?|to the power|squared|cubed|times|per|plus|minus|divided|over|multiplied|percent|pct|x|mod)\b/iu
const tokens={'\\times':'*','\\div':'/','\\cdot':'*','×':'*','÷':'/','·':'*','−':'-'}

// Convert only a closed subset of math notation. No commands are executed.
// Parentheses around both operands keep the fraction's original precedence.
function normalize(source){
  if(/\\(?:left|right)/u.test(source)){
    if(!/^([^\\]|\\(?!left|right))*\\left\s*\([^()]*\\right\s*\)([^\\]|\\(?!left|right))*$/u.test(source))return
    source=source.replace(/\\left\s*\(/u,'(').replace(/\\right\s*\)/u,')')
  }
  const signs=source.match(/[$€¥£₹]/gu)||[]
  if(new Set(signs).size>1||/[\d.)]\s*\\?[$€¥£₹]/u.test(source))return
  const result=source.replace(/\\(?:times|cdot|div)(?![a-zA-Z])|[×÷·−]/gu,v=>tokens[v])
    .replace(/\\?[$€¥£₹](?=\d)/gu,'')
    .replace(/\\(?:d?frac)\s*\{([0-9.,+\-*/() \t]{1,44})\}\s*\{([0-9.,+\-*/() \t]{1,44})\}/gu,
      (_,a,b)=>'(('+a+')/('+b+'))')
    .trim()
  if(!result||result.length>180||!/^[-+*/()=0-9., \t]+$/u.test(result)||
     /\d\s+\d|\d\s*\(|\)\s*[\d(]/u.test(result)||!/\d\s*[+*/-]|\)\s*[+*/-]/u.test(result))return
  const record=calculations(result).records[0]
  if(record&&record.start===0&&record.end===result.length)return record
}

function equation(raw){
  if(raw.length>480||!raw.includes('=')||!raw.includes('\\')||
    /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\uFFFD\u200B-\u200F\u202A-\u202E\u2066-\u2069]/u.test(raw))return
  let start=raw.length-raw.trimStart().length,stop=raw.trimEnd().length
  const braces=[...raw.matchAll(/\\[()[\]]/gu)]
  if(braces.length){
    if(braces.length!==2)return
    const [open,close]=braces
    if(!((open[0]==='\\('&&close[0]==='\\)')||(open[0]==='\\['&&close[0]==='\\]')))return
    const pre=raw.slice(start,open.index),post=raw.slice(close.index+2,stop)
    if(!prose.test(pre)||operator.test(pre)||!tail.test(post)||continuation.test(post))return
    start=open.index+2
    stop=close.index
  }else if(raw[stop-1]==='.'&&/\d/u.test(raw[stop-2]))stop--
  let source=raw.slice(start,stop)
  start+=source.length-source.trimStart().length
  source=source.trim()
  const prefix=source.match(label)?.[0]
  if(prefix){
    start+=prefix.length
    source=source.slice(prefix.length)
  }
  // Accept one result label, or the same explicit label on every term of
  // a sum. Never infer a conversion, scale or currency from the label.
  let length=source.length
  const suffix=source.match(/(?:\s*\\,)?\s*\\(?:text|mathrm)\{\s*([\p{L}]{1,32})\s*\}$/u)
  if(suffix){
    if(continuation.test(suffix[1])||/^(?:and|or|minus|squared|double|half|negative|positive|twice)$/iu.test(suffix[1])||/[$€¥£₹]/u.test(source))return
    const prior=source.slice(0,suffix.index).trimEnd()
    if(/\\(?:text|mathrm)\{/u.test(prior)){
      const terms=source.split(/[+=−-]/u)
      if(terms.length<3||terms.some(term=>{
        const m=term.trim().match(/^[\d,.]+\s*\\(?:text|mathrm)\{\s*([\p{L}]{1,32})\s*\}$/u)
        return !m||m[1]!==suffix[1]
      }))return
      source=source.replace(/\s*\\(?:text|mathrm)\{[^{}]*\}/gu,'')
    }else{
      length=prior.length
      source=prior
    }
  }
  const record=normalize(source)
  return record&&{...record,start,end:start+length}
}

export function checkNotation(draft){
  if(!draft?.stats?.unchecked||draft.text.length>32000||!draft.text.includes('\\'))return draft
  const {text,stats}=draft
  const rows=new Set([...stats.checks,...stats.estimates].filter(c=>c.id==='equation').map(c=>c.row))
  const added=[],near=[]
  let offset=0,row=0
  for(const raw of text.split('\n')){
    if(rows.size>=32||added.length+near.length>=stats.unchecked)break
    const from=offset
    offset+=raw.length+1
    row++
    if(rows.has(row))continue
    const result=equation(raw)
    if(!result)continue
    const {ok,rounded,mismatch,line,start,end}=result
    const check={id:'equation',detail:line,ok,mismatch,start:from+start,end:from+end,row}
    if(rounded)near.push(check)
    else added.push(check)
    rows.add(row)
  }
  if(!added.length&&!near.length)return draft
  const inOrder=(a,b)=>(a.row||0)-(b.row||0)
  return {...draft,stats:{...stats,checks:stats.checks.concat(added).sort(inOrder),
    estimates:stats.estimates.concat(near).sort(inOrder),unchecked:stats.unchecked-added.length-near.length,
    failed:stats.failed+added.filter(c=>!c.ok).length}}
}

// A badge can simplify a standalone fraction. Inside another operation
// its parentheses are significant. Keep the original detail for comparison.
export function displayEquation(line){
  return line.split('=').map(side=>side.trim()
    .replace(/\(\(([-\d.,]+)\)\/\(([-\d.,]+)\)\)/gu,'($1/$2)')
    .replace(/^\(([-\d.,]+)\/([-\d.,]+)\)$/u,'$1/$2')
    .replace(/\s*([*/])\s*/gu,(_,op)=>op==='*'?' × ':' ÷ ')
  ).join(' = ')
}
