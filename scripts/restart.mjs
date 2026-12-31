// SPDX-License-Identifier: MIT
// Test the optional Studio restart on every flagged final answer. Do not
// choose between answers using the held-out checks or feed them to Echo.
import {createHash} from 'node:crypto'
import {createReadStream,existsSync,mkdirSync,mkdtempSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {teacher} from '../local.mjs'
import {Composer} from '../compose.mjs'
import {Generation} from '../generative.mjs'
import {plan,combine} from '../engine/brief-planner.mjs'
import {secondRead} from '../engine/second-read.mjs'
import {canRestart} from '../public/repetition.mjs'

const sha=buf=>createHash('sha256').update(buf).digest('hex')
const check=ok=>{if(!ok)throw Error('Check the brief study, its scripts and instructor.')}
const sources=['scripts/restart.mjs','engine/second-read.mjs','public/repetition.mjs']
async function run(root){
  const setup=readFileSync(join(root,'setup.json')),config=JSON.parse(setup)
  const input=readFileSync(join(root,'prompts.json'))
  check(config.mode==='echo'&&config.limit===768&&config.outputLanguage==='auto'&&config.task==='brief')
  check(sha(input)===config.split&&[
    'b32370b1b499b3bf2365d9dcb6c4a22877adfb802c3501046de72e020b35263a',
    'af60a0a9461b491957be77ffa250f35375756428023253afdac820466e600a1f'
  ].includes(config.split))
  const fingerprint=file=>sha(readFileSync(new URL('../'+file,import.meta.url)))
  const code=sources.map(fingerprint)
  for(const file of ['compose.mjs','engine/draft.mjs','engine/brief-planner.mjs','engine/format-checks.mjs',
      'engine/shorten.mjs','engine/line-edit.mjs','engine/output-language.mjs','engine/calculation.mjs'])
    check(config.sources[file]===fingerprint(file))
  const weights=createHash('sha256')
  for await(const chunk of createReadStream(teacher))weights.update(chunk)
  check(weights.digest('hex')===config.model)
  const folder=join(root,'restarts')
  mkdirSync(folder,{mode:0o700,recursive:true})
  const dir=mkdtempSync(join(tmpdir(),'spyrm-restart-'))
  const ctrl=new AbortController()
  for(const sig of ['SIGTERM','SIGINT'])process.once(sig,()=>ctrl.abort())
  const summary=[]
  try{
    const study=new Composer({gen:new Generation({dir})})
    for(const {key,prompt} of JSON.parse(input)){
      ctrl.signal.throwIfAborted()
      const data=readFileSync(join(root,key+'.json')),prior=JSON.parse(data)
      check(prior.experiment===sha(setup)&&prior.key===key&&prior.prompt===sha(prompt))
      const {text}=prior.final
      const item={key,origin:sha(data),flagged:false}
      summary.push(item)
      if(!canRestart(config.task,{},text))continue
      const file=join(folder,key+'.json')
      if(!existsSync(file)){
        let rules={}
        if(prior.rules){
          const {items}=await plan(study,{prompt},ctrl.signal)
          check(prior.rules===items.length&&JSON.stringify(items.map(i=>i.kind))===JSON.stringify(prior.types))
          rules=combine(items)
        }
        if(!canRestart(config.task,rules,text))continue
        let result
        const {task,outputLanguage,limit}=config
        await secondRead(study).draft({task,prompt,text,restart:true,outputLanguage,limit,rules},event=>{
          if(event.kind==='done')result=event.first
        },ctrl.signal)
        check(result?.restart&&result?.text)
        const row={key,code,origin:item.origin,text:result.text,clipped:!!result.clipped,tokens:result.tokens}
        writeFileSync(file+'.part',JSON.stringify(row),{mode:0o600})
        renameSync(file+'.part',file)
      }
      const bytes=readFileSync(file),row=JSON.parse(bytes)
      check(row.key===key&&row.origin===item.origin&&JSON.stringify(row.code)===JSON.stringify(code))
      Object.assign(item,{flagged:true,result:sha(bytes),again:canRestart(config.task,{},row.text)})
      console.log(key,'new tokens',row.tokens,'repeated',item.again,'clipped',row.clipped)
    }
    const manifest=join(folder,'all.json')
    writeFileSync(manifest+'.part',JSON.stringify({source:sha(setup),code,summary}),{mode:0o600})
    renameSync(manifest+'.part',manifest)
  }finally{
    rmSync(dir,{recursive:true,force:true})
  }
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  if(!process.argv[2])throw Error('Supply a completed Studio brief study.')
  await run(resolve(process.argv[2]))
}
