// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Lab} from '../lab.mjs'
import {Autonomy} from '../autonomy.mjs'
import {verify} from '../scripts/verify.mjs'
import {agentText} from '../public/lang/agents.mjs'

// Test the scheduling contract without requiring 2.5 GB of local weights.
// Only the inference boundary is injected. All fits and scores use real data.
function fixture(t,infer){
  const dir=mkdtempSync(join(tmpdir(),'spyrm-observe-'))
  const lab=new Lab(dir,false)
  const agents=new Autonomy(lab,{enabled:true,ready:true,infer})
  t.after(()=>{agents.close();rmSync(dir,{recursive:true,force:true})})
  return {lab,agents,dir}
}
test('each agent chooses a tool, validation precedes testing, and reload preserves decisions',async t=>{
  const calls=[]
  const {lab,agents,dir}=fixture(t,async req=>{
    calls.push(req)
    return req.options[0]
  })
  const data=['help','mail'].flatMap(label=>Array.from({length:7},(_,i)=>({label,text:'PrivateMarker '+label+' '+i})))
  lab.import('HiddenData',JSON.stringify(data))
  await agents.run()
  const s=agents.state
  assert.equal(s.phase,'scheduled')
  assert.equal(s.completed,6)
  assert.deepEqual(new Set(calls.map(r=>r.actor)),new Set(['Echo','Pip','Mist','Zip','Drift','Kip']))
  assert.equal(new Set(Object.values(s.log).filter(e=>e.task==='chose').map(e=>e.thread)).size,6)
  assert.doesNotMatch(JSON.stringify([s,calls]),/PrivateMarker|HiddenData/)
  assert.ok(s.log.find(e=>e.task==='test').seq>s.log.find(e=>e.task==='admit').seq)
  const h=s.history[0]
  const saved=lab.ready(h.id)
  assert.ok(saved.config.autonomous)
  assert.equal(saved.autonomy.cycle,1)
  assert.equal(verify(h.id,dir).correct,h.test.correct)
  assert.equal(h.rows.length,3)
  assert.equal(h.dataset,'tools')
  agents.control(false)
  const restored=new Autonomy(new Lab(dir,false),{ready:true,enabled:true})
  t.after(()=>restored.close())
  assert.equal(restored.state.enabled,false)
  assert.equal(restored.state.ledger.tools.id,h.id)
  assert.equal(restored.state.ledger.tools.memory.Zip.length,1)
  assert.equal(restored.state.agents.Echo.decisions,1)
})
test('a missing runtime, failed inference or bad tool cannot manufacture results',async t=>{
  const {agents,lab}=fixture(t,async()=> 'not_an_action')
  await agents.run()
  assert.equal(agents.state.phase,'error')
  assert.equal(agents.state.problem,'inference')
  assert.equal(agents.state.history.length,0)
  assert.equal(lab.runs.length,0)
  const unavailable=new Autonomy(lab,{ready:false})
  assert.equal(unavailable.state.enabled,false)
  assert.throws(()=>unavailable.control(true),/Qwen/)
})
test('manual work has priority and a pause cancels inference across a restart',async t=>{
  const entered=Promise.withResolvers()
  const {lab,agents,dir}=fixture(t,(_req,signal)=>new Promise((_,reject)=>{
    entered.resolve()
    signal.addEventListener('abort',()=>reject(Error('stopped')),{once:true})
  }))
  lab.talking=true
  await agents.run()
  assert.equal(agents.state.phase,'foreground')
  assert.equal(agents.state.cycle,0)
  lab.talking=false
  const run=agents.run()
  await entered.promise
  agents.control(false)
  await run
  assert.equal(agents.state.phase,'paused')
  assert.equal(agents.pool.size,0)
  assert.equal(lab.runs.length,0)
  const f=join(dir,'agents.json')
  const s=JSON.parse(readFileSync(f,'utf8'))
  assert.equal(s.enabled,false)
  writeFileSync(f,JSON.stringify({...s,enabled:true,phase:'running'}))
  const restored=new Autonomy(lab,{ready:true})
  assert.equal(restored.state.log[0].task,'interrupted')
  assert.equal(restored.state.agents.Echo.task,'waiting')
  restored.close()
})
test('the agent interface supplies nine translations for every label',()=>{
  for(const [key,row] of Object.entries(agentText)){
    const words=row.split('|')
    assert.equal(words.length,9,key)
    assert.ok(words.every(s=>s.trim()),key)
  }
})

test('a returning specialist can refine its own saved reference while the prior file stays unchanged',async t=>{
  const {agents,lab,dir}=fixture(t,async req=>req.options.includes('refine')?'refine':req.options[0])
  await agents.run()
  const old=agents.state.history[0]
  const saved=JSON.stringify(lab.model(lab.ready(old.id)))
  for(let i=0;i<3;i++)await agents.run()
  const next=agents.state.history[0]
  assert.equal(next.dataset,old.dataset)
  assert.equal(Object.values(next.actions).filter(v=>v==='refine').length,1)
  assert.equal(JSON.stringify(lab.model(lab.ready(old.id))),saved)
  assert.equal(verify(next.id,dir).correct,next.test.correct)
})

test('agents preserve unreadable history until the operator restores it',t=>{
  const {lab,agents}=fixture(t)
  agents.close()
  const file=agents.file
  for(const raw of ['{"ledger":',JSON.stringify({...agents.state,ledger:[]})]){
    writeFileSync(file,raw)
    const recovered=new Autonomy(lab,{enabled:true,ready:true})
    t.after(()=>recovered.close())
    recovered.open()
    assert.equal(recovered.state.problem,'memory')
    assert.equal(recovered.state.enabled,false)
    assert.throws(()=>recovered.control(true),/history/)
    assert.throws(()=>recovered.save(),/history/)
    assert.equal(readFileSync(file,'utf8'),raw)
  }
  writeFileSync(file,JSON.stringify({...agents.state,enabled:false}))
  const restored=new Autonomy(lab,{enabled:true,ready:true})
  t.after(()=>restored.close())
  assert.equal(restored.control(true).enabled,true)
  restored.close()
})

test('missing classifier history cannot reset an existing journal to cycle one',async t=>{
  const {lab,agents}=fixture(t,async request=>request.options[0])
  await agents.run()
  agents.close()
  const path=join(lab.dir,'observations','1.json')
  const saved=readFileSync(path,'utf8')
  rmSync(agents.file)
  const recovered=new Autonomy(lab,{enabled:true,ready:true})
  t.after(()=>recovered.close())
  assert.equal(recovered.state.enabled,false)
  assert.equal(recovered.state.problem,'memory')
  assert.throws(()=>recovered.control(true),/history/)
  assert.equal(readFileSync(path,'utf8'),saved)
})
