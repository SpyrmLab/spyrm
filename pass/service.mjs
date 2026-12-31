// SPDX-License-Identifier: MIT
// Dedicated loopback service. No admin routes, training workspaces or arbitrary inputs.
import {createServer} from 'node:http'
import {isAbsolute} from 'node:path'
import {fileURLToPath} from 'node:url'
import {openQueue,Denied} from './queue.mjs'

const exact=(body,keys)=>body&&typeof body==='object'&&!Array.isArray(body)&&
  keys.length===Object.keys(body).length&&keys.every(k=>typeof body[k]==='string')
async function read(req){
  const bytes=[]
  let length=0
  for await(const chunk of req){
    length+=chunk.length
    if(length>1024)throw new Denied('rejected')
    bytes.push(chunk)
  }
  try{return JSON.parse(Buffer.concat(bytes).toString('utf8'))}catch{throw new Denied('rejected')}
}

export function service(queue,origin){
  let minute=0,count=0
  const app=createServer({maxHeaderSize:8192,requestTimeout:10000,headersTimeout:8000},async(req,res)=>{
    const send=(code,data)=>{
      res.writeHead(code,{'Content-Type':'application/json','X-Content-Type-Options':'nosniff',
        'Cache-Control':'no-store','Referrer-Policy':'no-referrer',
        'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"})
      res.end(JSON.stringify(data))
    }
    try{
      const route=req.url
      if(req.method==='GET'){
        if(route==='/lab-pass/status')return send(200,queue.status())
        const id=/^\/lab-pass\/jobs\/([0-9a-f]{32})$/.exec(route)?.[1]
        const job=id&&queue.read(id)
        return job?send(200,job):send(404,{error:'missing'})
      }
      const challenge=route==='/lab-pass/challenge'
      if(req.method!=='POST'||(!challenge&&route!=='/lab-pass/request'))return send(405,{error:'rejected'})
      if(req.headers.origin!==origin||req.headers['content-type']!=='application/json'||
        req.headers['content-encoding']||req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin')
        return send(403,{error:'rejected'})
      if(Number(req.headers['content-length'])>1024)return send(413,{error:'rejected'})
      const window=Math.floor(Date.now()/60000)
      if(window!==minute){minute=window;count=0}
      if(++count>120)return send(429,{error:'capacity'})
      const body=await read(req)
      if(!exact(body,challenge?['address','preference']:['nonce','signature']))return send(400,{error:'rejected'})
      if(challenge)return send(200,queue.challenge(body))
      return send(202,await queue.request(body))
    }catch(e){
      const error=e instanceof Denied?e.message:'offline'
      return send(({capacity:429,quota:409,rejected:403,ineligible:403})[error]||503,{error})
    }
  })
  app.maxConnections=96
  app.timeout=30000
  return app
}

async function main(){
  const env=process.env
  const home=env.SPYRM_PASS_HOME
  if(env.SPYRM_PASS_ENABLED!=='1'||!home||!isAbsolute(home))throw Error('Missing dedicated Lab Pass configuration')
  const {configure}=await import('./wallet.mjs')
  const wallet=configure(env)
  const queue=openQueue({home,wallet})
  const refresh=()=>queue.refresh().catch(()=>console.error('Snapshot unavailable. Requests are closed.'))
  await refresh()
  const timer=setInterval(refresh,90000)
  const app=service(queue,wallet.config.origin)
  const stop=()=>{
    clearInterval(timer)
    queue.close()
    app.close()
  }
  process.once('SIGINT',stop)
  process.once('SIGTERM',stop)
  app.once('error',()=>{console.error('Lab Pass listener unavailable.');stop();process.exitCode=1})
  app.listen(4946,'127.0.0.1')
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  main().catch(()=>{console.error('Cannot start Lab Pass. Check optional dependencies, settings and ledger.');process.exitCode=1})
}
