// SPDX-License-Identifier: MIT
// Use the same document question framing as the browser and native Qwen.
import {readFileSync} from 'node:fs'
import {messagesFor,words} from '../public/library/evidence.mjs'
import {nativePrompt} from '../library.mjs'
const batch=JSON.parse(readFileSync(0,'utf8'))
if(process.argv.includes('--neighbors')){
  const vocab=batch.map(({passage})=>new Set(words(passage)))
  for(const [i,row] of batch.entries()){
    const query=[...new Set(words(row.question))]
    const peers=[]
    for(const [j,other] of batch.entries()){
      if(i===j||row.lang!==other.lang||other.passage.toLowerCase().includes(row.answer.toLowerCase()))continue
      let score=0
      for(const word of query)if(vocab[j].has(word))score++
      peers.push({score,passage:other.passage})
    }
    if(process.argv.includes('--contrasts')){
      // Same prompt, same number of snippets, exactly one passage changed.
      // The model must inspect the evidence, not just the question or its length.
      const count=[1,2,3,4,1,2][row.pos%6]
      const max=count<3?520:row.lang==='ko'?170:300
      const other=peers.sort((a,b)=>b.score-a.score).slice(0,count).map(p=>
        p.passage.slice(0,max).replace(/[\ud800-\udbff]$/,''))
      if(other.length!==count)throw Error('Too few distractors')
      // Rotate the negative subset so all context sizes occur in both classes.
      if(!process.argv.includes('--mixed')||row.pos%3===Math.floor(row.pos/6)%3)row.absent=other.slice()
      const at=Math.floor(row.pos/6)%count
      other[at]=row.passage
      row.excerpts=other
      continue
    }
    const count=row.pos%12===7?1:row.pos%4
    const max=row.lang==='ko'?188:330
    row.excerpts=peers.sort((a,b)=>b.score-a.score).slice(0,count).map(p=>
      p.passage.slice(0,max).replace(/[\ud800-\udbff]$/,''))
    if(row.pos%12===7)row.answer='UNKNOWN'
    else row.excerpts.splice(row.pos%3===0?row.excerpts.length:0,0,row.passage)
  }
}
for(const {lang,question,excerpts,answer,absent} of batch){
  const references=excerpts.map(quote=>({quote}))
  const prompt=nativePrompt(messagesFor({lang,question,references}))
  console.log(JSON.stringify({prompt,completion:answer}))
  if(absent){
    const missing=nativePrompt(messagesFor({lang,question,references:absent.map(quote=>({quote}))}))
    if(missing===prompt)throw Error('The prompt must change when evidence is removed.')
    console.log(JSON.stringify({prompt:missing,completion:'UNKNOWN'}))
  }
}
