// SPDX-License-Identifier: MIT
// Real, ephemeral message signatures. A local RPC fixture supplies balances only.
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {once} from 'node:events'
import {setTimeout as wait} from 'node:timers/promises'
import {generatePrivateKey,privateKeyToAccount} from 'viem/accounts'
import {parseSiweMessage} from 'viem/siwe'
import {createPublicClient,custom,numberToHex,fromHex} from 'viem'
import {service} from './service.mjs'
import {wallet,configure} from './wallet.mjs'
import {openQueue} from './queue.mjs'
import {message} from '../public/pass-message.mjs'
import {requestPass} from '../public/pass-wallet.mjs'

const origin='https://spyrm.test'
const token='0x'+'ab'.repeat(20),policy={token,origin,chainId:8453,units:1000000n}
const hash='0x'+'22'.repeat(32)
function provider(){
  const inputs={chain:'0x2105',block:'0xabc',hash,balances:[1000000,1000000],queries:[]}
  const client=createPublicClient({cacheTime:0,transport:custom({async request({method,params}){
    if(method==='eth_chainId')return inputs.chain
    if(method==='eth_getBlockByNumber'){
      inputs.queries.push(params[0])
      return {number:inputs.block,hash:inputs.hash,timestamp:numberToHex(Math.floor(Date.now()/1000)),transactions:[]}
    }
    if(method==='eth_call'){
      const [{data,to},height]=params
      assert.equal(to.toLowerCase(),token)
      if(data==='0x313ce567')return numberToHex(6,{size:32})
      assert.equal(data.slice(0,10),'0x70a08231')
      assert.ok([inputs.block,'latest'].includes(height))
      inputs.queries.push(height)
      return numberToHex(inputs.balances[height==='latest'?1:0],{size:32})
    }
    throw Error('Unexpected RPC call '+method)
  }},{retryCount:0})})
  return {w:wallet(policy,client),inputs}
}

test('requires explicit network, token, threshold, HTTPS RPC and HTTPS origin',()=>{
  const env={SPYRM_PASS_RPC:'https://rpc.test',SPYRM_PASS_CHAIN:'8453',SPYRM_ORIGIN:origin,
    SPYRM_PASS_TOKEN:token,SPYRM_PASS_MIN_UNITS:'1000000'}
  assert.equal(configure(env).config.chainId,8453)
  for(const field of Object.keys(env))assert.throws(()=>configure({...env,[field]:''}))
  for(const bad of [{SPYRM_PASS_TOKEN:'0x'+'00'.repeat(20)},{SPYRM_PASS_CHAIN:'0'},{SPYRM_PASS_MIN_UNITS:'0'},
    {SPYRM_PASS_RPC:'http://rpc.test'},{SPYRM_ORIGIN:'https://host.test/account'}])assert.throws(()=>configure({...env,...bad}))
})

test('wallet holds on the pinned block and now. Reorgs and different chains reject',async()=>{
  const {w,inputs}=provider(),address=privateKeyToAccount(generatePrivateKey()).address
  const snap=await w.snapshot(null,Date.now())
  assert.equal(snap.snapshot,'2748')
  assert.equal(snap.minimum,'1')
  assert.ok(await w.eligible(address,snap))
  assert.deepEqual(inputs.queries,['finalized','0xabc','0xabc','latest'])
  for(const values of [[0,1000000],[1000000,0]]){
    inputs.balances=values
    assert.equal(await w.eligible(address,snap),false)
  }
  inputs.hash='0x'+'33'.repeat(32)
  await assert.rejects(w.eligible(address,snap))
  await assert.rejects(w.snapshot(snap,Date.now()))
  inputs.chain='0x1'
  await assert.rejects(w.snapshot(null,Date.now()))
})

test('browser signs a single bound request, local worker returns two models and durable proof',async t=>{
  const home=mkdtempSync(join(tmpdir(),'spyrm-pass-'))
  const {w}=provider(),queue=openQueue({home,wallet:w})
  const app=service(queue,origin),account=privateKeyToAccount(generatePrivateKey())
  const original=globalThis.fetch
  t.after(()=>{
    app.close();queue.close()
    delete globalThis.location;delete globalThis.ethereum;globalThis.fetch=original
    rmSync(home,{force:true,recursive:true})
  })
  app.listen(0,'127.0.0.1')
  await once(app,'listening')
  const url='http://127.0.0.1:'+app.address().port
  const send=(route,body,host=origin)=>original(url+'/lab-pass/'+route,{method:'POST',
    headers:{Origin:host,'Content-Type':'application/json'},body:JSON.stringify(body)})
  const get=async route=>(await original(url+'/lab-pass/'+route)).json()
  assert.equal((await get('status')).enabled,false)
  await queue.refresh()
  const status=await get('status')
  const data={address:account.address,preference:'Drift'}
  assert.equal((await send('challenge',data,'https://unrelated.test')).status,403)
  assert.equal((await send('challenge',{...data,extra:'no'})).status,400)
  assert.equal((await send('challenge',{...data,address:'x'.repeat(1200)})).status,413)
  const c=await (await send('challenge',data)).json()
  const swapped=message(origin,status,{...c,preference:'Mist'})
  const forged={nonce:c.nonce,signature:await account.signMessage({message:swapped})}
  assert.equal((await send('request',forged)).status,403)
  const calls=[]
  globalThis.location=new URL(origin+'/pass.html')
  let proof
  globalThis.fetch=(path,options)=>{
    if(path.endsWith('request'))proof=JSON.parse(options.body)
    return original(url+path,{...options,headers:{...options.headers,origin}})
  }
  globalThis.ethereum={async request({method,params}){
    calls.push(method)
    if(method==='eth_chainId')return '0x2105'
    if(method==='eth_requestAccounts')return [account.address]
    assert.equal(method,'personal_sign')
    const text=fromHex(params[0],'string')
    const signed=parseSiweMessage(text)
    assert.equal(signed.domain,'spyrm.test')
    assert.equal(signed.chainId,8453)
    assert.equal(signed.uri,origin+'/pass.html')
    assert.equal(signed.address,account.address)
    assert.ok(signed.statement.includes('Drift'))
    assert.equal(signed.expirationTime-signed.issuedAt,180000)
    return account.signMessage({message:text})
  }}
  const {id}=await requestPass(status,'Drift')
  assert.deepEqual(calls,['eth_chainId','eth_requestAccounts','eth_chainId','personal_sign','eth_chainId'])
  assert.equal((await send('request',proof)).status,403)
  await assert.rejects(requestPass(status,'Drift'),/quota/)
  let result
  for(let i=0;i<200;i++){
    result=await get('jobs/'+id)
    if(result.status==='done'||result.status==='failed')break
    await wait(50)
  }
  assert.equal(result.status,'done')
  assert.equal(result.report.actor,'Drift')
  assert.equal(result.report.test.total,60)
  assert.equal(result.report.field.total,24)
  assert.equal(new Set(result.events.map(e=>e.actor)).size,6)
  for(const raw of [JSON.stringify(result),readFileSync(join(home,'ledger.json'),'utf8')]){
    assert.ok(!raw.toLowerCase().includes(account.address.toLowerCase()))
    assert.ok(!raw.includes(proof.signature))
  }
  assert.equal((await get('status')).latest,id)
})
