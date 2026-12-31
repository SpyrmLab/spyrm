// SPDX-License-Identifier: MIT
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {mkdtemp,readFile,writeFile,rm,mkdir,symlink} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import {createHash} from 'node:crypto'
import {desktopWeights,getWeightsResponse} from '../desktop/weights.mjs'
import {cachedName} from '../public/library/catalog.mjs'

const bytes=Buffer.from('a complete catalog download')
const m={id:'sample',size:bytes.length,url:'https://huggingface.co/test',sha:createHash('sha256').update(bytes).digest('hex')}
async function fixture(t,load){
  const home=await mkdtemp(join(tmpdir(),'spyrm-shelf-'))
  const shelf=()=>desktopWeights(home,{choices:[m],load})
  let store=shelf()
  const server=createServer((req,res)=>store.serve(req,res,req.url,async r=>{
    let data=''
    for await(const part of r)data+=part
    return JSON.parse(data)
  }))
  t.after(async()=>{
    store.stop()
    server.closeAllConnections()
    server.close()
    await rm(home,{recursive:true,force:true})
  })
  server.listen(0,'127.0.0.1')
  try{await once(server,'listening')}catch(e){if(e.code!=='EPERM')throw e;t.skip('Loopback unavailable');return}
  const base='http://127.0.0.1:'+server.address().port+'/api/desktop/weights'
  const path=join(home,'weights',cachedName(m))
  return {home,path,base,reopen(){store=shelf()},
    snap:async()=>await (await fetch(base)).json(),
    post:async(action,id=m.id,more={})=>{
      const r=await fetch(base,{method:'POST',body:JSON.stringify({action,id,...more}),headers:{'Content-Type':'application/json'}})
      return JSON.parse((await r.text()).trim().split('\n').at(-1))
    }}
}

test('desktop resumes a partial download, checks it, and restores only the pinned choice across launches',async t=>{
  let calls=0
  const app=await fixture(t,async(url,options)=>{
    calls++
    assert.equal(url.href,m.url)
    assert.equal(options.headers.Range,'bytes=7-')
    return new Response(bytes.subarray(7),{status:206,headers:{'content-range':'bytes 7-'+(m.size-1)+'/'+m.size}})
  })
  if(!app)return
  assert.deepEqual(await app.snap(),{saved:[],partial:[],remember:''})
  await writeFile(app.path+'.part',bytes.subarray(0,7))
  app.reopen()
  assert.deepEqual((await app.snap()).partial,[[m.id,7]])
  assert.equal((await fetch(app.base+'/'+m.id)).status,404)
  assert.equal((await app.post('get')).done,true)
  assert.deepEqual(await readFile(app.path),bytes)
  assert.deepEqual(await app.post('pin','saved-'+m.id),{ok:true})
  app.reopen()
  assert.deepEqual(await app.snap(),{saved:[m.id],partial:[],remember:'saved-'+m.id})
  assert.equal((await app.post('get')).done,true)
  assert.equal(calls,1)
  assert.deepEqual(Buffer.from(await (await fetch(app.base+'/'+m.id)).arrayBuffer()),bytes)
  assert.deepEqual(await app.post('remove'),{ok:true})
  assert.deepEqual(await app.snap(),{saved:[],partial:[],remember:''})
})
test('bad bytes never become a model, extra properties and non-catalog paths never reach fetch',async t=>{
  let calls=0
  const app=await fixture(t,async()=>{calls++;return new Response(Buffer.alloc(m.size))})
  if(!app)return
  for(const result of [await app.post('get','../illegal'),await app.post('get',m.id,{url:'https://example.org'}),
      await app.post('pin','saved-'+m.id),await app.post('pin','a prompt')])assert.equal(result.error,'format')
  assert.equal(calls,0)
  assert.equal((await app.post('get')).error,'digest')
  assert.equal(calls,1)
  assert.deepEqual((await app.snap()).saved,[])
  assert.equal((await readFile(app.path+'.part')).length,0)
})
test('an expired range restarts cleanly, and redirects outside the delivery hosts are refused',async t=>{
  let requests=0
  const app=await fixture(t,async(_,opts)=>{
    requests++
    if(requests===1)return new Response(null,{status:416})
    assert.equal(opts.headers.Range,undefined)
    return new Response(bytes)
  })
  if(!app)return
  await app.snap()
  await writeFile(app.path+'.part','old prefix')
  assert.equal((await app.post('get')).done,true)
  assert.equal(requests,2)
  assert.deepEqual(await readFile(app.path),bytes)
  for(const location of ['https://hf.co.example.org/','https://example.org/','http://hf.co/','https://hf.co:8000/']){
    let n=0
    await assert.rejects(getWeightsResponse(m,0,new AbortController().signal,async()=>{
      n++;return new Response(null,{status:302,headers:{location}})
    }),/downloadError/)
    assert.equal(n,1)
  }
})
test('desktop model cache refuses links to unrelated local files',async t=>{
  if(process.platform==='win32'){t.skip('Symlink privileges vary on Windows');return}
  const app=await fixture(t,()=>assert.fail('No request expected'))
  if(!app)return
  await mkdir(join(app.home,'weights'))
  const unrelated=join(app.home,'other')
  await writeFile(unrelated,'keep')
  await symlink(unrelated,app.path+'.part')
  assert.equal((await app.post('get')).error,'format')
  assert.equal((await app.post('remove')).error,'format')
  assert.equal((await readFile(unrelated,'utf8')),'keep')
})
