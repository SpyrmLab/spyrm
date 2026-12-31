// SPDX-License-Identifier: MIT
import {exactValue} from './calculation.mjs'
import {inspectDraft,requirements,validateRules} from './draft.mjs'

// A single request to the local instructor picks the operations. It is
// never handed a calculator result or an expected answer.
export const formulaGrammar='root ::= "?" | [0-9()+*/. -]+'
export const formulaDirection='Convert this quantity problem to ONE arithmetic expression that gives the requested value. Copy numeric operands from the question. Use only + - * / and parentheses. Show operations, no intermediate values, equals sign, unit, prose or answer. Output ? if ambiguous, incomplete, or impossible with those operations.'

export function calculateProposal(prompt,answer){
  // Separated thousands and decimal commas are locale-dependent. Abstain
  // rather than silently changing scale. Decimal points use ASCII syntax.
  if(typeof answer!=='string'||answer.length>120||/\d,\d|\d\s+\d|\d[eE][+-]?\d|[.]\d{3}\b/u.test(prompt))return null
  const literals=new Set(prompt.match(/\d+(?:\.\d+)?/g))
  if(/%/.test(prompt))literals.add('100')
  const formula=answer.trim()
  if(/\d\s+\d/u.test(formula))return null
  if(!/[\d)]\s*[+*/-]/u.test(formula))return null
  if((formula.match(/\d+(?:\.\d+)?/g)||[]).some(n=>!literals.has(n)))return null
  const value=exactValue(formula)
  return value===null?null:formula+' = '+value
}

export function guidedCount(r){
  if(r.json||r.bullets||r.heading||r.postscript||r.paragraphs===1||r.paragraphs>6||r.at>6)
    throw Error('Choose 2–6 prose paragraphs without a list, heading or postscript.')
  return r.paragraphs||Math.max(4,r.at,Math.ceil(r.min/135))
}

const words=text=>inspectDraft(text,validateRules()).words
const bytes=text=>Buffer.byteLength(text.replaceAll('<|','‹|').replaceAll('|>','|›'))
function context(previous,capacity){
  // Include as much recent text as possible, starting on a word boundary.
  if(bytes(previous)<=capacity)return previous
  let chunk='',size=0
  const parts=Array.from(previous)
  for(let i=parts.length-1;i>=0;i--){
    size+=bytes(parts[i])
    if(size>capacity-8)break
    chunk=parts[i]+chunk
  }
  return '…'+chunk.replace(/^\S+\s+/u,'')
}

export function sectionPrompt({prompt,r,kind,guide},paragraphs){
  const index=paragraphs.length+1,total=guidedCount(r),previous=paragraphs.join('\n\n')
  const done=words(previous),left=total-index+1
  const target=r.max?(r.min?(r.max+r.min)/2:r.max*.86):r.min?r.min*1.12:total*90
  const aim=Math.max(8,Math.min(180,Math.round((target-done)/left)))
  const fiction=kind==='fiction',end=index===total
  const step=index===1?(fiction?'Establish the setting, protagonist and stakes.':'Introduce the subject with a concrete example.'):
    end?(fiction?'Resolve the choice and show its consequence.':'Finish with a practical, specific conclusion.'):
    fiction?'Develop the conflict through one new action. Leave room for the ending.':
      'Develop the next distinct point in the requested order. Include a concrete detail. Leave the conclusion for later.'
  const placement=r.at===index?'Introduce the phrase '+JSON.stringify(r.place)+' here.':
    r.at>index?'Do not use '+JSON.stringify(r.place)+' yet.':''
  const missing=r.must.filter(s=>!previous.toLowerCase().includes(s.toLowerCase())&&
    !(r.at>index&&s.toLowerCase().includes(r.place.toLowerCase())))
  const instructions=[
    'Write ONLY paragraph '+index+' of '+total+' as a single block of about '+aim+' words. Use roughly '+Math.max(1,Math.round(aim/17))+' sentences. No title, numbering, labels or recap.',
    step,
    previous?'Continue the previous text. Keep the same point of view, tense, facts and names. Do not repeat earlier sentences.':'',
    placement,
    missing.length?'Still needed in this piece: '+JSON.stringify(missing)+'.':'',
    index===1&&r.start?'Start exactly with '+JSON.stringify(r.start)+'.':'',
    end&&r.end?'End exactly with '+JSON.stringify(r.end)+'.':'',
    guide?.hint,
    'Stop after this one paragraph of about '+aim+' words.'
  ].filter(Boolean).join('\n')
  // The model sees only the local quota. Repeating the global word budget
  // here often makes small models generate a whole piece in every call.
  const persistent=requirements({...r,min:0,max:0,paragraphs:0,at:0,must:[],start:'',end:''})
  const brief='Context for this paragraph of the '+kind+'\n'+prompt+'\n'+persistent+'\n'
  const room=4750-bytes(brief+instructions)
  if(room<350)throw Error('Shorten the brief or the checks to leave room for the previous paragraph.')
  const recent=context(previous,room)
  const request=brief+(previous?'\nPreviously written text\n'+recent+'\n\n':'\n')+instructions
  return {request,trimmed:recent!==previous}
}

// Each paragraph runs sequentially inside one generation lock. Never infer
// a missing paragraph when the user cancels or the model hits its budget.
export async function composeSections(options,run,progress,usage,signal){
  const total=guidedCount(options.r)
  const paragraphs=[]
  usage.guidance='sections'
  usage.sections=0
  usage.tokens=0
  for(let i=0;i<total;i++){
    signal.throwIfAborted()
    const {request,trimmed}=sectionPrompt(options,paragraphs)
    const normalize=text=>text.replace(/[\r\n]+/gu,' ').trim()
    const previous=paragraphs.length?paragraphs.join('\n\n')+'\n\n':''
    const stats={}
    const paragraph=normalize(await run(request,text=>progress(previous+normalize(text),i+1,total),stats))
    signal.throwIfAborted()
    if(!paragraph)throw Error('The model did not return a paragraph.')
    paragraphs.push(paragraph)
    usage.sections++
    usage.tokens=stats.tokens==null||usage.tokens===null?null:usage.tokens+stats.tokens
    usage.trimmed||=trimmed
    usage.clipped=!!stats.clipped
    if(usage.clipped)break
  }
  return paragraphs.join('\n\n')
}
