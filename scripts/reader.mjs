// SPDX-License-Identifier: MIT
// Optional, exploratory side-swapped comparison. Never a promotion signal.
import {createHash} from 'node:crypto'
import {createReadStream,existsSync,mkdtempSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {comparePair} from '../compose.mjs'
import {teacher} from '../local.mjs'

const read=path=>JSON.parse(readFileSync(path,'utf8'))
const save=(path,o)=>{
  writeFileSync(path+'.tmp',JSON.stringify(o,null,2)+'\n',{mode:0o600})
  renameSync(path+'.tmp',path)
}
const hash=text=>createHash('sha256').update(text).digest('hex')
async function fileHash(file){
  const h=createHash('sha256')
  for await(const buf of createReadStream(file))h.update(buf)
  return h.digest('hex')
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)

export function vote(forward,reverse){
  if(![forward,reverse].every(s=>['A','B','T'].includes(s)))throw Error('Incomplete pair.')
  if(forward==='A'&&reverse==='B')return 'spyrm'
  if(forward==='B'&&reverse==='A')return 'pythia'
  if(forward==='T'&&reverse==='T')return 'tie'
  return 'unstable'
}
export function summary(rows){
  const out={spyrm:0,pythia:0,identical:0,tie:0,unstable:0}
  for(const row of rows){
    if(row.hashes[0]===row.hashes[1])out.identical++
    else out[vote(...row.choices)]++
  }
  return out
}
async function run(work,pack,task,seed,reviewer){
  const rows=pack.lessons[task].test
  const folder=join(work,task)
  const keys=rows.map(r=>r.key)
  const predictions=['spyrm','pythia'].map(engine=>{
    const result=read(join(folder,task+'-'+engine+'-'+seed+'-answers.json'))
    if(!same(keys,result.keys)||result.answers.length!==rows.length||result.meta.engine!==engine||
      result.meta.seed!==seed||result.meta.task!==task||result.meta.limit!==256||
      result.answers.some(x=>typeof x!=='string'))throw Error('Unexpected prediction pack.')
    return result.answers.map(s=>s.trim())
  })
  const meta={format:1,task,seed,reviewer,script:hash(readFileSync(fileURLToPath(import.meta.url))),
    runner:hash(readFileSync(new URL('../compose.mjs',import.meta.url))),
    corpus:hash(JSON.stringify(rows.map(r=>[r.key,r.question]))),answers:hash(JSON.stringify(predictions))}
  const path=join(folder,'reader-'+seed+'.json')
  const cache=existsSync(path)?read(path):{meta,rows:[]}
  if(!same(cache.meta,meta)||cache.rows.length>rows.length)throw Error('Reader inputs changed. Start a separate study.')
  const dir=mkdtempSync(join(tmpdir(),'spyrm-reader-'))
  const file=join(dir,'prompt')
  const controller=new AbortController()
  const cancel=()=>controller.abort()
  process.once('SIGINT',cancel)
  process.once('SIGTERM',cancel)
  try{
    for(const [i,row] of rows.entries()){
      const [a,b]=predictions.map(list=>list[i])
      const hashes=[hash(a),hash(b)]
      if(i<cache.rows.length){
        if(cache.rows[i].id!==row.key||!same(hashes,cache.rows[i].hashes))throw Error('Invalid cache.')
        continue
      }
      const choices=[]
      if(a!==b){
        choices.push(await comparePair(row.question,a,b,file,controller))
        choices.push(await comparePair(row.question,b,a,file,controller))
      }
      cache.rows.push({id:row.key,hashes,choices})
      save(path,cache)
      if((i+1)%8===0)console.log(task,seed,i+1,'/',rows.length)
    }
    const tally=summary(cache.rows)
    console.log(task,seed,JSON.stringify(tally))
    return {...meta,tally,cases:cache.rows}
  }finally{
    process.off('SIGINT',cancel)
    process.off('SIGTERM',cancel)
    rmSync(dir,{force:true,recursive:true})
  }
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const extended=process.argv.includes('--extended')
  const [dir,input,out,filter,round]=process.argv.slice(2).filter(arg=>arg!=='--extended')
  if(!out||filter&&!['writing','dialogue'].includes(filter)||round&&!['42','91'].includes(round))
    throw Error('Use WORK DATA_DIRECTORY RESULT_PATH [writing|dialogue] [42|91].')
  const work=resolve(dir)
  const reviewer=await fileHash(teacher)
  const results=[]
  for(const task of filter?[filter]:['writing','dialogue']){
    const pack=extended?{lessons:{[task]:{test:read(join(input,'transfer.json')).test[task]}}}:
      read(join(input,task==='dialogue'?'dialogue-tests.json':'lessons.json'))
    for(const seed of round?[Number(round)]:[42,91])results.push(await run(work,pack,task,seed,reviewer))
  }
  save(out,{format:1,extended,judge:'Qwen3.5 4B',reviewer,results})
}
