// SPDX-License-Identifier: MIT
// The desktop uses a new loopback port at launch. Its model store must not
// depend on an individual origin, a web view or a browser's cache eviction.
import {constants} from 'node:fs'
import {lstat,mkdir,open,rename,statfs,unlink} from 'node:fs/promises'
import {pipeline} from 'node:stream/promises'
import {createHash,randomUUID} from 'node:crypto'
import {join} from 'node:path'
import {catalog,cachedName,rangePolicy} from '../public/library/catalog.mjs'

const fail=reason=>{throw Error(reason)}
const safe=e=>['digest','space','busy','format','stopped'].includes(e?.message)?e.message:
  e?.code==='ENOSPC'?'space':'downloadError'
const flag=constants.O_NOFOLLOW||0
const minFree=96*1024**2
async function existing(path){
  try{
    const info=await lstat(path)
    if(!info.isFile()||info.nlink!==1)fail('format')
    return info
  }catch(e){if(e.code!=='ENOENT')throw e}
}
async function checked(path,mode){
  const f=await open(path,mode|flag,0o600)
  try{
    const info=await f.stat()
    if(!info.isFile()||info.nlink!==1)fail('format')
    return f
  }catch(e){await f.close();throw e}
}
export async function getWeightsResponse(m,offset,signal,load=fetch){
  const headers={'Accept-Encoding':'identity'}
  if(offset)headers.Range='bytes='+offset+'-'
  let url=new URL(m.url)
  for(let count=0;count<=5;count++){
    if(url.protocol!=='https:'||url.username||url.password||url.port||
      !/^(?:[a-z\d-]+\.)*(?:hf\.co|huggingface\.co)$/.test(url.hostname))fail('downloadError')
    const r=await load(url,{redirect:'manual',credentials:'omit',signal,headers})
    if([301,302,303,307,308].includes(r.status)&&r.headers.has('location')){
      await r.body?.cancel()
      url=new URL(r.headers.get('location'),url)
      continue
    }
    if(offset&&[400,403,416].includes(r.status)){
      await r.body?.cancel()
      return getWeightsResponse(m,0,signal,load)
    }
    if(!r.ok||!r.body){
      await r.body?.cancel()
      fail('downloadError')
    }
    return r
  }
  fail('downloadError')
}
// One writer per desktop workspace. Only fixed model IDs can reach here
// from the page. A final file is promoted only after hashing every byte.
export function desktopWeights(home,{choices=catalog,load=fetch}={}){
  const dir=join(home,'weights'),prefs=join(dir,'default.json')
  const find=id=>choices.find(m=>m.id===id)
  const location=m=>join(dir,cachedName(m))
  const validKey=key=>typeof key==='string'&&(key===''||
    /^local-(?:coach|smol|qwen|[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/.test(key)||
    choices.some(m=>key==='saved-'+m.id))
  let controller,writing=false
  async function ready(){
    await mkdir(dir,{mode:0o700,recursive:true})
    if(!(await lstat(dir)).isDirectory())fail('format')
  }
  async function preference(){
    const info=await existing(prefs)
    if(!info||info.size>128)return ''
    const f=await checked(prefs,constants.O_RDONLY)
    try{
      const key=JSON.parse(await f.readFile('utf8'))
      return validKey(key)?key:''
    }catch{return ''}
    finally{await f.close()}
  }
  async function pin(key){
    if(!validKey(key))fail('format')
    if(key.startsWith('saved-')){
      const m=find(key.slice(6))
      if((await existing(location(m)))?.size!==m.size)fail('format')
    }
    const tmp=join(dir,randomUUID()+'.tmp')
    const f=await checked(tmp,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL)
    try{
      try{await f.writeFile(JSON.stringify(key))}finally{await f.close()}
      await rename(tmp,prefs)
    }catch(e){await unlink(tmp).catch(()=>{});throw e}
  }
  async function snapshot(){
    const saved=[],partial=[]
    for(const m of choices){
      const path=location(m)
      if((await existing(path))?.size===m.size)saved.push(m.id)
      else{
        const bytes=(await existing(path+'.part'))?.size
        if(bytes>0&&bytes<=m.size)partial.push([m.id,bytes])
      }
    }
    return {saved,partial,remember:await preference()}
  }
  async function erase(m){
    if(await preference()==='saved-'+m.id)await pin('')
    for(const path of [location(m),location(m)+'.part'])if(await existing(path))await unlink(path)
  }
  async function receive(m,signal,send){
    const path=location(m),draft=path+'.part'
    if((await existing(path))?.size===m.size)return
    const before=await existing(draft)
    const handle=await checked(draft,constants.O_RDWR|(before?0:constants.O_CREAT|constants.O_EXCL))
    try{
      let offset=(await handle.stat()).size
      if(offset>m.size)fail('digest')
      const enough=async bytes=>{
        const fs=await statfs(dir)
        if(fs.bavail*fs.bsize<bytes+minFree)fail('space')
      }
      await enough(m.size-offset)
      let last=0,hash=createHash('sha256')
      function report(bytes){
        if(Date.now()-last<125)return
        last=Date.now();send({bytes})
      }
      if(offset){
        const scan=Buffer.alloc(4*1024**2)
        for(let pos=0;pos<offset;){
          signal.throwIfAborted()
          const {bytesRead}=await handle.read(scan,0,Math.min(scan.length,offset-pos),pos)
          if(!bytesRead)fail('digest')
          hash.update(scan.subarray(0,bytesRead))
          pos+=bytesRead;report(pos)
        }
      }
      if(offset<m.size){
        const r=await getWeightsResponse(m,offset,signal,load)
        try{
          if(rangePolicy(r.status,offset,m.size,r.headers)==='restart'){
            await enough(m.size)
            await handle.truncate(0)
            hash=createHash('sha256');offset=0
          }
          for await(const part of r.body){
            signal.throwIfAborted()
            if(offset+part.byteLength>m.size)fail('digest')
            hash.update(part)
            for(let at=0;at<part.byteLength;){
              const {bytesWritten}=await handle.write(part,at,part.byteLength-at,offset)
              if(!bytesWritten)fail('space')
              at+=bytesWritten;offset+=bytesWritten
            }
            report(offset)
          }
        }finally{if(!r.body.locked)await r.body.cancel().catch(()=>{})}
      }
      signal.throwIfAborted()
      if(offset!==m.size)fail('downloadError')
      if(hash.digest('hex')!==m.sha)fail('digest')
      await handle.sync()
    }catch(e){
      if(e.message==='digest')await handle.truncate(0).catch(()=>{})
      throw e
    }finally{await handle.close()}
    await rename(draft,path)
  }
  async function serve(req,res,path,body){
    const respond=(data,code=200)=>{
      if(res.destroyed||res.writableEnded)return
      res.writeHead(code,{'Content-Type':'application/json'})
      res.end(JSON.stringify(data))
    }
    const base='/api/desktop/weights'
    try{
      await ready()
      if(req.method==='GET'&&path===base)return respond(await snapshot())
      if(req.method==='GET'&&path.startsWith(base+'/')){
        const m=find(path.slice(base.length+1))
        if(!m||(await existing(location(m)))?.size!==m.size)return respond({error:'modelMissing'},404)
        const f=await checked(location(m),constants.O_RDONLY)
        try{
          res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':m.size,
            'Cross-Origin-Resource-Policy':'same-origin','Cache-Control':'no-store'})
          return await pipeline(f.createReadStream({autoClose:false,start:0,end:m.size-1}),res)
        }finally{await f.close()}
      }
      if(req.method!=='POST'||path!==base)return respond({error:'format'},404)
      const data=await body(req)
      if(Object.keys(data).length!==2||typeof data.id!=='string'||typeof data.action!=='string')fail('format')
      if(writing)return respond({error:'busy'},409)
      const {action,id}=data,m=find(id)
      if(!m&&action!=='pin')fail('format')
      writing=true
      try{
        if(action==='remove')await erase(m)
        else if(action==='pin')await pin(id)
        else if(action==='get'){
          const ctrl=controller=new AbortController()
          const cancel=()=>ctrl.abort()
          const signal=AbortSignal.any([ctrl.signal,AbortSignal.timeout(1800000)])
          res.once('close',cancel)
          res.writeHead(200,{'Content-Type':'application/x-ndjson','X-Accel-Buffering':'no'})
          const send=data=>{if(!res.destroyed&&!res.writableEnded)res.write(JSON.stringify(data)+'\n')}
          send({bytes:0})
          try{
            await receive(m,signal,send)
            send({done:true})
          }catch(e){send({error:signal.aborted?'stopped':safe(e)})}
          finally{res.off('close',cancel);ctrl.abort();controller=null;res.end()}
          return
        }else fail('format')
        respond({ok:true})
      }finally{writing=false}
    }catch(e){
      if(!res.headersSent)respond({error:safe(e)},400)
      else if(!res.writableEnded)res.destroy()
    }
  }
  return {serve,stop:()=>controller?.abort()}
}
