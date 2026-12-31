// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import http from 'node:http'
import {teach} from '../engine/teach.mjs'
import {predict} from '../engine/features.mjs'
import {readCard,cardCode,unpack,portable} from '../public/library/card.mjs'
import {meetingRooms} from '../broadcast/rooms.mjs'
import {wrap,unwrap,validInvite} from '../public/library/meeting.mjs'

const rows=['pay invoice','invoice amount','pay cash','pay bill','cash requested','new invoice','pay money',
  'ride ferry','ferry price','ride ticket','boat trip','buy ferry ticket','ferry schedule','ship ride']
const {model}=teach(rows.map((s,i)=>[s,i<7?'billing':'travel']))
test('a normalized portable router keeps source credit and matching predictions, without the training journal',async()=>{
  const source={name:'Ocean',license:'MIT',url:'https://example.org/dataset'}
  const file=new Blob([JSON.stringify({...model,source,memory:['irrelevant private strings'],raw:['private']})])
  const card=await readCard(file)
  assert.doesNotMatch(await card.data.text(),/private|memory/)
  const code=await cardCode(card.data)
  const second=await unpack(code)
  assert.equal(second.sha,card.sha)
  assert.notEqual(card.incoming,card.sha)
  assert.deepEqual(second.model.source,source)
  for(const s of rows)assert.deepEqual(predict(s,second.model),predict(s,model))
  await assert.rejects(unpack(code.slice(0,-5)+'abc'),/digest|Invalid/)
  await assert.rejects(unpack('v1.'+'a'.repeat(22000)))
})
test('routers have numeric and structural bounds, including labels, source and feature indices',async()=>{
  for(const change of [{format:'html'},{mode:'program'},{labels:['oos','travel']},{labels:['billing','billing']},
     {labels:['<script>','travel']},{weights:new Array(model.weights.length).fill(Infinity)},
     {vocab:{...model.vocab,other:0}},{scale:[]},{cut:-1},{novelty:'2'},
     {source:{name:'abc',license:'test',url:'javascript:alert(1)'}}])
    assert.throws(()=>portable({...model,...change}),/badCard/)
  await assert.rejects(readCard(new Blob(['<script>ignored</script>'])),/badCard/)
  const m=structuredClone(model)
  m.vocab[Object.keys(m.vocab)[1]]=0
  assert.throws(()=>portable(m),/badCard/)
})
test('encrypted envelopes are bound to their room and distinct turn number',async()=>{
  const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt'])
  const body=await wrap(key,'sample',0,{q:'a private request'})
  assert.deepEqual(await unwrap(key,'sample',0,body),{q:'a private request'})
  assert.notEqual(body,await wrap(key,'sample',0,{q:'a private request'}))
  await assert.rejects(unwrap(key,'sample',1,body))
  await assert.rejects(unwrap(key,'other',0,body))
  assert.equal(validInvite('x'.repeat(128)),false)
})
async function rooms(t,directory=false){
  let time=1000
  const server=http.createServer((req,res)=>queue.route(req,res))
  const pending=[]
  let wake
  server.on('request',(req,res)=>{
    // A response held open by a listener has consumed the full request.
    req.on('end',()=>setImmediate(()=>{
      if(!res.headersSent&&!res.destroyed){
        if(wake){const resolve=wake;wake=null;resolve()}
        else pending.push(res)
      }
    }))
  })
  const held=()=>pending.length?Promise.resolve(pending.shift()):new Promise(resolve=>{wake=resolve})
  const queue=meetingRooms(server,{directory,life:30000,now:()=>time,maxRooms:2,wait:3000})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{queue.close();server.close();server.closeAllConnections()})
  const origin='http://127.0.0.1:'+server.address().port
  const rpc=async(data,status=200,headers={})=>{
    const r=await fetch(origin+'/rooms',{method:'POST',headers:{origin,'Content-Type':'application/json',...headers},body:JSON.stringify(data)})
    const result=await r.json()
    assert.equal(r.status,status,data.op)
    assert.equal(r.headers.get('Cache-Control'),'no-store')
    return result
  }
  return {rpc,held,expire(){time+=40000}}
}
test('invitation is single-use, role-constrained and revocable during a long poll',async t=>{
  const {rpc,held}=await rooms(t)
  const {id,token,ticket}=await rpc({op:'create'})
  const join={id,token:ticket,op:'join'}
  const guest=await rpc(join)
  assert.notEqual(guest.token,token)
  assert.notEqual(guest.token,ticket)
  await rpc(join,404)
  const pull={id,token,op:'pull',seq:0}
  const bad={...pull,token:ticket}
  await rpc(bad,404)
  const hello={...pull,op:'send',body:'b'.repeat(150)}
  await rpc(hello,409)
  const watching=rpc(pull)
  await held()
  await rpc({...hello,token:guest.token})
  assert.deepEqual(await watching,{seq:0,body:hello.body})
  await rpc({...hello,token:guest.token},409)
  await rpc({...hello,seq:1,body:'too small'},400)
  await rpc({...hello,seq:1})
  await rpc({...pull,seq:1,token:guest.token})
  const watch=rpc({...pull,seq:2},410)
  await held()
  const notified=rpc({id,token,op:'watch'},410)
  await held()
  await rpc({id,token,op:'watch'},409)
  const closed=rpc({id,token:guest.token,op:'watch'},410)
  await held()
  await rpc({id,token:guest.token,op:'stop'})
  await Promise.all([watch,notified,closed])
  await rpc(pull,404)
})
test('directory is opt-in, contains no free text and never lists invitation rooms',async t=>{
  const {rpc}=await rooms(t)
  await rpc({op:'browse'},404)
  await rpc({op:'create',listing:{}},404)
  const other=await rooms(t,true)
  await other.rpc({op:'create'})
  assert.deepEqual(await other.rpc({op:'browse'}),{listings:[]})
})
test('room listing drops immediately on admission and does not expose keys or user content',async t=>{
  const {rpc,held}=await rooms(t,true)
  const publicPoint=async()=>{
    const keys=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},false,['deriveBits'])
    return Buffer.from(await crypto.subtle.exportKey('raw',keys.publicKey)).toString('base64url')
  }
  const listing={kind:'smol135',language:'en',publicKey:await publicPoint(),label:'user-file.pdf'}
  for(const invalid of [{kind:'my file'},{publicKey:'none'},{language:'English!'}])
    await rpc({op:'create',listing:{...listing,...invalid}},400)
  const {id,token,ticket}=await rpc({op:'create',listing})
  assert.equal(ticket,'')
  await rpc({op:'join',id,token:ticket},404)
  assert.deepEqual(await rpc({op:'browse'}),{listings:[{id,kind:'smol135',language:'en',ttl:30000}]})
  const peer=rpc({op:'peer',id,token})
  await held()
  const request={op:'request',id,publicKey:await publicPoint()}
  const guest=await rpc(request)
  assert.equal(guest.publicKey,listing.publicKey)
  assert.equal((await peer).publicKey,request.publicKey)
  await rpc(request,404)
  assert.deepEqual(await rpc({op:'browse'}),{listings:[]})
  await rpc({op:'stop',id,token})
  await rpc({op:'peer',id,token},404)
})
test('rooms enforce origin, expiry, size and simultaneous capacity',async t=>{
  const {rpc,expire}=await rooms(t)
  for(const bad of [{origin:'https://elsewhere.invalid'},{'Content-Type':'text/plain'},{'sec-fetch-site':'cross-site'}])
    await rpc({op:'create'},403,bad)
  await rpc({op:'create',data:'x'.repeat(35000)},413)
  const room=await rpc({op:'create'})
  await rpc({op:'create'})
  await rpc({op:'create'},429)
  expire()
  await rpc({op:'join',id:room.id,token:room.ticket},404)
  await rpc({op:'create'})
})
