// SPDX-License-Identifier: MIT
// Only these original prompts can reach the example gallery. No histories,
// uploads or other people's requests are read. Always review before release.
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {briefs,readExam,readSamples} from '../public/sample-check.mjs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'

export {briefs}
const digest=text=>createHash('sha256').update(text).digest('hex')

export function verifyRecordings(data){
  for(const {answers} of readSamples(data).rows){
    for(const a of answers)if(digest(a.text)!==a.hash)throw Error('Invalid answer recording.')
  }
  return Object.hasOwn(data,'exam')?readExam(data).answers:0
}

export async function recordSamples(port,out,examFile){
  assert(Number.isSafeInteger(port)&&port>1023&&port<65536)
  const url='http://127.0.0.1:'+port+'/api/compose'
  const status=async()=>{
    const res=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(8000)})
    assert(res.ok)
    return res.json()
  }
  // Only the bounded summary from the same lab is eligible. Check all
  // cycles twice so a rotation cannot mix two generations of the model.
  const exam=examFile?JSON.parse(readFileSync(examFile,'utf8')):null
  const verify=async()=>{
    const {agents}=await status()
    return readExam({exam,rows:briefs.map(([name,task])=>({name,task,...agents['agent:'+name]}))})
  }
  if(examFile)await verify()
  const rows=[]
  const limit=768
  for(const [name,task,lang,prompt] of briefs){
    const mode='agent:'+name
    const info=(await status()).agents?.[mode]
    assert(info&&info.focus===task&&Number.isSafeInteger(info.cycle),'Finish one member rotation first.')
    const answers=[]
    for(const role of ['base',mode,'echo']){
      const review=role==='echo'
      const res=await fetch(review?url+'/review':url,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({task,mode:role,prompt,outputLanguage:'auto',repair:false,limit:review?768:limit,text:review?answers[1].text:undefined}),signal:AbortSignal.timeout(600000)})
      assert(res.ok)
      const events=(await res.text()).trim().split('\n').map(JSON.parse)
      const result=events.at(-1)
      assert(result.kind==='done'&&result.mode===role&&result.task===task&&!result.edit&&!result.first.trimmed)
      assert.equal(result.cycle,role===mode?info.cycle:null)
      assert(!result.first.excerpt)
      const {text,tokens,clipped,stats}=result.first
      assert(text.trim()&&text.length<=16000&&Number.isInteger(tokens)&&tokens>0&&tokens<=(review?768:limit))
      answers.push({text,tokens,clipped,words:stats.words,hash:digest(text)})
    }
    assert.deepEqual((await status()).agents[mode],info)
    rows.push({name,task,lang,prompt,cycle:info.cycle,selected:info.selected,answers})
    console.log(name,info.cycle,info.selected?'selected':'trial',answers.map(r=>r.tokens))
  }
  const report={format:1,outputLanguage:'auto',model:'Qwen2.5-0.5B-Instruct',limit,reviewer:'Qwen3.5-4B',reviewLimit:768,rows}
  if(examFile){
    await verify()
    report.exam=readExam({exam,rows})
  }
  writeFileSync(out,JSON.stringify(report,null,2)+'\n',{flag:'wx'})
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)
  recordSamples(Number(process.argv[2]),process.argv[3],process.argv[4])
