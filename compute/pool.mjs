// SPDX-License-Identifier: MIT
// A personal compute pool. Inventory and remote consent come only from the
// operator. Data files cannot set SSH aliases, commands or local file names.
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdir,readFile,writeFile,lstat} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {validateWorkers,ensure,normalize,maxJob} from '../public/compute-job.mjs'
import {digest,verify} from './jobs.mjs'

export function schedule(inventory,requests){
  const groups=validateWorkers(inventory).map(w=>({...w,jobs:[],load:0}))
  ensure(requests.length>0&&requests.length<=32,'Choose 1–32 jobs.')
  requests.forEach((raw,index)=>{
    const job=normalize(raw)
    const group=groups.filter(w=>w.model===job.model&&w.device===job.device).sort((a,b)=>a.load-b.load)[0]
    ensure(group,'No compatible worker for job '+(index+1))
    group.load+=job.train.length*job.epochs
    group.jobs.push({index:index+1,digest:digest(job),rows:job.train.length,epochs:job.epochs})
  })
  return groups.filter(w=>w.jobs.length)
}
async function read(path,bytes){
  const st=await lstat(path)
  ensure(st.isFile()&&st.size<=bytes,'Invalid job or worker file.')
  return JSON.parse(await readFile(path,'utf8'))
}
async function launch(host,path,out,signal){
  const args=[join(import.meta.dirname,'cli.mjs'),...(host==='local'?['local',path,out]:['submit',path,out,'--host',host])]
  const child=spawn(process.execPath,args,{stdio:['ignore','ignore','inherit'],windowsHide:true})
  const stop=()=>child.kill()
  signal.addEventListener('abort',stop,{once:true})
  try{
    if(signal.aborted)stop()
    const [code]=await once(child,'close')
    ensure(code===0,'Training failed')
  }finally{signal.removeEventListener('abort',stop)}
}
const write=(file,value)=>writeFile(file,JSON.stringify(value,null,2)+'\n',{flag:'wx',mode:0o600})
export async function batch(config,out,paths,signal,allowed=[]){
  const inventory=await read(config,8192)
  const jobs=[]
  for(const p of paths){ensure(jobs.length<32);jobs.push(normalize(await read(p,maxJob)))}
  const groups=schedule(inventory,jobs)
  if(out==='-')return groups
  for(const group of groups)ensure(group.host==='local'||allowed.includes(group.host),'Preview first. Specify each approved SSH alias with --allow=HOST.')
  await mkdir(out,{mode:0o700})
  await write(join(out,'plan.json'),groups)
  const states=new Array(jobs.length)
  await Promise.all(groups.map(async({host,jobs:items})=>{
    for(const {index,digest:hash} of items){
      const job=jobs[index-1],dest=join(out,'run-'+index),file=dest+'.json'
      try{
        signal.throwIfAborted()
        // Always launch the snapshot we planned and hash checked.
        await writeFile(file,JSON.stringify(job),{flag:'wx',mode:0o600})
        console.error('Starting job',index,'on',host)
        await launch(host,file,dest,signal)
        const receipt=await read(join(dest,'receipt.json'),8192)
        await verify(job,{receipt,bytes:await readFile(join(dest,'adapter.zip'))})
        states[index-1]={index,hash,status:'verified',loss:receipt.validationLoss,seconds:receipt.seconds}
      }catch{
        states[index-1]={index,hash,status:signal.aborted?'stopped':'failed'}
        for(const item of items)if(item.index>index)states[item.index-1]={index:item.index,hash:item.digest,status:'skipped'}
        break
      }
    }
  }))
  await write(join(out,'summary.json'),states)
  return states
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const controller=new AbortController()
  for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>controller.abort())
  const [config,out,...args]=process.argv.slice(2)
  try{
    ensure(out&&args.length,'Use node compute/pool.mjs WORKERS.json - JOB.json [JOB2.json] to plan. Replace - with a new folder to run.')
    const allow=args.filter(s=>s.startsWith('--allow=')).map(s=>s.slice(8))
    const result=await batch(resolve(config),out==='-'?out:resolve(out),args.filter(s=>!s.startsWith('--allow=')),controller.signal,allow)
    console.log(JSON.stringify(result,null,2))
    if(out!=='-'&&result.some(r=>r.status!=='verified'))process.exitCode=1
  }catch(e){console.error(e.message);process.exitCode=1}
}
