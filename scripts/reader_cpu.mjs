// SPDX-License-Identifier: MIT
// Feed both engines exactly the same template and excerpts. Neither is
// allowed to see the annotation. Keep per-question text off disk reports.
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {EvidenceIndex,checkedAnswer,evidenceFor,messagesFor} from '../public/library/evidence.mjs'
import {visibleReply} from '../public/library/reply.mjs'
import {nativePrompt} from '../library.mjs'
import {coach} from '../local.mjs'

const hash=s=>createHash('sha256').update(s).digest('hex')
export function prepare(groups){
  const cases=[]
  for(const [lang,{paragraphs,questions}] of Object.entries(groups)){
    const docs=Array.from({length:10},(_,id)=>({id:String(id),parts:[]}))
    for(const key of Object.keys(paragraphs).sort()){
      const d=docs[parseInt(key.slice(-6),16)%docs.length]
      d.parts.push({text:paragraphs[key],unit:'line',n:d.parts.length+1,key})
    }
    const db=new EvidenceIndex()
    for(const d of docs)db.add(d)
    for(const {source,question,answers} of questions){
      const refs=evidenceFor(db.lookup(question),true).map(r=>({...r,right:docs[Number(r.id)].parts[r.index].key===source}))
      const prompt=refs.length?nativePrompt(messagesFor({question,references:refs,lang,compact:true})):''
      cases.push({lang,question,refs,prompt,answers})
    }
  }
  return cases
}

export function score(cases,outputs){
  const names=Object.keys(outputs)
  if(!names.length||Object.values(outputs).some(rows=>rows.length!==cases.length))throw Error('Wrong number of predictions')
  const records=[]
  for(const [idx,{lang,question,refs,prompt,answers}] of cases.entries()){
    const contains=(s,a)=>s.toLowerCase().includes(a.toLowerCase())
    const norm=s=>s.toLowerCase().trim().replace(/[.!?。]$/,'')
    const located=refs.some(r=>r.right&&answers.some(a=>contains(r.quote,a)))
    const results={}
    for(const name of names){
      const reply=visibleReply(outputs[name][idx])
      const shown=refs.length&&reply?checkedAnswer(reply,refs,question):null
      const span=!!shown&&shown.indices.some(i=>refs[i].right&&answers.some(a=>
        contains(refs[i].quote,a)&&contains(shown.text,a)))
      const exact=span&&answers.some(a=>norm(a)===norm(shown.text))
      results[name]={displayed:!!shown,span,exact}
    }
    records.push({lang,promptHash:hash(prompt),sources:refs.length,located,results})
  }
  return records
}

// The optional instructor is a larger model and uses the operator's
// separate llama.cpp setup. Its results are kept out of the CPU comparison.
if(process.argv[2]==='instructor'){
  const cases=JSON.parse(readFileSync(0,'utf8'))
  const instructor=[]
  for(const {lang,question,refs,prompt} of cases){
    let text=''
    if(refs.length){
      const messages=messagesFor({lang,question,references:refs,compact:true})
      if(prompt!==nativePrompt(messages))throw Error('Prompt mismatch.')
      text=await coach(messages,AbortSignal.timeout(240000),128)
    }
    instructor.push(text)
    console.error('Instructor',instructor.length,'/',cases.length)
  }
  console.log(JSON.stringify(score(cases,{instructor})))
}else if(process.argv[2]==='browser'){
  const {measure,scoreCatalog}=await import('./retrieve_chat.mjs')
  const cases=JSON.parse(readFileSync(0,'utf8'))
  const control=cases.map(c=>({...c,refs:c.refs.filter(r=>!r.right&&
    !c.answers.some(a=>r.quote.toLowerCase().includes(a.toLowerCase())))}))
  const answer=await measure(process.argv[3],cases,undefined,true)
  const empty=await measure(process.argv[3],control,undefined,true)
  console.log(JSON.stringify(scoreCatalog(answer,empty,cases.map(c=>c.lang))))
}else if(process.argv[2]==='prepare'||process.argv[2]==='score'){
  const data=JSON.parse(readFileSync(0,'utf8'))
  console.log(JSON.stringify(process.argv[2]==='prepare'?prepare(data):score(data.cases,data.outputs)))
}
