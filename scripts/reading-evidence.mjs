// SPDX-License-Identifier: MIT
// Recheck the two instructor runs against the pinned source, before
// removing the raw text. Only hashes and marks belong in a public report.
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {locateQuote,quotePrompt,readingRequest,spanText} from '../engine/reading.mjs'

const split='5eb10d3696dcd987be05da8fcc0a3e84d9596e0b5199b6d4031979fd3a460c99'
const groups=['id','ko','bridge','comparison','present','absent']
const digest=text=>createHash('sha256').update(text).digest('hex')
const check=ok=>{if(!ok)throw Error('Inconsistent reading evidence.')}
const sources=['compose.mjs','engine/reading.mjs','engine/output-language.mjs'].map(name=>digest(readFileSync(new URL('../'+name,import.meta.url))))

function score(row,ref,original){
  const [,passage,question]=ref.question.split('\n\n')
  const request=(original?readingRequest:quotePrompt)(question,passage)
  const value=row.text.trim()
  const abstained=value==='∅'
  const quote=!abstained&&!!locateQuote(passage,value)
  const exact=spanText(value)===spanText(ref.answer)
  check(value&&row.key===ref.key&&row.input===digest(request)&&row.output===digest(row.text)&&
    quote===row.found&&typeof row.clipped==='boolean'&&Number.isSafeInteger(row.tokens)&&row.tokens>0&&row.tokens<=128)
  return {hash:row.output,exact,quote,abstained,clipped:row.clipped,tokens:row.tokens}
}

export function tally(rows,group,n=64){
  const part=rows.filter(r=>r.group===group)
  check(groups.includes(group)&&[24,64,192].includes(n)&&part.length===n&&new Set(part.map(r=>r.id)).size===n)
  for(const r of part)for(const item of [r.before,r.after]){
    check(['exact','quote','abstained','clipped'].every(k=>typeof item[k]==='boolean')&&
      !(item.abstained&&item.quote)&&(group==='absent'?item.abstained===item.exact:!item.abstained||!item.exact))
  }
  const counts=which=>Object.fromEntries(['exact','quote','abstained','clipped'].map(k=>[k,part.filter(r=>r[which][k]).length]))
  const diff=part.map(r=>Number(r.after.exact)-Number(r.before.exact))
  // Two question pairs per SQuAD article. Draw the two rows from a
  // given article together in either subgroup, preserving their order.
  const block=['absent','present'].includes(group)?2:1
  const sums=[]
  for(let i=0;i<n;i+=block)sums.push(diff.slice(i,i+block).reduce((a,b)=>a+b,0))
  let seed=7291
  const draws=Array.from({length:5000},()=>{
    let score=0
    for(let i=0;i<sums.length;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0
      score+=sums[Math.floor(seed*sums.length/4294967296)]
    }
    return score/n
  }).sort((a,b)=>a-b)
  return {count:n,before:counts('before'),after:counts('after'),
    gained:diff.filter(v=>v===1).length,lost:diff.filter(v=>v===-1).length,
    low:draws[124],high:draws[4874]}
}

export function report(file,original,constrained){
  const input=readFileSync(file)
  check(digest(input)===split)
  const refs=JSON.parse(input).test
  const run=(dir,method)=>{
    const {meta,rows}=JSON.parse(readFileSync(join(dir,'reading.json'),'utf8'))
    check(meta.format===1&&meta.task==='reading'&&meta.method===method&&meta.tests?.length===1&&meta.tests[0]===split&&
      meta.limit===128&&meta.seed===42&&/^[a-f0-9]{64}$/u.test(meta.model)&&
      JSON.stringify(meta.source)===JSON.stringify(sources)&&rows.length===refs.length)
    return {model:meta.model,rows:rows.map((r,i)=>score(r,refs[i],method==='original'))}
  }
  const before=run(original,'original'),after=run(constrained,'sourceBound')
  check(before.model===after.model)
  const rows=refs.map((r,i)=>({id:r.key,group:r.lang==='en'?r.kind:r.lang,before:before.rows[i],after:after.rows[i]}))
  check(rows.length===384&&new Set(rows.map(r=>r.id)).size===384)
  const summary=Object.fromEntries(groups.map(key=>[key,tally(rows,key)]))
  return {format:1,model:before.model,split,limit:128,seed:42,sources,summary,rows}
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const [file,original,constrained,out]=process.argv.slice(2)
  if(!out||process.argv.length!==6)throw Error('Use CONFIRM.json ORIGINAL_DIR CONSTRAINED_DIR OUT.json')
  const proof=report(file,original,constrained)
  writeFileSync(out,JSON.stringify(proof)+'\n',{flag:'wx',mode:0o600})
  console.log(proof.summary)
}
