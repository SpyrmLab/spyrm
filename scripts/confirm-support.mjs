// SPDX-License-Identifier: MIT
// Two prompts to one frozen instructor. Compare the constrained quote
// before and after support checks on questions outside the first test.
import {createHash} from 'node:crypto'
import {createReadStream,existsSync,mkdirSync,mkdtempSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {Composer} from '../compose.mjs'
import {Generation} from '../generative.mjs'
import {quotePrompt,spanText,locateQuote} from '../engine/reading.mjs'
import {teacher} from '../local.mjs'
import {tally} from './reading-evidence.mjs'

const split='82df9c6c411ed8137b2ac45fa540695086cfadc330e1268c9044dd0d2d799af4'
const fingerprint=x=>createHash('sha256').update(x).digest('hex')
const check=ok=>{if(!ok)throw Error('Check the input split, model and cached results.')}
const sources=['compose.mjs','engine/reading.mjs','engine/support.mjs','engine/output-language.mjs'].map(name=>
  fingerprint(readFileSync(new URL('../'+name,import.meta.url))))

async function run(file,dir,out){
  const bytes=readFileSync(file)
  check(fingerprint(bytes)===split)
  const refs=JSON.parse(bytes)
  const hash=createHash('sha256')
  for await(const part of createReadStream(teacher))hash.update(part)
  const meta={format:1,split,model:hash.digest('hex'),seed:42,limit:128,sources}
  mkdirSync(dir,{recursive:true,mode:0o700})
  const cache=join(dir,'evidence.json')
  const logs=existsSync(cache)?JSON.parse(readFileSync(cache)):{meta,results:[]}
  check(JSON.stringify(logs.meta)===JSON.stringify(meta)&&logs.results.length<=refs.length)
  const folder=mkdtempSync(join(tmpdir(),'spyrm-confirm-'))
  const ctrl=new AbortController(),stop=()=>ctrl.abort()
  process.once('SIGINT',stop)
  process.once('SIGTERM',stop)
  try{
    const composer=new Composer({gen:new Generation({dir:folder})})
    const rows=[]
    for(const [i,r] of refs.entries()){
      const [,passage,prompt]=r.question.split('\n\n')
      const input=fingerprint(quotePrompt(prompt,passage))
      if(!logs.results[i]){
        let raw
        await composer.draft({mode:'echo',task:'reading',prompt,passage,limit:128},event=>{
          if(event.kind==='done')raw=event.first
        },ctrl.signal)
        check(raw?.sourceBound&&raw.text?.trim())
        const proposal=raw.proposal?passage.slice(raw.proposal.start,raw.proposal.end):raw.text
        logs.results.push({input,key:r.key,proposal,text:raw.text,verdict:raw.support||null,
          tokens:raw.tokens,clipped:raw.clipped,hash:fingerprint(JSON.stringify([proposal,raw.text]))})
        writeFileSync(cache+'.tmp',JSON.stringify(logs)+'\n',{mode:0o600})
        renameSync(cache+'.tmp',cache)
        if((i+1)%12===0)console.log('support',i+1,refs.length)
      }
      const {key,proposal,text,verdict,tokens,clipped,hash:output,input:used}=logs.results[i]
      check(key===r.key&&used===input&&output===fingerprint(JSON.stringify([proposal,text]))&&
        ['kept','withheld','mixed','unchecked',null].includes(verdict)&&
        text===(verdict==='withheld'?'∅':proposal)&&(verdict!==null||clipped||proposal==='∅')&&
        Number.isInteger(tokens)&&tokens>0&&tokens<=128)
      function mark(value){
        const abstained=value==='∅',quote=!abstained&&!!locateQuote(passage,value)
        check(abstained||quote)
        return {hash:fingerprint(value),exact:spanText(value)===spanText(r.answer),quote,abstained,clipped,tokens}
      }
      rows.push({id:r.key,group:r.lang==='en'?r.kind:r.lang,verdict,before:mark(proposal),after:mark(text)})
    }
    const summary={}
    for(const key of ['id','ko','bridge','comparison','present','absent']){
      const s=tally(rows,key,['present','absent'].includes(key)?192:24)
      summary[key]=s
      console.log(key,s.count,s.before.exact,s.after.exact,s.gained,s.lost)
    }
    writeFileSync(out,JSON.stringify({...meta,summary,rows})+'\n',{flag:'wx',mode:0o600})
  }finally{
    process.off('SIGINT',stop)
    process.off('SIGTERM',stop)
    rmSync(folder,{recursive:true,force:true})
  }
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const [file,dir,out,...extra]=process.argv.slice(2)
  if(!out||extra.length||existsSync(out))throw Error('Use CHECK.json WORK_DIR NEW_RESULT.json.')
  await run(resolve(file),resolve(dir),resolve(out))
}
