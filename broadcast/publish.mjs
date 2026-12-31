// SPDX-License-Identifier: MIT
// This process has no listener. The only outbound requests go to the
// owner's loopback service. Nothing in the visitor request selects a URL.
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {setTimeout as wait} from 'node:timers/promises'
import {writeFile,rename,mkdir,readdir,unlink,stat} from 'node:fs/promises'
import {portable} from '../engine/portable.mjs'
import {projectCheckpoint,projectArchive,projectGallery,projectState} from './projection.mjs'
export async function publish(folder,port,stop){
  if(!Number.isInteger(port)||port<1||port>65535)throw Error('Specify a local lab port.')
  const lab='http://127.0.0.1:'+port+'/api/'
  const models=join(folder,'models')
  await mkdir(models,{recursive:true})
  async function save(file,data){
    const tmp=file+'.tmp'
    await writeFile(tmp,typeof data==='string'?data:JSON.stringify(data),{mode:0o640})
    await rename(tmp,file)
  }
  async function get(path,limit){
    const response=await fetch(lab+path,{redirect:'error',signal:AbortSignal.any([stop,AbortSignal.timeout(20000)])})
    if(!response.ok)throw Error('Source offline')
    const raw=Buffer.from(await response.arrayBuffer())
    if(raw.length>limit)throw Error('Size limit exceeded')
    return raw
  }
  const exists=f=>stat(f).then(s=>s.isFile(),()=>false)
  let archive,archiveKey='',galleryKey=null,retry=0,building=null,tryAfter=0
  async function refresh(s){
    const key=[s.cycle,s.phase,s.discovery?.id].join('-')
    if(key!==archiveKey){
      const data=JSON.parse(await get('observatory',8e6))
      archive=projectArchive(data)
      await save(join(folder,'archive.json'),archive)
      archiveKey=key
    }
  }
  // A delayed or unavailable download must never suspend the live view.
  // Publish the catalog atomically after every artifact passes validation.
  function gallery(){
    if(!archive||building||Date.now()<tryAfter||stop.aborted)return
    const head=archive.cycles[0]?.cycle||0
    if(head===galleryKey)return
    building=syncModels(head,archive).catch(()=>{
      tryAfter=Date.now()+15000
      if(!stop.aborted)console.warn('Model catalog refresh delayed. Keeping previous catalog.')
    }).finally(()=>{building=null})
  }
  // The upstream ID authenticates the lab JSON. Filtering source metadata
  // changes its bytes, so the public index needs the digest of the safe JSON.
  // Keep this mapping private and bounded to the current generation.
  let verified=new Map()
  async function syncModels(head,archive){
    const catalog=projectGallery(JSON.parse(await get('playground',2e6)),archive)
    const keep=new Set(),next=new Map()
    for(const dataset of catalog.datasets)for(const item of dataset.models){
      const inputId=item.id
      const binding=JSON.stringify([dataset.id,dataset.labels,dataset.source])
      const prior=verified.get(inputId)
      const cached=prior&&prior.binding===binding&&join(models,prior.id)
      if(cached&&await exists(cached+'.json')&&await exists(cached+'.html')){
        item.id=prior.id
      }else{
        const raw=await get('playground/model?id='+inputId,32e6)
        const {safe,body,id}=projectCheckpoint(raw,inputId,dataset)
        item.id=id
        const target=join(models,item.id)
        await save(target+'.json',body)
        await save(target+'.html',portable(safe,dataset.id,dataset.source))
      }
      next.set(inputId,{id:item.id,binding})
      keep.add(item.id)
    }
    await save(join(folder,'gallery.json'),catalog)
    verified=next
    for(const file of await readdir(models)){
      if(/^[\da-f]{64}\.(json|html)$/.test(file)&&!keep.has(file.split('.')[0]))await unlink(join(models,file))
    }
    galleryKey=head
  }
  const live=join(folder,'live.json')
  async function stream(){
    const abort=new AbortController()
    const signal=AbortSignal.any([stop,abort.signal])
    let timer,reader
    // On Node 22 aborting fetch after the headers can leave a pending
    // event read alive. Cancel that read on both shutdown and timeout.
    const cancel=()=>reader?.cancel().catch(()=>{})
    function reset(){
      clearTimeout(timer)
      timer=setTimeout(()=>abort.abort(),45000)
    }
    reset()
    try{
      const response=await fetch(lab+'agents/events',{redirect:'error',signal})
      if(!response.ok)throw Error('Missing feed')
      reader=response.body.getReader()
      const decoder=new TextDecoder()
      signal.addEventListener('abort',cancel,{once:true})
      let buffer='',frame
      while(!signal.aborted){
        const {done,value}=await reader.read()
        if(done||signal.aborted)break
        reset()
        buffer+=decoder.decode(value,{stream:true})
        if(buffer.length>2e6)throw Error('Event too large')
        let i
        while((i=buffer.indexOf('\n\n'))!==-1){
          const raw=buffer.slice(0,i)
          buffer=buffer.slice(i+2)
          if(raw.startsWith('data: ')){
            const state=JSON.parse(raw.slice(6))
            await refresh(state)
            frame=projectState(state,archive)
            retry=0
          }
          if(frame){
            gallery()
            await save(live,{updated:Date.now(),frame:{...frame,galleryCycle:galleryKey??-1}})
          }
        }
      }
    }finally{
      clearTimeout(timer)
      signal.removeEventListener('abort',cancel)
      abort.abort()
      await cancel()
      reader?.releaseLock()
    }
  }
  while(!stop.aborted){
    try{await stream()}catch{
      if(!stop.aborted)console.warn('Observation stream interrupted. Retrying the private feed.')
    }
    await save(live,{updated:Date.now(),frame:{offline:true}})
    archiveKey=''
    if(!stop.aborted)await wait(Math.min(15000,1000*2**Math.min(4,retry++)),undefined,{signal:stop}).catch(()=>{})
  }
  await building
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const ctrl=new AbortController()
  process.on('SIGTERM',()=>ctrl.abort())
  process.on('SIGINT',()=>ctrl.abort())
  await publish(process.env.SPYRM_FEED,Number(process.env.LAB_PORT||4937),ctrl.signal)
}
