// SPDX-License-Identifier: MIT
import {mkdirSync,readFileSync,writeFileSync,renameSync,existsSync,readdirSync,unlinkSync} from 'node:fs'
import {join} from 'node:path'

const read=f=>JSON.parse(readFileSync(f,'utf8'))
function atomic(file,data){
  writeFileSync(file+'.tmp',JSON.stringify(data),{mode:0o600})
  renameSync(file+'.tmp',file)
}
const outcome=h=>h.improved?'promoted':'retained'
const day=t=>new Date(t).toISOString().slice(0,10)
const cap=80
// Atomic per-cycle files keep raw observations off the SSE hot path. The
// daily rollup is idempotent even if the process dies between renames.
export class Journal{
  constructor(dir,state,titles){
    this.titles=titles
    this.root=join(dir,'observations')
    mkdirSync(this.root,{recursive:true,mode:0o700})
    this.file=join(this.root,'reports.json')
    this.archive=existsSync(this.file)?read(this.file):{through:0,days:[]}
    this.cycles=readdirSync(this.root).filter(f=>/^\d+\.json$/.test(f)).map(f=>read(join(this.root,f))).sort((a,b)=>b.cycle-a.cycle)
    // Pre-upgrade results have exact scores but no guaranteed complete
    // event tape. Never infer timestamps or replay a partial trace.
    if(!this.cycles.length)for(const h of [...state.history].reverse()){
      this.add({...h,started:h.time-h.duration,outcome:outcome(h),legacy:true,events:[],curves:{},problem:null})
    }
    for(const c of [...this.cycles].reverse())this.update(c)
  }
  capture(s,status){
    if(!s.cycle||this.cycles[0]?.cycle>=s.cycle)return
    const h=s.history[0]?.cycle===s.cycle?s.history[0]:null
    const time=h?.time||Date.now()
    this.add({cycle:s.cycle,started:s.started,time,duration:time-s.started,dataset:s.dataset,
      ...h,outcome:h?outcome(h):status,problem:s.problem||null,
      events:s.log.filter(e=>e.cycle===s.cycle).reverse(),curves:s.curves||{}})
  }
  add(c){
    atomic(join(this.root,c.cycle+'.json'),c)
    this.cycles.unshift(c)
    this.update(c)
    while(this.cycles.length>cap)unlinkSync(join(this.root,this.cycles.pop().cycle+'.json'))
  }
  update(c){
    if(this.archive.through>=c.cycle)return
    const days=this.archive.days
    const date=day(c.time)
    let d=days.find(x=>x.date===date)
    if(!d){
      d={date,fresh:0,reused:0,cycles:0,promoted:0,retained:0,failed:0,interrupted:0,decisions:0,discovered:0,datasets:[],partial:!!c.legacy||!days.length}
      days.unshift(d)
      if(days.length>90)days.pop()
    }
    d.cycles++
    if(c.outcome==='promoted')d.promoted++
    else if(c.outcome==='retained')d.retained++
    else if(c.outcome==='interrupted')d.interrupted++
    else d.failed++
    d.decisions+=c.legacy?Object.keys(c.actions).length:c.events.filter(e=>e.task==='chose').length
    d.discovered+=c.events.filter(e=>e.task==='discovered').length
    if(c.test){
      if(typeof c.test.fresh==='boolean'&&Number.isInteger(d.fresh)&&Number.isInteger(d.reused))
        d[c.test.fresh?'fresh':'reused']++
      const id=c.dataset
      let row=d.datasets.find(x=>x.id===id)
      if(!row){row={id,name:this.titles[id]||id,experiments:0};d.datasets.push(row)}
      Object.assign(row,{correct:c.test.correct,total:c.test.total,experiments:row.experiments+1,
        wrongOutside:c.test.unknownSent,outside:c.test.unknown,lastCycle:c.cycle,model:c.id})
    }
    this.archive.through=c.cycle
    atomic(this.file,this.archive)
  }
  get reports(){return this.archive.days}
  report(date){
    const row=this.reports.find(x=>x.date===date)
    if(!row)throw Error('No report for this UTC day.')
    return {...row,timezone:'UTC',inProgress:day(Date.now())===date,
      metric:'Last held-out result per dataset. A retained model reuses its previous test score.'}
  }
}
