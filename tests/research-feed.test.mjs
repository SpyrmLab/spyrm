// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {setTimeout as wait} from 'node:timers/promises'
import {projection,researchFrame,shareResearch} from '../broadcast/research.mjs'
import {createLab} from '../server.mjs'

const confidential='SENSITIVE_TEST_INPUT'
test('the generative feed projects numbers and fixed choices, never draft data, names, arbitrary errors or paths',()=>{
  const now=Date.now()
  const record={cycle:7,time:now,total:16,task:'math',before:4,after:6,id:confidential,
    choices:{Kip:'direct',Pip:confidential},reason:confidential,source:confidential,
    numeric:{total:16,before:5,after:8,raw:confidential},stress:{total:2,before:1,after:confidential},
    languages:{es:{before:.4,after:.39,bad:confidential},private:confidential}}
  const state={phase:'training',enabled:true,cycle:8,task:'dialogue',actor:'Drift',
    history:[record,{...record,task:confidential},{...record,after:confidential}],champions:{math:confidential},
    activities:{Kip:{action:confidential,cycle:8,time:now,phase:'evaluating',decode:{side:'after',row:2,total:18,tokens:45,prompt:confidential}},Pip:{cycle:8,action:'compact',time:now,phase:'preparing'}},
    events:[{action:confidential}],error:confidential}
  const runs=[{id:confidential,trainCount:70,validationCount:12},
    {auto:{owner:'team-v1',task:'dialogue',cycle:8,rank:8},step:15,totalSteps:64,trainCount:64,error:confidential}]
  const frame=projection(state,runs)
  assert.equal(frame.progress.step,15)
  assert.equal(frame.progress.trainCount,64)
  assert.equal(frame.history.length,1)
  assert.equal(frame.history[0].selected,true)
  assert.equal(frame.history[0].choices.Kip,'direct')
  assert.equal(frame.history[0].choices.Pip,null)
  assert.equal(frame.activities.Pip.decision,'compact')
  assert.deepEqual(frame.activities.Kip.decode,{side:'after',row:2,total:18,tokens:45})
  const bad=structuredClone(state)
  bad.activities.Kip.decode.side=confidential
  assert.equal(projection(bad,runs).activities.Kip.decode,null)
  bad.activities.Kip.decode={side:'before',row:19,total:18,tokens:0}
  assert.equal(projection(bad,runs).activities.Kip.decode,null)
  assert.ok(!JSON.stringify(frame).includes(confidential))
  const packet=JSON.stringify({updated:now,frame:{...frame,private:confidential}})
  const clean=researchFrame(packet,now)
  assert.equal(clean.stale,false)
  assert.deepEqual(clean.frame,frame)
  const stale=researchFrame(packet,now+45001)
  assert.equal(stale.stale,true)
  assert.equal(stale.frame.actor,null)
  assert.equal(stale.frame.progress,null)
  assert.deepEqual(stale.frame.history,frame.history)
  for(const bad of [null,'{',JSON.stringify({updated:now+66000,frame}),' '.repeat(100001)])
    assert.deepEqual(researchFrame(bad,now),{stale:true,updated:null,frame:null})
})
test('the second publisher reads only a loopback snapshot and stops cleanly',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'spyrm-outgoing-'))
  const {server,shutdown,automatic}=createLab(join(dir,'private'),false)
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve))
  t.after(()=>{shutdown();rmSync(dir,{recursive:true,force:true})})
  automatic.state.error=confidential
  const feed=join(dir,'feed'),ctrl=new AbortController()
  const publish=shareResearch(feed,server.address().port,ctrl.signal)
  let data
  try{
    for(let i=0;i<100&&!data;i++){
      await wait(15)
      try{data=readFileSync(join(feed,'research.json'),'utf8')}catch{}
    }
    assert.ok(data)
    assert.ok(!data.includes(confidential))
    const {frame,stale}=researchFrame(data)
    assert.equal(stale,false)
    assert.equal(frame.phase,'paused')
    assert.equal(frame.progress,null)
  }finally{ctrl.abort();await publish}
  await assert.rejects(shareResearch(feed,0,ctrl.signal),/loopback/)
})
test('the short visitor feed follows the member evaluating its own adapter',async()=>{
  const {researchPulse}=await import('../broadcast/research.mjs')
  const time=Date.now(),decode={side:'after',row:17,total:24,tokens:88}
  const frame={enabled:true,actor:'Pip',phase:'evaluating',task:'Pip',cycle:10,history:[],
    activities:{Pip:{time,cycle:10,phase:'evaluating',decode:{...decode,text:'private'}},
      Kip:{time,cycle:10,phase:'evaluating',decode:{...decode,row:4}}}}
  const packet=researchFrame(Buffer.from(JSON.stringify({updated:time,frame})),time)
  assert.deepEqual(researchPulse(packet).pulse.decode,decode)
  assert.equal(researchPulse({...packet,stale:true}).pulse,null)
})

test('completed timing comes from consecutive phase transitions and only publishes bounded role durations',async()=>{
  const {lessonTimes}=await import('../engine/lesson-time.mjs')
  const cycle=43,clock=Date.now()-8000
  const events=[['Echo','planning',0],['Echo','planning',990],['Pip','preparing',1000],
    ['Mist','planning',2000],['Zip','planning',3000],['Drift','planning',4000],['Drift','training',5000],
    ['Kip','evaluating',6000],['Kip','evaluating',6900],['Kip','reviewing',7000]]
    .map(([actor,phase,offset])=>({cycle,actor,phase,time:clock+offset,action:confidential})).reverse()
  const row={cycle,task:'math',time:clock+7000,total:4,before:1,after:2}
  const state={phase:'scheduled',cycle,enabled:true,started:clock,events,history:[row]}
  row.times=lessonTimes(state,row.task,row.time)
  assert.deepEqual(row.times,[1000,1000,1000,1000,1000,1000,1000])
  const emitted=projection(state)
  assert.deepEqual(emitted.history[0].times,row.times)
  assert(!JSON.stringify(emitted).includes(confidential))
  assert.deepEqual(projection(emitted,[],false),emitted)
  for(const bad of [[],[...row.times,1],[null,...row.times.slice(1)],
    ...[NaN,1.2,confidential,-5,86400001].map(x=>[x,...row.times.slice(1)])]){
    const dirty=structuredClone(emitted)
    dirty.history[0].times=bad
    assert.equal(projection(dirty,[],false).history[0].times,undefined)
  }
  assert.equal(lessonTimes({...state,events:events.slice(3)},row.task,row.time),undefined)
  assert.equal(lessonTimes({...state,events:events.filter(e=>e.actor!=='Pip')},row.task,row.time),undefined)
  assert.equal(lessonTimes({...state,events:events.slice().reverse()},row.task,row.time),undefined)
  assert.equal(lessonTimes(state,'Echo',row.time),undefined)
})

test('a personal run records only its own phases, includes decision waits and never crosses a cycle',async()=>{
  const {lessonTimes}=await import('../engine/lesson-time.mjs')
  const start=Date.now()-20000
  const events=['planning','waiting','planning','training','evaluating'].map((phase,i)=>({
    actor:'Kip',phase,time:start+i*1000,cycle:12
  })).reverse()
  events.push({actor:'Echo',phase:'planning',time:start-200,cycle:11})
  const state={started:start,events,cycle:12}
  assert.deepEqual(lessonTimes(state,'Kip',start+8000),[3000,1000,4000])
  assert.equal(lessonTimes(state,'Mist',start+8000),undefined)
  assert.equal(lessonTimes(state,'Kip',start+3700),undefined)
  assert.equal(lessonTimes({...state,started:start+900},'Kip',start+8000),undefined)
  assert.equal(lessonTimes({...state,cycle:13},'Kip',start+8000),undefined)
})

test('an older experiment shows exact timings after restart only with all logged boundaries',async()=>{
  const {GenerativeTeam}=await import('../auto-generation.mjs')
  const {writeFileSync}=await import('node:fs')
  const root=mkdtempSync(join(tmpdir(),'lesson-times-'))
  try{
    const cycle=8,start=Date.now()-18000
    const entry={time:start+16000,cycle,task:'Mist',track:'member',accepted:false}
    const events=[['planning',0,''],['planning',100,'blend'],['training',3100,'start'],
      ['evaluating',9000,''],['reviewing',15987,'keep'],['reviewing',16001,'retained']]
      .map(([phase,age,action])=>({phase,actor:'Mist',time:start+age,cycle,action})).reverse()
    const reload=(notes,trial=entry)=>{
      const file=join(root,'team.json')
      const raw=JSON.stringify({cycle:9,champions:{},visits:{Mist:1},enabled:false,
        events:[{phase:'planning',cycle:9,time:start+17000,actor:'Echo',action:''},...notes],history:[trial]})
      writeFileSync(file,raw)
      const fresh=new GenerativeTeam({root,runs:[]},{},{allow:false})
      assert.equal(readFileSync(file,'utf-8'),raw,'reading history must not rewrite the lab')
      return fresh.status().history[0].times
    }
    assert.deepEqual(reload(events),[3100,5900,7000])
    assert.deepEqual(reload([],{...entry,times:[2,3,4]}),[2,3,4])
    assert.equal(reload(events.slice(0,-1)),undefined)
    assert.equal(reload(events.slice(1)),undefined)
    assert.equal(reload(events.filter(e=>e.phase!=='training')),undefined)
    assert.equal(reload(events,{...entry,accepted:true}),undefined)
    assert.equal(reload(events,{...entry,time:start+16666}),undefined)
    assert.equal(reload([...events.slice(0,-1),...Array(54).fill(events.at(-1))]),undefined)
  }finally{rmSync(root,{force:true,recursive:true})}
})
