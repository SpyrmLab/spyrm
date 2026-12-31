// SPDX-License-Identifier: MIT
// The optional classifier sees only the question and its supplied text.
// It cannot replace a quote, mark it correct or influence a training job.
import {randomUUID} from 'node:crypto'
import {mkdirSync,lstatSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {readingRequest} from './reading.mjs'

const installed=process.env.SPYRM_READER_CHECK||join(import.meta.dirname,'../runtime/reader-check')
export function hasReader(gen,path=installed){
  if(!gen.available||!gen.field?.pack?.lessons?.reading)return false
  try{
    return lstatSync(path).isDirectory()&&['adapter_config.json','adapters.safetensors','generative.json','source-check.json']
      .every(name=>lstatSync(join(path,name)).isFile())
  }catch{return false}
}

export async function checkSource(team,data,signal,path=installed){
  const {gen}=team
  if(team.current||!hasReader(gen,path))throw Error('Wait for the local source checker.')
  if(!data||Object.keys(data).length!==2)throw Error('Only a passage and a question are allowed.')
  const {question,passage}=data
  readingRequest(question,passage)
  signal.throwIfAborted()
  const id='draft-'+randomUUID()
  const folder=join(gen.root,id),file=join(folder,'input')
  const ctrl=gen.acquire(id)
  const stop=()=>ctrl.abort()
  signal.addEventListener('abort',stop,{once:true})
  const timeout=setTimeout(stop,120000)
  let created=false
  try{
    mkdirSync(folder,{mode:0o700})
    created=true
    writeFileSync(file,JSON.stringify({question,passage}),{mode:0o600,flag:'wx'})
    const result=await gen.run(['source','--adapter',path,'--prompts',file],ctrl,null,gen.field.base)
    ctrl.signal.throwIfAborted()
    if(typeof result.flagged!=='boolean')throw Error('Incomplete source check.')
    return {flagged:result.flagged}
  }finally{
    clearTimeout(timeout)
    signal.removeEventListener('abort',stop)
    try{if(created)rmSync(folder,{force:true,recursive:true})}finally{gen.release(id)}
  }
}

export async function inspectSource(res,team,data,send){
  const ctrl=new AbortController()
  const abort=()=>ctrl.abort()
  res.once('close',abort)
  try{
    const verdict=await checkSource(team,data,ctrl.signal)
    if(!res.destroyed)send(verdict)
  }catch(error){
    if(!res.destroyed)throw error
  }finally{res.off('close',abort)}
}
