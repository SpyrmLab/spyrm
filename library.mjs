// SPDX-License-Identifier: MIT
import {visibleReply} from './public/library/reply.mjs'
import {randomUUID} from 'node:crypto'
import {members} from './adapter-zip.mjs'
import {mlxOnly} from './generative.mjs'
import {lstatSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {base,capabilities,coach,qwen,hasQwen} from './local.mjs'
import {availableDevices,defaultDevice,deviceLabel,requireDevice} from './accelerators.mjs'

const clean=value=>value.replaceAll('<|','‹|').replaceAll('|>','|›')
// The operator can explicitly install one reading adapter. There is no API
// for supplying paths. Both Python loaders verify the base and member hashes.
const reader=process.env.SPYRM_LIBRARY_READER
const span=process.env.SPYRM_SPAN_READER
const pins=JSON.parse(readFileSync(new URL('./scripts/span-models.json',import.meta.url))).md.pins
export function readySpan(folder){
  if(!folder)return false
  try{
    return lstatSync(folder).isDirectory()&&Object.entries(pins).every(([key,[size]])=>{
      const s=lstatSync(join(folder,key))
      return s.isFile()&&s.size===size
    })
  }catch{return false}
}
export function readRequest({question,passages}){
  const valid=(s,max)=>typeof s==='string'&&!!s.trim()&&s.length<=max&&!/[\u0000\uD800-\uDFFF]/u.test(s)
  if(!valid(question,1500)||!Array.isArray(passages)||!passages.length||passages.length>4||
    passages.some(p=>!valid(p,520)))throw Error('format')
  return {question,passages}
}
export function hasLibraryReader(folder){
  if(!folder)return false
  try{
    return lstatSync(folder).isDirectory()&&members.every(name=>{
      const stat=lstatSync(join(folder,name))
      return stat.isFile()&&stat.size>0&&stat.size<=(name.endsWith('.json')?65536:31*1024**2)
    })
  }catch{return false}
}
export function libraryModels(gen){
  const items=[]
  if(readySpan(span))items.push({id:'span',name:'Echo · mDeBERTa',engine:'PyTorch · CPU',span:true})
  if(capabilities.teacher)items.push({id:'coach',name:'Qwen3.5 · GGUF',engine:'llama.cpp'})
  if(gen.available)items.push({id:'smol',name:'SmolLM2 135M'})
  if(hasQwen)items.push({id:'qwen',name:'Qwen2.5 0.5B'})
  if(hasQwen&&hasLibraryReader(reader))items.push({id:'reader',name:'Spyrm Reader · Qwen2.5 0.5B',reader:true})
  // Explicitly selected manual checkpoints only. Never expose an arbitrary folder.
  // Library models can be downloaded or switched to a PyTorch backend.
  // Seven-projection adapters stay in the private MLX training workspace.
  for(const r of gen.runs.filter(r=>!r.auto&&r.status==='ready'&&!mlxOnly(r)).slice(0,24)){
    if(r.personalTask==='instruct'?!hasQwen:r.personalTask?!gen.field:!gen.available)continue
    items.push({id:r.id,name:(r.personalTask?'Qwen2.5 · '+r.personalTask:'SmolLM2')+' · '+r.id.slice(0,8),
      tuned:true,preferred:r.device||defaultDevice})
  }
  return items
}
export async function libraryStatus(gen){
  const models=libraryModels(gen)
  const devices=(gen.available||hasQwen)?(await availableDevices()).map(id=>({id,name:deviceLabel(id)})):[]
  return {local:true,models,devices,preferred:defaultDevice,busy:gen.busy}
}
export function nativePrompt(messages){
  if(!Array.isArray(messages)||!messages.length||messages.length>10||messages.at(-1)?.role!=='user'||
    !messages.every((m,i)=>m&&typeof m.content==='string'&&m.content.trim()&&m.content.length<=4100&&
      (i===0&&m.role==='system'||m.role==='assistant'||m.role==='user')&&!/[\0\uD800-\uDFFF]/u.test(m.content)))throw Error('message')
  const prompt=messages.map(m=>'<|im_start|>'+m.role+'\n'+clean(m.content)+'<|im_end|>\n').join('')+'<|im_start|>assistant\n'
  if(prompt.length>4096)throw Error('tooLong')
  return prompt
}
export async function libraryAnswer(gen,data,res){
  const {model,device=defaultDevice,messages,limit}=data
  const item=libraryModels(gen).find(m=>m.id===model)
  const send=v=>{if(!res.destroyed&&!res.writableEnded)res.write(JSON.stringify(v)+'\n')}
  const error=(reason,status)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify({error:reason})+'\n')}
  if(!item||![128,256,512,768].includes(limit))return error('modelMissing',400)
  if(gen.busy)return error('busy',409)
  let prompt
  try{prompt=item.span?readRequest(data):nativePrompt(messages);if(!item.engine)requireDevice(device)}catch(e){return error(e.message==='tooLong'?'tooLong':'format',400)}
  const id='draft-'+randomUUID()
  const ctrl=gen.acquire(id,true,item.span||!item.engine)
  const abort=()=>ctrl.abort()
  const start=Date.now()
  res.once('close',abort)
  const timer=setTimeout(abort,240000)
  try{
    res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8','X-Accel-Buffering':'no'})
    send({stage:'loading'})
    let text,tokens,lease,idleMs,source,actual=item.engine||deviceLabel(device)
    if(item.span){
      const result=await gen.chat.answer({base:span,device:'span-cpu',span:true,prompt,limit},ctrl.signal,()=>{})
      lease=result.lease
      idleMs=result.idleMs
      source=result.source
      text=result.predictions[0]
      if(!Number.isInteger(source)||source< -1||source>=prompt.passages.length||
        (source===-1?text!=='':(!text||!prompt.passages[source].includes(text))))throw Error('invalid')
    }else if(model==='coach'){
      text=await coach(messages.map(m=>({role:m.role,content:clean(m.content)})),ctrl.signal,limit)
    }else{
      const r=item.tuned?gen.runs.find(r=>r.id===model):null
      const weights=r?gen.model(r):model==='smol'?base:qwen
      const adapter=item.reader?reader:r?gen.ready(model):undefined
      if(r)prompt=gen.prompt(r,messages.at(-1).content)
      const result=await gen.chat.answer({base:weights,device,adapter,prompt,limit},ctrl.signal,
        p=>send({partial:visibleReply(p.text,true),tokens:p.tokens}))
      lease=result.lease
      idleMs=result.idleMs
      text=result.predictions?.[0]
      tokens=result.tokens?.[0]
      if(result.device)actual=deviceLabel('torch-'+result.device)
    }
    ctrl.signal.throwIfAborted()
    if(!item.span)text=visibleReply(text)
    if(!text&&source!==-1)throw Error('noOutput')
    send({done:true,text:text.trim().slice(0,18000),tokens,lease,idleMs,source,reason:source===-1?'abstain':tokens===limit?'length':'stop',runtime:{backend:actual},ms:Date.now()-start})
  }catch(e){
    send({error:ctrl.signal.aborted?'stopped':['tooLong','noOutput'].includes(e.message)?e.message:'loadError'})
  }finally{
    clearTimeout(timer)
    res.off('close',abort)
    if(!res.destroyed)res.end()
    gen.release(id)
  }
}
