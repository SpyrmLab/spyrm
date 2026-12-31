// SPDX-License-Identifier: MIT
// Paired, greedy 0.5B Studio reading check. Reuse one model load per
// batch. The Python workers get no answer, ID, score or example label.
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {loadField} from '../field-training.mjs'
import {passageQuery} from '../engine/quote.mjs'
import {locateQuote,readingRequest,spanText} from '../engine/reading.mjs'
import {chatPrompt} from '../engine/field-lessons.mjs'
import {visibleText} from '../compose.mjs'
import {python} from '../local.mjs'
import {tally} from './reading-evidence.mjs'

const hash=data=>createHash('sha256').update(data).digest('hex')
const split='5eb10d3696dcd987be05da8fcc0a3e84d9596e0b5199b6d4031979fd3a460c99'
const columns=['id','ko','bridge','comparison','present','absent']
const limit=128
export function prompts(pack,row,guide){
  const [,passage,question]=row.question.split('\n\n')
  return guide?passageQuery(pack,question,passage):{prompt:chatPrompt(pack,'reading',readingRequest(question,passage))}
}
function decode({pack,base},adapter,refs,guide){
  const path=mkdtempSync(join(tmpdir(),'spyrm-qa-'))
  try{
    const inputs=refs.map(r=>JSON.stringify(prompts(pack,r,guide)))
    const file=join(path,'questions.jsonl')
    writeFileSync(file,inputs.join('\n')+'\n',{mode:0o600})
    const runner=join(import.meta.dirname,guide?'quote.py':'generate.py')
    const job=spawnSync(python,['-B',runner,'predict','--base',base,'--max-tokens',String(limit),'--prompts',file,
      ...(adapter?['--adapter',adapter]:[])],{encoding:'utf8',maxBuffer:8*1024*1024,timeout:7200000})
    if(job.status!==0)throw Error('Check the pinned checkpoint, matching adapter, Python runtime and memory.')
    const {kind,predictions,tokens}=JSON.parse(job.stdout.trim().split('\n').at(-1))
    if(kind!=='done'||predictions.length!==refs.length||tokens.length!==refs.length)throw Error('Reading batch incomplete.')
    return refs.map((r,i)=>{
      const text=visibleText(predictions[i])
      const abstained=text==='∅'
      const quote=!abstained&&!!locateQuote(r.question.split('\n\n')[1],text)
      if(!text||guide&&!abstained&&!quote||!Number.isSafeInteger(tokens[i])||tokens[i]<=0||tokens[i]>limit)
        throw Error('Unexpected reading result.')
      return {hash:hash(text),exact:spanText(text)===spanText(r.answer),quote,abstained,
        tokens:tokens[i],clipped:tokens[i]===limit}
    })
  }finally{rmSync(path,{recursive:true,force:true})}
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const [confirmation,runtime,out,adapter,...extra]=process.argv.slice(2)
  if(!out||extra.length||existsSync(out))throw Error('Use CONFIRM.json RUNTIME NEW_RESULT.json [ADAPTER_DIR].')
  const base=resolve(process.env.SPYRM_WORLD_BASE||join(runtime,'qwen2.5'))
  const lab=loadField(base,join(runtime,'practice.json'))
  const raw=readFileSync(confirmation)
  if(hash(raw)!==split||!lab?.pack?.articles)throw Error('Prepare the confirmation split and the full pinned lesson pack.')
  const refs=JSON.parse(raw).test
  const verified=spawnSync(python,['-B',join(import.meta.dirname,'setup-world.py'),'--verify','--weights-only','--runtime',runtime,'--base',base])
  if(verified.status!==0)throw Error('Check Qwen2.5-0.5B weights and tokenizer.')
  const model='fdf756fa7fcbe7404d5c60e26bff1a0c8b8aa1f72ced49e7dd0210fe288fb7fe'
  const weights=adapter?hash(readFileSync(join(adapter,'adapters.safetensors'))):null
  const sources=['scripts/generate.py','scripts/quote.py','engine/quote.mjs','engine/reading.mjs','engine/output-language.mjs','compose.mjs']
    .map(name=>hash(readFileSync(new URL('../'+name,import.meta.url))))
  const run=guide=>{
    const result=decode(lab,adapter,refs,guide)
    if(adapter&&hash(readFileSync(join(adapter,'adapters.safetensors')))!==weights)throw Error('Checkpoint changed.')
    console.log(guide?'Constrained':'Original',result.length)
    return result
  }
  const before=run(false),after=run(true)
  const rows=refs.map((r,i)=>({id:r.key,group:r.lang==='en'?r.kind:r.lang,before:before[i],after:after[i]}))
  const summary=Object.fromEntries(columns.map(key=>[key,tally(rows,key)]))
  const report={format:1,split,limit,model,adapter:weights,sources,summary,rows}
  writeFileSync(out,JSON.stringify(report)+'\n',{mode:0o600,flag:'wx'})
  for(const [name,s] of Object.entries(summary))console.log(name,s.before.exact,s.after.exact,s.gained,s.lost)
}
