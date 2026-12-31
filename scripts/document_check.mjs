// SPDX-License-Identifier: MIT
// The same TXT import and answer checks as Echo Library. No annotation is
// passed to the index or to a model.
import {readFileSync} from 'node:fs'
import {EvidenceIndex,checkedAnswer,evidenceFor,messagesFor} from '../public/library/evidence.mjs'
import {visibleReply} from '../public/library/reply.mjs'
import {nativePrompt} from '../library.mjs'
import {extract} from '../public/library/extract.mjs'
const data=JSON.parse(readFileSync(0,'utf8'))
if(process.argv[2]==='prepare'){
 const rows=[]
 for(const {lang,questions,files} of data){
   const base=await Promise.all(files.map(async(list,id)=>{
     const bytes=list.map(r=>r.text).join('\n\n')
     const doc=await extract(new File([bytes],'read-'+String(id).padStart(2,'0')+'.txt'))
     if(doc.parts.length!==list.length)throw Error('Expected one line per paragraph')
     return {...doc,id:String(id),parts:doc.parts.map((part,i)=>({...part,key:list[i].key}))}
   }))
   const add=docs=>{
     const index=new EvidenceIndex()
     for(const d of docs)index.add(d)
     return index
   }
   const all=add(base)
   for(const q of questions){
     const drop=new Set(q.remove)
     const docs=drop.size?base.map(d=>({...d,parts:d.parts.filter(p=>!drop.has(p.key))})):base
     const db=drop.size?add(docs):all
     const refs=db.lookup(q.question).map(r=>({...r,source:docs[+r.id].parts[r.index].key}))
     const short=evidenceFor(refs,true)
     const prompt=short.length?nativePrompt(messagesFor({question:q.question,references:short,lang,compact:true})):''
     rows.push({refs,prompt})
   }
 }
 console.log(JSON.stringify(rows))
}else if(process.argv[2]==='check'){
 const rows=data.map(({refs,question,raw,mode})=>{
   const passages=evidenceFor(refs,mode!=='span')
   const reply=mode==='span'?raw:visibleReply(raw)
   const answer=passages.length&&reply?checkedAnswer(reply,passages,question):null
   return {value:answer?.text||'',evidence:(answer?.indices||[]).map(i=>passages[i])}
 })
 console.log(JSON.stringify(rows))
}else throw Error('Expected prepare or check')
