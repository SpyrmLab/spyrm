// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {session} from '../integrations/mcp.mjs'
import {propose} from '../integrations/repair.mjs'
import {kindOf} from '../integrations/media.mjs'
import {compareBatch} from '../public/market-compare.mjs'
import {predict} from '../engine/features.mjs'
import {builds,version} from '../public/desktop-builds.mjs'
import {platform} from '../public/arena-tools.mjs'

const read=name=>readFileSync(new URL('../'+name,import.meta.url))
const req=(method,params={},id=1)=>({jsonrpc:'2.0',method,params,id})
const ready={method:'notifications/initialized',jsonrpc:'2.0'}
const init=req('initialize',{protocolVersion:'2025-06-18'})
const call=(name,args)=>req('tools/call',{name,arguments:args})
const value=reply=>JSON.parse(reply.result.content[0].text)
test('MCP uses stdio and returns only supplied evidence or public routes',async()=>{
  const run=await session()
  assert.ok((await run(req('tools/list'))).error)
  assert.equal((await run(init)).result.protocolVersion,'2025-06-18')
  assert.equal(await run(ready),undefined)
  const tools=(await run(req('tools/list'))).result.tools
  assert.ok(tools.every(t=>t.annotations.readOnlyHint&&!t.inputSchema.additionalProperties))
  const models=value(await run(call('spyrm_models',{})))
  const id=models.find(row=>row.title.startsWith('Places')).id
  assert.equal(value(await run(call('spyrm_route',{id,text:'Di mana restoran terdekat?'}))).route,'SearchPlace')
  const matches=value(await run(call('spyrm_evidence',{text:'The ball is green.\nThe bus leaves at noon.',question:'When does the bus leave?'})))
  assert.equal(matches[0].paragraph,2)
  assert.match(matches[0].quote,/noon/)
  assert.equal((await run(call('spyrm_evidence',{file:'private'}))).error.code,-32602)
  assert.equal((await run(call('spyrm_route',{id,text:'ask',extra:true}))).error.code,-32602)
  assert.equal((await run(call('unknown',{}))).error.code,-32602)
})
test('stdio framing survives malformed and oversized messages, no logs on stdout',()=>{
  const input=['bad','x'.repeat(132000),JSON.stringify(init),JSON.stringify(ready),JSON.stringify(req('ping',{},'hello'))].join('\n')+'\n'
  const proc=spawnSync(process.execPath,[fileURLToPath(new URL('../integrations/mcp.mjs',import.meta.url))],{input,encoding:'utf8'})
  assert.equal(proc.status,0,proc.stderr)
  const out=proc.stdout.trim().split('\n').map(s=>JSON.parse(s))
  assert.deepEqual(out.map(r=>r.id),[null,null,1,'hello'])
  assert.equal(out[0].error.code,-32700)
  assert.equal(out[1].error.code,-32600)
})
test('JS proposals retry syntax errors and never execute model output',async()=>{
  const source='export const size = 0'
  const issue='Set size to 4.'
  const result=await propose({source,issue},undefined,async messages=>messages[1].content.includes('SyntaxError')
    ?'export const size = 4; throw Error("never execute")':'export const size = {')
  assert.equal(result.attempt,2)
  const {start,end,replacement}=result.edit
  assert.equal(source.slice(0,start)+replacement+source.slice(end),result.proposal)
  assert.equal(result.applied,false)
  await assert.rejects(propose({source,issue},undefined,async()=>source))
  await assert.rejects(propose({source:source.repeat(500),issue},undefined,async()=>source))
})
test('media is bounded and limited to supported file headers',()=>{
  assert.equal(kindOf(read('public/art/share.png')),'image')
  const oversized=read('public/art/share.png')
  oversized.writeUInt32BE(16001,16)
  assert.throws(()=>kindOf(oversized),/megapixels/)
  const jpeg=Buffer.alloc(48)
  Buffer.from('ffd8ffe000040000ffc2000b0804000400','hex').copy(jpeg)
  assert.equal(kindOf(jpeg),'image')
  jpeg.writeUInt16BE(8000,13)
  jpeg.writeUInt16BE(8000,15)
  assert.throws(()=>kindOf(jpeg),/megapixels/)
  jpeg.writeUInt16BE(65535,4)
  assert.throws(()=>kindOf(jpeg),/header/)
  const wav=Buffer.alloc(44)
  wav.write('RIFF');wav.write('WAVEfmt ',8)
  wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(16000,24);wav.writeUInt16LE(16,34)
  assert.equal(kindOf(wav),'audio')
  wav.writeUInt16LE(2,22)
  assert.throws(()=>kindOf(wav))
  assert.throws(()=>kindOf(Buffer.alloc(2200001)))
})
test('archive picker pins all six builds and requires explicit choice on mobile',()=>{
  assert.equal(platform('iPhone'), '')
  assert.equal(platform('Macintosh'), 'mac')
  assert.equal(platform('Windows'), 'win')
  assert.equal(platform('Linux'), 'linux')
  assert.equal(new Set(builds.map(b=>b.id)).size,6)
  for(const row of builds){
    assert.match(row.sha256,/^[0-9a-f]{64}$/)
    assert.ok(row.name.startsWith('spyrm-'+version+'-'+row.id+'.'))
    assert.ok(row.bytes>0)
  }
})
test('batch comparison reports abstentions and strips messages and labels',()=>{
  const all=JSON.parse(read('public/market.json'))
  const inbox=all.filter(item=>item.benchmark.dataset==='inbox')
  const raw='delivery\tWhat is my tracking number?\nprivate-sample'
  const {summary,results}=compareBatch(inbox,raw,predict)
  assert.equal(summary.scored,1)
  assert.equal(results.length,2)
  assert.ok(summary.models.every(m=>m.correct===1))
  assert.doesNotMatch(JSON.stringify(summary),/private-sample|delivery|tracking/)
  assert.throws(()=>compareBatch(all.slice(0,2),raw,predict),/same labels/)
  assert.throws(()=>compareBatch(inbox,'x\texample',predict))
  assert.throws(()=>compareBatch(inbox,'t\n'.repeat(51),predict))
})

test('local tools require the one-use desktop session, including the model catalog',async t=>{
  const {mkdtempSync,rmSync}=await import('node:fs')
  const {tmpdir}=await import('node:os')
  const {join}=await import('node:path')
  const {openLab}=await import('../desktop/start.mjs')
  const path=mkdtempSync(join(tmpdir(),'spyrm-test-gate-'))
  const before={...process.env}
  process.env.SPYRM_LOCAL_TOOLS='1'
  process.env.SPYRM_AUTONOMY='0'
  let app
  t.after(()=>{
    if(app){app.shutdown();app.unlock()}
    for(const key of ['SPYRM_LOCAL_TOOLS','SPYRM_AUTONOMY']){
      if(key in before)process.env[key]=before[key]
      else delete process.env[key]
    }
    rmSync(path,{recursive:true,force:true})
  })
  try{app=await openLab(path)}
  catch(e){if(e.code==='EPERM')return t.skip('Loopback binding is restricted.');throw e}
  const origin=new URL(app.url).origin
  const res=await fetch(app.url,{redirect:'manual'})
  const cookie=res.headers.get('set-cookie').split(';')[0]
  assert.equal(res.headers.get('location'),'/studio.html#tools')
  assert.equal((await fetch(app.url,{redirect:'manual'})).status,403)
  for(const resource of ['/studio.html','/api/studio/tools','/market.json','/places.json']){
    assert.equal((await fetch(origin+resource)).status,403)
    const result=await fetch(origin+resource,{headers:{cookie}})
    assert.ok(result.ok,resource)
    if(resource==='/studio.html')assert.match(await result.text(),/data-local-tools/)
    else await result.json()
  }
  const headers={cookie,'Content-Type':'application/json'}
  for(const method of ['inspect','repair']){
    const url=origin+'/api/studio/'+method
    assert.equal((await fetch(url,{headers,method:'POST',body:'{}'})).status,403)
    assert.equal((await fetch(url,{headers:{...headers,origin:'https://example.org'},method:'POST',body:'{}'})).status,403)
  }
})
