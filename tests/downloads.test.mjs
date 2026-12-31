// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {mkdtempSync,rmSync,writeFileSync,renameSync,symlinkSync} from 'node:fs'
import {offline,digest} from '../scripts/offline.mjs'
import {desktopGate,profile} from '../desktop/start.mjs'
import {downloads,byteRange} from '../broadcast/downloads.mjs'
import {checkSource} from '../scripts/release-check.mjs'
import {sourceWords} from '../public/lang/source.mjs'

test('release docs, workflow permissions, package versions and local links agree',()=>{
  assert.match(checkSource(),/^\d+\.\d+\.\d+$/)
  for(const [key,value] of Object.entries(sourceWords)){
    const parts=value.split('|')
    assert.equal(parts.length,9,key)
    assert(parts.every(part=>part.trim()),key)
  }
})
test('single-file trainer is repeatable, carries notices and has no external source URL',()=>{
  const bytes=offline(),html=bytes.toString()
  assert.equal(digest(offline()),digest(bytes))
  for(const text of ['Content-Security-Policy',"connect-src 'none'","form-action 'none'",'worker-src blob:',
    'SIL OPEN FONT LICENSE','MIT License','id="save-tool"','data:font/woff2;base64,','data:text/javascript;base64,']){
    assert(html.includes(text),text)
  }
  assert(html.includes('html[data-theme=dark]:before{background-image:url(data:image/png;base64,'))
  assert(!html.includes('--pond:url(data:'))
  assert(!/(?:src|href)="(?!data:|#)/i.test(html))
  assert(!/url\(\s*['"]?(?:https?:|\/)/i.test(html))
})
test('desktop uses a separate data folder and ignores relative workspace variables',()=>{
  assert.equal(profile('darwin',{},'/test'),join('/test','Library','Application Support','Spyrm Desktop','Lab'))
  assert.equal(profile('linux',{XDG_DATA_HOME:'relative'},'/test'),join('/test','.local','share','spyrm','lab'))
  assert.equal(profile('win32',{LOCALAPPDATA:'relative'},'/test'),join('/test','AppData','Local','Spyrm','Lab'))
})
test('desktop tickets work once, bind to a port and require a matching origin for writes',()=>{
  const gate=desktopGate(4930),path=new URL(gate.url).pathname
  const attempt=(url,headers={},method='GET',instance=gate)=>{
    const out={}
    out.writeHead=(code,values)=>Object.assign(out,{code,...values})
    out.end=()=>{}
    out.ok=instance.authorize({headers:{host:'127.0.0.1:4930',...headers},method},out,url)
    return out
  }
  assert.equal(attempt('/api/state').code,403)
  assert.equal(attempt(path,{host:'localhost:4930'}).code,403)
  assert.equal(attempt(path,{'sec-fetch-site':'cross-site'}).code,403)
  assert.equal(attempt(path,{},'POST').code,403)
  const redirect=attempt(path)
  assert.equal(redirect.code,303)
  assert.equal(redirect.Location,'/')
  const header=redirect['Set-Cookie']
  assert.match(header,/HttpOnly; Path=\/; SameSite=Strict/)
  const cookie=header.split(';')[0]
  assert.equal(attempt(path,{cookie}).code,403)
  assert.equal(attempt('/api/state',{cookie}).ok,true)
  assert.equal(attempt('/api/state',{cookie:'x'+cookie}).code,403)
  assert.equal(attempt('/api/state',{cookie},'GET',desktopGate(4930)).code,403)
  assert.equal(attempt('/api/train',{cookie},'POST').code,403)
  assert.equal(attempt('/api/train',{cookie,origin:'http://127.0.0.1:4900'},'POST').code,403)
  assert.equal(attempt('/api/train',{cookie,origin:'http://127.0.0.1:4930'},'POST').ok,true)
})
test('single byte ranges allow resume, clamp bounds and reject malformed or multiple ranges',()=>{
  for(const [header,range] of [[null,[0,6]],['bytes=2-',[2,6]],['bytes=0-0',[0,0]],['bytes=5-9',[5,6]],
    ['bytes=-3',[4,6]],['bytes=-25',[0,6]]])assert.deepEqual(byteRange(header,7),range)
  for(const header of ['bytes=','bytes=-','bytes=8-','bytes=4-3','bytes=-0','chars=0-1',
    'bytes=0-1,4-5','bytes=-1-9','bytes=0-1000000000000'])assert.equal(byteRange(header,7),null)
})
function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'spyrm-downloads-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const version='1.2.3',trainer=Buffer.from('offline'),letters=Buffer.from('abcdefghij')
  const record=(id,name,body)=>{
    writeFileSync(join(dir,name),body)
    return {id,name,bytes:body.length,sha256:digest(body)}
  }
  const source=record('source','spyrm-source.zip',Buffer.from('source'))
  const html=record('offline','spyrm-offline.html',trainer)
  const desktop=record('mac-arm64','spyrm-1.2.3-mac-arm64.zip',letters)
  const save=(items=[source,html,desktop],v=version)=>writeFileSync(join(dir,'downloads.json'),JSON.stringify({version:v,items}))
  const load=(location=dir)=>downloads({...source,version},trainer,location)
  save()
  return {dir,save,load,source,html,desktop,letters,path:join(dir,desktop.name)}
}
test('missing desktop configuration only advertises the trainer',t=>{
  const {load,html}=fixture(t)
  assert.deepEqual(load(null).items,[html])
})
test('the public catalog rejects unknown files, mixed versions, duplicate targets and changed HTML',t=>{
  const {dir,save,load,source,html,desktop}=fixture(t)
  for(const rows of [[source,html,desktop,desktop],[desktop],[source,desktop],
    [source,html,{...desktop,name:'other.zip'}],[source,html,{...desktop,id:'secret'}],
    [source,html,{...desktop,bytes:99}],[source,html,{...desktop,sha256:source.sha256}],
    [{...source,sha256:html.sha256},html,desktop]]){
    save(rows);assert.throws(()=>load())
  }
  save([source,html,desktop],'1.2.4')
  assert.throws(()=>load())
  save()
  writeFileSync(join(dir,html.name),'changed')
  assert.throws(()=>load())
})
test('a symlink cannot be published as a desktop file',t=>{
  const {path,load}=fixture(t)
  renameSync(path,path+'.real')
  symlinkSync(path+'.real',path)
  assert.throws(()=>load())
})
test('HTTP downloads support HEAD, resume, stale validators and rejection of replaced files',async t=>{
  const {load,desktop,path,letters}=fixture(t),shelf=load()
  const server=createServer((req,res)=>{
    if(!shelf.respond(req,res,req.url)){res.writeHead(404);res.end()}
  })
  server.listen(0,'127.0.0.1')
  try{await once(server,'listening')}catch(e){
    if(e.code==='EPERM')return t.skip('Loopback unavailable')
    throw e
  }
  t.after(()=>{server.closeAllConnections();server.close()})
  const base='http://127.0.0.1:'+server.address().port+'/downloads/',file=base+desktop.name
  assert.equal((await fetch(base+'unexpected')).status,404)
  const head=await fetch(file,{method:'HEAD'})
  assert.equal(+head.headers.get('content-length'),letters.length)
  assert.equal(await head.text(),'')
  const etag=head.headers.get('etag')
  const partial=await fetch(file,{headers:{range:'bytes=1-3','if-range':etag}})
  assert.equal(partial.status,206)
  assert.equal(partial.headers.get('content-range'),'bytes 1-3/10')
  assert.equal(await partial.text(),'bcd')
  const stale=await fetch(file,{headers:{range:'bytes=1-3','if-range':'"old"'}})
  assert.equal(stale.status,200)
  assert.equal(await stale.text(),letters.toString())
  const bad=await fetch(file,{headers:{range:'bytes=10-'}})
  assert.equal(bad.status,416)
  assert.equal(bad.headers.get('content-range'),'bytes */10')
  renameSync(path,path+'.old')
  writeFileSync(path,Buffer.alloc(letters.length))
  assert.equal((await fetch(file)).status,503)
})
