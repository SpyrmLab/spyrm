// SPDX-License-Identifier: MIT
// Load at most one user-selected set of weights. No tool, URL or host interface.
import {visibleReply} from './reply.mjs'
import {Wllama} from '../vendor/wllama.mjs'
import {sha256} from '../vendor/hash.mjs'
import {catalog,checkHeader,hex,maxWeights} from './catalog.mjs'

let model,identity,task,runtime
const fail=reason=>{throw Error(reason)}
const bounded=s=>typeof s==='string'&&s.length>0&&s.length<=12000
export async function verify(file,expected){
  if(!(file instanceof Blob)||file.size>maxWeights)fail('size')
  checkHeader(new Uint8Array(await file.slice(0,24).arrayBuffer()),file.size)
  const hash=sha256.create()
  let at=0
  for(let n=0;n<file.size;n+=4*1024**2){
    hash.update(new Uint8Array(await file.slice(n,n+4*1024**2).arrayBuffer()))
    if(performance.now()-at>140){
      postMessage({stage:'verify',bytes:n,total:file.size})
      at=performance.now()
    }
  }
  const sha=hex(hash.digest())
  if(expected&&sha!==expected)fail('digest')
  return sha
}
async function load(file,device,sha,adapter){
  let layers=0,total=0
  function status(...args){
    const hit=/offloaded (\d+)\/(\d+) layers to GPU/.exec(args.join(' ').slice(0,240))
    if(hit){layers=+hit[1];total=+hit[2]}
  }
  const logger={debug:status,log:status,warn:status,error:status}
  const candidate=new Wllama({default:new URL('../vendor/wllama.wasm',import.meta.url).href},{logger})
  postMessage({stage:'loading',device})
  try{
    await candidate.loadModel([file],{n_ctx:3072,n_batch:128,n_ubatch:128,
      n_threads:Math.max(1,Math.min(3,Math.floor((navigator.hardwareConcurrency||2)/2))),
      n_gpu_layers:device==='cpu'?0:device==='hybrid'?8:999,
      n_parallel:1,log_level:2,reasoning_budget_tokens:0,reasoning_format:'none',rpc_workers:0,
      ...(adapter?{lora_adapters:[{blob:adapter,scale:1}]}:{})})
    if(device!=='cpu'&&!layers)fail('gpuMissing')
    const info=candidate.getLoadedContextInfo()
    if(!info.has_chat)fail('chatTemplate')
    model=candidate
    runtime={sha,backend:layers?'WebGPU':'CPU',layers,total:total||info.n_layer,context:info.n_ctx}
  }catch(error){
    await candidate.exit().catch(()=>{})
    throw error
  }
}
async function prepare(spec){
  const {key,device,adapter}=spec
  let {file}=spec
  if(identity===key&&model)return
  if(model)await model.exit()
  identity=model=runtime=null
  const known=catalog.find(m=>m.id===spec.id)
  if(!known&&spec.id!=='custom')fail('format')
  if(known&&file?.desktop===true){
    postMessage({stage:'loading'})
    const response=await fetch('/api/desktop/weights/'+known.id,{signal:task.signal,cache:'no-store'})
    if(!response.ok||Number(response.headers.get('content-length'))!==known.size)fail('modelMissing')
    file=await response.blob()
  }
  const sha=await verify(file,known?.sha)
  if(adapter){
    await verify(adapter)
    if(spec.adapterBase&&catalog.find(m=>m.id===spec.adapterBase)?.sha!==sha)fail('wrongBase')
  }
  let selected=device
  if(device==='auto'){
    const gpu=await navigator.gpu?.requestAdapter().catch(()=>null)
    selected=gpu&&!gpu.info?.isFallbackAdapter?'gpu':'cpu'
  }
  try{await load(file,selected,sha,adapter)}
  catch(e){
    if(device!=='auto'||selected==='cpu'||e.message==='chatTemplate')throw e
    postMessage({stage:'fallback'})
    await load(file,'cpu',sha,adapter)
  }
  identity=key
}
self.onmessage=async({data})=>{
  if(data.stop){task?.abort();return}
  if(task)return
  task=new AbortController()
  const start=performance.now()
  try{
    const {spec,messages,limit}=data
    if(!Array.isArray(messages)||!messages.length||messages.length>10||
        !messages.every(m=>['assistant','system','user'].includes(m.role)&&bounded(m.content))||
        messages.reduce((n,m)=>n+m.content.length,0)>13000||![128,256,512,768].includes(limit))fail('tooLong')
    await prepare(spec)
    task.signal.throwIfAborted()
    const ready=performance.now()
    postMessage({stage:'decoding',runtime,loadMs:Math.round(ready-start)})
    const settings={temperature:0,max_tokens:limit,stream:true,abortSignal:task.signal,cache_prompt:false}
    const stream=spec.raw?await model.createCompletion({...settings,prompt:messages.at(-1).content}):
      await model.createChatCompletion({...settings,messages,chat_template_kwargs:{enable_thinking:false}})
    let answer='',reason='',tokens,first,reported=0
    for await(const item of stream){
      task.signal.throwIfAborted()
      const chunk=item.choices?.[0]
      if(item.usage?.completion_tokens)tokens=item.usage.completion_tokens
      if(chunk?.finish_reason)reason=chunk.finish_reason
      const fragment=spec.raw?chunk?.text:chunk?.delta?.content
      if(!fragment)continue
      answer+=fragment
      const shown=visibleReply(answer,true)
      if(!shown)continue
      first??=performance.now()
      if(answer.length>18000)fail('tooLong')
      if(performance.now()-reported>65){
        postMessage({partial:shown})
        reported=performance.now()
      }
    }
    const text=visibleReply(answer)
    if(!text)fail('noOutput')
    postMessage({done:true,text,runtime,reason,tokens,firstMs:Math.round(first-start),ms:Math.round(performance.now()-start)})
  }catch(error){
    const reason=task.signal.aborted?'stopped':error.message
    const allowed=['stopped','size','format','digest','modelMissing','wrongBase','chatTemplate','gpuMissing','tooLong','noOutput']
    postMessage({error:allowed.includes(reason)?reason:/context|tokens|exceed/i.test(reason)?'tooLong':'loadError'})
  }finally{task=null}
}
