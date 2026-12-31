// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {destination,readTwoEvents} from '../scripts/edge-check.mjs'
import {Readable} from 'node:stream'
import {gzipSync} from 'node:zlib'

test('HTTPS verification always connects to loopback and uses only the release hostname for TLS',()=>{
  assert.deepEqual(destination('https://lab.example.org','443'),{
    host:'127.0.0.1',port:443,servername:'lab.example.org',ALPNProtocols:['h2'],rejectUnauthorized:true
  })
  for(const bad of ['https://lab.example.org:4000','http://example.org','https://user@example.org',
    'https://127.0.0.1','https://example.org/request',null,undefined,'']){
    assert.throws(()=>destination(bad,'443'))
  }
  for(const p of [null,undefined,0,-1,1.5,'443evil','1e3','70000'])assert.throws(()=>destination('https://example.org',p))
})

test('the live HTTPS check waits through a split UTF-8 frame and accepts a later heartbeat',async()=>{
  const a='retry: 5000\ndata: {"cycle":37,"task":"écrire"}\n\n'
  const b='event: pulse\ndata: 1\n\n'
  const bytes=Buffer.from(a+b),split=bytes.indexOf(195)+1
  for(const gzip of [false,true]){
    const chunks=gzip?[gzipSync(bytes)]:[bytes.subarray(0,split),bytes.subarray(split)]
    const {cycle,updates}=await readTwoEvents(Readable.from(chunks),gzip)
    assert.equal(cycle,37)
    assert.equal(updates,2)
  }
  for(const input of [a,b+b,'data: {"offline":true}\n\n'+b,'data: nope\n\n'+b]){
    await assert.rejects(readTwoEvents(Readable.from([Buffer.from(input)]),false))
  }
})

test('the opt-in stream carries a language pulse without counting it as a classifier heartbeat',async()=>{
  const first='data: {"cycle":9}\n\n',next='event: pulse\ndata: 1\n\n'
  const lesson='event: lesson\ndata: {"pulse":null,"updated":null}\n\n'
  const run=raw=>readTwoEvents(Readable.from([Buffer.from(raw)]),false,true)
  assert.equal((await run(first+lesson+next)).lesson,true)
  await assert.rejects(run(first+lesson+lesson))
  await assert.rejects(run(first+next))
  await assert.rejects(run(first+lesson.replace('"updated":null','"prompt":"text"')+next))
})
