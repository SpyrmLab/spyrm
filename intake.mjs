// SPDX-License-Identifier: MIT
import http from 'node:http'
import {fileURLToPath} from 'node:url'
import {chmodSync} from 'node:fs'

const limit=2_800_000
// The worker accepts internal dataset keys only. Neither the browser nor
// an agent can ask it to open an arbitrary URL, path, script or header.
async function run(job,signal,onProgress){
  const {search,collect}=await import('./discovery.mjs')
  if(job.op==='search')return search({signal,exclude:job.keys})
  return collect(job.keys[0],{signal,onProgress})
}
function check({op,keys}){
  if(!['search','collect'].includes(op)||!Array.isArray(keys)||keys.length>32||
    op==='collect'&&keys.length!==1||keys.some(k=>typeof k!=='string'||!/^[a-z][a-z_]{0,23}$/.test(k)))throw Error('Bad request')
  return {op,keys}
}
export function intake(env=process.env){
  const socketPath=env.SPYRM_DISCOVERY_SOCKET
  if(!socketPath&&env.SPYRM_DISCOVERY!=='online')return null
  return (op,keys,cancel,onProgress)=>{
    const signal=AbortSignal.any([cancel,AbortSignal.timeout(95000)])
    const job=check({op,keys})
    if(!socketPath)return run(job,signal,onProgress)
    return new Promise((resolve,reject)=>{
      const req=http.request({socketPath,path:'/',method:'POST',signal,agent:false},res=>{
        let text=''
        let n=0
        res.on('error',reject)
        res.setEncoding('utf8')
        res.on('data',b=>{
          n+=Buffer.byteLength(b)
          if(n>limit)res.destroy(Error('Source too large'))
          else{
            text+=b
            let end
            while((end=text.indexOf('\n'))>=0){
              try{const {done,total,rows}=JSON.parse(text.slice(0,end));onProgress?.({done,total,rows})}
              catch{res.destroy(Error('Bad progress'));return}
              text=text.slice(end+1)
            }
          }
        })
        res.on('end',()=>{
          if(res.statusCode!==200)return reject(Error('Source unavailable'))
          try{const result=JSON.parse(text);if(result.error)throw Error('Source unavailable');resolve(result)}catch(e){reject(e)}
        })
      })
      req.on('error',reject)
      req.end(JSON.stringify(job))
    })
  }
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const socket=process.env.SPYRM_DISCOVERY_SOCKET
  if(!socket?.startsWith('/'))throw Error('Set a local socket path')
  let busy=false
  http.createServer(async(req,res)=>{
    if(req.method!=='POST'||req.url!=='/'||busy){res.writeHead(400);return res.end()}
    busy=true
    const cancel=new AbortController()
    res.on('close',()=>cancel.abort())
    try{
      let raw=''
      for await(const part of req){raw+=part;if(raw.length>2048)throw Error()}
      const job=check(JSON.parse(raw))
      res.writeHead(200,{'Content-Type':'application/x-ndjson'})
      const out=JSON.stringify(await run(job,AbortSignal.any([cancel.signal,AbortSignal.timeout(90000)]),p=>res.write(JSON.stringify(p)+'\n')))
      if(Buffer.byteLength(out)>limit)throw Error()
      res.end(out)
    }catch{if(!res.destroyed){if(!res.headersSent)res.writeHead(502);res.end('{"error":true}')}}
    finally{busy=false}
  }).listen(socket,()=>chmodSync(socket,0o660))
}
