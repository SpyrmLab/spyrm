// SPDX-License-Identifier: MIT
import {catalog,storage,cachedName,hex,rangePolicy} from './catalog.mjs'
import {sha256} from '../vendor/hash.mjs'

let controller
self.onmessage=async({data})=>{
  if(data.cancel){controller?.abort();return}
  const m=catalog.find(m=>m.id===data.id)
  if(!m||controller)return
  controller=new AbortController()
  const {signal}=controller
  let entry,handle,writer,reader
  try{
    let dir
    try{dir=await storage(true)}catch{}
    const chunks=[],hash=sha256.create()
    let bytes=0,stamp=0,flushed=0
    if(dir){
      entry=await dir.getFileHandle(cachedName(m),{create:true})
      // A single writer owns the partial file. Flush every 8 MiB, including
      // on cancellation. The last chunk is committed only after verification.
      if(entry.createSyncAccessHandle){
        try{handle=await entry.createSyncAccessHandle()}
        catch(e){if(e.name==='NoModificationAllowedError'||e.name==='InvalidStateError')throw Error('busy')}
      }
      const have=handle?.getSize()||0
      const quota=await navigator.storage.estimate?.().catch(()=>({}))
      if(quota&&quota.quota-quota.usage<(m.size-have)*1.05)throw Error('space')
      if(handle&&have>0&&have<=m.size){
        const block=new Uint8Array(4*1024**2)
        while(bytes<have){
          signal.throwIfAborted()
          const n=handle.read(block,{at:bytes})
          if(!n)throw Error('fetch')
          hash.update(block.subarray(0,n));bytes+=n
          if(performance.now()-stamp>140){
            postMessage({bytes,checking:true})
            stamp=performance.now()
            await new Promise(resolve=>setTimeout(resolve,0))
          }
        }
        flushed=bytes
      }else if(handle)handle.truncate(0)
      if(!handle&&entry.createWritable){
        try{writer=await entry.createWritable()}
        catch(e){if(e.name==='QuotaExceededError')throw e}
      }
    }
    const session=!handle&&!writer
    // Private browsing and web views can have no persistent storage.
    if(session&&m.size>512*1024**2)throw Error('noStore')
    if(session)postMessage({session:true})
    function append(chunk,at){
      if(handle){
        if(handle.write(chunk,{at})!==chunk.length)throw Error('space')
        if(at+chunk.length-flushed>=8*1024**2){handle.flush();flushed=at+chunk.length}
      }else if(writer)return writer.write(chunk)
      else chunks.push(chunk)
    }
    let last
    if(bytes<m.size){
      const get=offset=>fetch(m.url,{credentials:'omit',referrerPolicy:'no-referrer',signal,cache:'no-store',
        headers:offset?{Range:'bytes='+offset+'-'}:{}})
      let response=await get(bytes)
      if(bytes&&[400,403,416].includes(response.status)){
        await response.body?.cancel().catch(()=>{})
        response=await get(0)
      }
      if(!response.ok||!response.body||!/^https:\/\/([^./]+\.)*(hf\.co|huggingface\.co)\//i.test(response.url))throw Error('fetch')
      const action=rangePolicy(response.status,bytes,m.size,response.headers)
      if(action==='restart'){
        handle.truncate(0)
        bytes=flushed=0
      }
      const streamHash=action==='restart'?sha256.create():hash
      reader=response.body.getReader()
      for(;;){
        const chunk=await reader.read()
        if(chunk.done)break
        if(!chunk.value.length)continue
        signal.throwIfAborted()
        const at=bytes
        bytes+=chunk.value.length
        if(bytes>m.size)throw Error('digest')
        streamHash.update(chunk.value)
        if(bytes===m.size)last=chunk.value
        else await append(chunk.value,at)
        if(performance.now()-stamp>100){postMessage({bytes});stamp=performance.now()}
      }
      signal.throwIfAborted()
      if(bytes!==m.size)throw Error('fetch')
      if(hex(streamHash.digest())!==m.sha)throw Error('digest')
      if(last)await append(last,bytes-last.length)
    }else if(hex(hash.digest())!==m.sha)throw Error('digest')
    if(handle){handle.flush();handle.close();handle=null}
    if(writer){await writer.close();writer=null}
    postMessage({file:session?new File(chunks,m.file):await entry.getFile(),session})
  }catch(e){
    if(handle){
      try{
        if(e.message==='digest')handle.truncate(0)
        handle.flush()
      }catch{}
      handle.close()
    }
    await writer?.abort().catch(()=>{})
    await reader?.cancel().catch(()=>{})
    postMessage({error:signal.aborted?'stopped':e.name==='QuotaExceededError'||e.message==='space'?'space':
      ['digest','noStore','busy'].includes(e.message)?e.message:'downloadError'})
  }
}
