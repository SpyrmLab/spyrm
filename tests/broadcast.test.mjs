// SPDX-License-Identifier: MIT
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {existsSync,mkdtempSync,rmSync,mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'
import {serve} from '../broadcast/serve.mjs'
import {preview} from '../scripts/preview.mjs'
import {inspectBuild,inspectFeed} from '../scripts/preflight.mjs'
import {build} from '../broadcast/build.mjs'
import {identity,pages} from '../broadcast/identity.mjs'
import {projectState,projectArchive,projectGallery,checkWeights} from '../broadcast/projection.mjs'
import {endpoints} from '../broadcast/assets.mjs'
import {publish} from '../broadcast/publish.mjs'
import {createLab} from '../server.mjs'
const actors=['Echo','Pip','Mist','Zip','Drift','Kip']
const secret='never-public'
function state(){
  return {seq:5,cycle:3,phase:'running',enabled:true,titles:{tools:'Tool router',private:secret},ledger:{note:secret},
    dataset:'tools',samples:{Mist:{sample:{mode:'Words',features:[{index:0,name:secret}],outputs:[]}}},
    curves:{},agents:Object.fromEntries(actors.map(a=>[a,{actor:a,task:'waiting',last:{note:secret}}])),
    history:[{dataset:'tools',id:secret,actions:{Pip:'brief',extra:secret}}],
    log:[{actor:'Pip',task:'chose',query:secret,options:['brief']}],hidden:secret}
}
function env(t){
  const d=mkdtempSync(join(tmpdir(),'spyrm-pub-'))
  const site=join(d,'site'),feed=join(d,'feed')
  mkdirSync(feed)
  t.after(()=>rmSync(d,{recursive:true,force:true}))
  return {d,site,feed}
}
async function listen(t,s){
  try{s.listen(0,'127.0.0.1');await once(s,'listening')}
  catch(e){if(e.code==='EPERM'){t.skip('Loopback unavailable');return}throw e}
  t.after(()=>{if(s.stop)s.stop();else{s.close();s.closeAllConnections()}})
  return 'http://127.0.0.1:'+s.address().port
}
test('projection discloses only observations from the research catalog',()=>{
  const d=state(),raw={cycles:d.history,reports:[{date:'2026-01-03',datasets:[{id:'tools',model:secret}]}],sources:[]}
  const archive=projectArchive(raw)
  const live=projectState(d,archive)
  assert.equal(Object.keys(live.agents).length,6)
  assert.equal(live.samples.Mist.sample.features[0].index,0)
  assert.ok(!JSON.stringify([archive,live]).includes(secret))
  assert.throws(()=>projectState({...d,dataset:'private'},archive))
  assert.throws(()=>projectArchive({...raw,sources:[{id:'00000000-0000-0000-0000-000000000000',repo:'unreviewed'}]}))
  assert.equal(projectGallery({datasets:[{id:'private'}]},archive).datasets.length,0)
  assert.throws(()=>checkWeights({memory:[secret]},{}))
})
test('visitor site exposes reviewed files and reads, never Lab operations',async t=>{
  const {site,feed}=env(t)
  const release=build(site)
  assert.throws(()=>inspectBuild(site,{launch:true}),/SPYRM_ORIGIN/)
  const stale={frame:projectState(state(),{sources:[]}),updated:Date.now()-90000}
  const file=join(feed,'live.json')
  writeFileSync(file,JSON.stringify(stale))
  writeFileSync(join(feed,'archive.json'),'{"reports":[]}')
  writeFileSync(join(site,'forbidden'),secret)
  assert.throws(()=>inspectBuild(site),/Unexpected file/)
  const server=serve(site,feed,{interval:25})
  const base=await listen(t,server)
  if(!base)return
  assert.deepEqual(await (await fetch(base+'/api/library')).json(),{local:false,models:[],devices:[],rooms:false,directory:false})
  for(const path of ['/api/library/chat','/api/library/release','/rooms','/api/desktop/weights','/api/desktop/weights/smol135']){
    assert.equal((await fetch(base+path)).status,404)
    assert.equal((await fetch(base+path,{method:'POST'})).status,405)
  }
  for(const path of ['/library','/library.html','/library/model-worker.mjs','/library/download-worker.mjs','/vendor/three.js','/vendor/wllama.wasm']){
    const response=await fetch(base+path,{method:'HEAD'})
    assert.equal(response.status,200,path)
    const csp=response.headers.get('content-security-policy')||''
    assert.equal(csp.includes('wasm-unsafe-eval'),path.endsWith('/model-worker.mjs'),path)
    assert.equal(csp.includes('huggingface.co'),path.endsWith('/download-worker.mjs'),path)
    assert.equal(response.headers.get('cross-origin-embedder-policy'),'require-corp',path)
    if(path==='/library')assert.equal(response.headers.get('cross-origin-opener-policy'),'same-origin')
    if(path.endsWith('.wasm'))assert.match(response.headers.get('content-type'),/application\/wasm/)
  }
  const pending=await fetch(base+'/api/playground')
  assert.equal(pending.status,200)
  assert.equal(pending.headers.get('Retry-After'),'2')
  assert.equal(pending.headers.get('Cache-Control'),'no-store')
  assert.deepEqual(await pending.json(),{pending:true,lab:true,datasets:[]})
  writeFileSync(join(feed,'gallery.json'),'{"datasets":[]}')
  assert.deepEqual(await (await fetch(base+'/api/playground')).json(),{datasets:[]})
  assert.equal((await fetch(base+'/sitemap.xml')).status,404)
  assert.match(await (await fetch(base+'/robots.txt')).text(),/Disallow: \/\n/)
  const page=await (await fetch(base)).text()
  assert(!page.includes('rel="canonical"')&&!page.includes('https://x.com/'))
  for(const url of ['/forbidden','/api/pairs','/compare.html','/pair-view.mjs','/lang/pair.mjs','/pair.css','/paired.mjs','/runtime/pairs/index.json','/notation.mjs','/edit-session.mjs','/edit-check.mjs','/edit-view.mjs','/rule-feedback.mjs','/engine/draft.mjs','/engine/calculation.mjs','/engine/format-checks.mjs','/api/generative','/api/generative/export','/generate.html','/generate.mjs','/api/compose','/compose.html','/compose.mjs','/api/generative/auto/next','/api/state','/api/data','/api/verify','/api/run','/api/export','/main.mjs','/agents.mjs','/.env','/api/playground/model?id=bad']){
    assert.equal((await fetch(base+url)).status,404,url)
  }
  for(const url of ['/api/agents','/api/research','/api/compose','/api/pairs','/api/generative/auto/next','/api/generative/auto','/api/generative/train','/api/generative/evaluate','/api/generative/predict','/api/generative/stop','/api/train','/api/delete','/api/teach','/api/playground']){
    assert.equal((await fetch(base+url,{method:'POST'})).status,405)
  }
  writeFileSync(join(feed,'research.json'),JSON.stringify({updated:Date.now(),frame:{
    actor:'Drift',phase:'training',task:'writing',enabled:true,cycle:2,activities:{},history:[],
    progress:{step:6,totalSteps:32,private:secret},prompt:secret
  }}))
  const pulse=await (await fetch(base+'/api/research?view=pulse')).json()
  assert.deepEqual(pulse.pulse,{actor:'Drift',phase:'training',task:'writing',step:6,total:32})
  assert(!JSON.stringify(pulse).includes(secret))
  const zip=await fetch(base+'/spyrm-source.zip')
  assert.equal(createHash('sha256').update(Buffer.from(await zip.arrayBuffer())).digest('hex'),release.sha256)
  for(const path of endpoints.keys()){
    const result=await fetch(base+path,{method:'HEAD'})
    assert.equal(result.status,200,path)
    assert.match(result.headers.get('Content-Security-Policy'),/frame-ancestors 'none'/)
  }
  const home=await (await fetch(base+'/')).text()
  assert.ok(home.includes('playground.html')&&!home.includes('crew-toggle')&&!home.includes('manual-lab'))
  assert.ok(home.includes('/pass.html'))
  assert.deepEqual(await (await fetch(base+'/lab-pass/status')).json(),{enabled:false})
  assert.equal((await fetch(base+'/lab-pass/request',{method:'POST'})).status,405)
  assert.equal((await fetch(base+'/pass/queue.mjs')).status,404)
  const stream=await fetch(base+'/api/agents/events',{signal:AbortSignal.timeout(6000)})
  const reader=stream.body.pipeThrough(new TextDecoderStream()).getReader()
  assert.match((await reader.read()).value,/"offline":true/)
  writeFileSync(file,JSON.stringify({...stale,updated:Date.now()}))
  let raw=''
  while(!raw.includes('\n\n'))raw+=(await reader.read()).value
  assert.match(raw,/"phase":"running"/)
  assert.ok(!raw.includes(secret))
  await reader.cancel()
  const snapshot=await fetch(base+'/api/agents')
  const tag=snapshot.headers.get('etag')
  assert(tag)
  assert.equal((await snapshot.json()).seq,5)
  const headers={'If-None-Match':tag,'Accept-Encoding':'identity'}
  assert.equal((await fetch(base+'/api/agents',{headers})).status,304)
  writeFileSync(file,JSON.stringify(stale))
  for(let i=0;i<80;i++){
    const next=await fetch(base+'/api/agents',{headers})
    if(next.status!==304){
      assert.equal(next.status,200)
      assert.notEqual(next.headers.get('etag'),tag)
      assert.deepEqual(await next.json(),{offline:true})
      return
    }
    await new Promise(resolve=>setTimeout(resolve,20))
  }
  assert.fail('A stale stream must invalidate the last good packet')
})
test('single relay reads the lab without copying user datasets or manual runs',async t=>{
  const {d,feed}=env(t)
  const {lab,server}=createLab(join(d,'lab'),false)
  const address=await listen(t,server)
  if(!address)return
  lab.import(secret,JSON.stringify(['alpha','beta'].flatMap(label=>Array.from({length:6},(_,i)=>({text:secret+label+i,label})))))
  const stop=new AbortController()
  const task=publish(feed,server.address().port,stop.signal)
  try{
    let live
    for(let i=0;i<100&&!live;i++){
      try{live=JSON.parse(readFileSync(join(feed,'live.json')))}catch{await delay(30)}
    }
    assert.equal(live.frame.phase,'paused')
    for(let i=0;i<100;i++){
      try{readFileSync(join(feed,'gallery.json'));break}catch{await delay(30)}
    }
    for(const file of ['live','gallery','archive'])assert.ok(!readFileSync(join(feed,file+'.json'),'utf8').includes(secret))
  }finally{stop.abort();await task}
  assert.equal(JSON.parse(readFileSync(join(feed,'live.json'))).frame.offline,true)
})


test('external cards are addressed by the public bytes and keep attribution through export',async t=>{
  const {feed}=env(t)
  const sha=value=>createHash('sha256').update(value).digest('hex')
  const dataset='fb2a83bd-1d02-4cdd-a915-26a7ed250c62'
  const source={name:'Class examples',license:'CC-BY-4.0',repo:'PolyAI/banking77',
    url:'https://huggingface.co/datasets/PolyAI/banking77',attribution:'PolyAI · Casanueva et al. (2020)',
    revision:'b'.repeat(40),digest:'d'.repeat(64),outside:[secret],queries:[secret],labels:[secret]}
  const labels=['card','other']
  const raw=JSON.stringify({format:'spyrm-router-v1',mode:'Words',labels,vocab:{'w.card':0},
    scale:[1],novelty:1,weights:[1,-1],cut:.4,source})
  const inputId=sha(raw)
  let stream,requested=0,cycle=3
  const server=createServer((req,res)=>{
    if(req.url==='/api/agents/events'){
      stream=res
      return res.write('data: '+JSON.stringify({...state(),cycle})+'\n\n')
    }
    if(req.url==='/api/observatory')return res.end(JSON.stringify({
      cycles:[{dataset,cycle}],reports:[],sources:[{...source,id:dataset,counts:{}}]
    }))
    if(req.url==='/api/playground')return res.end(JSON.stringify({datasets:[
      {id:dataset,labels,source,models:[{id:inputId,cycle,champion:true}]}]}))
    if(req.url==='/api/playground/model?id='+inputId){requested++;return res.end(raw)}
    res.writeHead(404);res.end()
  })
  if(!await listen(t,server))return
  const stop=new AbortController()
  const task=publish(feed,server.address().port,stop.signal)
  const next=async()=>{
    for(let i=0;i<120;i++){
      await delay(25)
      if(!existsSync(join(feed,'gallery.json')))continue
      const index=JSON.parse(readFileSync(join(feed,'gallery.json')))
      const item=index.datasets[0].models[0]
      if(item.cycle===cycle)return item.id
    }
    assert.fail('Timed out waiting for the model gallery')
  }
  try{
    const id=await next(),file=join(feed,'models',id+'.json'),body=readFileSync(file)
    assert.notEqual(id,inputId)
    assert.equal(sha(body),id)
    assert.ok(!body.toString().includes(secret))
    const {readCard}=await import('../public/library/card.mjs')
    const result=await readCard(new Blob([body]))
    assert.equal(result.incoming,id)
    assert.equal(result.model.source.attribution,source.attribution)
    assert.equal(result.model.source.repo,source.repo)
    assert.equal(inspectFeed(feed).models,1)
    cycle++
    stream.write('data: '+JSON.stringify({...state(),cycle})+'\n\n')
    assert.equal(await next(),id)
    assert.equal(requested,1)
    writeFileSync(file,Buffer.concat([body,Buffer.from(' ')]))
    assert.throws(()=>inspectFeed(feed),/digest|checksum/i)
  }finally{stop.abort();await task}
})

test('unavailable weights leave the live feed running and retain the previous gallery',async t=>{
  const {feed}=env(t)
  const old='{"datasets":[]}'
  writeFileSync(join(feed,'gallery.json'),old)
  let stream,requested=0
  const server=createServer((req,res)=>{
    if(req.url==='/api/agents/events'){
      stream=res
      return res.write('data: '+JSON.stringify(state())+'\n\n')
    }
    if(req.url==='/api/observatory')return res.end(JSON.stringify({cycles:[],reports:[],sources:[]}))
    if(req.url==='/api/playground')return res.end(JSON.stringify({datasets:[{id:'tools',models:[{id:'a'.repeat(64)}]}]}))
    requested++
    res.writeHead(503);res.end()
  })
  if(!await listen(t,server))return
  const stop=new AbortController()
  const task=publish(feed,server.address().port,stop.signal)
  try{
    for(let i=0;i<80&&!requested;i++)await delay(25)
    assert.equal(requested,1)
    await delay(30)
    stream.write('data: '+JSON.stringify({...state(),seq:6})+'\n\n')
    let observed
    for(let i=0;i<80&&observed!==6;i++){
      await delay(25)
      observed=JSON.parse(readFileSync(join(feed,'live.json'))).frame.seq
    }
    assert.equal(observed,6)
    assert.equal(readFileSync(join(feed,'gallery.json'),'utf8'),old)
  }finally{stop.abort();await task}
})

test('link cards and the sitemap use only the configured public identity',async t=>{
  for(const x of ['https://x.com/user/status/1','@','@@echo','<name>','spaced name','a'.repeat(16),'me\n'])
    assert.throws(()=>identity({x}))
  for(const origin of ['http://host.example','https://site.example:123','https://site.example/a','https://a@site.example','https://site.example?x','https://127.0.0.1','https://site.example"'])
    assert.throws(()=>identity({origin}))
  const {d,feed}=env(t)
  const site=join(d,'first-build','website')
  const host='https://lab.example'
  const name='sample_lab'
  const release=build(site,'https://github.com/example/project',{origin:host+'/',x:'@'+name})
  assert.equal(release.origin,host)
  assert.equal(release.x,name)
  const verified=inspectBuild(site,{launch:true})
  assert.equal(verified.x,name)
  assert.equal(verified.origin,host)
  assert.equal(verified.repository,release.repository)
  assert.equal(verified.studies,8)
  assert.equal(verified.catalogModels,6)
  assert.equal(verified.shortAnswers,432)
  assert.equal(verified.metalAnswers,432)
  assert.equal(verified.questions,852)
  assert.equal(verified.nativeAnswers,7960)
  assert.equal(verified.adapters,80)
  assert.equal(verified.samples,6)
  const base=await listen(t,serve(site,feed))
  if(!base)return
  const map=await (await fetch(base+'/sitemap.xml')).text()
  assert.equal(map.match(/<loc>/g).length,Object.keys(pages).length)
  const crawler=await (await fetch(base+'/robots.txt')).text()
  assert(crawler.includes('Sitemap: '+host+'/sitemap.xml'))
  for(const path of Object.values(pages)){
    const html=await (await fetch(base+path+'?foo=abc')).text()
    assert.equal(html.match(/property="og:title"/g).length,1)
    assert(html.includes('name="twitter:site" content="@'+name+'"'))
    assert(html.includes('rel="canonical" href="'+host+path+'"'))
    assert(html.includes('property="og:image" content="'+host+'/art/share.png"'))
    assert(map.includes('<loc>'+host+path+'</loc>'))
    if(path==='/'||path==='/source/')assert(html.includes('href="https://x.com/'+name+'"'))
    assert(!html.includes('foo=abc'))
  }
  const png=Buffer.from(await (await fetch(base+'/art/share.png')).arrayBuffer())
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[1200,630])
})

test('preflight distinguishes offline, paused and operating feeds and never infers data from time alone',t=>{
  const {feed}=env(t)
  const now=1798489000000
  const save=(name,data)=>writeFileSync(join(feed,name+'.json'),JSON.stringify(data))
  save('archive',{cycles:[],reports:[]})
  save('gallery',{datasets:[]})
  const frame=projectState(state(),{sources:[]})
  save('live',{updated:now,frame})
  assert.equal(inspectFeed(feed,{now}).language,'offline')
  assert.throws(()=>inspectFeed(feed,{launch:true,now}),/language lab/)
  save('research',{updated:now,frame:{phase:'paused',cycle:1,enabled:false,history:[]}})
  const summary=inspectFeed(feed,{now})
  assert.equal(summary.classifiers,'connected')
  assert.equal(summary.classifierSchedule,true)
  assert.equal(summary.language,'connected')
  assert.equal(summary.languageSchedule,false)
  assert.equal(summary.latestLanguageCycle,null)
  assert.throws(()=>inspectFeed(feed,{launch:true,now}),/language lab schedule/)
  save('research',{updated:now,frame:{phase:'error',cycle:1,enabled:true,history:[]}})
  assert.throws(()=>inspectFeed(feed,{launch:true,now}),/language lab schedule/)
  save('research',{updated:now,frame:{phase:'scheduled',cycle:1,enabled:true,history:[]}})
  save('live',{updated:now,frame:{...frame,enabled:false}})
  assert.throws(()=>inspectFeed(feed,{launch:true,now}),/classifier schedule/)
  save('live',{updated:now,frame})
  assert.throws(()=>inspectFeed(feed,{launch:true,now}),/Missing public models/)
  assert.equal(inspectFeed(feed,{now:now+45001}).languageSchedule,null)
  assert.throws(()=>inspectFeed(feed,{launch:true,now:now+45001}),/classifier feed/)
  frame.agents.Echo.actor='Pip'
  save('live',{updated:now,frame})
  assert.equal(inspectFeed(feed,{now}).classifiers,'offline')
})

test('local rehearsal isolates the lab and stops with its signal',async t=>{
  const {d}=env(t)
  const {server,shutdown}=createLab(join(d,'lab'),false)
  const url=await listen(t,server)
  if(!url)return
  const lab=server.address().port
  for(const opts of [{port:lab},{port:100},{language:0},{lab:65536},{port:NaN}])
    await assert.rejects(preview({lab,...opts}),/ports/)
  const ctrl=new AbortController()
  const started=Promise.withResolvers()
  const task=preview({port:0,lab,signal:ctrl.signal,ready:started.resolve})
  try{
    const {address,port}=await Promise.race([started.promise,task])
    assert.equal(address,'127.0.0.1')
    const site='http://127.0.0.1:'+port
    const release=await (await fetch(site+'/release.json')).json()
    assert(!release.origin&&!release.repository&&!release.x)
    assert.equal((await fetch(site+'/api/compose')).status,404)
    assert.equal((await fetch(site+'/api/generative/auto/next',{method:'POST'})).status,405)
    await assert.rejects(preview({port,lab}),{code:'EADDRINUSE'})
    let status
    for(let i=0;i<50;i++){
      status=await (await fetch(site+'/api/agents')).json()
      if(status.phase==='paused')break
      await delay(40)
    }
    assert.equal(status.phase,'paused')
    assert((await fetch(site+'/research.html')).ok)
  }finally{
    ctrl.abort()
    try{
      await Promise.race([task,delay(4000,null,{ref:false}).then(()=>assert.fail('Preview did not release the lab stream'))])
    }catch(error){
      shutdown()
      server.closeAllConnections()
      throw error
    }
  }
  assert((await fetch(url+'/api/generative')).ok)
  shutdown()
})

test('concurrent model downloads stay byte-exact through cache hits, failures and gallery refresh',async t=>{
  const {site,feed}=env(t)
  build(site)
  mkdirSync(join(feed,'models'))
  const data=Array.from({length:25},(_,i)=>{
    const text=JSON.stringify({i,features:Array.from({length:900},(_,j)=>31*j+i)})
    const id=createHash('sha256').update(text).digest('hex')
    return {text,id}
  })
  const list=items=>writeFileSync(join(feed,'gallery.json'),JSON.stringify({
    datasets:[{models:items.map(({id})=>({id}))}]
  }))
  list(data)
  for(const {text,id} of data.slice(1)){
    writeFileSync(join(feed,'models',id+'.json'),text)
    writeFileSync(join(feed,'models',id+'.html'),'<!doctype html><pre>'+text+'</pre>')
  }
  const server=serve(site,feed)
  const base=await listen(t,server)
  if(!base)return
  const url=row=>base+'/api/playground/model?id='+row.id
  const missing=data[0]
  const replies=await Promise.all([0,1,2].map(()=>fetch(url(missing))))
  assert(replies.every(r=>r.status===503))
  writeFileSync(join(feed,'models',missing.id+'.json'),missing.text+' ')
  assert.equal((await fetch(url(missing))).status,503)
  writeFileSync(join(feed,'models',missing.id+'.json'),missing.text)
  await Promise.all([...data,...data.slice(0,8)].map(async row=>{
    const res=await fetch(url(row),{headers:{'Accept-Encoding':'gzip'}})
    assert.equal(res.status,200)
    assert.equal(res.headers.get('Content-Encoding'),'gzip')
    assert.equal(await res.text(),row.text)
    const next=await fetch(url(row)+'&download=weights',{headers:{'Accept-Encoding':'identity'}})
    assert.equal(next.headers.get('Content-Encoding'),null)
    assert.equal(next.headers.get('ETag'),res.headers.get('ETag'))
    assert.equal(await next.text(),row.text)
    if(row!==missing){
      const app=await fetch(url(row)+'&download=app')
      assert.equal(await app.text(),'<!doctype html><pre>'+row.text+'</pre>')
    }
  }))
  await delay(20)
  list(data.slice(1))
  assert.equal((await fetch(url(missing))).status,404)
  assert.equal((await fetch(url(data[1]))).status,200)
})

test('the optional lesson stream follows progress without waiting for a classifier change',async t=>{
  const {site,feed}=env(t)
  build(site)
  const path=join(feed,'research.json')
  function lesson(step,updated=Date.now()){
    writeFileSync(path,JSON.stringify({updated,frame:{
      actor:'Drift',phase:'training',task:'writing',enabled:true,cycle:2,activities:{},history:[],
      progress:{step,totalSteps:32,private:secret},prompt:secret
    }}))
  }
  lesson(4)
  const base=await listen(t,serve(site,feed,{interval:25}))
  if(!base)return
  const request=(suffix='')=>fetch(base+'/api/agents/events'+suffix,{signal:AbortSignal.timeout(7000)})
  const simple=await request()
  const plain=simple.body.pipeThrough(new TextDecoderStream()).getReader()
  assert.equal((await plain.read()).value,'retry: 5000\ndata: {"offline":true}\n\n')
  await plain.cancel()
  const sub=await request('?lessons=1')
  const reader=sub.body.pipeThrough(new TextDecoderStream()).getReader()
  let rest=''
  async function next(){
    while(!rest.includes('\n\n')){
      const {done,value}=await reader.read()
      assert(!done)
      rest+=value
    }
    const end=rest.indexOf('\n\n'),raw=rest.slice(0,end)
    rest=rest.slice(end+2)
    assert(!raw.includes(secret))
    return raw
  }
  assert.match(await next(),/^retry: 5000\ndata: \{"offline":true\}$/u)
  async function update(){
    const block=await next()
    assert.match(block,/^event: lesson\ndata: /u)
    return JSON.parse(block.split('data: ')[1])
  }
  const first=await update()
  assert.deepEqual(first.pulse,{actor:'Drift',phase:'training',task:'writing',step:4,total:32})
  assert.deepEqual(first,await (await fetch(base+'/api/research?view=pulse')).json())
  lesson(7)
  assert.equal((await update()).pulse.step,7)
  lesson(11,Date.now()-46000)
  assert.equal((await update()).pulse,null)
  writeFileSync(path,secret)
  assert.deepEqual(await update(),{updated:null,pulse:null})
  await reader.cancel()
})
