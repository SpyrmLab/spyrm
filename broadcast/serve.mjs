// SPDX-License-Identifier: MIT
// The public process only reads a release directory and the publisher's
// projection. It cannot resolve URLs or send requests to the control plane.
import http from 'node:http'
import {meetingRooms} from './rooms.mjs'
import {libraryHeaders} from './library-policy.mjs'
import {chmodSync,readFileSync,statSync} from 'node:fs'
import {readFile} from 'node:fs/promises'
import {extname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {gzip,gzipSync,createGzip,constants} from 'node:zlib'
import {promisify} from 'node:util'
import {downloads} from './downloads.mjs'
import {indexes} from './identity.mjs'
import {endpoints} from './assets.mjs'
import {researchFrame,researchPulse} from './research.mjs'
import {modelKey} from './projection.mjs'
const types={'.txt':'text/plain; charset=utf-8','.wasm':'application/wasm','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.html':'text/html',
  '.svg':'image/svg+xml','.woff2':'font/woff2','.zip':'application/zip','.png':'image/png','.webp':'image/webp','.json':'application/json'}
const none=JSON.stringify({offline:true})
const compress=promisify(gzip)
function packageBytes(raw,type,compressed){
  const body=Buffer.isBuffer(raw)?raw:Buffer.from(raw)
  const zip=body.length>=1024&&/text|json|svg/.test(type)?compressed??gzipSync(body,{level:4}):null
  const tag='W/"'+createHash('sha256').update(body).digest('hex').slice(0,20)+'"'
  return {body,zip,type,tag}
}
function accepts(req){return /(?:^|,\s*)gzip\s*(?:,|$)/.test(req.headers['accept-encoding']||'')}
export function serve(root,feed,{interval=250,limit=450,downloadDir,rooms=false,directory=false}={}){
  const resources=new Map()
  const preparing=packageBytes(JSON.stringify({pending:true,lab:true,datasets:[]}),types['.json'])
  for(const name of new Set(endpoints.values()))resources.set(name,packageBytes(readFileSync(join(root,name)),types[extname(name)]))
  const release=JSON.parse(resources.get('release.json').body)
  const {robots,map}=indexes(release.origin)
  const shelf=downloads(release,resources.get('spyrm-offline.html').body,downloadDir)
  const choices=packageBytes(JSON.stringify({items:shelf.items}),types['.json'])
  const checks=packageBytes(shelf.hashes,'text/plain; charset=utf-8')
  const crawler=packageBytes(robots,'text/plain; charset=utf-8')
  const sitemap=map&&packageBytes(map,'application/xml; charset=utf-8')
  const clients=new Set(),lessons=new Set(),cache=new Map()
  let current=none,packet,updated=0,stamp='',polling=false
  function broadcast(text){
    if(text===current)return
    current=text
    packet=undefined
    for(const client of clients)client.push('data: '+current+'\n\n')
  }
  async function refresh(){
    if(polling)return
    polling=true
    try{
      const file=join(feed,'live.json')
      const time=statSync(file).mtimeMs
      if(stamp!==time){
        const {frame,updated:timeSent}=JSON.parse(await readFile(file,'utf8'))
        if(!Number.isFinite(timeSent)||!frame)throw Error()
        updated=timeSent
        stamp=time
        broadcast(Date.now()-updated>44000?none:JSON.stringify(frame))
      }else if(Date.now()-updated>44000)broadcast(none)
    }catch{broadcast(none);stamp=''}
    finally{polling=false}
  }
  function share(req,res,withLessons){
    if(clients.size>=limit){res.writeHead(503,{'Retry-After':'20'});res.end();return}
    const zipped=accepts(req)
    res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','X-Accel-Buffering':'no',
      'Cache-Control':'no-store, no-transform',Vary:'Accept-Encoding',...(zipped?{'Content-Encoding':'gzip'}:{})})
    res.flushHeaders()
    if(req.method==='HEAD')return res.end()
    const out=zipped?createGzip({level:1,flush:constants.Z_SYNC_FLUSH,memLevel:5,windowBits:14}):res
    if(zipped){out.on('error',()=>res.destroy());out.pipe(res)}
    const client={push(text){
      if(res.writableLength>131072||out.writableLength>131072){res.destroy();return}
      out.write(text)
    },end:()=>res.destroy()}
    res.on('close',()=>{clients.delete(client);lessons.delete(client);if(zipped)out.destroy()})
    clients.add(client)
    client.push('retry: 5000\ndata: '+current+'\n\n')
    if(withLessons){
      lessons.add(client)
      sendLesson(client,research(true))
    }
  }
  function metadata(name){
    const path=join(feed,name)
    const mtime=statSync(path).mtimeMs
    let item=cache.get(name)
    if(!item||item.mtime!==mtime){
      const bytes=readFileSync(path)
      item={mtime,parsed:JSON.parse(bytes),resource:packageBytes(bytes,types['.json'])}
      cache.set(name,item)
    }
    return item
  }
  // Model IDs are content hashes. Authorize each request against the
  // current gallery even on a cache hit. Share pending work separately
  // so a rush of distinct IDs cannot evict a load that is still running.
  const models=new Map(),pending=new Map(),waiting=[]
  let active=0,retained=0
  async function loadModel(key,type){
    if(active>=4)await new Promise(ready=>waiting.push(ready))
    else active++
    try{
      const body=await readFile(join(feed,'models',key))
      if(key.endsWith('.json')&&createHash('sha256').update(body).digest('hex')!==key.slice(0,-5))
        throw Error('Invalid published model digest')
      const zip=body.length>=1024?await compress(body,{level:4}):null
      const file=packageBytes(body,type,zip)
      file.size=body.length+(zip?.length||0)
      models.set(key,file)
      retained+=file.size
      while(retained>24*1024*1024||models.size>192){
        const oldest=models.keys().next().value
        retained-=models.get(oldest).size
        models.delete(oldest)
      }
      return file
    }finally{
      pending.delete(key)
      if(waiting.length)waiting.shift()()
      else active--
    }
  }
  function modelFile(key,type){
    const file=models.get(key)
    if(file){
      models.delete(key)
      models.set(key,file)
      return file
    }
    if(!pending.has(key))pending.set(key,loadModel(key,type))
    return pending.get(key)
  }
  // Optional named events share the classifier connection. Each reader
  // gets only the public progress fields, never the trial or source text.
  function sendLesson(client,packet){
    if(client.lesson===packet.tag)return
    client.lesson=packet.tag
    client.push('event: lesson\ndata: '+packet.body+'\n\n')
  }
  let lastRead=0,projectionCache,pulseCache,detail
  const research=short=>{
    const now=Date.now()
    if(!pulseCache||now-lastRead>=900||now<lastRead){
      let bytes
      const path=join(feed,'research.json')
      try{if(statSync(path).size<=100000)bytes=readFileSync(path)}catch{/* Optional feed is absent. */}
      detail=researchFrame(bytes,now)
      projectionCache=null
      pulseCache=packageBytes(JSON.stringify(researchPulse(detail)),types['.json'])
      lastRead=now
    }
    if(short)return pulseCache
    return projectionCache??=packageBytes(JSON.stringify(detail),types['.json'])
  }
  const server=http.createServer({maxHeaderSize:8192,requestTimeout:15000,headersTimeout:10000},async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
    res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()')
    res.setHeader('Cache-Control','no-store')
    const fail=status=>{res.writeHead(status);res.end()}
    function send(file,ttl='',download=''){
      if(ttl)res.setHeader('Cache-Control',ttl)
      if(download)res.setHeader('Content-Disposition','attachment; filename="'+(download==='SHA256SUMS'?download:'spyrm-'+download)+'"')
      const zip=accepts(req)&&file.zip
      res.setHeader('Vary','Accept-Encoding')
      res.setHeader('ETag',file.tag)
      if(req.headers['if-none-match']===file.tag)return fail(304)
      if(zip)res.setHeader('Content-Encoding','gzip')
      res.setHeader('Content-Type',file.type)
      res.setHeader('Content-Length',(zip||file.body).length)
      res.end(req.method==='HEAD'?undefined:zip||file.body)
    }
    try{
      if(rendezvous&&req.url==='/rooms')return await rendezvous.route(req,res)
      if(!['GET','HEAD'].includes(req.method)){res.setHeader('Allow','GET, HEAD');return fail(405)}
      if(!req.url.startsWith('/')||req.url.startsWith('//')||req.url.length>1500)return fail(400)
      const {pathname:p,searchParams:q}=new URL(req.url,'http://localhost')
      libraryHeaders(res,p)
      if(p==='/lab-pass/status')return send(packageBytes('{"enabled":false}',types['.json']))
      if(p==='/robots.txt')return send(crawler,'no-cache')
      if(p==='/sitemap.xml')return sitemap?send(sitemap,'no-cache'):fail(404)
      if(p==='/downloads.json')return send(choices,'no-cache')
      if(p==='/downloads/SHA256SUMS')return send(checks,'no-cache','SHA256SUMS')
      if(p.startsWith('/downloads/')&&shelf.respond(req,res,p))return
      if(p==='/spyrm-offline.html')return send(resources.get('spyrm-offline.html'),'no-cache','offline.html')
      if(p==='/api/library')return send(packageBytes(JSON.stringify({local:false,models:[],devices:[],rooms:!!rendezvous,directory:!!rendezvous&&directory}),types['.json']))
      const asset=endpoints.get(p)
      if(asset)return send(resources.get(asset),/^(art|fonts|vendor)\//.test(asset)?'public, max-age=3600':'no-cache',asset.endsWith('.zip')?'source.zip':'')
      if(p==='/api/research')return send(research(q.get('view')==='pulse'))
      if(p==='/api/agents/events')return share(req,res,q.get('lessons')==='1')
      if(p==='/api/agents')return send(packet??=packageBytes(current,types['.json']))
      if(p==='/api/observatory')return send(metadata('archive.json').resource,'no-cache')
      if(p==='/api/reports'){
        const row=metadata('archive.json').parsed.reports.find(x=>x.date===q.get('date'))
        if(!row||!/^\d{4}-\d\d-\d\d$/.test(row.date))return fail(404)
        return send(packageBytes(JSON.stringify({...row,timezone:'UTC',inProgress:new Date().toISOString().startsWith(row.date)},null,2),types['.json']),'','report-'+row.date+'.json')
      }
      if(p==='/api/playground'){
        try{return send(metadata('gallery.json').resource,'no-cache')}
        catch(error){
          // A fresh catalog is committed only after all verified models arrive.
          if(error.code!=='ENOENT')throw error
          res.setHeader('Retry-After','2')
          return send(preparing)
        }
      }
      if(p==='/api/playground/model'){
        const id=q.get('id'),kind=q.get('download')
        if(!modelKey(id)||![null,'app','weights'].includes(kind))return fail(404)
        if(!metadata('gallery.json').parsed.datasets.some(d=>d.models.some(m=>m.id===id)))return fail(404)
        const ext=kind==='app'?'.html':'.json',key=id+ext
        return send(await modelFile(key,types[ext]),'public, max-age=600',kind?id.slice(0,10)+ext:'')
      }
      fail(404)
    }catch{if(res.headersSent)res.destroy();else fail(503)}
  })
  const rendezvous=rooms?meetingRooms(server,{directory,origin:release.origin||undefined}):null
  server.maxConnections=limit+150
  const watcher=setInterval(()=>{
    refresh()
    if(!lessons.size)return
    const packet=research(true)
    for(const client of lessons)sendLesson(client,packet)
  },interval)
  const heartbeat=setInterval(()=>{for(const c of clients)c.push('event: pulse\ndata: 1\n\n')},15000)
  watcher.unref();heartbeat.unref()
  server.on('close',()=>{clearInterval(watcher);clearInterval(heartbeat)})
  server.on('listening',refresh)
  server.stop=()=>{rendezvous?.close();for(const c of clients)c.end();server.close();server.closeAllConnections()}
  return server
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const server=serve(process.env.SPYRM_SITE,process.env.SPYRM_FEED,{downloadDir:process.env.SPYRM_DOWNLOADS,rooms:process.env.SPYRM_ROOMS==='1',directory:process.env.SPYRM_DIRECTORY==='1'})
  const path=process.env.SPYRM_SITE_SOCKET
  if(path)server.listen(path,()=>chmodSync(path,0o660))
  else server.listen(Number(process.env.PORT||4940),'127.0.0.1')
  for(const sig of ['SIGTERM','SIGINT'])process.on(sig,()=>server.stop())
}
