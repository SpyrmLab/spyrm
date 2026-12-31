// SPDX-License-Identifier: MIT
import {icon} from '../icons.mjs'
import {messagesFor,evidenceFor} from './evidence.mjs'
import {catalog} from './catalog.mjs'
const smolSizes=new Set(catalog.filter(m=>m.id.startsWith('smol')).map(m=>m.size))
export function sourceProfile(m){
  const small=m.id==='smol'||m.spec?.id?.startsWith('smol')||smolSizes.has(m.spec?.file?.size)
  return {small,compact:small||m.type==='native'&&!m.reader&&!m.span}
}
export function sentEvidence(model,refs){
  const {compact,small}=sourceProfile(model)
  return evidenceFor(refs,compact,small)
}

export const $=id=>document.getElementById(id)
export function el(tag,cls,text){
  const node=document.createElement(tag)
  if(cls)node.className=cls
  if(text!=null)node.textContent=text
  return node
}
export const glyph=key=>{
  const template=document.createElement('template')
  template.innerHTML=icon(key)
  return template.content.firstChild
}
export function button(text,action,style='outline',symbol){
  const b=el('button',style,text)
  b.type='button'
  if(symbol)b.prepend(glyph(symbol))
  b.onclick=action
  return b
}
export const option=(text,id)=>new Option(text,id)
export const fileSize=n=>n>=1e9?(n/1e9).toFixed(2)+' GB':n>=1e6?(n/1e6).toFixed(1)+' MB':Math.ceil(n/1000)+' KB'
export function save(file){
  const a=el('a')
  a.href=URL.createObjectURL(file)
  a.download=file.name
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
export const issue=(e,fallback)=>typeof e?.message==='string'&&/^[A-Za-z]{1,22}$/.test(e.message)?e.message:fallback
export function worker(name){return new Worker('/library/'+name+'-worker.mjs',{type:'module',name:'Spyrm '+name})}
// One request per worker. Ownership stays with the caller, including termination.
export function request(w,data,finish,progress=()=>{},signal){
  return new Promise((resolve,reject)=>{
    function end(fn,value){
      signal?.removeEventListener('abort',stop)
      w.onmessage=w.onerror=w.onmessageerror=null
      fn(value)
    }
    function stop(){end(reject,Error('stopped'))}
    if(signal?.aborted)return stop()
    signal?.addEventListener('abort',stop,{once:true})
    w.onerror=w.onmessageerror=e=>{e.preventDefault();end(reject,Error('loadError'))}
    w.onmessage=({data:d})=>{
      if(d?.error)return end(reject,Error(d.error))
      if(finish(d))end(resolve,d)
      else progress(d)
    }
    try{w.postMessage(data)}catch{end(reject,Error('loadError'))}
  })
}
export function timeout(controller,ms){
  const handle=setTimeout(()=>controller.abort(),ms)
  return ()=>clearTimeout(handle)
}
export class Search{
  constructor(){this.id=0}
  close(){this.w?.terminate();this.w=null}
  async call(query,signal){
    const id=++this.id
    this.w??=worker('search')
    return request(this.w,{...query,id},v=>v.id===id,undefined,signal)
  }
}
export async function streamJob(data,signal,step,path='/api/library/chat'){
  const res=await fetch(path,{method:'POST',signal,headers:{'Content-Type':'application/json'},
    cache:'no-store',body:JSON.stringify(data)})
  if(!res.ok){
    const error=await res.json().catch(()=>({}))
    throw Error(error.error||'loadError')
  }
  const reader=res.body.getReader()
  const decoder=new TextDecoder()
  let text='',final
  try{
    for(;;){
      const part=await reader.read()
      if(part.done)break
      text+=decoder.decode(part.value,{stream:true})
      const pieces=text.split('\n')
      text=pieces.pop()
      for(const line of pieces){
        if(!line)continue
        const event=JSON.parse(line)
        if(event.error)throw Error(event.error)
        if(event.done)final=event
        else step(event)
      }
      if(text.length>180000)throw Error('loadError')
    }
  }finally{await reader.cancel().catch(()=>{})}
  if(!final)throw Error('loadError')
  return final
}
export class Compute{
  unload(keepalive=false){
    this.w?.terminate()
    this.w=null
    this.runtime=null
    clearTimeout(this.expiry)
    if(this.lease){
      // Only the private lab returns a lease. It carries no chat text.
      const lease=this.lease
      this.lease=null
      fetch('/api/library/release',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({lease}),keepalive,redirect:'error'}).then(r=>r.json()).catch(()=>{})
    }
  }
  async answer(model,{question,lang,references=[],history=[],limit=256,step=()=>{},signal}){
    if(model.type==='router'){
      const r=await request(model.worker,{text:question},d=>!!d.route,step,signal)
      return {...r,text:r.route+' · '+Math.round(r.score*100)+'%',runtime:{backend:'CPU'}}
    }
    if(model.tuned&&references.length)throw Error('tuned')
    if(model.span&&!references.length)throw Error('chooseSource')
    const messages=model.span?null:model.tuned?[{role:'user',content:question}]:
      messagesFor({question,lang,references,history,...sourceProfile(model)})
    if(model.type==='native'){
      const data=model.span?{model:model.id,limit,question,passages:sentEvidence(model,references).map(r=>r.quote)}:
        {model:model.id,device:model.device,messages,limit}
      const {lease,idleMs,...answer}=await streamJob(data,signal,step)
      if(model.span&&answer.reason!=='abstain'){
        if(!Number.isInteger(answer.source)||!answer.text||!data.passages[answer.source]?.includes(answer.text))throw Error('unverified')
        answer.text='['+(answer.source+1)+'] '+JSON.stringify(answer.text)
      }
      if(lease){
        clearTimeout(this.expiry)
        this.lease=lease
        this.runtime=answer.runtime
        this.expiry=setTimeout(()=>{
          this.lease=this.runtime=null
          this.onExpiry?.()
        },idleMs)
      }
      return answer
    }
    if(model.type!=='browser')throw Error('modelMissing')
    const key=[model.key,model.device,model.adapterKey||''].join('/')
    this.w??=worker('model')
    try{
      const r=await request(this.w,{spec:{...model.spec,adapter:model.adapter,adapterBase:model.adapterBase,raw:!!model.raw,key,device:model.device},messages,limit},d=>d.done,step,signal)
      this.runtime=r.runtime
      return r
    }catch(e){this.unload();throw e}
  }
}
export const metrics=r=>r?[r.runtime?.backend,r.runtime?.layers!=null?r.runtime.layers+'/'+r.runtime.total+' GPU':null,
  Number.isFinite(r.firstMs)?r.firstMs+' ms TTFT':null,Number.isFinite(r.ms)?(r.ms/1000).toFixed(2)+' s':null,
  r.tokens?r.tokens+' tok':null].filter(Boolean).join(' · '):''
