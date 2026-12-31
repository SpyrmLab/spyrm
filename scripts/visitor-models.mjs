// SPDX-License-Identifier: MIT
// Load one local release in a child. Exercise only that private listener.
import {fork} from 'node:child_process'
import {once} from 'node:events'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {monitorEventLoopDelay} from 'node:perf_hooks'
import {setTimeout as delay} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {serve} from '../broadcast/serve.mjs'
import {modelKey} from '../broadcast/projection.mjs'

const path=fileURLToPath(import.meta.url)
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const rounded=n=>Math.round(n*100)/100
const p95=values=>rounded(values.slice().sort((x,y)=>x-y)[Math.ceil(values.length*.95)-1])

async function start(site,feed){
  const app=serve(site,feed)
  await once(app.listen(0,'127.0.0.1'),'listening')
  await delay(300)
  const loop=monitorEventLoopDelay({resolution:5})
  loop.enable()
  const start=process.cpuUsage(),before=process.memoryUsage.rss()
  let peak=before
  const poll=setInterval(()=>{peak=Math.max(peak,process.memoryUsage.rss())},30)
  process.once('disconnect',()=>{clearInterval(poll);app.stop()})
  process.once('message',()=>{
    const usage=process.cpuUsage(start)
    process.send({cpuMs:rounded((usage.user+usage.system)/1e3),p99LoopMs:rounded(loop.percentile(99)/1e6),
      peakLoopMs:rounded(loop.max/1e6),extraRSSMiB:rounded((Math.max(peak,process.memoryUsage.rss())-before)/2**20)})
  })
  process.send(app.address().port)
}

async function message(child){
  return new Promise((resolve,reject)=>{
    function close(){
      clearTimeout(timer)
      child.off('message',done)
      child.off('exit',fail)
      child.off('error',fail)
    }
    function done(data){close();resolve(data)}
    function fail(){close();reject(Error('Check the release and the visitor process.'))}
    const timer=setTimeout(fail,20000)
    child.once('message',done)
    child.once('exit',fail)
    child.once('error',fail)
  })
}

export async function checkDownloads(site,feed){
  const child=fork(path,[site,feed])
  try{
    const port=await message(child)
    assert(Number.isInteger(port)&&port>0&&port<=65535)
    const read=route=>fetch('http://127.0.0.1:'+port+'/api/'+route,
      {signal:AbortSignal.timeout(15000),redirect:'error',headers:{'Accept-Encoding':'gzip'}})
    const catalog=await read('playground')
    assert(catalog.ok)
    const {datasets}=await catalog.json()
    const ids=datasets.flatMap(d=>d.models.map(m=>m.id))
    assert(ids.length>0&&ids.length<=512&&ids.every(modelKey),'Supply a complete gallery.')
    const files=['json','html'].flatMap(ext=>ids.map(id=>({
      url:'playground/model?id='+id+'&download='+(ext==='html'?'app':'weights'),
      digest:hash(readFileSync(join(feed,'models',id+'.'+ext)))
    })))
    const timings=[],slow=[],rounds=[]
    const parallel=Math.min(28,files.length)
    let active=true
    const probe=(async()=>{
      while(active){
        const t=performance.now()
        const res=await read('research?view=pulse')
        assert(res.ok)
        await res.arrayBuffer()
        slow.push(performance.now()-t)
        await delay(11)
      }
    })()
    // A probe error should stop the run, even if downloads are in flight.
    probe.catch(()=>{active=false})
    try{
      for(let r=0;r<3;r++){
        const t=performance.now()
        let i=0
        await Promise.all(Array.from({length:parallel},async()=>{
          while(i<files.length&&active){
            const row=files[i++],start=performance.now()
            const res=await read(row.url)
            assert(res.ok,'Check that the catalog stayed fixed during the run.')
            assert.equal(hash(new Uint8Array(await res.arrayBuffer())),row.digest)
            timings.push(performance.now()-start)
          }
        }))
        rounds.push(rounded(performance.now()-t))
        await delay(100)
      }
    }finally{active=false;await probe}
    assert.equal(timings.length,3*files.length)
    const received=message(child)
    child.send('stats')
    return {files:files.length,parallel,requests:timings.length,roundsMs:rounds,
      p95DownloadMs:p95(timings),probes:slow.length,p95PulseMs:p95(slow),
      peakPulseMs:rounded(Math.max(...slow)),...await received}
  }finally{if(child.connected)child.disconnect()}
}

if(process.argv[1]===path){
  const [site,feed,extra]=process.argv.slice(2)
  if(!site||!feed||extra)throw Error('Supply SITE_DIRECTORY and FEED_DIRECTORY.')
  if(process.send)await start(site,feed)
  else console.log(JSON.stringify(await checkDownloads(site,feed),null,2))
}
