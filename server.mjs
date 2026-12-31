// Local-only service. Never expose this unauthenticated server on a public interface.
import {inspect,mediaTypes} from './integrations/media.mjs'
import {propose} from './integrations/repair.mjs'
import {capabilities} from './local.mjs'
import {randomUUID} from 'node:crypto'
import http from 'node:http'
import {libraryAnswer,libraryStatus} from './library.mjs'
import {meetingRooms} from './broadcast/rooms.mjs'
import {libraryHeaders} from './broadcast/library-policy.mjs'
import {readFileSync,statSync,writeFileSync} from 'node:fs'
import {extname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {hasReader,inspectSource} from './engine/source-check.mjs'
import {requestPlan} from './engine/brief-planner.mjs'
import {secondRead} from './engine/second-read.mjs'
import {Composer,streamDraft} from './compose.mjs'
import {draftTarget} from './public/draft-turn.mjs'
import {Generation} from './generative.mjs'
import {torchFirst} from './accelerators.mjs'
import {PairBench} from './paired.mjs'
import {loadField} from './field-training.mjs'
import {GenerativeTeam} from './auto-generation.mjs'
import {Lab} from './lab.mjs'
import {lockWorkspace} from './workspace.mjs'
import {Autonomy} from './autonomy.mjs'
import {projection} from './broadcast/research.mjs'
import {browserEngine,studioData} from './broadcast/assets.mjs'
import {sourceAsync,releaseInfo} from './scripts/package.mjs'
import {offline,digest} from './scripts/offline.mjs'

const types={'.txt':'text/plain; charset=utf-8','.wasm':'application/wasm','.html':'text/html; charset=utf-8','.css':'text/css','.mjs':'text/javascript','.js':'text/javascript','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'}
const root=join(import.meta.dirname,'public')
// Studio runs the same format checks locally as the server. Keep these
// modules off the visitor asset list and do not expose other engine files.
const studioChecks=['engine/output-language.mjs','engine/draft.mjs','engine/calculation.mjs','engine/format-checks.mjs']
const body=async req=>{
  if(!/^application\/json\b/i.test(req.headers['content-type']||''))throw Error('Use application/json.')
  const chunks=[];let size=0
  for await(const part of req){size+=part.length;if(size>3200000)throw Error('Request too large.');chunks.push(part)}
  const value=JSON.parse(Buffer.concat(chunks).toString())
  if(!value||Array.isArray(value)||typeof value!=='object')throw Error('Expected a JSON object.')
  return value
}
const workspace=()=>process.env.SPYRM_HOME||join(import.meta.dirname,'.spyrm')
export function createLab(dir=workspace(),seed=true,server=http.createServer(),{authorize,sourceFile,weights,rooms=process.env.SPYRM_ROOMS==='1',directory=process.env.SPYRM_DIRECTORY==='1'}={}){
  const rendezvous=rooms?meetingRooms(server,{directory}):null
  const lab=new Lab(dir,seed)
  const agents=new Autonomy(lab,{enabled:seed,...(process.env.SPYRM_AUTONOMY==='0'?{ready:false}:{})})
  const generation=new Generation(lab,{field:loadField()})
  const automatic=new GenerativeTeam(generation,agents,{allow:!torchFirst&&process.env.SPYRM_AUTONOMY!=='0'})
  const composer=new Composer(automatic)
  const comparisons=new PairBench(automatic)
  let bundle,trainer,toolsBusy=false
  const toolsEnabled=typeof authorize==='function'&&process.env.SPYRM_LOCAL_TOOLS==='1'
  function pocket(){
    if(!trainer){
      const bytes=offline()
      trainer={bytes,item:{id:'offline',bytes:bytes.length,sha256:digest(bytes)}}
    }
    return trainer
  }
  const archive=()=>bundle??=(sourceFile?Promise.resolve(readFileSync(sourceFile)):sourceAsync()).then(zip=>({zip,info:releaseInfo(zip)})).catch(err=>{
    bundle=null
    throw err
  })
  const streams=new Set()
  const stream=res=>{
    streams.add(res)
    res.once('close',()=>streams.delete(res))
    res.writeHead(200,{'Content-Type':'text/event-stream',Connection:'keep-alive','X-Accel-Buffering':'no'})
  }
  server.on('request',async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('Cache-Control','no-store')
    const send=(value,code=200)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value))}
    const file=(type,name,data)=>{res.writeHead(200,{'Content-Type':type,'Content-Disposition':'attachment; filename="spyrm-'+name+'"'});res.end(data)}
    try{
      const host=req.headers.host
      const port=server.address().port
      if(!['127.0.0.1:'+port,'localhost:'+port].includes(host)||req.headers.origin&&req.headers.origin!=='http://'+host||req.headers['sec-fetch-site']==='cross-site'&&req.url.startsWith('/api/'))return send({error:'Only local same-origin requests are allowed.'},403)
      const {pathname:p,searchParams:q}=new URL(req.url,'http://'+host)
      if(authorize&&!authorize(req,res,p))return
      libraryHeaders(res,p)
      if(authorize&&weights&&p.startsWith('/api/desktop/'))return await weights.serve(req,res,p,body)
      if(rendezvous&&req.url==='/rooms')return await rendezvous.route(req,res)
      if(req.method==='GET'){
        if(p==='/spyrm-offline.html')return file('application/octet-stream','offline.html',pocket().bytes)
        if(p==='/downloads.json')return send({items:[pocket().item]})
        if(p==='/api/research')return send({updated:Date.now(),stale:false,frame:projection(automatic.state,generation.runs)})
        if(p==='/api/studio/tools'&&toolsEnabled)return send({...mediaTypes(),code:capabilities.teacher})
        if(p==='/api/pairs')return send(comparisons.status())
        if(p==='/api/compose')return send({...composer.status(),pairs:comparisons.status().pairs.length,readerCheck:hasReader(generation)})
        if(p==='/api/library')return send({...await libraryStatus(generation),rooms:!!rendezvous,directory:!!rendezvous&&directory})
        if(p==='/api/generative')return send({...generation.status(),auto:automatic.status()})
        if(p==='/api/generative/export')return file('application/zip','generative-adapter.zip',await generation.export(q.get('id')))
        if(p==='/api/observatory')return send(agents.observatory())
        if(p==='/api/reports'){
          const report=agents.journal.report(q.get('date'))
          return file('application/json','report-'+report.date+'.json',JSON.stringify(report,null,2))
        }
        if(p==='/api/playground')return send({lab:true,datasets:agents.gallery.datasets})
        if(p==='/api/playground/model'){
          const [mime,name,bytes]=agents.gallery.get(q.get('id'),q.get('download'))
          if(name)return file(mime,name,bytes)
          res.writeHead(200,{'Content-Type':mime})
          res.end(bytes)
          return
        }
        if(browserEngine.includes(p.slice(1))||studioChecks.includes(p.slice(1))){
          res.writeHead(200,{'Content-Type':types['.mjs']})
          return res.end(readFileSync(join(import.meta.dirname,p.slice(1))))
        }
        if(p==='/predictor.mjs'){
          res.writeHead(200,{'Content-Type':types['.mjs']})
          return res.end(readFileSync(join(import.meta.dirname,'engine/features.mjs')))
        }
        if(p==='/api/agents')return send(agents.state)
        if(p==='/api/agents/events'){
          stream(res)
          let pending
          // Coalesce bursts. Send complete snapshots on connect or reconnect.
          const flush=()=>{
            pending=null
            if(res.writableNeedDrain){schedule();return}
            res.write('data: '+JSON.stringify(agents.state)+'\n\n')
          }
          const schedule=()=>{pending??=setTimeout(flush,120)}
          agents.on('change',schedule)
          flush()
          const heartbeat=setInterval(()=>{if(!res.writableNeedDrain)res.write(': ping\n\n')},18000)
          res.on('close',()=>{clearTimeout(pending);clearInterval(heartbeat);agents.off('change',schedule)})
          return
        }
        if(p==='/api/state')return send(lab.status())
        if(p==='/api/run')return send(lab.run(q.get('id')))
        if(p==='/api/data')return send(lab.data(q.get('id')))
        if(p==='/release.json')return send((await archive()).info)
        if(p==='/api/source'||p==='/spyrm-source.zip')return file('application/zip','source.zip',(await archive()).zip)
        if(p==='/api/export')return file(...lab.export(q.get('id'),q.get('type')))
        if(p==='/api/events'){
          stream(res)
          const tick=o=>res.write('data: '+JSON.stringify(o)+'\n\n')
          res.write(': connected\n\n')
          lab.on('tick',tick)
          const heartbeat=setInterval(()=>res.write(': ping\n\n'),18000)
          res.on('close',()=>{clearInterval(heartbeat);lab.off('tick',tick)})
          return
        }
        if(p==='/lab-pass/status')return send({enabled:false})
        if(Object.hasOwn(studioData,p.slice(1))){
          res.writeHead(200,{'Content-Type':'application/json; charset=utf-8'})
          return res.end(readFileSync(join(import.meta.dirname,studioData[p.slice(1)])))
        }
        if(['/training-results.json','/places.json','/market.json','/model-study.json','/gpu-check.json','/previous-check.json','/cpu-check.json','/pass-sample.json','/reading.json','/languages-retest.json','/notebooks-retest.json','/retest.json','/field-benchmark.json','/transfer-benchmark.json','/lists-benchmark.json','/members-benchmark.json','/passages-benchmark.json','/steps-benchmark.json','/languages-benchmark.json','/notebooks-benchmark.json','/samples.json'].includes(p)){
          res.writeHead(200,{'Content-Type':'application/json; charset=utf-8'})
          return res.end(readFileSync(join(root,p.slice(1))))
        }
        const url=p==='/library'||p==='/library/'?'/library.html':p==='/pass'?'/pass.html':p==='/read'?'/read.html':p==='/source'||p==='/source/'||p==='/download'||p==='/download/'?'/source.html':p==='/research'?'/research.html':p==='/'?'/index.html':p==='/playground'?'/playground.html':p==='/teach'?'/teach.html':p
        const type=types[extname(url)]
        if(type&&/^\/[a-zA-Z0-9_/-]+\.[a-z0-9]+$/.test(url)){
          const path=join(root,url)
          if(statSync(path,{throwIfNoEntry:false})?.isFile()){
            if(url.startsWith('/art/')||url.startsWith('/fonts/'))res.setHeader('Cache-Control','private, max-age=3600')
            if(toolsEnabled&&url==='/studio.html'){
              res.writeHead(200,{'Content-Type':type})
              return res.end(readFileSync(path,'utf8').replace('data-host="lab"','data-host="lab" data-local-tools'))
            }
            if(authorize&&weights&&url==='/library.html'){
              res.writeHead(200,{'Content-Type':type})
              return res.end(readFileSync(path,'utf8').replace('<html lang="en">','<html lang="en" data-desktop>'))
            }
            res.writeHead(200,{'Content-Type':type});res.end(readFileSync(path));return
          }
        }
      }else if(req.method==='POST'){
        const data=await body(req)
        if(toolsEnabled&&['/api/studio/inspect','/api/studio/repair'].includes(p)){
          if(req.headers.origin!=='http://'+host)return send({error:'Open Studio locally.'},403)
          if(toolsBusy)return send({error:'A local tool is already running.'},409)
          toolsBusy=true
          const abort=new AbortController()
          res.once('close',()=>abort.abort())
          const signal=AbortSignal.any([abort.signal,AbortSignal.timeout(120000)])
          try{
            if(p.endsWith('/repair')){
              const id=randomUUID(),ctrl=generation.acquire(id,true)
              try{return send(await propose(data,AbortSignal.any([ctrl.signal,signal])))}
              finally{generation.release(id)}
            }
            if(typeof data.base64!=='string'||data.base64.length>2933336)throw Error('Use a file up to 2.2 MB.')
            return send(await inspect(Buffer.from(data.base64,'base64'),signal))
          }finally{toolsBusy=false}
        }
        switch(p){
          case '/api/library/chat':return await libraryAnswer(generation,data,res)
          case '/api/library/release':return send({released:generation.chat.release(data.lease)})
          case '/api/pairs':
            if(comparisons.status().busy)return send({error:'Local worker in use.'},409)
            return await streamDraft(res,comparisons,data)
          case '/api/compose/review':return await streamDraft(res,secondRead(composer),data)
          case '/api/compose/evidence':return await inspectSource(res,automatic,data,send)
          case '/api/compose/checks':return await requestPlan(res,composer,data,send)
          case '/api/compose':{
            // Another tab can start a job after the last availability check.
            // Recheck the model and slot synchronously before draft acquires it.
            if(Object.hasOwn(data,'waitFor')){
              const s=composer.status()
              const target=draftTarget(s,data.task,data.mode)
              if(s.busy)return send({error:'Local worker in use.',reason:'busy'},409)
              if(target===null||target!==data.waitFor||data.repair&&!s.teacher)
                return send({error:'Choose the model again.',reason:'model'},409)
            }
            return await streamDraft(res,composer,data)
          }
          case '/api/generative/auto/next':return send(automatic.next(),202)
          case '/api/generative/auto':return send(automatic.control(data.enabled))
          case '/api/generative/train':return send(generation.start(data),202)
          case '/api/generative/evaluate':return send(await generation.evaluate(data))
          case '/api/generative/predict':return send(await generation.predict(data))
          case '/api/generative/stop':return send(generation.stop(data.id))
          case '/api/agents':return send(agents.control(data.enabled))
          case '/api/train':return send(lab.start(data),202)
          case '/api/stop':lab.stop(data.id);return send({ok:true})
          case '/api/verify':return send(await lab.verify(data.id))
          case '/api/predict':return send(await lab.classify(data.id,data.texts,data.inspect===true))
          case '/api/challenge':return send(await lab.challenge(data.ids,data.raw))
          case '/api/teach':return send(lab.teach(data.id,data))
          case '/api/undo':lab.undo(data.id,data.revision);return send({ok:true})
          case '/api/ask':return send(await lab.ask(data.id,data.messages))
          case '/api/plan':return send(await lab.plan(data.id,data.goal))
          case '/api/import':return send(lab.import(data.name,data.raw),201)
          case '/api/delete':lab.remove(data.id);return send({ok:true})
          case '/api/forget':lab.removeDataset(data.id);return send({ok:true})
        }
      }
      send({error:'Not found.'},404)
    }catch(e){
      if(!res.headersSent)send({error:e.code?'Local operation failed. Check your runtime and disk space.':e.message},400)
    }
  })
  const start=()=>{agents.open();automatic.open()}
  if(server.listening)start()
  else server.once('listening',start)
  server.once('close',()=>{automatic.close();generation.close();agents.close()})
  function shutdown(){
    weights?.stop()
    rendezvous?.close()
    automatic.close()
    generation.close()
    agents.close()
    if(lab.busy)lab.stop(lab.busy.id)
    // Write a complete HTTP chunk before disconnecting EventSource clients.
    for(const res of streams)res.end()
    server.close()
    setTimeout(()=>server.closeAllConnections(),1500).unref()
  }
  return {server,lab,agents,automatic,composer,shutdown}
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  // Binding and ownership both precede crash recovery. Keep the marker
  // until the last worker exits, even after the HTTP listener closes.
  const server=http.createServer()
  server.listen(Number(process.env.PORT||4937),'127.0.0.1',()=>{
    const dir=workspace()
    const release=lockWorkspace(dir)
    process.once('exit',release)
    const {shutdown}=createLab(dir,true,server)
    for(const signal of ['SIGTERM','SIGINT'])process.once(signal,shutdown)
    if(process.env.SPYRM_MANAGED==='1')writeFileSync(join(import.meta.dirname,'runtime/studio.pid'),String(process.pid)+'\n')
    console.log('Spyrm  http://127.0.0.1:'+server.address().port)
  })
}
