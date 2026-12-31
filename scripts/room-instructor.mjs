// SPDX-License-Identifier: MIT
// Direct Studio answers, outside the blinded pair. No model gets another
// system's text. A private scratch lab keeps user data out of the run.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createReadStream,existsSync,mkdtempSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {teacher} from '../local.mjs'
import {Generation} from '../generative.mjs'
import {Composer} from '../compose.mjs'
import {agents,languages} from '../public/reader-data.mjs'

const [out,flag]=process.argv.slice(2)
assert(out&&(!flag||flag==='--plan'),'Supply a private JSON output filename and optional --plan.')
const hash=x=>createHash('sha256').update(x).digest('hex')
const cards=readFileSync(new URL('./reader_cards.json',import.meta.url))
const questions=hash(cards)
assert.equal(questions,'d2d36820e54dd52890ad7b07095fd8815d46e6946e5783d95c4613659600dc03')
const digest=createHash('sha256')
for await(const bytes of createReadStream(teacher))digest.update(bytes)
const runner=createHash('sha256')
for(const src of ['./room-instructor.mjs','../compose.mjs','../engine/output-language.mjs']){
  runner.update(readFileSync(new URL(src,import.meta.url)))
}
const meta={model:'Qwen3.5-4B',weights:digest.digest('hex'),runner:runner.digest('hex'),
  questions,limit:256,outputLanguage:'auto'}
const deck=JSON.parse(cards)
const prompts=agents.flatMap(member=>languages.map(lang=>({
  member,lang,task:deck[member].task,prompt:deck[member][lang]
})))
const result=existsSync(out)?JSON.parse(readFileSync(out,'utf8')):{...meta,rows:[]}
assert.deepEqual(result,{...meta,rows:result.rows})
assert(Array.isArray(result.rows)&&result.rows.length<=prompts.length)
for(const [i,r] of result.rows.entries()){
  assert(r.lang===prompts[i].lang&&r.member===prompts[i].member&&hash(r.text)===r.hash)
}
console.log('Instructor weights',meta.weights,'completed',result.rows.length,'of',prompts.length)
if(flag!=='--plan'){
  const ctrl=new AbortController(),stop=()=>ctrl.abort()
  process.once('SIGINT',stop)
  process.once('SIGTERM',stop)
  const dir=mkdtempSync(join(dirname(out),'spyrm-answers-'))
  try{
    const gen=new Generation({dir})
    const studio=new Composer({gen})
    const partial=join(dir,'response.json')
    for(const {task,prompt,member,lang} of prompts.slice(result.rows.length)){
      let done
      await studio.draft({task,prompt,mode:'echo',limit:meta.limit,repair:false,outputLanguage:'auto'},
        event=>{if(event.kind==='done')done=event},ctrl.signal)
      assert(done?.mode==='echo'&&done.cycle===null&&done.task===task&&!done.edit&&!done.first.trimmed)
      const {text,tokens,clipped}=done.first
      assert(text.trim()&&text.length<=8192&&Number.isInteger(tokens)&&tokens>0&&tokens<=meta.limit)
      result.rows.push({member,lang,text,tokens,clipped,hash:hash(text)})
      writeFileSync(partial,JSON.stringify(result)+'\n',{mode:0o600})
      renameSync(partial,out)
      console.log(member,lang,tokens,clipped?'at limit':'done')
    }
  }finally{
    process.off('SIGINT',stop)
    process.off('SIGTERM',stop)
    rmSync(dir,{recursive:true,force:true})
  }
}
