// SPDX-License-Identifier: MIT
// All checks are local. Arithmetic requires a complete numeric equality.
// No expression is sent to an interpreter or a network service.
import {calculations} from './calculation.mjs'
export {arithmetic} from './calculation.mjs'
import {formats,validateFormat,inspectPresentation,presentation} from './format-checks.mjs'
const bounded=(n,lo,hi)=>Number.isInteger(n)&&n>=lo&&n<=hi
const normalize=text=>text.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim()

export function validateRules(input={}){
  if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Invalid draft settings.')
  if(Object.keys(input).some(k=>!['min','max','must','avoid','json','keys','bullets','paragraphs','start','end','place','at','from','term','uses','letterCase','noComma','numbers',...formats].includes(k)))throw Error('Unknown check.')
  const {min=0,max=0,must=[],avoid=[],json=false,keys=[],from=[],bullets=0,paragraphs=0,start='',end='',place='',at=0}=input
  const {term='',uses=0,letterCase='',noComma=false,numbers=[]}=input
  if(!['','upper','lower'].includes(letterCase)||typeof noComma!=='boolean'||!bounded(uses,0,32)||
    typeof term!=='string'||term.length>64||/[\r\n\0\uD800-\uDFFF]/u.test(term)||!!uses!==!!term.trim())
    throw Error('Choose a short term, a count and supported formatting.')
  if(!bounded(min,0,800)||!bounded(max,0,800)||(max&&max<min)||!bounded(bullets,0,32)||!bounded(paragraphs,0,32)||typeof json!=='boolean')
    throw Error('Use a valid word range and bullet count.')
  if([start,end,place].some(v=>typeof v!=='string'||v.length>96||/[\n\r\0\uD800-\uDFFF]/u.test(v)))
    throw Error('Use a short opening or ending.')
  if(!bounded(at,0,32)||!!at!==!!place.trim()||paragraphs&&at>paragraphs)throw Error('Set a phrase and a valid paragraph number.')
  if(((at||bullets||paragraphs||start.trim()||end.trim()||letterCase||noComma||uses)&&json)||(!json&&Array.isArray(keys)&&keys.length>0))throw Error('Choose compatible output checks.')
  const list=(values,exact=false)=>{
    if(!Array.isArray(values)||values.length>6||values.some(x=>typeof x!=='string'||!x.trim()||x.length>48||/[\r\n\0\uD800-\uDFFF]/u.test(x)))
      throw Error('Use up to six short phrases or keys per list.')
    const items=values.map(x=>x.trim())
    if(new Set(exact?items:items.map(normalize)).size!==items.length)throw Error('Remove duplicate checks.')
    return items
  }
  const rules={min,max,must:list(must),avoid:list(avoid),json,keys:list(keys,true),from:list(from),bullets,paragraphs,start:start.trim(),end:end.trim(),place:place.trim(),at,term:term.trim(),uses,letterCase,noComma,numbers:list(numbers,true)}
  Object.assign(rules,validateFormat(input,rules))
  if(rules.from.length&&(!json||rules.keys.length!==rules.from.length||
    rules.from.some(x=>/[:：]/.test(x))))throw Error('Give one source field per JSON key.')
  if(rules.numbers.some(key=>!rules.keys.includes(key)))throw Error('Select numeric fields from the required JSON keys.')
  const included=[...rules.must,rules.start,rules.end,rules.place,rules.term,...rules.keys]
  if(noComma&&included.some(v=>/[,，、]/u.test(v))||rules.term&&max&&rules.termMode!=='max'&&uses>max)
    throw Error('Incompatible output checks.')
  if(included.some(x=>rules.avoid.some(y=>normalize(x).includes(normalize(y)))))
    throw Error('Remove conflicting phrases.')
  return rules
}

export function requirements(r){
  const items=[]
  if(r.min)items.push('At least '+r.min+' words.')
  if(r.max)items.push('At most '+r.max+' words.')
  if(r.must.length)items.push('Include these exact phrases: '+JSON.stringify(r.must)+'.')
  if(r.avoid.length)items.push('Omit these strings: '+JSON.stringify(r.avoid)+'.')
  if(r.uses){
    let placement=''
    const units=r.bullets||r.paragraphs
    if(r.termMode!=='max'&&r.uses>1&&units>=r.uses){
      const indices=Array.from({length:r.uses},(_,i)=>1+Math.round(i*(units-1)/(r.uses-1)))
      placement=' Use it once in each of these '+(r.bullets?'bullets':'paragraphs')+' only: '+indices.join(', ')+'.'
    }
    const relation=r.termMode==='min'?'at least':r.termMode==='max'?'at most':'exactly'
    items.push('Use '+JSON.stringify(r.term)+' '+relation+' '+r.uses+' times. Only the exact word or phrase counts, not inflections or synonyms.'+placement)
  }
  items.push(...presentation(r))
  if(r.letterCase)items.push(r.letterCase==='upper'?'Use uppercase letters throughout.':'Use lowercase letters throughout.')
  if(r.noComma)items.push('Omit all commas.')
  if(r.paragraphs)items.push('Write exactly '+r.paragraphs+' paragraphs separated by a blank line. Do not add a title.')
  if(r.start)items.push('Begin the entire response with '+JSON.stringify(r.start)+'. No formatting before it.'+
    (r.bullets&&!/^[-*•]/.test(r.start)?' Put that opening on a separate line above the bullet list.':''))
  if(r.at)items.push('First use '+JSON.stringify(r.place)+' in paragraph '+r.at+'. Do not mention that phrase earlier.')
  if(r.end)items.push('The final characters must be exactly '+JSON.stringify(r.end)+' with no added punctuation, formatting or text after them.')
  if(r.bullets)items.push('Exactly '+r.bullets+' bullet lines. Start each with "- ".')
  if(r.json)items.push('Return one valid JSON object without commentary or Markdown.'+
    (r.keys.length?' Use only these keys in this order: '+JSON.stringify(r.keys)+'.':''))
  if(r.numbers?.length)items.push('Give these values as JSON numbers without quotation marks. '+JSON.stringify(r.numbers))
  if(r.from.length)items.push('Copy the value of each named source field without editing it. '+
    JSON.stringify(r.keys.map((key,i)=>({key,source:r.from[i]}))))
  return items.join('\n')
}

// JSON.parse collapses duplicate keys and reorders integer-like keys. Track
// source order separately, keeping strings and nested structures intact.
export function objectKeys(text){
  let parsed
  try{parsed=JSON.parse(text)}catch{return null}
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))return null
  let depth=0
  const keys=[],levels=[]
  for(let i=0;i<text.length;i++){
    const c=text[i]
    if(c==='{'||c==='['){levels.push(new Set());depth++}
    else if(c==='}'||c===']'){levels.pop();depth--}
    else if(c==='"'){
      const start=i
      while(++i<text.length&&text[i]!=='"')if(text[i]==='\\')i++
      let next=i+1
      while(next<text.length&&/\s/.test(text[next]))next++
      if(text[next]===':'){
        const k=JSON.parse(text.slice(start,i+1))
        if(levels.at(-1).has(k))return null
        levels.at(-1).add(k)
        if(depth===1)keys.push(k)
      }
    }
  }
  return keys
}

const segmenter=new Intl.Segmenter('en',{granularity:'word'})
// For an extractive task the user can map each output key to a source
// label. Read literal labels rather than compiling user-supplied patterns.
export function sourceValues(source,r){
  const lines=source.split(/\r?\n/u)
  return r.from.map(label=>{
    const hits=[]
    for(const line of lines){
      const i=line.search(/[:：]/u)
      if(i>0&&normalize(line.slice(0,i))===normalize(label))hits.push(line.slice(i+1).trim())
    }
    if(hits.length!==1||!hits[0])throw Error('Each source field must appear once on its own line.')
    return hits[0]
  })
}

// Match literal, non-overlapping occurrences. Respect Unicode word
// boundaries so "rain" does not count in "train". No dynamic regexes.
function frequency(text,phrase){
  if(!normalize(phrase))return 0
  const word=[...segmenter.segment(text)]
  const edges=new Set([text.length,...word.map(s=>s.index)])
  const query=normalize(phrase)
  let found=0
  for(let i=0;i<text.length;){
    const pos=text.indexOf(query,i)
    if(pos<0)break
    if(edges.has(pos)&&edges.has(pos+query.length)){
      found++
      i=pos+query.length
    }else i=pos+1
  }
  return found
}

export function occurrences(text,phrase){
  return frequency(normalize(text),phrase)
}

// Literal tripwires, not a factuality verdict. A translation, a calculated
// total or a numbered list can legitimately introduce new terms.
const timeTerms=/(?<![\p{L}\p{M}])(?:today|yesterday|tomorrow|(?:this|next|last) (?:week|month|year)|(?:mon|tues|wednes|thurs|fri|satur|sun)day|hari ini|kemarin|besok|(?:pekan|minggu|bulan|tahun) (?:ini|lalu|depan)|senin|selasa|rabu|kamis|jumat|sabtu|hoy|ayer|mañana|lunes|martes|miércoles|jueves|viernes|sábado|domingo|aujourd['’]hui|hier|demain|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|heute|gestern|morgen|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|hoje|ontem|amanhã|(?:segunda|terça|quarta|quinta|sexta)-feira)(?![\p{L}\p{M}])|今日|明日|昨日|先週|来週|오늘|내일|어제|今天|明天|昨天|下周|上周/giu
const digits=/\p{Nd}+(?:[.,]\p{Nd}+)*/gu
export function additions(text,source){
  const result=[]
  for(const pattern of [digits,timeTerms]){
    const known=new Set((source.normalize('NFKC').match(pattern)||[]).map(normalize))
    for(const value of text.normalize('NFKC').match(pattern)||[]){
      const token=normalize(value)
      if(known.has(token))continue
      known.add(token)
      result.push(value.slice(0,50))
      if(result.length>=8)return result
    }
  }
  return result
}

export function inspectDraft(text,r,math=false,source='',style=''){
  const words=Array.from(segmenter.segment(text)).filter(w=>w.isWordLike).length
  const chars=Array.from(text).length
  const folded=normalize(text)
  const checks=[]
  const push=(id,ok,detail)=>checks.push({id,ok,detail})
  if(r.min)push('min',words>=r.min,r.min)
  if(r.max)push('max',words<=r.max,r.max)
  for(const item of r.must)push('must',folded.includes(normalize(item)),item)
  for(const item of r.avoid)push('avoid',!folded.includes(normalize(item)),item)
  if(r.uses){
    const count=frequency(folded,r.term)
    const enough=r.termMode==='min'?count>=r.uses:r.termMode==='max'?count<=r.uses:count===r.uses
    const sign=r.termMode==='min'?'≥ ':r.termMode==='max'?'≤ ':''
    push('term',enough,r.term+' · '+count+' / '+sign+r.uses)
  }
  if(r.letterCase){
    const target=r.letterCase==='upper'?text.toUpperCase():text.toLowerCase()
    push(r.letterCase,text===target&&text.toLowerCase()!==text.toUpperCase(),'')
  }
  inspectPresentation(text,r,push)
  if(r.noComma)push('noComma',!/[,，、]/u.test(text),'')
  if(r.paragraphs||r.at){
    const paragraphs=text.trim().split(/(?:\r?\n[ \t]*){2,}|\u2029/u).filter(Boolean)
    if(r.paragraphs)push('paragraphs',paragraphs.length===r.paragraphs,paragraphs.length+' / '+r.paragraphs)
    if(r.at){
      const first=paragraphs.findIndex(p=>normalize(p).includes(normalize(r.place)))+1
      push('place',first===r.at,r.place+' · '+(first||'—')+' / '+r.at)
    }
  }
  if(r.start)push('start',folded.startsWith(normalize(r.start)),r.start)
  if(r.end)push('end',folded.endsWith(normalize(r.end)),r.end)
  if(r.bullets){
    const count=(text.match(/^[ \t]*[-*•][ \t]+\S/gm)||[]).length
    push('bullets',count===r.bullets,count+' / '+r.bullets)
  }
  if(r.json){
    const keys=objectKeys(text)
    push('json',!!keys,'')
    if(r.keys.length)push('keys',JSON.stringify(keys)===JSON.stringify(r.keys),r.keys.join(', '))
    const record=keys&&JSON.parse(text)
    for(const key of r.numbers||[])
      push('numberField',!!record&&Object.hasOwn(record,key)&&Number.isFinite(record[key]),key)
    if(r.from.length){
      for(const [i,expected] of sourceValues(source,r).entries()){
        const key=r.keys[i]
        const got=record&&Object.hasOwn(record,key)?record[key]:null
        const supported=typeof got==='string'||Number.isSafeInteger(got)
        const matches=supported&&String(got)===expected
        push('copiedField',matches,r.from[i]+' → '+key)
        // Only expose a mismatch in this private response. An invalid
        // object cannot be attributed reliably to individual fields.
        if(!matches&&record)checks.at(-1).copy={source:expected,
          received:typeof got==='string'||Number.isFinite(got)?got:null}
      }
    }
  }
  if(style==='letter'||style==='notes'){
    const extra=additions(text,source)
    if(extra.length)push('unsourced',false,extra.join(' · '))
    // Flag only unrequested mail-merge blanks. Keep quoted brackets,
    // citations, JSON arrays and explicit templates available.
    if(!r.blanks&&!/(?:template|placeholder|fill[- ]in|plantilla|modèle|vorlage|modelo|templat|テンプレート|서식|模板)/iu.test(source)){
      const blanks=text.match(/\[[^\[\]\r\n]{1,68}\]|\{\{[^{}\r\n]{1,68}\}\}/gu)||[]
      const missing=blanks.filter(s=>!source.includes(s)&&
        /(?:name|recipient|sender|company|address|location|insert|date|phone|email|nombre|destinatario|apellido|prénom|votre nom|votre adresse|firma|empfänger|nome|alamat|nama|penerima|tanggal|宛名|お名前|氏名|日付|이름|성명|날짜|姓名|收件人|日期)/iu.test(s))
      if(missing.length)push('unfilled',false,[...new Set(missing)].slice(0,4).join(' · '))
    }
  }
  const steps=math?calculations(text):null
  const estimates=[]
  if(steps)for(const {ok,line,rounded,...info} of steps.records){
    const check={id:'equation',ok,detail:line,...info}
    if(rounded)estimates.push(check)
    else checks.push(check)
  }
  return {words,chars,checks,failed:checks.filter(c=>!c.ok).length,...(steps?{unchecked:steps.skipped,estimates}:{})}
}

// Build only from validated key names and numeric field selections.
// A quoted GBNF literal contains a second, independently quoted JSON
// string. No source values or example answers enter the grammar.
export function objectColumns(r,fields=[]){
  if(!r.json||!r.keys.length)return []
  return r.keys.map((key,i)=>{
    const literal=fields[i]
    const type=r.numbers.includes(key)?'number':
      literal!==undefined&&(String(Number(literal))!==literal||!Number.isSafeInteger(Number(literal)))?'string':'value'
    return {key,type}
  })
}

export function objectGrammar(r,fields=[]){
  const columns=objectColumns(r,fields).map(({key,type})=>JSON.stringify(JSON.stringify(key))+' ws ":" ws '+type)
  if(!columns.length)return null
  return 'root ::= "{" ws '+columns.join(' ws "," ws ')+' ws "}"\n'+String.raw`ws ::= [ \t\n\r]?
string ::= "\"" ([^"\\\x00-\x1F] | "\\" (["\\/bfnrt] | "u" [0-9a-fA-F]{4}))* "\""
number ::= "-"? ("0" | [1-9] [0-9]*) ("." [0-9]+)? ([eE] [-+]? [0-9]+)?
value ::= string | number | "true" | "false" | "null" | object | array
pair ::= string ws ":" ws value
object ::= "{" ws (pair (ws "," ws pair)* ws)? "}"
array ::= "[" ws (value (ws "," ws value)* ws)? "]"`
}
