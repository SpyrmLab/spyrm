// SPDX-License-Identifier: MIT
// Offline policy tests. No RPC, private keys, live jobs or training directories.
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,writeFileSync,rmSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
import {setImmediate as tick} from 'node:timers/promises'
import {openQueue,Denied} from '../pass/queue.mjs'
import {message} from '../public/pass-message.mjs'

const day=86400000, monday=Date.parse('2026-12-28T00:00:00Z')
const address=n=>'0x'+n.toString(16).padStart(40,'a')
const signature='0x'+'bc'.repeat(65)
const config={origin:'https://spyrm.test',chainId:1,token:'0x'+'f'.repeat(40),units:'100'}
const snapshot={chainId:1,token:config.token,snapshot:'1234',hash:'block-hash',minimum:'100'}
const denied=code=>e=>e instanceof Denied&&e.message===code
const challenge=(q,n=1,preference='Auto')=>q.challenge({address:address(n),preference})
const claim=(q,c)=>q.request({nonce:c.nonce,signature})
const reserve=(q,n,preference)=>claim(q,challenge(q,n,preference))
const completed=async input=>({report:{...input,pass:false}})

function fixture(t){
  const home=mkdtempSync(join(tmpdir(),'spyrm-queue-'))
  const wallet={
    config:{...config},normalize:a=>/^0x[a-f0-9]{40}$/i.test(a)?a:null,
    snapshot:async()=>({...snapshot}),verify:async()=>true,eligible:async()=>true
  }
  const clock={now:monday}
  const ledger=join(home,'ledger.json')
  const state=()=>JSON.parse(readFileSync(ledger,'utf8'))
  const open=(run=completed)=>openQueue({home,wallet,clock:()=>clock.now,run})
  let q=open()
  t.after(()=>{q.close();rmSync(home,{force:true,recursive:true})})
  return {home,wallet,clock,ledger,state,q,open,reopen(run){q.close();q=open(run);return q}}
}

test('Lab Pass binds the signed choice, filters public reads and retains the quota on a measured loss',async t=>{
  const f=fixture(t)
  const received=Promise.withResolvers(),finish=Promise.withResolvers()
  const q=f.reopen(async(input,emit)=>{
    emit({actor:'Pip',stage:'split',step:0,total:1})
    received.resolve(input)
    await finish.promise
    return completed(input)
  })
  assert.equal(q.status().enabled,false)
  assert.throws(()=>challenge(q),denied('offline'))
  await q.refresh()
  assert.equal(q.status().week,'2026-12-28')
  assert.throws(()=>challenge(q,1,'Echo'),denied('rejected'))
  assert.throws(()=>q.challenge({address:'invalid',preference:'Auto'}),denied('rejected'))
  const c=challenge(q,1,'Drift')
  const payload=message(config.origin,{...snapshot,week:q.status().week},c)
  f.wallet.verify=async args=>{assert.deepEqual(args,{address:address(1),message:payload,signature});return true}
  c.preference='Mist'
  const {id}=await claim(q,c)
  assert.match(id,/^[a-f0-9]{32}$/)
  assert.equal(q.read(id).status,'queued')
  assert.equal(q.status().active,id)
  const input=await received.promise
  assert.deepEqual(Object.keys(input).sort(),['preference','seed'])
  assert.equal(input.preference,'Drift')
  assert.ok(Number.isInteger(input.seed)&&input.seed>0&&input.seed<=0xffffffff)
  const running=q.read(id)
  assert.equal(running.status,'running')
  assert.equal(running.progress.actor,'Pip')
  finish.resolve()
  await tick()
  assert.equal(q.status().latest,id)
  const done=q.read(id)
  assert.equal(done.status,'done')
  assert.equal(done.report.pass,false)
  assert.equal(done.report.preference,'Drift')
  assert.equal(q.read('../ledger'),null)
  const publicData=JSON.stringify([running,done,q.status()])
  for(const secret of [address(1),signature,c.nonce,f.state().key,f.state().jobs[0].tag]){
    assert.ok(!publicData.includes(secret))
  }
  for(const secret of [address(1),signature,c.nonce])assert.ok(!readFileSync(f.ledger,'utf8').includes(secret))
  f.wallet.verify=async()=>true
  const alias=q.challenge({address:address(1).toUpperCase(),preference:'Zip'})
  await assert.rejects(claim(q,alias),denied('quota'))
})

test('nonces expire, are consumed on every outcome and stay bounded',async t=>{
  const {q,wallet,clock,state}=fixture(t)
  await q.refresh()
  const bad=challenge(q)
  await assert.rejects(q.request({nonce:bad.nonce,signature:'0x12'}),denied('rejected'))
  await assert.rejects(claim(q,bad),denied('rejected'))
  const expired=challenge(q)
  clock.now+=180000
  await assert.rejects(claim(q,expired),denied('rejected'))
  const future=challenge(q)
  clock.now--
  await assert.rejects(claim(q,future),denied('rejected'))
  clock.now++
  wallet.verify=async()=>{throw Error('unavailable')}
  await assert.rejects(reserve(q,1),denied('rejected'))
  wallet.verify=async()=>true
  wallet.eligible=async()=>false
  const stale=challenge(q)
  await assert.rejects(claim(q,stale),denied('ineligible'))
  await assert.rejects(claim(q,stale),denied('rejected'))
  wallet.eligible=async()=>{throw Error('RPC offline')}
  await assert.rejects(reserve(q,1),/RPC offline/)
  assert.equal(state().jobs.length,0)
  const pending=new Set(Array.from({length:128},()=>challenge(q).nonce))
  assert.equal(pending.size,128)
  assert.throws(()=>challenge(q),denied('capacity'))
  clock.now+=180000
  assert.throws(()=>challenge(q),denied('offline'))
  await q.refresh()
  wallet.eligible=async()=>true
  await reserve(q,1)
})

test('simultaneous eligibility replies can only reserve one slot per wallet',async t=>{
  const {q,wallet,state}=fixture(t)
  await q.refresh()
  const gate=Promise.withResolvers()
  wallet.eligible=()=>gate.promise
  const a=challenge(q),b=challenge(q)
  const pending=Promise.allSettled([claim(q,a),claim(q,b)])
  await assert.rejects(claim(q,a),denied('rejected'))
  const extra=challenge(q,2)
  await assert.rejects(claim(q,extra),denied('capacity'))
  gate.resolve(true)
  const replies=await pending
  assert.equal(replies.filter(r=>r.status==='fulfilled').length,1)
  assert.ok(denied('quota')(replies.find(r=>r.status==='rejected').reason))
  assert.equal(state().jobs.length,1)
  await assert.rejects(claim(q,extra),denied('rejected'))
  await reserve(q,2)
})

test('the fourth queue reservation is atomic and a worker fault frees only that wallet',async t=>{
  const f=fixture(t)
  const gate=Promise.withResolvers(),inputs=[]
  const q=f.reopen(async input=>{
    inputs.push(input)
    await gate.promise
    if(inputs.length===1)throw Error('private runner error')
    return completed(input)
  })
  await q.refresh()
  const first=await reserve(q,1)
  await reserve(q,2)
  await reserve(q,3)
  const raced=await Promise.allSettled([reserve(q,4),reserve(q,5)])
  assert.equal(raced.filter(r=>r.status==='fulfilled').length,1)
  assert.ok(denied('capacity')(raced.find(r=>r.status==='rejected').reason))
  assert.equal(q.status().open,false)
  assert.throws(()=>challenge(q,6),denied('capacity'))
  await tick()
  assert.equal(inputs.length,1)
  assert.deepEqual(f.state().jobs.map(j=>j.status),['running','queued','queued','queued'])
  gate.resolve()
  await tick()
  assert.deepEqual(q.read(first.id),{id:first.id,status:'failed',created:monday,progress:null})
  assert.equal(q.status().open,true)
  await assert.rejects(reserve(q,2),denied('quota'))
  const retry=await reserve(q,1)
  for(let i=0;i<6;i++)await tick()
  assert.equal(inputs.length,5)
  assert.equal(q.read(retry.id).status,'done')
  assert.equal(q.status().active,null)
})

test('an RPC completing after expiry or a UTC week rollover cannot spend a slot',async t=>{
  const {q,wallet,clock,state}=fixture(t)
  await q.refresh()
  wallet.eligible=async()=>{clock.now+=180000;return true}
  await assert.rejects(reserve(q,1),denied('rejected'))
  clock.now=monday+7*day-1
  await q.refresh()
  const old=challenge(q),gate=Promise.withResolvers()
  wallet.eligible=()=>gate.promise
  const inFlight=reserve(q,1)
  await tick()
  clock.now++
  assert.equal(q.status().enabled,false)
  wallet.snapshot=async previous=>{assert.equal(previous,null);return {...snapshot,snapshot:'5678',hash:'new-hash'}}
  await q.refresh()
  assert.equal(q.status().week,'2027-01-04')
  assert.equal(q.status().snapshot,'5678')
  gate.resolve(true)
  await assert.rejects(inFlight,denied('rejected'))
  await assert.rejects(claim(q,old),denied('rejected'))
  assert.equal(state().jobs.length,0)
  await reserve(q,1)
  clock.now--
  await assert.rejects(q.refresh(),/Clock moved backwards/)
  assert.equal(q.status().enabled,false)
})

test('a pinned snapshot must be refreshed and remain stable for the week',async t=>{
  const {q,clock,wallet}=fixture(t)
  await q.refresh()
  clock.now+=300000
  assert.equal(q.status().enabled,false)
  wallet.snapshot=async previous=>{
    assert.equal(previous.week,'2026-12-28')
    assert.equal(previous.snapshot,snapshot.snapshot)
    return {...snapshot,hash:'changed'}
  }
  await assert.rejects(q.refresh(),/Unstable snapshot/)
  assert.throws(()=>challenge(q),denied('offline'))
  wallet.snapshot=async()=>({...snapshot})
  await q.refresh()
  assert.equal(q.status().enabled,true)
  wallet.snapshot=async()=>{throw Error('unavailable')}
  await assert.rejects(q.refresh(),/unavailable/)
  assert.equal(q.status().enabled,false)
})

test('hourly capacity rolls forward, weekly capacity resets on Monday and finished reports expire',async t=>{
  const {home,q,clock,state}=fixture(t)
  for(let batch=0;batch<4;batch++){
    await q.refresh()
    assert.equal(q.status().open,true)
    for(let i=0;i<16;i++){
      const {id}=await reserve(q,16*batch+i)
      await tick()
      assert.equal(q.read(id).status,'done')
    }
    assert.equal(q.status().open,false)
    clock.now+=3600000-1
    await q.refresh()
    assert.throws(()=>challenge(q,98),denied('capacity'))
    clock.now++
  }
  const {jobs}=state()
  assert.equal(jobs.length,64)
  assert.equal(q.status().open,false)
  clock.now=monday+7*day
  await q.refresh()
  assert.equal(q.status().open,true)
  const later=await reserve(q,0)
  await tick()
  assert.notEqual(state().jobs.at(-1).tag,jobs[0].tag)
  clock.now=monday+29*day
  await q.refresh()
  assert.equal(q.read(jobs[0].id),null)
  assert.ok(!existsSync(join(home,jobs[0].id+'.json')))
  assert.equal(q.read(later.id).status,'done')
  assert.equal(state().jobs.length,1)
})

test('closing with a worker active waits for completion and invalidates outstanding challenges',async t=>{
  const f=fixture(t)
  const finish=Promise.withResolvers()
  const q=f.reopen(async input=>{await finish.promise;return completed(input)})
  await q.refresh()
  const c=challenge(q,2)
  const {id}=await reserve(q,1)
  await tick()
  q.close()
  assert.throws(()=>f.open(),/already in use/)
  finish.resolve()
  await tick()
  const next=f.reopen()
  assert.equal(next.status().enabled,false)
  assert.equal(next.read(id).status,'done')
  await next.refresh()
  await assert.rejects(claim(next,c),denied('rejected'))
  await assert.rejects(reserve(next,1),denied('quota'))
})

test('a stopped child process leaves a recoverable lock, a failed attempt and an intact queued request',async t=>{
  const f=fixture(t)
  f.q.close()
  // Exit the isolated child right after the running state was committed.
  // The parent has no active worker or open ledger during this window.
  const url=new URL('../pass/queue.mjs',import.meta.url).href
  const child=`
    import {openQueue} from ${JSON.stringify(url)}
    const wallet={
      config:${JSON.stringify(config)},normalize:a=>a,
      snapshot:async()=>(${JSON.stringify(snapshot)}),verify:async()=>true,eligible:async()=>true
    }
    const q=openQueue({home:${JSON.stringify(f.home)},clock:()=>${monday},wallet,run:()=>process.exit(0)})
    await q.refresh()
    for(const address of ${JSON.stringify([address(1),address(2)])}){
      const {nonce}=q.challenge({address,preference:'Mist'})
      await q.request({nonce,signature:${JSON.stringify(signature)}})
    }
    process.exitCode=1
  `
  execFileSync(process.execPath,['--input-type=module','-e',child],{timeout:10000})
  const [lost,pending]=f.state().jobs
  assert.equal(lost.status,'running')
  assert.equal(pending.status,'queued')
  const q=f.reopen()
  assert.equal(q.read(lost.id).status,'failed')
  await q.refresh()
  await assert.rejects(reserve(q,2),denied('quota'))
  await tick()
  const done=q.read(pending.id)
  assert.equal(done.status,'done')
  assert.equal(done.report.seed,pending.seed)
  assert.equal(done.report.preference,'Mist')
  await reserve(q,1)
})

test('a saved result survives a ledger interruption, while a changed policy cannot reopen the ledger',async t=>{
  const f=fixture(t)
  await f.q.refresh()
  const {id}=await reserve(f.q,1,'Zip')
  await tick()
  const saved=f.q.read(id)
  f.q.close()
  // Recreate the last persisted state before a completed result gets its final ledger update.
  const state=f.state()
  state.jobs[0].status='running'
  delete state.jobs[0].finished
  writeFileSync(f.ledger,JSON.stringify(state))
  f.wallet.config.units='101'
  assert.throws(()=>f.open(),/configuration/)
  f.wallet.config.units=config.units
  const q=f.reopen()
  assert.deepEqual(q.read(id),saved)
  assert.equal(q.status().latest,id)
  await q.refresh()
  await assert.rejects(reserve(q,1),denied('quota'))
})
