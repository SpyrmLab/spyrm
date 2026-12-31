// SPDX-License-Identifier: MIT
// The generator receives a projection of the questions with all rubric
// fields removed. Only the separate Python process can score these answers.
import {createHash} from 'node:crypto'
import {createReadStream,existsSync,mkdtempSync,readFileSync,writeFileSync,renameSync,rmSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {Composer} from '../compose.mjs'
import {Generation} from '../generative.mjs'
import {teacher} from '../local.mjs'
import {plan,combine} from '../engine/brief-planner.mjs'

const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const splits=new Map([
  ['b32370b1b499b3bf2365d9dcb6c4a22877adfb802c3501046de72e020b35263a',67],
  ['af60a0a9461b491957be77ffa250f35375756428023253afdac820466e600a1f',48]
])
const mode='echo',task='brief',limit=768,outputLanguage='auto'
const publicStats=s=>s&&({text:s.text,clipped:s.clipped,tokens:s.tokens})
export async function compareBrief(composer,prompt,signal){
  let plannerFailed=false,items=[]
  const submit=async(rules,repair)=>{
    let result
    await composer.draft({task,mode,limit,prompt,rules,repair,outputLanguage},ev=>{
      if(ev.kind==='done')result=ev
    },signal)
    if(!result)throw Error('Incomplete generation.')
    return result
  }
  const direct=publicStats((await submit({},false)).first)
  try{items=(await plan(composer,{prompt},signal)).items}
  catch(error){
    signal.throwIfAborted()
    if(!/Shorten the brief|Too many rules|Could not read checks/.test(error.message))throw error
    plannerFailed=true
  }
  if(!items.length)return {direct,guided:direct,final:direct,revision:null,accepted:false,rules:0,types:[],plannerFailed}
  const result=await submit(combine(items),true)
  const guided=publicStats(result.first),revision=publicStats(result.edit)
  return {direct,guided,final:result.accepted?revision:guided,revision,accepted:result.accepted,
    rules:items.length,types:items.map(i=>i.kind),plannerFailed}
}
async function run(path){
  const root=resolve(path),input=readFileSync(join(root,'prompts.json')),split=hash(input)
  const prompts=JSON.parse(input)
  if(!splits.has(split)||prompts.length!==splits.get(split))throw Error('Prepare the unchanged prompt file.')
  const code=['scripts/brief-study.mjs','scripts/brief_exam.py','compose.mjs','engine/draft.mjs',
    'engine/brief-planner.mjs','engine/format-checks.mjs','engine/shorten.mjs','engine/line-edit.mjs','engine/output-language.mjs', 'engine/calculation.mjs','scripts/field_scores.py']
  const sources=Object.fromEntries(code.map(p=>[p,hash(readFileSync(new URL('../'+p,import.meta.url)))]))
  const model=createHash('sha256')
  for await(const bytes of createReadStream(teacher))model.update(bytes)
  const setup=JSON.stringify({format:1,mode,task,outputLanguage,seed:42,limit,split,sources,model:model.digest('hex')})
  const entry=join(root,'setup.json')
  if(!existsSync(entry))writeFileSync(entry,setup,{flag:'wx',mode:0o600})
  if(readFileSync(entry,'utf8')!==setup)throw Error('Use a new directory after changing code, weights or questions.')
  const experiment=hash(setup)
  const dir=mkdtempSync(join(tmpdir(),'spyrm-brief-'))
  const ctrl=new AbortController()
  const stop=()=>ctrl.abort()
  process.once('SIGINT',stop)
  process.once('SIGTERM',stop)
  try{
    const study=new Composer({gen:new Generation({dir})})
    for(const [i,{key,prompt}] of prompts.entries()){
      const dest=join(root,key+'.json')
      if(!existsSync(dest)){
        const answer=await compareBrief(study,prompt,ctrl.signal)
        const output={experiment,key,prompt:hash(prompt),...answer}
        writeFileSync(dest+'.part',JSON.stringify(output),{mode:0o600})
        renameSync(dest+'.part',dest)
      }
      const row=JSON.parse(readFileSync(dest))
      if(row.prompt!==hash(prompt)||row.key!==key||row.experiment!==experiment)throw Error('Mismatched result.')
      console.log(i+1,'/',prompts.length, 'checks',row.rules,'edited',row.accepted)
    }
  }finally{rmSync(dir,{recursive:true,force:true})}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await run(process.argv[2])
