#!/usr/bin/env node
// SPDX-License-Identifier: MIT
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createReadStream} from 'node:fs'
import {mkdir,lstat,rmdir,writeFile} from 'node:fs/promises'
import {join,resolve,isAbsolute} from 'node:path'
import {tmpdir} from 'node:os'
import {lockWorkspace} from '../workspace.mjs'
import {configured,digest,ensure,maxArchive,maxJob,normalize,train,verify,readResponse} from './jobs.mjs'

const usage=[
  'node compute/cli.mjs check JOB',
  'node compute/cli.mjs local JOB NEW_DIRECTORY',
  'node compute/cli.mjs submit JOB NEW_DIRECTORY --host SSH_ALIAS',
  'node compute/cli.mjs verify JOB DIRECTORY',
  'node compute/cli.mjs worker'
].join('\n')
const parse=bytes=>{
  try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}
  catch{throw Error('Expected UTF-8 JSON.')}
}
const write=value=>process.stdout.write(JSON.stringify(value)+'\n')
const save=(path,bytes)=>writeFile(path,bytes,{mode:0o600,flag:'wx'})
async function bounded(input,max){
  const chunks=[]
  let size=0
  for await(const chunk of input){
    size+=chunk.length
    ensure(size<=max,'Input too large.')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}
async function file(path,max){
  const st=await lstat(path)
  ensure(st.isFile()&&st.size<=max,'Expected a bounded regular file.')
  return bounded(createReadStream(path),max)
}
const json=async(path,max=8192)=>parse(await file(path,max))
const controller=new AbortController()
const {signal}=controller
for(const name of ['SIGINT','SIGTERM','SIGHUP'])process.once(name,()=>controller.abort())
process.stdout.on('error',()=>{controller.abort();process.exitCode=1})

async function worker(){
  const env=process.env
  const home=env.SPYRM_COMPUTE_HOME
  ensure(env.SPYRM_COMPUTE_ENABLED==='1','Worker disabled.')
  if(env.SSH_ORIGINAL_COMMAND!==undefined)ensure(env.SSH_ORIGINAL_COMMAND==='spyrm-compute')
  ensure(home&&isAbsolute(home)&&typeof process.getuid==='function')
  const st=await lstat(home)
  ensure(st.isDirectory()&&st.uid===process.getuid()&&!(st.mode&0o077),'Use a dedicated private worker directory.')
  const timer=setTimeout(()=>process.stdin.destroy(Error('Incomplete request.')),30000)
  let request
  try{request=parse(await bounded(process.stdin,maxJob))}finally{clearTimeout(timer)}
  const job=normalize(request)
  ensure(env.SPYRM_COMPUTE_MODEL===job.model&&env.SPYRM_COMPUTE_DEVICE===job.device)
  configured(job)
  signal.throwIfAborted()
  const release=lockWorkspace(home)
  try{
    const {bytes,receipt}=await train(job,home,signal,write)
    write({kind:'result',receipt,archive:bytes.toString('base64')})
  }finally{release()}
}

// No user-supplied command, remote paths, forwarded devices or interactive
// authentication. Use the operator's existing SSH host alias and known key.
async function submit(job,alias){
  ensure(/^[a-zA-Z][a-zA-Z0-9-]{0,62}$/.test(alias),'Expected a trusted SSH host alias.')
  const args=['-T','-oBatchMode=yes','-oStrictHostKeyChecking=yes','-oClearAllForwardings=yes',
    '-oForwardAgent=no','-oForwardX11=no','-oControlMaster=no','-oControlPath=none',
    '-oConnectTimeout=15','-oServerAliveInterval=10','-oServerAliveCountMax=3','--',alias,'spyrm-compute']
  const child=spawn('ssh',args,{stdio:['pipe','pipe','inherit'],signal,windowsHide:true,timeout:185*60000})
  const end=once(child,'close').then(([code])=>code,()=>-1)
  child.stdin.on('error',()=>{})
  child.stdin.end(JSON.stringify(job))
  try{
    const result=await readResponse(job,child.stdout,write)
    ensure(await end===0,'Worker exited unexpectedly.')
    return result
  }catch(error){
    if(child.exitCode===null)child.kill()
    throw error
  }
}

async function main([command,...args]){
  if(!command||command==='--help')return console.log(usage)
  if(command==='worker'&&!args.length)return worker()
  const valid=({check:1,local:2,verify:2})[command]===args.length||
    command==='submit'&&args[2]==='--host'&&args.length===4
  ensure(valid,usage)
  const [path,out]=args
  const job=normalize(await json(path,maxJob))
  if(command==='check')return write({digest:digest(job),model:job.model,device:job.device,
    epochs:job.epochs,trainRows:job.train.length,validationRows:job.validation.length})
  if(command==='verify'){
    const receipt=await json(join(out,'receipt.json'))
    const bytes=await file(join(out,'adapter.zip'),maxArchive)
    await verify(job,{receipt,bytes})
    return write({kind:'verified',receipt})
  }
  const dir=resolve(out)
  await mkdir(dir,{mode:0o700})
  try{
    signal.throwIfAborted()
    const {receipt,bytes}=command==='local'?await train(job,tmpdir(),signal,write):await submit(job,args[3])
    signal.throwIfAborted()
    await save(join(dir,'adapter.zip'),bytes)
    await save(join(dir,'receipt.json'),JSON.stringify(receipt,null,2)+'\n')
    write({kind:'complete',receipt})
  }catch(error){
    await rmdir(dir).catch(()=>{}) // Only remove our own empty output directory.
    throw error
  }
}
main(process.argv.slice(2)).catch(error=>{
  const remote=process.argv[2]==='worker'
  const message=remote?'Worker rejected this job or stopped before completion.':error.message
  console.error(signal.aborted?'Stopped.':message)
  process.exitCode=1
})
