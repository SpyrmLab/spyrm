// SPDX-License-Identifier: MIT
// Read-only diagnostics. Nothing runs at server startup, no network access.
import {spawnSync} from 'node:child_process'
import {closeSync,openSync,readSync,statSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {python,base,teacher} from '../local.mjs'
import {decide} from '../decision.mjs'
import {loadField} from '../field-training.mjs'
import {memberSplit,members} from '../engine/members.mjs'
import {chatPrompt} from '../engine/field-lessons.mjs'

const here=resolve(import.meta.dirname,'..')
const regular=file=>{try{return statSync(file).isFile()}catch{return false}}
function gguf(file){
  if(!file||!regular(file))return false
  let fd
  try{
    const header=Buffer.alloc(4)
    fd=openSync(file,'r')
    readSync(fd,header,0,4,0)
    return header.toString()==='GGUF'&&statSync(file).size>1024
  }catch{return false}
  finally{if(fd!=null)closeSync(fd)}
}

function command(program,args){
  if(!program)return false
  const result=spawnSync(program,args,{cwd:here,stdio:'ignore',timeout:90000,
    env:{...process.env,HF_HUB_OFFLINE:'1',PYTHONDONTWRITEBYTECODE:'1'}})
  return result.status===0
}

export async function doctor(flags){
  if(flags.some(x=>!['--full','--probe','--benchmark'].includes(x)))throw Error('Usage: npm run doctor -- [--full] [--probe] [--benchmark]')
  const full=flags.includes('--full'),benchmark=flags.includes('--benchmark')
  const probe=flags.includes('--probe')
  const rows=[]
  const add=(title,ok,hint,required=full)=>{rows.push({title,ok:!!ok,hint:ok?'':hint,required})}
  add('Node.js 22+',Number(process.versions.node.split('.')[0])>=22,'Install Node 22 or 24.',true)
  add('Local classifier',['server.mjs','public/index.html','engine/training.mjs'].every(f=>regular(join(here,f))),
    'Unpack the complete source archive.',true)
  add('ZIP exports',command('zip',['-v']),'Install the zip command.')
  const weights=gguf(teacher)
  add('Local teacher file · GGUF header',weights,'See docs/mlx.md for the Qwen3.5 model path.',full||probe)
  const cli=!!(full||probe||weights)&&command('llama-completion',['--version'])
  add('llama.cpp executable',cli,full||probe||weights?'Add llama-completion to PATH.':'Checked when a teacher is configured.',full||probe)
  const venv=!!base&&regular(join(base,'model.safetensors'))&&
    command(python,['-B','scripts/setup-mlx.py','--verify'])
  add('MLX packages and SmolLM2 files',venv,'Run python3 scripts/setup-mlx.py --verify for details.')
  if(full||venv){
    const mapper=venv&&command(python,['-I','-B','-c','from llguidance import LLMatcher, LLTokenizer'])
    add('Ordered JSON for MLX',mapper,'Reinstall the optional MLX environment. The lab can still check completed answers.')
  }
  const field=loadField()
  const articles=!!field?.pack.articles
  const runtime=dirname(resolve(process.env.SPYRM_LESSONS||join(here,'runtime/practice.json')))
  const writing=regular(join(runtime,'writing-lessons.json'))
  const ready=articles&&command(python,['-B','scripts/setup-world.py','--verify','--members','--runtime',runtime,
    '--base',resolve(field.base),...(writing?['--writing']:[]),...(benchmark?['--benchmark']:[])])
  add(benchmark?'Model, lessons and benchmark splits':'Qwen2.5 model and six lessons',ready,
    'Use scripts/setup-world.py with --verify --members'+(writing?' --writing':'')+(benchmark?' --benchmark':'')+'. See docs/field-lab.md.',full||benchmark)
  if(ready){
    const all=members.flatMap(name=>memberSplit(field.pack,name,0).train.map(r=>r.prompt))
    add('Six initial training batches',all.length===600&&new Set(all).size===600,'Check the lesson revisions.',full||benchmark)
    const repeat=members.map(name=>memberSplit(field.pack,name,1))
    add('Six follow-up batches',repeat.every(d=>d.workshopCount===10&&d.train.length===100&&d.articleCount===2)&&
      new Set(repeat.flatMap(d=>d.train.map(r=>r.prompt))).size===600,'Rebuild the member lessons.',full||benchmark)
    if(writing){
      const lessons=[7,8,9].flatMap(visit=>members.map(name=>memberSplit(field.pack,name,visit)))
      const prompts=new Set(lessons.flatMap(d=>d.train.map(r=>r.prompt)))
      add('Additional multilingual writing',field.pack.notebooks?.length===72&&
        lessons.every(d=>d.train.length===100&&d.notebookCount===4)&&
        field.pack.notebooks.every(({question})=>prompts.has(chatPrompt(field.pack,'writing',question))),
        'Rebuild the additional writing course with --members --writing.',full||benchmark)
    }
  }
  add('Autonomous work allowed by environment',process.env.SPYRM_AUTONOMY!=='0',
    'SPYRM_AUTONOMY=0 disables both schedulers. The saved switches are separate.')
  if(probe){
    let ok=false
    if(cli&&weights){
      try{
        const options=['gentle','steady']
        const choice=await decide({actor:'Echo',goal:'Check local operation. Choose one training speed.',options,seed:42},AbortSignal.timeout(90000))
        ok=options.includes(choice)
      }catch{/* Report a failed probe without leaking a pathname or prompt. */}
    }
    add('One offline grammar-constrained decision',ok,'Verify the teacher, llama-completion and available memory.',true)
  }
  return rows
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  try{
    const results=await doctor(process.argv.slice(2))
    for(const row of results)console.log(row.ok?'OK':row.required?'MISSING':'OPTIONAL',row.title,row.hint)
    if(results.some(r=>r.required&&!r.ok))process.exitCode=1
  }catch(e){console.error(e.message);process.exitCode=1}
}
