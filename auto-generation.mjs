// SPDX-License-Identifier: MIT
// Six bounded decisions share the same local Qwen runtime. Only the practice
// curricula and optional pinned field pack can enter this loop.
import {readFileSync,writeFileSync,renameSync,existsSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import timers from 'node:timers/promises'
import {available,decide} from './decision.mjs'
import {tasks,settings,curriculum,changePorts} from './engine/curriculum.mjs'

import {fieldExamples,availableTasks as fieldTasks} from './engine/field-lessons.mjs'
import {members,hasMembers} from './engine/members.mjs'
import {memberExperiment,nextMember} from './member-training.mjs'
import {fieldExperiment} from './field-training.mjs'
import {lessonTimes,recoverLessonTimes} from './engine/lesson-time.mjs'

const record=v=>!!v&&typeof v==='object'&&!Array.isArray(v)
const recoveryError='Cannot read automatic training history. Restore the workspace before enabling agents.'
const blank=()=>({enabled:false,phase:'paused',cycle:0,actor:null,task:null,next:null,started:null,
  champions:{},events:[],activities:{},history:[],visits:{},error:null})
const sixHours=6*3600000
const examples=Object.fromEntries(tasks.map(t=>[t,curriculum(t,777).test[0].prompt]))
const keep=12
const same=(x,y)=>x.trim()===y.trim()
export function judge(test,before,after,strict,probeGain=false){
  const matches=(result,i)=>same(result.predictions[i],test[i].completion)
  const gained=test.filter((_,i)=>!matches(before,i)&&matches(after,i)).length
  const lost=test.filter((_,i)=>matches(before,i)&&!matches(after,i)).length
  const accepted=!lost&&(after.exact>before.exact||probeGain)&&after.exact>=Math.ceil(test.length*(strict ? .75 : .5))
  return {before:before.exact,after:after.exact,total:test.length,gained,lost,accepted}
}

// Two independently sampled pools let Pip choose the more varied fit or
// the shorter fit. A new comparison must be unseen by the incumbent too.
function pool(task,series,valid){
  for(let attempt=0;attempt<128;attempt++){
    const split=curriculum(task,series*128+attempt)
    if(split.test.every(row=>valid(row.prompt)))return {...split,series:series*128+attempt}
  }
  throw Error('sampling')
}
function diversity(rows){
  return new Set(rows.flatMap(r=>r.prompt.split(/\s+/u))).size
}
const bytes=rows=>rows.reduce((n,r)=>n+Buffer.byteLength(r.prompt+r.completion),0)

export class GenerativeTeam{
  constructor(generation,router,{infer=decide,ready=available,allow=true}={}){
    this.gen=generation
    this.tasks=generation.field?[...tasks,...fieldTasks.filter(task=>generation.field.pack.lessons[task])]:tasks
    this.members=hasMembers(generation.field?.pack)?members:[]
    this.router=router
    this.infer=infer
    this.available=allow&&ready&&generation.available
    this.file=join(generation.root,'team.json')
    let state=blank()
    this.needsRecovery=false
    try{
      if(existsSync(this.file)){
        const saved=JSON.parse(readFileSync(this.file,'utf8'))
        if(!Array.isArray(saved.history)||!saved.history.every(record)||!Array.isArray(saved.events)||
          !saved.events.every(record)||!Number.isSafeInteger(saved.cycle)||saved.cycle<0||
          !record(saved.champions)||!record(saved.visits)||typeof saved.enabled!=='boolean'||
          !Object.values(saved.champions).every(id=>typeof id==='string'&&id.length>0)||
          !Object.values(saved.visits).every(v=>Number.isSafeInteger(v)&&v>=0))throw Error()
        recoverLessonTimes(saved)
        state={...state,...saved}
      }else if(generation.runs.some(r=>r.auto?.owner==='team-v1'))throw Error()
    }catch{
      this.needsRecovery=true
      state.error=recoveryError
    }
    this.state=state
    for(const [task,id] of Object.entries(state.champions)){
      if(!generation.runs.some(r=>r.id===id&&r.auto?.task===task&&r.status==='ready'))delete state.champions[task]
    }
    state.actor=null
    state.enabled=state.enabled&&this.available
    state.phase=state.enabled?'scheduled':'paused'
    if(!state.enabled)state.next=null
    if(!state.error)this.prune()
  }
  status(){
    const field=!!this.gen.field
    const prompts={...examples}
    if(field)for(const key of this.tasks)if(fieldExamples[key])prompts[key]=fieldExamples[key]
    return {...this.state,needsRecovery:this.needsRecovery,available:this.available,field,expanded:!!this.gen.field?.pack?.supplement,articles:!!this.gen.field?.pack?.articles,workshop:!!this.gen.field?.pack?.workshop,examples:prompts,members:this.members}
  }
  save(){
    if(this.needsRecovery)throw Error(recoveryError)
    this.unsaved=true
    writeFileSync(this.file+'.tmp',JSON.stringify(this.state),{mode:0o600})
    renameSync(this.file+'.tmp',this.file)
    this.unsaved=false
  }
  log(actor,phase,action='',detail={}){
    const s=this.state
    s.phase=phase;s.actor=actor
    const event={cycle:s.cycle,actor,phase,action,time:Date.now()}
    if(!s.activities||typeof s.activities!=='object')s.activities={}
    const priorActor=s.activities[actor]
    const decision=priorActor?.cycle===s.cycle?priorActor.decision:null
    s.activities[actor]={...event,decision,...detail}
    // Coalesce consecutive progress notes without losing any actor's decision.
    const prior=s.events[0]
    if(phase==='evaluating'&&prior?.phase===phase&&prior.actor===actor&&prior.cycle===s.cycle&&
      / tok$/.test(action)&&/ tok$/.test(prior.action)&&prior.action.split(' · ')[0]===action.split(' · ')[0])
      s.events[0]=event
    else s.events.unshift(event)
    s.events.length=Math.min(60,s.events.length)
  }
  open(){
    if(this.state.enabled)this.schedule(Math.max(0,Math.min(sixHours,(this.state.next||0)-Date.now())))
  }
  schedule(ms){
    clearTimeout(this.timer)
    if(this.closed||!this.state.enabled)return
    this.state.next=Date.now()+ms
    this.timer=setTimeout(()=>this.run().catch(()=>this.fault()),ms)
    this.timer.unref()
  }
  fault(){
    Object.assign(this.state,{phase:'error',actor:null,error:'Automatic training could not save its state.'})
    this.schedule(900000)
  }
  control(enabled){
    if(this.needsRecovery)throw Error(recoveryError)
    if(typeof enabled!=='boolean')throw Error('Choose whether to run automatic training.')
    if(enabled&&!this.available)throw Error('Local Qwen and MLX are required.')
    if(enabled===this.state.enabled)return this.status()
    if(enabled&&this.current)throw Error('Finishing the previous job.')
    clearTimeout(this.timer)
    if(!enabled)this.current?.abort()
    Object.assign(this.state,{enabled,actor:null,phase:enabled?'scheduled':'paused',error:null,next:null})
    try{this.save()}catch(e){
      // A rejected request must never leave a newly enabled timer running.
      this.state.enabled=false
      this.state.phase='paused'
      this.state.error='Could not persist the automatic training setting.'
      throw e
    }
    if(enabled)this.schedule(0)
    return this.status()
  }
  next(){
    if(this.closed||!this.available||!this.state.enabled)throw Error('Enable automatic training first.')
    if(this.current||this.gen.busy||this.router?.current)throw Error('Wait for the current job to finish.')
    this.schedule(0)
    this.state.phase='scheduled'
    return this.status()
  }
  close(){
    this.closed=true
    clearTimeout(this.timer)
    this.current?.abort()
  }
  async run(){
    clearTimeout(this.timer)
    const s=this.state
    if(this.closed||!s.enabled||this.current)return
    if(this.gen.busy||this.router?.current){
      s.phase='waiting'
      this.schedule(10000)
      return
    }
    const ctrl=this.current=new AbortController()
    const {signal}=ctrl
    const abort=()=>{
      if(this.runId&&this.gen.active?.id===this.runId)this.gen.active.ctrl.abort()
    }
    signal.addEventListener('abort',abort,{once:true})
    this.gen.lab.generating=true
    Object.assign(s,{started:Date.now(),cycle:s.cycle+1,task:null,next:null,error:null})
    try{
      this.save()
      await this.experiment(signal)
      signal.throwIfAborted()
      s.phase='scheduled';s.actor=null
      this.schedule([...this.tasks,...this.members].some(t=>!s.visits[t])?60000:sixHours)
      this.save()
    }catch(e){
      if(!signal.aborted){
        s.phase='error'
        s.error=e.message==='decision'?'A local Qwen decision failed. Check llama-completion and the model.':
          e.message==='sampling'?'No fresh comparison set available.':'The local training or evaluation job failed. The previous selection is unchanged.'
        s.actor=null
        this.schedule(900000)
        this.save()
      }
    }finally{
      this.prune()
      this.gen.lab.generating=false
      this.runId=null
      this.current=null
      signal.removeEventListener('abort',abort)
    }
  }
  prune(){
    // A newer choice held only in RAM cannot retire the last one on disk.
    if(this.needsRecovery||this.unsaved)return
    // Only disposable automatic experiments owned by this scheduler
    // can age out. Preserve every manual run and all selected adapters.
    const keepers=new Set(Object.values(this.state.champions))
    // A complete rotation is longer than the 12-run window. Echo Studio
    // still offers the latest reviewed trial of each subject between visits.
    // Preserve it even if the optional course is temporarily unavailable.
    for(const [track,names] of [['member',members],['field',fieldTasks]]){
      for(const name of names){
        const latest=this.state.history.find(h=>h.task===name&&h.track===track)
        if(latest)keepers.add(latest.id)
      }
    }
    const recent=this.gen.runs.filter(r=>r.auto?.owner==='team-v1')
    for(const r of recent.slice(keep)){
      if(keepers.has(r.id)||r.status==='training'||!/^[a-f\d-]{36}$/.test(r.id))continue
      try{
        rmSync(join(this.gen.root,r.id),{force:true,recursive:true})
        this.gen.runs.splice(this.gen.runs.indexOf(r),1)
      }catch{/* Retry when another automatic experiment finishes. */}
    }
  }
  async experiment(signal){
    const s=this.state,cycle=s.cycle
    const choices={}
    let retried=false
    const ask=async(actor,phase,options,goal)=>{
      signal.throwIfAborted()
      this.log(actor,phase)
      this.gen.lab.releaseChat?.()
      this.gen.lab.talking=true
      try{
        const query={actor,goal,options,seed:(cycle*31+Object.keys(choices).length)>>>0}
        let action
        try{
          action=await this.infer(query,signal)
        }catch(error){
          // One timeout retry per experiment, only after the old process
          // closed. Keep the same options and seed. Never invent a choice.
          if(retried||signal.aborted||error?.code!=='SPYRM_DECISION_TIMEOUT')throw error
          retried=true
          this.log(actor,'waiting','decision timeout')
          s.actor=null
          s.next=Date.now()+15000
          // Reserve the worker across this short gap. Otherwise a Studio
          // request can start another model before the retry resumes.
          await timers.setTimeout(15000,null,{signal})
          signal.throwIfAborted()
          s.next=null
          this.log(actor,phase)
          action=await this.infer(query,signal)
        }
        signal.throwIfAborted()
        if(!options.includes(action))throw Error('Invalid option')
        choices[actor]=action
        this.log(actor,phase,action.replaceAll('_',' '),{decision:action})
        return action
      }catch{throw Error('decision')}
      finally{this.gen.lab.talking=false}
    }
    const trainee=nextMember(this.tasks,this.members,s.visits)
    if(trainee){
      s.task=trainee
      const trial=await memberExperiment(this,ask,trainee,choices,signal)
      signal.throwIfAborted()
      this.record(trial)
      return
    }
    const min=Math.min(...this.tasks.map(t=>s.visits[t]||0))
    const eligible=this.tasks.filter(t=>(s.visits[t]||0)===min)
    const prior=this.tasks.map(t=>{
      const h=s.history.find(x=>x.task===t)
      return t+' '+(h?h.after+'/'+h.total:'new')
    }).join(', ')
    const goal='Choose one task and standard or strict promotion criteria. Prefer a low score. Both require improvement, no lost checks and no regression on stress probes. Long writes five sections, multi writes nine languages, logic resolves two links. '+
      (this.gen.field?'Writing learns original prose. Brief follows museum instructions. Math solves word problems. Dialogue answers multilingual requests. Lists extracts facts and follows list instructions. Reading finds exact phrases in a passage. Strict requires stronger evidence. ':'Standard requires 50% exact. Strict requires 75%. ')+prior
    const plan=await ask('Echo','planning',eligible.flatMap(t=>[t+'_standard',t+'_strict']),goal)
    const [task,objective]=plan.split('_')
    s.task=task
    if(fieldTasks.includes(task)){
      const trial=await fieldExperiment(this,ask,task,objective,choices,signal)
      signal.throwIfAborted()
      this.record(trial)
      return
    }
    const reference=s.champions[task]||null
    const valid=p=>!reference||this.gen.fresh(reference,p)
    const options=[pool(task,cycle*2,valid),pool(task,cycle*2+1,valid)]
    const choice=await ask('Pip','preparing',['variety','compact'],
      'Choose more distinct input words or shorter UTF8 size for '+task+'. Candidate pools (words, bytes): '+
      options.map(d=>diversity(d.train)+', '+bytes(d.train)).join(' and ')+'.')
    const [d]=options.sort((a,b)=>choice==='variety'?diversity(b.train)-diversity(a.train):bytes(a.train)-bytes(b.train))
    const {train,validation,test}=d
    // Use only aggregate feedback. New examples come from this cycle's
    // training split, never from failed evaluations or their answer text.
    const last=s.history.find(h=>h.task===task)
    const added=last?.transfer?.after<last?.transfer?.total?train.length/4:0
    if(added){
      const extra=task==='multi'?train.filter((r,i,all)=>{
        const lang=r.prompt.split('\n')[0]
        return all.slice(0,i).filter(p=>p.prompt.startsWith(lang+'\n')).length<2
      }):train.slice(0,added)
      train.push(...extra.map(r=>changePorts(r,false)))
    }
    this.log('Pip','preparing',train.length+' / '+validation.length+' / '+test.length)
    const recent=s.history.filter(h=>h.task===task).slice(0,2).map(h=>h.after+'/'+h.total+' rank '+h.rank+' lr '+h.lr+' epochs '+h.epochs).join('. ')
    const context=' Task '+task+', '+train.length+' examples. Previous: '+(recent||'none')+'.'
    const rank=(await ask('Mist','planning',['rank_eight','rank_sixteen'],
      'Set adapter capacity. Eight is compact and limits overfitting. Sixteen increases capacity for complex patterns.'+context))==='rank_eight'?8:16
    const lr=(await ask('Zip','planning',['steady','fast'],'Set the peak learning rate. Steady uses 0.0006 and fast uses 0.001. Rank '+rank+'.'+context))==='fast' ? .001 : .0006
    const epochs=(await ask('Drift','planning',['six','eight'],'Choose six or eight passes. Save the best validation checkpoint. More passes help if learning is slow. LR '+lr+'.'+context))==='six'?6:8
    const batch=task==='long'?1:2,seed=(cycle*31)>>>0
    this.log('Drift','training','LoRA r'+rank+' · '+epochs+' × '+train.length)
    const {id}=this.gen.start({train,validation,epochs},{owner:'team-v1',task,cycle,rank,lr,seed,batch,series:d.series})
    this.runId=id
    await this.gen.finished
    signal.throwIfAborted()
    const model=this.gen.runs.find(r=>r.id===id)
    if(model.status!=='ready')throw Error('training')
    const check=await ask('Kip','evaluating',['spacing','line_breaks'],
      'Add two stress cases to the full clean audit. Spacing doubles a word separator. Line breaks uses Windows line endings. Choose a variation likely to expose a failure. Validation loss '+model.baseLoss.toFixed(3)+' to '+model.validationLoss.toFixed(3)+'.'+context)
    const n=test.length
    test.push(...test.slice(0,2).map(row=>changePorts(row,true)))
    for(const pair of test.slice(0,2)){
      const prompt=check==='spacing'?pair.prompt.replace(' ','  '):pair.prompt.replaceAll('\n','\r\n')
      if(prompt!==pair.prompt)test.push({...pair,prompt})
    }
    const {before,after}=await this.gen.evaluate({id,examples:test,maxTokens:settings[task].maxTokens},reference,(side,p)=>{
      if(!signal.aborted&&p.kind==='decode')this.log('Kip','evaluating',side+' · '+p.row+'/'+p.total+' · '+p.tokens+' tok',
        {decode:{side,row:p.row,total:p.total,tokens:p.tokens}})
    })
    signal.throwIfAborted()
    const count=result=>({...result,exact:test.slice(0,n).filter((r,i)=>same(result.predictions[i],r.completion)).length})
    const probes=(start,end)=>{
      const group=test.slice(start,end)
      const hits=result=>group.filter((r,i)=>same(result.predictions[start+i],r.completion)).length
      return {before:hits(before),after:hits(after),total:group.length}
    }
    const transfer=probes(n,n+2),stress=probes(n+2)
    const gain=transfer.after>transfer.before||stress.after>stress.before
    const verdict=judge(test.slice(0,n),count(before),count(after),objective==='strict',gain)
    Object.assign(verdict,{transfer,stress,added})
    if(stress.after<stress.before||transfer.after<transfer.before)verdict.accepted=false
    if(!(model.validationLoss<model.baseLoss))verdict.accepted=false
    this.log('Kip','reviewing',verdict.before+' → '+verdict.after+' / '+n)
    this.record({id,cycle,task,reference,choices,rank,lr,epochs,series:d.series,...verdict})
  }
  record(trial){
    const s=this.state,{id,task,accepted}=trial
    const time=Date.now(),times=lessonTimes(s,task,time)
    s.history.unshift({...trial,time,...(times?{times}:{})})
    s.history.length=Math.min(24,s.history.length)
    if(accepted)s.champions[task]=id
    s.visits[task]=(s.visits[task]||0)+1
    this.log(trial.track==='member'?task:'Echo','reviewing',accepted?'accepted':'retained')
  }
}
