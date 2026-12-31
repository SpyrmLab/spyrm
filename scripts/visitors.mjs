// SPDX-License-Identifier: MIT
// A bounded, loopback-only check for a release and a *published* projection.
// The sample server runs in a separate process. No requests go to the lab.
import assert from 'node:assert/strict'
import http from 'node:http'
import {fork} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
import {once,setMaxListeners} from 'node:events'
import {monitorEventLoopDelay} from 'node:perf_hooks'
import {setTimeout as delay} from 'node:timers/promises'
import {createGunzip} from 'node:zlib'
import {serve} from '../broadcast/serve.mjs'

const path=fileURLToPath(import.meta.url)
const host='127.0.0.1'
const ms=x=>Math.round(x*10)/10
const percentile=(values,q)=>ms([...values].sort((a,b)=>a-b)[Math.ceil(q*values.length)-1])
async function start(root,feed){
  const app=serve(root,feed)
  const loop=monitorEventLoopDelay({resolution:5})
  await once(app.listen(0,host),'listening')
  let peakRSS=process.memoryUsage.rss()
  const sample=setInterval(()=>{peakRSS=Math.max(peakRSS,process.memoryUsage.rss())},100)
  process.on('disconnect',()=>{clearInterval(sample);app.stop()})
  // The visitor service reads the projection asynchronously on listen.
  await delay(400)
  const start=process.cpuUsage()
  loop.enable()
  process.on('message',msg=>{
    if(msg!=='metrics')return
    loop.disable()
    const {user,system}=process.cpuUsage(start)
    process.send({cpuMs:ms((user+system)/1000),p99LoopMs:ms(loop.percentile(99)/1e6),
      peakRSSMiB:ms(Math.max(peakRSS,process.memoryUsage.rss())/1048576)})
  })
  process.send({port:app.address().port})
}
async function check(root,feed,viewers,seconds){
  if(!root||!feed||!Number.isInteger(viewers)||viewers<1||viewers>160||
    !Number.isInteger(seconds)||seconds<2||seconds>30)throw Error('Usage: node scripts/visitors.mjs SITE FEED [1..160 viewers] [2..30 seconds]')
  const child=fork(path,[resolve(root),resolve(feed)])
  const deadline=setTimeout(()=>child.kill(),60000)
  const controller=new AbortController(),{signal}=controller
  const sockets=new http.Agent({keepAlive:true,maxSockets:viewers*2})
  setMaxListeners(5*viewers+10,signal)
  const errors=[]
  const fail=error=>{if(!signal.aborted){errors.push(error.message);controller.abort()}}
  try{
    const [{port}]=await once(child,'message',{signal:AbortSignal.timeout(6000)})
    const init=performance.now()
    const request=(path,receive)=>http.get({agent:sockets,host,port,path,signal,headers:{'accept-encoding':'gzip'}},res=>{
      if(res.statusCode!==200){fail(Error(path+' '+res.statusCode));res.resume();return}
      res.on('error',fail)
      if(res.headers['content-encoding']==='gzip'){
        const unzip=createGunzip().on('error',fail)
        res.pipe(unzip)
        receive(unzip)
      }else receive(res)
    }).on('error',fail).setTimeout(12000,()=>fail(Error('Request timeout '+path)))
    const times={},streams=[]
    const stream=()=>{
      const client={frames:0,lessons:0,first:null,last:-1}
      streams.push(client)
      const start=performance.now()
      request('/api/agents/events?lessons=1',res=>{
        let data=''
        res.setEncoding('utf8').on('end',()=>fail(Error('Premature stream end'))).on('data',chunk=>{
          data+=chunk
          let end
          while((end=data.indexOf('\n\n'))!==-1){
            const event=data.slice(0,end)
            data=data.slice(end+2)
            if(event.startsWith('event: pulse'))continue
            try{
              const item=JSON.parse(event.split('\n').find(line=>line.startsWith('data: ')).slice(6))
              if(event.startsWith('event: lesson\n')){
                assert(Object.hasOwn(item,'pulse')&&event.length<1024,'Invalid lesson progress')
                client.lessons++
                continue
              }
              assert(!item.offline&&Number.isSafeInteger(item.seq),'Need an active, published feed')
              assert(item.seq>=client.last,'Sequence reversed')
              client.last=item.seq
              client.first??=performance.now()-start
              client.frames++
            }catch(error){fail(error);return}
          }
        })
      }).setTimeout(0)
    }
    const get=page=>new Promise((resolve,reject)=>{
      if(signal.aborted)return reject(Error('Load stopped'))
      const abort=()=>reject(Error(errors[0]||'Load stopped'))
      signal.addEventListener('abort',abort,{once:true})
      const start=performance.now()
      request(page,res=>{
        let body=''
        res.setEncoding('utf8').on('data',chunk=>{body+=chunk}).on('end',()=>{
          signal.removeEventListener('abort',abort)
          try{
            if(page.startsWith('/api/')){
              const j=JSON.parse(body)
              if(page==='/api/agents')assert(Number.isSafeInteger(j.seq))
              if(page==='/api/playground')assert(j.datasets.length>0)
            }else assert(body.includes('<html'))
            times[page]??=[]
            times[page].push(performance.now()-start)
            resolve()
          }catch(error){reject(error)}
        })
      })
    })
    const pages=['/','/api/agents','/api/research?view=pulse','/api/playground','/api/agents']
    for(let i=0;i<viewers;i++)stream()
    for(const page of pages)await Promise.all(streams.map(()=>get(page)))
    await delay(seconds*1000,undefined,{signal}).catch(()=>{})
    assert.equal(errors.length,0,errors[0])
    assert(streams.every(s=>s.frames>=1),'Missing initial frame')
    assert(streams.every(s=>s.lessons>=1),'Missing language events')
    child.send('metrics')
    const [stats]=await once(child,'message',{signal:AbortSignal.timeout(3000)})
    const elapsedMs=ms(performance.now()-init)
    const timings=Object.fromEntries(Object.entries(times).map(([page,rows])=>[page,{count:rows.length,p50:percentile(rows,.5),p95:percentile(rows,.95)}]))
    return {viewers,elapsedMs,requests:viewers*pages.length,firstEventP95:percentile(streams.map(s=>s.first),.95),
      lessons:streams.reduce((n,s)=>n+s.lessons,0),minLessons:Math.min(...streams.map(s=>s.lessons)),
      events:streams.reduce((n,s)=>n+s.frames,0),minPerViewer:Math.min(...streams.map(s=>s.frames)),...stats,timings}
  }finally{
    controller.abort()
    sockets.destroy()
    if(child.connected)child.disconnect()
    clearTimeout(deadline)
  }
}
if(process.argv[1]===path){
  const [root,feed,n='64',time='4']=process.argv.slice(2)
  if(process.send)await start(root,feed)
  else console.log(JSON.stringify(await check(root,feed,Number(n),Number(time)),null,2))
}
