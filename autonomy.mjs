// SPDX-License-Identifier: MIT
import {Worker} from 'node:worker_threads'
import {EventEmitter} from 'node:events'
import {readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'
import {join} from 'node:path'
import {available,decide} from './decision.mjs'
import {Journal} from './journal.mjs'
import {Gallery} from './gallery.mjs'
import {choose,sources} from './field.mjs'
import {intake} from './intake.mjs'
import {names,modes} from './engine/council.mjs'

const trainers=Object.keys(modes)
const recoveryError='Cannot read classifier history. Restore the workspace before enabling agents.'
const record=v=>!!v&&typeof v==='object'&&!Array.isArray(v)
const empty=()=>({seq:0,cycle:0,enabled:false,phase:'paused',agents:{},history:[],ledger:{},log:[],samples:{}})
const now=()=>Date.now()
const compact=m=>({total:m.total,correct:m.correct,score:m.score,accuracy:m.accuracy,
  errors:m.unknownSent+m.wrong,review:m.review})

// Each worker owns its observations and tool selection. Only inference is
// serialized. Training, profiling and verification use separate CPU threads.
export class Autonomy extends EventEmitter {
  constructor(lab,{enabled=false,ready=available,infer=decide,scout=intake()}={}){
    super()
    this.lab=lab
    this.file=join(lab.dir,'agents.json')
    this.infer=infer
    this.setMaxListeners(50)
    this.pool=new Map()
    this.waiting=Promise.resolve()
    let s=empty()
    if(existsSync(this.file)){
      try{s=JSON.parse(readFileSync(this.file,'utf8'))
        if(!record(s.ledger)||!record(s.agents)||!Array.isArray(s.log)||!Array.isArray(s.history)||
          !s.log.every(record)||!s.history.every(record)||typeof s.enabled!=='boolean'||
          !Number.isSafeInteger(s.cycle)||s.cycle<0)throw Error()
      }catch{s=empty();s.problem='memory'}
    }else s.enabled=enabled&&ready
    this.state=s
    this.scout=scout
    const topics=lab.catalog().filter(d=>!d.custom||d.source)
    s.titles=Object.fromEntries(topics.map(d=>[d.id,d.name]))
    this.journal=new Journal(lab.dir,s,s.titles)
    // A journal or an automatic checkpoint can outlive its index. Do
    // not reuse cycle numbers from a missing or older index.
    if(this.journal.cycles[0]?.cycle>s.cycle||this.journal.archive.through>s.cycle||
      lab.runs.some(r=>r.autonomy?.cycle>s.cycle)){
      s.problem='memory'
      s.enabled=false
      s.phase='paused'
      s.next=null
    }
    this.gallery=new Gallery(lab.dir)
    this.gallery.seed(lab)
    s.networkDiscovery=!!scout
    s.available=ready
    if(!ready)s.enabled=false
    const interrupted=s.phase==='running'
    if(interrupted){
      this.log('Echo','interrupted')
      this.journal.capture(s,'interrupted')
      s.next=0
    }
    s.phase=s.enabled?'scheduled':'paused'
    for(const actor of names)this.rest(actor,s.enabled?'waiting':'paused')
  }
  observatory(){
    return {cycles:this.journal.cycles,reports:this.journal.reports,sources:sources(this.lab)}
  }
  rest(actor,task){
    const old=this.state.agents[actor]
    this.state.agents[actor]={actor,task,time:now(),decisions:old?.decisions||0,last:old?.last}
  }
  log(actor,task,info={}){
    const s=this.state
    s.log.unshift({actor,task,cycle:s.cycle,time:now(),seq:++s.seq,...info})
    s.log.length=Math.min(144,s.log.length)
  }
  tick(actor,task,info={}){
    const s=this.state
    const old=s.agents[actor]
    const {sample,curve,...detail}=info
    const worker=this.pool.get(actor)
    if(sample)s.samples[actor]={sample,time:now(),cycle:s.cycle}
    if(curve)s.curves[actor]=curve
    const next={actor,time:now(),thread:worker?.threadId,task,decisions:old.decisions,last:old.last,...detail}
    if(task==='chose'){
      next.decisions++
      next.last={action:detail.action,cycle:s.cycle,time:now(),ms:detail.ms}
    }
    s.agents[actor]=next
    this.log(actor,task,{...detail,thread:next.thread})
    this.emit('change')
  }
  save(){
    const s=this.state
    if(s.problem==='memory')throw Error(recoveryError)
    writeFileSync(this.file+'.tmp',JSON.stringify(s),{mode:0o600})
    renameSync(this.file+'.tmp',this.file)
    this.emit('change')
  }
  open(){
    const s=this.state
    if(s.enabled)this.schedule(Math.min(300000,Math.max(0,(s.next||0)-now())))
  }
  schedule(ms){
    clearTimeout(this.timer)
    this.state.next=now()+ms
    this.timer=setTimeout(()=>this.run(),ms)
    this.timer.unref()
  }
  control(on){
    if(this.state.problem==='memory')throw Error(recoveryError)
    if(typeof on!=='boolean')throw Error('Invalid agent setting.')
    const s=this.state
    if(on&&!s.available)throw Error('Local Qwen weights are missing.')
    if(on===s.enabled)return s
    if(!on&&s.phase==='running')this.journal.capture(s,'interrupted')
    this.close()
    s.enabled=on;s.phase=on?'scheduled':'paused'
    s.problem=null;s.next=null;s.failures=0
    for(const name of names)this.rest(name,on?'waiting':'paused')
    this.log('Echo',on?'resumed':'paused')
    this.save()
    if(on)this.schedule(0)
    return s
  }
  close(){
    clearTimeout(this.timer)
    this.current?.abort()
    this.current=null
    for(const w of this.pool.values())w.terminate()
    this.pool.clear()
  }
  async idle(signal){
    while(this.lab.busy||this.lab.talking||this.lab.verifying){
      await delay(800,null,{signal})
    }
    signal.throwIfAborted()
  }
  async run(){
    const s=this.state
    if(!s.enabled||this.current)return
    if(this.lab.generating||this.lab.busy||this.lab.talking||this.lab.verifying){
      s.phase='foreground'
      this.schedule(5000)
      this.emit('change')
      return
    }
    const ctrl=this.current=new AbortController()
    try{
      for(const name of names){
        if(!this.pool.has(name)){
          const w=new Worker(new URL('./agent.mjs',import.meta.url),{workerData:{actor:name}})
          // A worker can exit between experiments. Recreate it next cycle.
          w.on('error',()=>{})
          w.on('exit',()=>{if(this.pool.get(name)===w)this.pool.delete(name)})
          this.pool.set(name,w)
        }
        this.rest(name,'waiting')
      }
      Object.assign(s,{phase:'running',started:now(),next:null,problem:null,dataset:null,cycle:s.cycle+1,curves:{},samples:{},completed:0})
      this.tick('Echo','prioritize')
      this.save()
      await this.experiment(ctrl.signal)
      ctrl.signal.throwIfAborted()
      this.journal.capture(s)
      s.phase='scheduled';s.failures=0
      for(const name of names)this.rest(name,'resting')
      // Cool down more after multiple passes without gains, while the event
      // stream stays available. Nothing is marked active during a cooldown.
      const plateau=s.history.length>=6&&s.history.slice(0,6).every(h=>!h.improved)
      this.schedule(plateau?180000:45000)
      this.save()
    }catch(err){
      if(this.current!==ctrl)return
      const failed=Object.values(s.agents).find(a=>a.task==='thinking')?.actor||'Echo'
      this.close()
      s.phase='error'
      s.problem=['inference','runtime','weights','changed','worker','timeout','source'].includes(err.message)?err.message:'service'
      s.failures=(s.failures||0)+1
      for(const name of names)this.rest(name,'waiting')
      this.tick(s.problem==='source'?'Pip':failed,'error',{problem:s.problem})
      this.journal.capture(s,'error')
      this.schedule(Math.min(300000,15000*2**Math.min(5,s.failures-1)))
      try{this.save()}catch{this.emit('change')}
    }finally{if(this.current===ctrl)this.current=null}
  }
  ask(actor,payload,signal){
    const w=this.pool.get(actor)
    return new Promise((resolve,reject)=>{
      signal.throwIfAborted()
      if(!w)return reject(Error('worker'))
      const stop=()=>end(Error('stopped')),fail=()=>end(Error('worker'))
      const timer=setTimeout(()=>end(Error('timeout')),650000)
      const end=(err,result)=>{
        clearTimeout(timer)
        w.off('message',message);w.off('exit',fail);w.off('error',fail)
        signal.removeEventListener('abort',stop)
        if(err)reject(err)
        else resolve(result)
      }
      const message=msg=>{
        if(signal.aborted)return
        if(msg.error)return fail()
        if(msg.result)return end(null,msg.result)
        if(msg.options){
          const {goal,options}=msg
          const topics=payload.choices?.map(x=>x.topic)
          this.tick(actor,'queued',{options,topics})
          const plan=async()=>{
            await this.idle(signal)
            const start=now()
            this.tick(actor,'thinking',{options,topics})
            const choice=await this.infer({actor,goal,options,seed:this.state.cycle*31+names.indexOf(actor)},signal)
            signal.throwIfAborted()
            if(!options.includes(choice))throw Error('inference')
            this.tick(actor,'chose',{action:choice,ms:now()-start,topics})
            this.state.completed++
            w.postMessage({choice})
          }
          this.waiting=this.waiting.then(plan).catch(end)
        }else{
          const {actor:ignored,task,thread,...stats}=msg
          this.tick(actor,task,stats)
        }
      }
      signal.addEventListener('abort',stop,{once:true})
      w.on('message',message);w.once('exit',fail);w.once('error',fail)
      w.postMessage(payload)
    })
  }
  async experiment(signal){
    const s=this.state
    const ask=(name,payload)=>this.ask(name,payload,signal)
    const {dataset,goal,action}=await choose(this,ask,signal)
    signal.throwIfAborted()
    if(!Object.hasOwn(s.titles,dataset))throw Error('worker')
    s.dataset=dataset;s.goal=goal
    const prev=s.ledger[dataset]||{visits:0,memory:{}}
    const seed=(42+Math.imul(prev.visits,104729))>>>0
    const data=this.lab.data(dataset)
    const {train,val}=data
    const prior=this.lab.agentReference(dataset)
    const actions={Echo:action}
    const champion=await ask('Echo',{task:'baseline',train,val,prior})
    this.tick('Echo','comparing',{done:champion.metrics.correct,total:val.length})
    this.tick('Kip','audit',{rows:val.length})
    const weak=await ask('Kip',{task:'diagnose',model:champion.model,val})
    this.tick('Kip','audit',{label:weak.label,missed:weak.errors,total:weak.total})
    const [pip,kip,...fits]=await Promise.all([
      ...['Pip','Kip',...trainers].map(actor=>ask(actor,{task:'inspect',dataset:s.titles[dataset],goal,seed,train,val,weak,
        anchor:modes[actor]&&train.length<=1000&&val.length<=400&&champion.model.weights.length<=80000?champion.model:undefined,
        parent:prior&&modes[actor]===champion.model.mode?champion.model:undefined,memory:prev.memory[actor]}).then(r=>{
        actions[actor]=r.action
        return r
      }))
    ])
    await this.idle(signal)
    const evidence=await ask('Kip',{task:'audit',val,models:[champion,...fits].map(x=>x.model),indices:pip.indices,stress:kip.stress,full:true})
    const {pick,result}=await ask('Echo',{task:'admit',goal,evidence})
    const improved=pick>=0,winner=improved?fits[pick]:champion
    const m=improved?result.rows[pick]:result.before
    const chosen=improved?trainers[pick]:'previous'
    this.tick('Echo',improved?'promoted':'retained',{mode:m.mode,done:m.correct,total:m.total})
    const decision={dataset,cycle:s.cycle,goal,seed,actions,chosen,improved,weak,...result}
    let id=prior?.id,report
    if(improved||!prior){
      // Only after Echo locks its choice does Kip receive the held-out set.
      report=await ask('Kip',{task:'test',data,model:winner.model})
      await this.idle(signal)
      id=this.lab.publishAgent({dataset,prior,model:winner.model,report,steps:winner.steps,started:s.started,cycle:s.cycle,chosen,decision})
    }else{
      if(this.lab.agentReference(dataset)?.id!==id)throw Error('changed')
      report=this.lab.ready(id).report
    }
    this.tick('Kip',improved||!prior?'scored':'checked',{done:improved||!prior?report.correct:m.correct,total:improved||!prior?report.total:m.total})
    const cycle=s.cycle
    const entries=[{actor:'Echo',model:champion.model,cycle,metric:result.before,champion:!improved},
      ...fits.map((f,i)=>({actor:trainers[i],model:f.model,cycle,metric:result.rows[i],champion:i===pick}))]
    entries.sort((a,b)=>Number(b.champion)-Number(a.champion))
    this.gallery.publish(this.lab.catalog().find(d=>d.id===dataset),data,entries)
    const memory=prev.memory
    for(const actor of names){
      const row=result.rows[trainers.indexOf(actor)]||m
      const item={action:actions[actor],correct:actor==='Pip'?m.slice:actor==='Kip'?m.stress:row.correct,
        total:actor==='Pip'?result.sliceSize:actor==='Kip'?result.stressSize:row.total}
      if(trainers.includes(actor)||actor==='Echo'){
        Object.assign(item,{reason:row.reason||'retained',gained:row.gained||0,lost:row.lost||0})
      }
      memory[actor]=[...(memory[actor]||[]).slice(-5),item]
    }
    s.ledger[dataset]={...compact(m),id,lastCycle:s.cycle,visits:prev.visits+1,memory}
    s.history.unshift({...decision,id,test:{...compact(report),baseline:report.baseline,unknownSent:report.unknownSent,unknown:report.unknown,
      fresh:improved||!prior},time:now(),duration:now()-s.started})
    s.history.length=Math.min(s.history.length,18)
  }
}
