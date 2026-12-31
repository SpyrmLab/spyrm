// SPDX-License-Identifier: MIT
// Verify one configured visitor release through its local HTTPS frontend.
// No DNS, external destinations, redirects, browser state, or private lab API.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {connect} from 'node:http2'
import {once} from 'node:events'
import {join} from 'node:path'
import {connect as tls} from 'node:tls'
import {fileURLToPath} from 'node:url'
import {createGunzip,gunzipSync} from 'node:zlib'
import {endpoints} from '../broadcast/assets.mjs'
import {identity} from '../broadcast/identity.mjs'
import {inspectBuild} from './preflight.mjs'

export function destination(origin,port){
  assert(origin&&identity({origin}).origin===origin,'Use the HTTPS origin in release.json.')
  assert(/^[1-9][0-9]{0,4}$/.test(String(port))&&Number(port)<=65535,'Choose an HTTPS port.')
  return {host:'127.0.0.1',port:Number(port),servername:new URL(origin).hostname,
    ALPNProtocols:['h2'],rejectUnauthorized:true}
}

export async function readTwoEvents(stream,gzip,requireLesson=false){
  const start=performance.now()
  const input=gzip?stream.pipe(createGunzip()):stream
  if(gzip)stream.on('error',error=>input.destroy(error))
  input.setEncoding('utf8')
  let cycle,firstMs,buffer='',lesson=false
  for await(const chunk of input){
    buffer+=chunk
    assert(buffer.length<2000000,'Event too large.')
    let i
    while((i=buffer.indexOf('\n\n'))>=0){
      const event=buffer.slice(0,i)
      buffer=buffer.slice(i+2)
      const line=event.split('\n').find(s=>s.startsWith('data: '))
      if(!line)continue
      const value=JSON.parse(line.slice(6))
      if(event.startsWith('event: lesson\n')){
        assert.deepEqual(Object.keys(value).sort(),['pulse','updated'])
        assert(value.pulse===null||Object.keys(value.pulse).every(k=>['actor','phase','task','step','total','decode'].includes(k)))
        assert(line.length<1024)
        lesson=true
        continue
      }
      if(value===1&&event.startsWith('event: pulse\n')){
        if(cycle===undefined)continue
      }else{
        assert(!value?.offline&&Number.isSafeInteger(value?.cycle),'Waiting for a live classifier.')
        if(cycle===undefined){
          cycle=value.cycle
          firstMs=Math.round(performance.now()-start)
          continue
        }
      }
      if(requireLesson)assert(lesson,'Check language updates on the same stream.')
      return {cycle,updates:2,lesson,firstMs,secondMs:Math.round(performance.now()-start)}
    }
  }
  throw Error('The event stream ended early.')
}

export async function checkEdge(site,port,certificate){
  const {origin,sha256}=inspectBuild(site,{launch:true})
  const target=destination(origin,port)
  if(certificate)target.ca=readFileSync(certificate)
  const session=connect(origin,{createConnection:()=>tls(target)})
  const deadline=setTimeout(()=>session.destroy(Error('HTTPS check timed out.')),60000)
  session.on('error',()=>{}) // Connection and stream errors are also observed below.
  async function request(path,events=false){
    const req=session.request({':path':path,'accept-encoding':'gzip'})
    req.setTimeout(events?24000:15000,()=>req.destroy(Error('Timed out at '+path)))
    req.end()
    try{
      const [headers]=await once(req,'response')
      assert.equal(headers[':status'],200,'Check HTTP status at '+path)
      const coding=headers['content-encoding']
      assert(!coding||coding==='identity'||coding==='gzip','Unexpected encoding at '+path)
      if(events){
        assert.match(headers['content-type'],/^text\/event-stream\b/)
        return await readTwoEvents(req,coding==='gzip',true)
      }
      const chunks=[]
      let bytes=0
      for await(const c of req){
        bytes+=c.length
        assert(bytes<=64000000,'Response too large.')
        chunks.push(c)
      }
      const data=Buffer.concat(chunks)
      return coding==='gzip'?gunzipSync(data,{maxOutputLength:64000000}):data
    }finally{req.close()}
  }
  try{
    await once(session,'connect')
    assert(session.socket.authorized&&session.socket.alpnProtocol==='h2','Expected a trusted HTTP/2 connection.')
    const protocol=session.socket.getProtocol()
    const routes=[...endpoints]
    const [stream]=await Promise.all([request('/api/agents/events?lessons=1',true),(async()=>{
      for(let start=0;start<routes.length;start+=4){
        await Promise.all(routes.slice(start,start+4).map(async ([path,file])=>{
          const body=await request(path)
          assert(body.equals(readFileSync(join(site,file))),'Served bytes differ at '+path)
        }))
      }
    })()])
    const language=JSON.parse(await request('/api/research'))
    assert(language.frame&&!language.stale,'Check the language feed.')
    return {origin,protocol,sha256,routes:routes.length,stream,languageCycle:language.frame.cycle}
  }finally{
    clearTimeout(deadline)
    session.destroy()
  }
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  try{
    const [site,port='443',cert,...rest]=process.argv.slice(2)
    assert(site&&!rest.length,'Use node scripts/edge-check.mjs SITE [PORT [TEST_CA_PEM]]')
    console.log(JSON.stringify(await checkEdge(site,port,cert),null,2))
  }catch(error){
    console.error('HTTPS check failed. '+error.message)
    process.exitCode=1
  }
}
