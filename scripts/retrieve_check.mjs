// SPDX-License-Identifier: MIT
// Search public paragraphs in memory. Correct means the excerpt came
// from the original paragraph and contains a literal annotated answer.
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {EvidenceIndex} from '../public/library/evidence.mjs'

const data=JSON.parse(readFileSync(0,'utf8'))
const score={},examples=[]
const [file,adapter,cohort,reserve]=process.argv.slice(2)
const digest=q=>createHash('sha256').update('Spyrm27/'+q[1]).digest('hex')
const codes={english:'en',indonesian:'id',korean:'ko'}
for(const language of Object.keys(data).sort()){
  const {paragraphs,prompts}=data[language]
  const docs=Array.from({length:10},(_,id)=>({id:String(id),parts:[]}))
  for(const hash of Object.keys(paragraphs).sort()){
    const d=docs[parseInt(hash.slice(-6),16)%docs.length]
    d.parts.push({text:paragraphs[hash],unit:'line',n:d.parts.length+1,hash})
  }
  const db=new EvidenceIndex()
  for(const d of docs)db.add(d)
  if(file&&codes[language]){
    const start=reserve?80:cohort?48:adapter?24:0
    const sample=prompts.slice().sort((a,b)=>digest(a).localeCompare(digest(b))).slice(start,start+(cohort?32:24))
    for(const [hash,question,answers] of sample){
      let refs=db.lookup(question).map(r=>({...r,right:docs[Number(r.id)].parts[r.index].hash===hash}))
      if(cohort==='--control')refs=refs.filter(r=>!r.right&&!answers.some(a=>r.quote.toLowerCase().includes(a.toLowerCase())))
      examples.push({lang:codes[language],question,answers,refs})
    }
  }
  let first=0,top4=0,located=0,blank=0
  for(const [hash,question,answers] of prompts){
    const refs=db.lookup(question)
    const belongs=r=>docs[Number(r.id)].parts[r.index].hash===hash
    const hit=refs.findIndex(r=>belongs(r)&&answers.some(a=>r.quote.includes(a)))
    if(!refs.length)blank++
    if(refs.some(belongs))located++
    if(hit===0)first++
    if(hit>=0)top4++
  }
  score[language]={paragraphs:Object.keys(paragraphs).length,questions:prompts.length,first,top4,located,blank}
}
if(file){
  const {measure}=await import('./retrieve_chat.mjs')
  score.chat=await measure(file,examples)
  if(adapter){
    score.trained=await measure(file,examples,adapter)
    score.paired={}
    for(const [idx,{lang,refs}] of examples.entries()){
      const group=score.paired[lang]??={questions:0,withExcerpts:0,exact:[0,0,0,0],span:[0,0,0,0],displayed:[0,0,0,0]}
      group.questions++
      if(refs.length)group.withExcerpts++
      // Both missed, base only, trained only, both succeeded.
      for(const key of ['exact','span','displayed']){
        const before=score.chat.hits[idx][key]?1:0
        const after=score.trained.hits[idx][key]?2:0
        group[key][before+after]++
      }
    }
    if(cohort)score.condition=cohort.slice(2)+(reserve?'-holdout':'')
    delete score.trained.hits
  }
  delete score.chat.hits
}
console.log(JSON.stringify(score))
