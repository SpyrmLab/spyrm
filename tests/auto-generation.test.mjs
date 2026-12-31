// SPDX-License-Identifier: MIT
// These are scheduler unit tests. The injected runners never load weights.
// Exercise the production curriculum, split checks, locks and persistence.
import test from 'node:test'
import timers from 'node:timers/promises'
import assert from 'node:assert/strict'
import {existsSync,mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {GenerativeTeam,judge} from '../auto-generation.mjs'
import {Generation} from '../generative.mjs'
import {curriculum,locales,tasks,settings,changePorts} from '../engine/curriculum.mjs'

const option=(args,key)=>args[args.indexOf(key)+1]
const rows=path=>readFileSync(path,'utf8').trim().split('\n').map(s=>JSON.parse(s))
const actorNames=['Echo','Pip','Mist','Zip','Drift','Kip']
function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'spyrm-auto-gen-'))
  const lab={dir,talking:false}
  const router={current:null}
  const calls=[],jobs=[]
  const infer=async request=>{
    calls.push(request)
    return request.options[0]
  }
  const run=async args=>{
    if(args[0]==='train'){
      const out=option(args,'--out')
      mkdirSync(out)
      for(const name of ['generative.json','adapter_config.json','adapters.safetensors'])writeFileSync(join(out,name),'test')
      jobs.push({args,train:rows(option(args,'--train')),validation:rows(option(args,'--validation')),scores:[]})
      return {epoch:1,loss:1,validationLoss:.75,baseLoss:2,parameters:48,steps:6,seconds:1}
    }
    // Return a fixed wrong response for a baseline. For an injected
    // challenger use the fixture's answers to force a known positive score.
    const {task,series}=gen.runs[0].auto
    const prompts=rows(option(args,'--prompts'))
    const scores=jobs.at(-1).scores
    const testRows=curriculum(task,series).test
    const answers=[...testRows,...testRows.slice(0,2).map(r=>changePorts(r,true)),...testRows.slice(0,2)]
    const predictions=prompts.map((p,i)=>scores.length?answers[i].completion:'miss')
    scores.push({prompts,adapter:args.includes('--adapter')?option(args,'--adapter'):null})
    return {predictions}
  }
  const gen=new Generation(lab,{run,available:true})
  const team=new GenerativeTeam(gen,router,{infer,ready:true})
  t.after(()=>{team.close();gen.close();rmSync(dir,{recursive:true,force:true})})
  return {gen,team,router,lab,calls,jobs,infer,run}
}

test('practice uses separate prompts from the direct comparison and covers all nine languages',()=>{
  for(const task of tasks){
    const bench=Object.values(curriculum(task)).flat()
    const split=curriculum(task,37)
    const all=Object.values(split).flat()
    const prompts=new Set([...bench,...all].map(x=>x.prompt))
    assert.equal(prompts.size,bench.length+all.length)
    for(const key of ['train','validation','test']){
      assert.equal(split[key].length,settings[task][key])
      if(task==='multi'){
        assert.equal(locales.length,9)
        for(const lang of locales)
          assert.equal(split[key].filter(r=>r.prompt.startsWith('Language: '+lang+'\n')).length,split[key].length/9)
      }
    }
  }
})

test('six choices determine a real split and training configuration, test answers never enter jobs',async t=>{
  const {team,gen,calls,jobs,lab}=fixture(t)
  team.control(true)
  for(let i=0;i<3;i++){
    await team.run()
    const s=team.status()
    assert.equal(s.phase,'scheduled',s.error)
    const h=s.history[0],job=jobs[i],r=gen.runs[0]
    assert.equal(h.task,tasks[i])
    assert.equal(h.cycle,i+1)
    assert.deepEqual(calls.slice(i*6).map(c=>c.actor),actorNames)
    assert.deepEqual(Object.keys(h.choices),actorNames)
    assert.deepEqual(h.transfer,{before:0,after:2,total:2})
    assert.deepEqual(h.stress,{before:0,after:2,total:2})
    assert.equal(h.before,0)
    assert.equal(h.after,settings[h.task].test)
    assert.equal(h.total,h.after)
    assert.equal(h.accepted,true)
    assert.equal(s.champions[h.task],r.id)
    assert.equal(h.reference,null)
    for(const k of ['epochs','rank','lr','batch','seed'])assert.equal(Number(option(job.args,'--'+k)),r.auto[k]??r[k])
    const {train,validation,test}=curriculum(h.task,h.series)
    assert.deepEqual(job.train,train)
    assert.deepEqual(job.validation,validation)
    assert.deepEqual(job.scores[0].prompts,job.scores[1].prompts)
    assert.equal(job.scores[0].adapter,null)
    assert.equal(job.scores[1].adapter,gen.ready(r.id))
    assert.equal(job.scores[0].prompts.length,test.length+4)
    assert.deepEqual(job.scores[0].prompts.slice(0,test.length),test.map(({prompt})=>({prompt})))
    for(const pair of job.scores[0].prompts){
      assert.deepEqual(Object.keys(pair),['prompt'])
      assert.equal(gen.fresh(r.id,pair.prompt),true)
    }
    for(const {completion} of test)assert.ok(!JSON.stringify(calls).includes(JSON.stringify(completion)))
    assert.equal(gen.busy,false)
    assert.equal(lab.generating,false)
  }
  assert.ok(team.state.next>Date.now()+5*3600000)
  const incumbent=team.state.champions.long
  const fresh=gen.fresh.bind(gen)
  const reject=new Set([8,9].map(k=>curriculum('long',k*128).test[0].prompt))
  const excluded=new Set()
  gen.fresh=(id,prompt)=>{
    if(id===incumbent&&reject.has(prompt)){excluded.add(prompt);return false}
    return fresh(id,prompt)
  }
  await team.run()
  const next=team.state.history[0]
  assert.deepEqual(excluded,reject)
  assert.equal(next.reference,incumbent)
  assert.equal(jobs[3].scores[0].adapter,gen.ready(incumbent))
  assert.ok(jobs[3].scores[0].prompts.every(row=>gen.fresh(incumbent,row.prompt)))
  gen.fresh=fresh
  for(const source of [jobs[0],jobs[3]]){
    for(const row of [source.train[0],source.validation[0]]){
      const pair={...row,prompt:'  '+row.prompt.toUpperCase().replaceAll('\n','\r\n')}
      await assert.rejects(gen.evaluate({id:next.id,examples:[pair]},incumbent,()=>{}),/distinct test prompts/)
    }
  }
  assert.equal(jobs[3].scores.length,2)
})

test('admission protects earlier correct answers and honors both objective floors',()=>{
  const testRows=Array.from({length:4},()=>({completion:'ok'}))
  const score=mask=>({predictions:[...mask].map(s=>s==='1'?' ok':'miss'),exact:mask.split('1').length-1})
  const pass=(a,b,strict=false)=>judge(testRows,score(a),score(b),strict).accepted
  assert.ok(pass('1000','1100'))
  assert.ok(!pass('1000','1100',true))
  assert.ok(pass('1000','1110',true))
  assert.ok(!pass('1000','0111'))
  assert.ok(!pass('1100','1100'))
  assert.ok(!pass('0000','1000'))
})

test('alternate choices change the task, fit settings and the decoding probes',async t=>{
  const {team,jobs}=fixture(t)
  team.infer=async request=>request.options.at(-1)
  team.control(true)
  await team.run()
  const h=team.state.history[0],job=jobs[0]
  assert.deepEqual(h.choices,{Echo:'logic_strict',Pip:'compact',Mist:'rank_sixteen',
    Zip:'fast',Drift:'eight',Kip:'line_breaks'})
  assert.equal(option(job.args,'--rank'),'16')
  assert.equal(option(job.args,'--epochs'),'8')
  assert.equal(Number(option(job.args,'--lr')),.001)
  assert.ok(job.scores[0].prompts.slice(-2).every(r=>r.prompt.includes('\r\n')))
  const size=rows=>rows.reduce((n,r)=>n+Buffer.byteLength(r.prompt+r.completion),0)
  const candidates=[2,3].map(k=>size(curriculum('logic',k*128).train))
  assert.equal(size(job.train),Math.min(...candidates))
})

test('a loss regression or a stress regression vetoes an otherwise successful promotion',async t=>{
  const {gen,team,run}=fixture(t)
  team.control(true)
  for(const reason of ['loss','stress']){
    gen.run=async args=>{
      const result=await run(args)
      if(reason==='loss'&&args[0]==='train')result.validationLoss=result.baseLoss+1
      if(reason==='stress'&&args[0]==='predict'){
        const {task,series}=gen.runs[0].auto
        const probes=curriculum(task,series).test.slice(0,2)
        result.predictions.splice(-2,2,...probes.map(r=>args.includes('--adapter')?'miss':r.completion))
      }
      return result
    }
    await team.run()
    const h=team.state.history[0]
    assert.equal(h.after,h.total)
    if(reason==='stress')assert.deepEqual(h.stress,{before:2,after:0,total:2})
    assert.equal(h.accepted,false)
    assert.deepEqual(team.state.champions,{})
  }
})

test('canceling a comparison aborts MLX and releases the evaluation slot and prompt file',async t=>{
  const {team,gen,lab,run}=fixture(t)
  const entered=Promise.withResolvers()
  gen.run=async(args,ctrl)=>{
    if(args[0]==='train')return run(args)
    entered.resolve(option(args,'--prompts'))
    await new Promise(resolve=>ctrl.signal.addEventListener('abort',resolve,{once:true}))
    return run(args)
  }
  team.control(true)
  const pending=team.run()
  const path=await entered.promise
  assert.ok(existsSync(path))
  team.control(false)
  await pending
  assert.ok(!existsSync(path))
  assert.equal(gen.busy,false)
  assert.equal(lab.generating,false)
  assert.equal(team.current,null)
  assert.equal(team.state.phase,'paused')
  assert.deepEqual(team.state.champions,{})
})

test('a failed job preserves the incumbent and can be retried without a stale lock',async t=>{
  const {team,gen,lab,run}=fixture(t)
  team.control(true)
  for(const task of tasks)await team.run()
  const champions={...team.state.champions}
  for(const command of ['train','predict']){
    gen.run=async args=>{
      if(args[0]===command)throw Error('failed job')
      return run(args)
    }
    await team.run()
    assert.equal(team.state.phase,'error')
    assert.equal(gen.busy,false)
    assert.equal(lab.generating,false)
    assert.deepEqual(team.state.champions,champions)
    assert.equal(team.state.history.length,3)
    for(const file of ['train','validation','prompts'])
      assert.ok(!existsSync(join(gen.root,gen.runs[0].id,file+'.jsonl')))
  }
  gen.run=run
  await team.run()
  assert.equal(team.state.history[0].reference,champions.long)
  assert.equal(team.state.phase,'scheduled')
})

test('a paused or closed scheduler cancels only its own job and honors the saved switch after restart',async t=>{
  const {team,gen,lab,run,infer}=fixture(t)
  team.control(true)
  const entered=Promise.withResolvers()
  gen.run=async(args,ctrl)=>{
    entered.resolve()
    await new Promise(resolve=>ctrl.signal.addEventListener('abort',resolve,{once:true}))
    return run(args)
  }
  const cycle=team.run()
  await entered.promise
  assert.equal(gen.busy,true)
  team.control(false)
  await cycle
  assert.equal(team.state.phase,'paused')
  assert.equal(gen.runs[0].status,'stopped')
  assert.equal(team.state.history.length,0)
  assert.equal(gen.busy,false)
  const restart=new GenerativeTeam(new Generation(lab,{run,available:true}),null,{infer,ready:true})
  t.after(()=>restart.close())
  restart.open()
  assert.equal(restart.state.enabled,false)
  assert.equal(restart.timer,undefined)
  const decision=Promise.withResolvers()
  restart.infer=async(_,signal)=>{
    decision.resolve()
    return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('closed')),{once:true}))
  }
  restart.control(true)
  const pending=restart.run()
  await decision.promise
  restart.close()
  await pending
  assert.equal(lab.talking,false)
  assert.equal(lab.generating,false)
  const resumed=new GenerativeTeam(gen,null,{infer,ready:true})
  t.after(()=>resumed.close())
  assert.equal(resumed.state.enabled,true)
  assert.equal(resumed.state.phase,'scheduled')
  assert.equal(resumed.state.history.length,0)
})

test('manual work and router jobs take precedence, malformed model decisions never start training',async t=>{
  const {team,gen,router,lab,jobs}=fixture(t)
  assert.throws(()=>team.control('yes'))
  const disabled=new GenerativeTeam(gen,null,{ready:false,allow:false})
  assert.throws(()=>disabled.control(true))
  team.control(true)
  for(const resource of [router,lab]){
    const k=resource===router?'current':'busy'
    resource[k]={}
    await team.run()
    assert.equal(team.state.phase,'waiting')
    assert.equal(team.state.cycle,0)
    resource[k]=null
  }
  team.infer=async()=> 'arbitrary_action'
  await team.run()
  assert.equal(team.state.phase,'error')
  assert.equal(team.state.history.length,0)
  assert.ok(team.state.next>Date.now())
  assert.equal(jobs.length,0)
  assert.equal(gen.busy,false)
})

test('turning the scheduler off while waiting leaves a manual training job running',async t=>{
  const {team,gen,run}=fixture(t)
  const finish=Promise.withResolvers()
  gen.run=async args=>{await finish.promise;return run(args)}
  const {train,validation}=curriculum('logic',32)
  const manual=gen.start({train,validation,epochs:1})
  team.control(true)
  await team.run()
  assert.equal(team.state.phase,'waiting')
  team.control(false)
  assert.equal(gen.active.id,manual.id)
  assert.equal(gen.active.ctrl.signal.aborted,false)
  finish.resolve()
  await gen.finished
  assert.ok(existsSync(gen.ready(manual.id)))
  assert.equal(team.state.cycle,0)
})

test('retention protects manual runs and champions while aging out disposable trials',async t=>{
  const {team,gen}=fixture(t)
  const {train,validation}=curriculum('logic',31)
  const manual=gen.start({train,validation,epochs:1,auto:{owner:'team-v1'}})
  await gen.finished
  assert.equal(gen.runs[0].auto,undefined)
  const automatic=[]
  for(let i=0;i<14;i++){
    automatic.push(gen.start({train,validation,epochs:1},{task:'logic',owner:'team-v1',rank:8,batch:2,lr:.001,seed:i}).id)
    await gen.finished
  }
  team.state.champions.logic=automatic[0]
  // An interrupted sequence of trials must also stay inside the disk budget.
  gen.run=async()=>{throw Error('failed training')}
  team.control(true)
  await team.run()
  assert.equal(team.state.phase,'error')
  assert.equal(gen.runs[0].status,'failed')
  assert.ok(existsSync(gen.ready(manual.id)))
  assert.ok(existsSync(gen.ready(automatic[0])))
  assert.ok(!existsSync(join(gen.root,automatic[1])))
  assert.equal(gen.runs.filter(r=>r.auto).length,13)
})

test('missed port probes add practice from new training rows only and a probe regression vetoes selection',async t=>{
  const {team,gen,run,jobs}=fixture(t)
  team.control(true)
  gen.run=async args=>{
    const result=await run(args)
    if(args[0]==='predict'){
      const {task,series}=gen.runs[0].auto
      const cases=curriculum(task,series).test
      result.predictions.splice(cases.length,2,...cases.slice(0,2).map(row=>
        args.includes('--adapter')?'miss':changePorts(row,true).completion))
    }
    return result
  }
  for(let i=0;i<3;i++){
    await team.run()
    const latest=team.state.history[0]
    assert.equal(latest.after,latest.total)
    assert.deepEqual(latest.transfer,{before:2,after:0,total:2})
    assert.equal(latest.accepted,false)
  }
  gen.run=run
  for(let i=0;i<3;i++){
    await team.run()
    const h=team.state.history[0],job=jobs.at(-1)
    assert.equal(h.task,tasks[i])
    const {train}=curriculum(h.task,h.series)
    assert.equal(h.added,train.length/4)
    assert.equal(job.train.length,train.length+h.added)
    const extra=job.train.slice(train.length)
    const allowed=new Set(train.map(r=>changePorts(r,false).prompt))
    assert.ok(extra.every(row=>allowed.has(row.prompt)))
    if(h.task==='multi')for(const locale of locales)
      assert.equal(extra.filter(r=>r.prompt.startsWith('Language: '+locale+'\n')).length,2)
    assert.equal(h.accepted,true)
  }
})

test('Studio keeps the latest field and member trials beyond twelve runs across restarts',t=>{
  const root=mkdtempSync(join(tmpdir(),'spyrm-retain-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const runs=[]
  let sequence=0
  function add(task,track='field'){
    const id='00000000-0000-0000-0000-'+String(sequence++).padStart(12,'0')
    mkdirSync(join(root,id))
    const auto=track==='manual'?null:{owner:'team-v1',task,track}
    runs.unshift({id,status:'ready',auto})
    return {id,task,track}
  }
  const personal=add('writing','manual')
  const old=add('reading'),accepted=add('reading'),latest=add('reading')
  const agent=add('Pip','member')
  const history=Array.from({length:12},()=>add('math')).reverse()
  history.push(agent,latest,accepted,old)
  const gen={available:false,root,runs}
  const state={cycle:history.length,enabled:false,events:[],history,champions:{reading:accepted.id},visits:{}}
  writeFileSync(join(root,'team.json'),JSON.stringify(state))
  const team=new GenerativeTeam(gen,null,{allow:false})
  const has=r=>runs.some(x=>x.id===r.id)&&existsSync(join(root,r.id))
  for(const kept of [personal,agent,accepted,latest,...history.slice(0,12)])assert(has(kept))
  assert(!existsSync(join(root,old.id)))
  const next=add('reading')
  team.state.history.unshift(next)
  team.prune()
  for(const kept of [personal,agent,accepted,next])assert(has(kept))
  assert(!existsSync(join(root,latest.id)))
})

const timedOut=()=>Object.assign(Error('timeout'),{code:'SPYRM_DECISION_TIMEOUT'})

test('a decision timeout leaves no active swimmer and retries the same choice exactly once',async t=>{
  const {team,lab,jobs,gen}=fixture(t)
  const seen=[],waits=[]
  t.mock.method(timers,'setTimeout',async(ms,_,{signal})=>{
    waits.push({ms,active:team.state.actor,phase:team.state.phase,lock:lab.generating,talking:lab.talking,
      pending:team.state.next>Date.now(),cancelled:signal.aborted})
    assert.throws(()=>gen.acquire('unrelated-request'),/busy/)
  })
  team.infer=async input=>{
    seen.push(structuredClone(input))
    if(seen.length===2)throw timedOut()
    return input.options[0]
  }
  team.control(true)
  await team.run()
  assert.equal(team.state.phase,'scheduled',team.state.error)
  assert.deepEqual(waits,[{ms:15000,active:null,phase:'waiting',lock:true,talking:true,pending:true,cancelled:false}])
  assert.deepEqual(seen[1],seen[2])
  assert.deepEqual(seen.map(x=>x.actor),['Echo','Pip','Pip','Mist','Zip','Drift','Kip'])
  assert.equal(jobs.length,1)
  assert.equal(team.state.history.length,1)
  assert.equal(team.state.cycle,1)
  assert.equal(team.state.events.filter(x=>x.phase==='waiting'&&x.actor==='Pip').length,1)
})

test('a second timeout ends the experiment without a fabricated decision or a changed selection',async t=>{
  const {team,jobs}=fixture(t)
  const delay=t.mock.method(timers,'setTimeout',async()=>{})
  let count=0
  team.infer=async input=>{
    if(++count===2)return input.options[0]
    throw timedOut()
  }
  team.control(true)
  await team.run()
  assert.equal(count,3)
  assert.equal(delay.mock.callCount(),1)
  assert.equal(team.state.phase,'error')
  assert.equal(team.state.actor,null)
  assert(team.state.next-Date.now()>880000)
  assert.deepEqual(team.state.champions,{})
  assert.deepEqual(team.state.visits,{})
  assert.equal(jobs.length,0)
})

test('pausing during a decision cooldown cancels it and releases the lab',async t=>{
  const {team,lab,jobs}=fixture(t)
  let calls=0
  team.infer=async()=>{calls++;throw timedOut()}
  t.mock.method(timers,'setTimeout',async(ms,_,{signal})=>{
    team.control(false)
    signal.throwIfAborted()
  })
  team.control(true)
  await team.run()
  assert.equal(calls,1)
  assert.equal(team.state.phase,'paused')
  assert.equal(team.state.next,null)
  assert.equal(team.state.error,null)
  assert(!lab.generating&&!lab.talking)
  assert.equal(jobs.length,0)
})

test('invalid scheduler state cannot be replaced by the enable button or trigger retention',t=>{
  const {team,gen}=fixture(t)
  team.close()
  const ids=Array.from({length:14},(_,i)=>'00000000-0000-0000-0000-'+String(i).padStart(12,'0'))
  for(const id of ids){
    mkdirSync(join(gen.root,id))
    gen.runs.push({id,status:'ready',auto:{owner:'team-v1',task:'logic'}})
  }
  for(const contents of [undefined,'{"visits":',JSON.stringify({
    enabled:true,cycle:5,history:[],events:[],visits:{},champions:[ids.at(-1)]
  })]){
    if(contents)writeFileSync(team.file,contents)
    const next=new GenerativeTeam(gen,null,{ready:true})
    t.after(()=>next.close())
    next.open()
    assert.equal(next.state.enabled,false)
    assert.equal(next.status().needsRecovery,true)
    assert.throws(()=>next.control(true),/history/)
    assert.throws(()=>next.save(),/history/)
    next.prune()
    assert.equal(next.timer,undefined)
    assert.equal(gen.runs.length,ids.length)
    assert(ids.every(id=>existsSync(join(gen.root,id))))
    if(contents)assert.equal(readFileSync(team.file,'utf8'),contents)
    else assert.equal(existsSync(team.file),false)
  }
  writeFileSync(team.file,JSON.stringify({...team.state,champions:{logic:ids.at(-1)}}))
  const restored=new GenerativeTeam(gen,null,{ready:true})
  t.after(()=>restored.close())
  assert.equal(restored.state.champions.logic,ids.at(-1))
  assert.ok(existsSync(join(gen.root,ids.at(-1))))
  assert.equal(restored.control(true).enabled,true)
  restored.close()
})

test('failed writes do not age out the last saved selection',t=>{
  const {team,gen}=fixture(t)
  for(let i=0;i<14;i++){
    const id='00000000-0000-0000-0000-'+String(i).padStart(12,'0')
    mkdirSync(join(gen.root,id))
    gen.runs.push({id,status:'ready',auto:{owner:'team-v1',task:'logic'}})
  }
  const old=gen.runs.at(-1).id
  team.state.champions.logic=old
  team.save()
  team.state.champions.logic=gen.runs[0].id
  mkdirSync(team.file+'.tmp')
  assert.throws(()=>team.save())
  team.prune()
  assert(existsSync(join(gen.root,old)))
  assert.equal(JSON.parse(readFileSync(team.file)).champions.logic,old)
  rmSync(team.file+'.tmp',{recursive:true})
  team.save()
  team.prune()
  assert.equal(existsSync(join(gen.root,old)),false)
})
