// SPDX-License-Identifier: MIT
// Repeat the Studio Continue action once for each incomplete answer.
// The generator has no access to the scored conditions.
import {createHash} from 'node:crypto'
import {createReadStream,existsSync,mkdirSync,mkdtempSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {teacher} from '../local.mjs'
import {Composer} from '../compose.mjs'
import {Generation} from '../generative.mjs'
import {plan,combine} from '../engine/brief-planner.mjs'

const hash=value=>createHash('sha256').update(value).digest('hex')
const check=ok=>{if(!ok)throw Error('Verify the Studio study and unchanged instructor.')}
const mode='echo',task='brief',outputLanguage='auto',limit=768

export async function extendCase(study,prior,prompt,arm,signal){
  const first=prior[arm]
  check(first.clipped&&first.text&&['direct','final'].includes(arm))
  let rules={}
  if(arm==='final'&&prior.rules){
    const {items}=await plan(study,{prompt},signal)
    check(prior.rules===items.length&&JSON.stringify(items.map(i=>i.kind))===JSON.stringify(prior.types))
    rules=combine(items)
  }
  let result
  try{
    await study.draft({task,mode,limit,prompt,outputLanguage,rules,repair:false,prefix:first.text},event=>{
      if(event.kind==='done')result=event.first
    },signal)
  }catch(error){
    // If the instructor immediately emits EOS, the original stays on screen.
    signal.throwIfAborted()
    if(error.message!=='The model did not return text.')throw error
    return {text:first.text,clipped:true,added:false,tokens:0,trimmed:false}
  }
  check(result?.text?.startsWith(first.text)&&result.text.length>first.text.length)
  return {text:result.text,clipped:!!result.clipped,added:true,tokens:result.tokens,trimmed:!!result.trimmed}
}

async function run(root){
  const setup=readFileSync(join(root,'setup.json'))
  const config=JSON.parse(setup),input=readFileSync(join(root,'prompts.json'))
  check(config.mode===mode&&config.limit===limit&&config.outputLanguage===outputLanguage&&config.task===task)
  check(hash(input)===config.split&&[
    'b32370b1b499b3bf2365d9dcb6c4a22877adfb802c3501046de72e020b35263a',
    'af60a0a9461b491957be77ffa250f35375756428023253afdac820466e600a1f'
  ].includes(config.split))
  for(const file of ['compose.mjs','engine/draft.mjs','engine/brief-planner.mjs','engine/format-checks.mjs',
      'engine/shorten.mjs','engine/line-edit.mjs','engine/output-language.mjs','engine/calculation.mjs']){
    check(config.sources[file]===hash(readFileSync(new URL('../'+file,import.meta.url))))
  }
  const weights=createHash('sha256')
  for await(const chunk of createReadStream(teacher))weights.update(chunk)
  check(weights.digest('hex')===config.model)
  const folder=join(root,'continuations')
  mkdirSync(folder,{recursive:true,mode:0o700})
  const source=hash(readFileSync(fileURLToPath(import.meta.url)))
  const ctrl=new AbortController()
  const stop=()=>ctrl.abort()
  process.once('SIGINT',stop)
  process.once('SIGTERM',stop)
  const dir=mkdtempSync(join(tmpdir(),'spyrm-length-'))
  try{
    const study=new Composer({gen:new Generation({dir})})
    for(const {key,prompt} of JSON.parse(input)){
      const data=readFileSync(join(root,key+'.json')),prior=JSON.parse(data)
      check(prior.experiment===hash(setup)&&prior.key===key&&prior.prompt===hash(prompt))
      for(const arm of ['direct','final']){
        if(!prior[arm].clipped)continue
        const file=join(folder,key+'-'+arm+'.json')
        if(!existsSync(file)){
          const extra=await extendCase(study,prior,prompt,arm,ctrl.signal)
          const bytes=JSON.stringify({key,arm,source,origin:hash(data),limit,...extra})
          writeFileSync(file+'.part',bytes,{mode:0o600})
          renameSync(file+'.part',file)
        }
        const row=JSON.parse(readFileSync(file))
        check(row.key===key&&row.arm===arm&&row.origin===hash(data)&&row.source===source)
        console.log(key,arm,'additional tokens',row.tokens,row.clipped?'incomplete':'complete')
      }
    }
  }finally{
    rmSync(dir,{force:true,recursive:true})
  }
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  if(!process.argv[2])throw Error('Pass the folder of a completed Studio brief study.')
  await run(resolve(process.argv[2]))
}
