// SPDX-License-Identifier: MIT
// Train and evaluate only the official training split. Keep the order of
// the source languages balanced even when working with smaller batches.
import {guessLanguage} from './output-language.mjs'
const instructions={
  id:'Jawab pertanyaan ini hanya dengan menyalin potongan teks yang tepat dari bacaan. Jangan menambah kata apa pun.',
  ko:'다음 글에서 정답에 해당하는 부분만 그대로 복사하세요. 다른 말은 덧붙이지 마세요.',
  en:'Answer the question with only the shortest exact quote from the passage. Do not add any words.',
  es:'Responde únicamente con el fragmento exacto del texto que contesta la pregunta.',
  pt:'Responda apenas com o trecho exato do texto que responde à pergunta.',
  fr:'Réponds uniquement par un court extrait exact du texte qui répond à la question.',
  de:'Antworte nur mit der genauen Textstelle, die die Frage beantwortet.',
  zh:'请只摘录原文中能回答问题的部分，不要添加任何词语。',
  ja:'質問の答えになる部分だけを本文からそのまま抜き出してください。'
}
export const readingExample={
  passage:'Pagi ini kapal pertama meninggalkan dermaga utara pada pukul 08.15. Karena kabut, kapal berikutnya baru berangkat pada pukul 10.40. Kedua kapal membawa buku untuk perpustakaan pulau.',
  question:'Kapan kapal berikutnya berangkat?'
}
export function readingLesson(data,articles){
  const pairs=group=>{
    if(!group?.id?.length||group.id.length!==group.ko?.length)throw Error('Unbalanced reading sources.')
    return group.id.flatMap((r,i)=>[r,group.ko[i]])
  }
  return {train:[...pairs(data.reading),...articles?.train??[]],
    validation:[...pairs(data.validation),...articles?.validation??[]],
    review:[...pairs(data.review),...articles?.review??[]]}
}

// Fixed quotas avoid silently discarding longer, two-source questions
// when the agent chooses the compact pool. Every complete visit advances
// the cursor by the same amount whether it chose compact or full.
export function readingBatch(data,choice,visit){
  const english=data.some(r=>r.lang==='en')
  function take(lang,n,kind){
    const base=data.filter(r=>r.lang===lang&&(!kind||r.kind===kind))
    if(base.length<n)throw Error('Incomplete reading rotation.')
    const first=visit*n%base.length
    const rotated=base.slice(first).concat(base.slice(0,first)).slice(0,n)
    if(choice!=='compact')return rotated
    const len=r=>r.question.length+r.answer.length
    return rotated.sort((a,b)=>len(a)-len(b)).slice(0,Math.ceil(n*.8))
  }
  const n=english?40:64
  const id=take('id',n),ko=take('ko',n)
  const rows=id.flatMap((r,i)=>[r,ko[i]])
  if(english){
    const a=take('en',24,'bridge'),b=take('en',24,'comparison')
    rows.push(...a.flatMap((r,i)=>[r,b[i]]))
  }
  return rows
}
export function readingRequest(question,passage){
  if(typeof question!=='string'||!question.trim()||question.length>500||
    typeof passage!=='string'||!passage.trim()||passage.length>2200||
    [passage,question].some(s=>/[\0\uD800-\uDFFF]/u.test(s)))throw Error('Enter a question and a short passage.')
  const language=guessLanguage(question)||guessLanguage(passage)||'en'
  return instructions[language]+'\n\n'+passage.trim()+'\n\n'+question.trim()
}

export const spanText=text=>text.normalize('NFC').replace(/\s+/gu,' ').trim().toLowerCase()

// An exact match proves that these characters are in the source. It says
// nothing about whether they answer the question. Preserve the actual text
// and identify the first occurrence in JavaScript string offsets.
export function locateQuote(source,answer){
  const phrase=answer.trim()
  const start=phrase?source.indexOf(phrase):-1
  return start<0?null:{start,end:start+phrase.length}
}

// A single example teaches the shape of the answer. It uses a fictional
// passage and contains no question from the training or evaluation files.
const direct='Please fill a short answer field. Copy just the answer itself as it appears in the text, typically a name, a date, a number, or a term. For a choice between two candidates give only the correct name. Omit surrounding sentence fragments, explanations, and quotation marks. No translation. If the source does not give the answer return ∅.'
const examples={
 en:'Passage\nBeacon — Beacon is a novel published in 1986.\nWind — Wind was published in 1979.\nQuestion\nWhich book was published earlier, Beacon or Wind?\nAnswer\nWind',
 id:'Bacaan\nPerpustakaan di pelabuhan dibuka tahun 1986.\nPertanyaan\nKapan perpustakaan dibuka?\nJawaban\n1986',
 ko:'본문\n바닷가 도서관은 1986년에 문을 열었다.\n질문\n도서관은 몇 년에 문을 열었나요?\n답\n1986년'
}
const parts={
 id:['Bacaan','Pertanyaan','Jawaban'],ko:['본문','질문','답'],en:['Passage','Question','Answer']
}
export function quotePrompt(question,passage){
  const fallback=readingRequest(question,passage)
  const language=guessLanguage(question)||guessLanguage(passage)||'en'
  const code=Object.hasOwn(parts,language)?language:'en'
  const [p,h,z]=parts[code]
  const body=p+'\n'+passage.trim()+'\n'+h+'\n'+question.trim()+'\n'+z+'\n'
  const request=direct+'\n\n'+examples[code]+'\n\n'+body
  if(Buffer.byteLength(request)<=5200)return request
  return Buffer.byteLength(direct+'\n\n'+body)<=5200?direct+'\n\n'+body:fallback
}

// Every position can start one quote. Every following character is
// optional, but it must be the next one in the passage. A linear chain
// represents all spans. U+2205 lets the instructor decline to guess.
export function spanMask(passage){
  if(typeof passage!=='string'||!passage.trim()||passage.length>2200||/[\0\uD800-\uDFFF]/u.test(passage))
    throw Error('Enter a short passage.')
  const chars=Array.from(passage)
  const names=chars.map((_,i)=>'p'+i)
  const anchors=names.filter((_,i)=>!/\s/u.test(chars[i]))
  // Encode the full alphabet, including quotes, CRLF, non-BMP characters
  // and grammar punctuation. The input can never insert a production.
  const literal=c=>{
    const n=c.codePointAt(0)
    return '"\\'+(n<=0xffff?'u':'U')+n.toString(16).padStart(n<=0xffff?4:8,'0')+'"'
  }
  return 'root ::= "∅" | '+anchors.join(' | ')+'\n'+chars.map((c,i)=>
    names[i]+' ::= '+literal(c)+(i+1<chars.length?' '+names[i+1]+'?':'')).join('\n')+'\n'
}
