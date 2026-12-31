// SPDX-License-Identifier: MIT
import {icon} from './icons.mjs'
import {t,locale,number} from './i18n.mjs'
import {lensText} from './agents-words.mjs'
const languages=['en','es','fr','de','pt','ja','ko','zh','id']
export const word=id=>lensText[id]?.split('|')[languages.indexOf(locale().slice(0,2))]
export const actors=['Echo','Pip','Mist','Zip','Drift','Kip']
const trainers=actors.slice(2,5)
const $=id=>document.getElementById(id)
const date=ms=>new Date(ms).toLocaleString(locale(),{dateStyle:'medium',timeStyle:'short'})
// Replay and live activity share the same locale-aware elapsed-time labels.
const durations=new Map()
export function duration(ms,digits=1){
  const lang=locale(),key=lang+'/'+digits
  if(!durations.has(key))durations.set(key,new Intl.NumberFormat(lang,{
    style:'unit',unit:'second',minimumFractionDigits:digits,maximumFractionDigits:digits
  }))
  return durations.get(key).format(ms/1000)
}
const set=(e,v)=>{if(e.textContent!==v)e.textContent=v}
const pct=n=>(n*100).toLocaleString(locale(),{maximumFractionDigits:1})+'%'
function add(node,kind,text,cls){
  const el=document.createElement(kind)
  if(text!=null)el.textContent=text
  if(cls)el.className=cls
  node.append(el)
  return el
}
function btn(node,text,handler,cls,shape){
  const b=add(node,'button',null,cls)
  b.type='button'
  b.onclick=handler
  if(shape)b.innerHTML=icon(shape)
  if(text)b.append(document.createTextNode(text))
  return b
}
function link(node,text,href){
  const a=add(node,'a',text,'lens-link')
  a.href=href
  return a
}
function selector(node,label,values,selected,handler){
  const select=add(node,'select')
  select.setAttribute('aria-label',label)
  for(const [k,text] of values)add(select,'option',text).value=k
  select.value=selected
  select.onchange=()=>handler(select.value)
  return select
}
function svg(node,kind,attrs){
  const el=document.createElementNS('http://www.w3.org/2000/svg',kind)
  for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v)
  node.append(el)
  return el
}
// Pip and Kip test the adopted checkpoint. Their denominators vary. Exclude
// empty checks, failures, and observations belonging to a different dataset.
export function series(cycles,dataset,actor){
  const out=[]
  for(const h of cycles){
    if(h.dataset!==dataset||!h.rows||!h.before||!h.test)continue
    const chosen=h.rows.find(r=>r.reason==='promoted')||h.before
    const candidate=h.rows[trainers.indexOf(actor)]
    const [correct,total]=actor==='Pip'?[chosen.slice,h.sliceSize]:
      actor==='Kip'?[chosen.stress,h.stressSize]:
      actor==='Echo'?[chosen.correct,chosen.total]:[candidate?.correct,candidate?.total]
    if(total>0&&Number.isFinite(correct))out.push({cycle:h.cycle,correct,total,ratio:correct/total,action:h.actions?.[actor]})
  }
  return out.reverse()
}
import {count,scoreBreakdown,testCounts,weekly} from './weekly.mjs'
export {scoreBreakdown,testCounts}
export function frame(events,index){
  const tasks={}
  for(let i=0;i<=index&&i<events.length;i++){
    const item=events[i]
    if(actors.includes(item.actor))tasks[item.actor]=item.task
  }
  return tasks
}
// Left to right shows the actual dependency graph. Only highlight stages
// reported by workers. No clocks, invented progress, or simulated traffic.
function map(parent,onSelect){
  const nodes=add(parent,'div',null,'lens-map')
  const lines=svg(nodes,'svg',{viewBox:'0 0 100 100',preserveAspectRatio:'none','aria-hidden':'true'})
  const pipes={}
  for(const [i,a] of actors.slice(1,5).entries()){
    const y=11+23*i
    pipes[a]=svg(lines,'path',{d:'M13 46 C 32 46 30 '+y+' 50 '+y+' S68 46 87 46','data-actor':a})
  }
  pipes.Kip=svg(lines,'path',{d:'M87 46 C 92 113 8 113 13 46','data-actor':'Kip'})
  const buttons={}
  for(const name of actors){
    const b=buttons[name]=btn(nodes,'',()=>onSelect(name),'lens-node')
    b.dataset.actor=name
    add(b,'i')
    add(b,'strong',name)
  }
  return (active,filter,detail)=>{
    for(const name of actors){
      const b=buttons[name],on=active.includes(name)?'active':''
      if(b.dataset.step!==on)b.dataset.step=on
      if(pipes[name]&&pipes[name].dataset.step!==on)pipes[name].dataset.step=on
      const title=name+' · '+detail(name)
      if(b.title!==title){b.title=title;b.setAttribute('aria-label',title)}
      const pressed=String(filter===name)
      if(b.getAttribute('aria-pressed')!==pressed)b.setAttribute('aria-pressed',pressed)
    }
  }
}
export function createLens({txt,task,info,title,action,clock,select,isWorking,api,paint,inspectCycle}){
  let data={reports:[],cycles:[],sources:[]},snapshot,token=0,requested='',fault=false,loaded=false
  let view='',active='',record,actorData,reportDay,stop,online=false,archiveVersion=0,syncTape
  const region=add($('observations'),'div',null,'lens-pane')
  $('ob-note').before(region)
  const warning=add($('observations'),'div',null,'lens-fault')
  $('ob-filters').before(warning)
  const mapPanel=add($('ob-activity'),'div',null,'lens-panel')
  $('ob-lines').before(mapPanel)
  const panelHead=add(mapPanel,'div',null,'lens-panel-head')
  const panelTitle=add(panelHead,'strong')
  const toChart=btn(panelHead,'',()=>select('progress'))
  const updateMap=map(mapPanel,name=>select('events',name))
  const underMap=add(mapPanel,'div',null,'lens-sub')
  const discovery=btn($('autopilot'),'',()=>select('sources','All',true),'lens-discovery','search')
  const discoveryCaption=add(discovery,'span')
  const discoveryStatus=add(discovery,'span')
  $('crew-problem').before(discovery)
  function sourceLine(d){
    if(!d)return ''
    return [txt(d.status==='error'?'sourceError':d.status),d.name?t(d.name):'',d.status==='selecting'&&Number.isFinite(d.count)?number(d.count):d.rows?number(d.rows)+' '+txt('rows').toLowerCase():''].filter(Boolean).join(' · ')
  }
  function refresh(key){
    requested=key
    const id=++token
    api('observatory').then(next=>{
      if(token!==id)return
      data=next;fault=false;loaded=true;archiveVersion++
      syncTape?.()
      paint()
    }).catch(()=>{if(token===id){fault=true;paint()}})
  }
  const cycles=()=>data.cycles.length?data.cycles:snapshot.history
  const completed=()=>cycles().filter(h=>h.rows&&h.test)
  function miniChart(host,name,dataset){
    const rows=series(completed(),dataset,name)
    const measure=name==='Pip'?word('sliceRate'):name==='Kip'?txt('stress'):
      name==='Echo'?word('selected')+' · '+t('Validation'):t('Validation')
    const section=add(host,'div',null,'lens-track')
    section.dataset.actor=name
    const legend=btn(section,'',()=>select('events',name),'lens-legend')
    add(legend,'b',name+' ↗')
    add(legend,'small',measure)
    if(!rows.length){add(section,'small',txt('noData'));return}
    const chart=add(section,'div',null,'lens-spark')
    const readout=add(section,'div',null,'lens-reading')
    const score=add(readout,'strong')
    const detail=add(readout,'small')
    const caption=add(readout,'small')
    const svgEl=svg(chart,'svg',{viewBox:'0 0 300 60',preserveAspectRatio:'none','aria-hidden':'true'})
    const x=i=>rows.length===1?150:4+i*292/(rows.length-1)
    const y=o=>56-52*o.ratio
    svg(svgEl,'path',{d:'M0 4 H300 M0 30 H300 M0 56 H300',class:'lens-grid'})
    svg(svgEl,'polyline',{points:rows.map((v,i)=>x(i)+','+y(v)).join(' ')})
    const mark=svg(svgEl,'circle',{cx:0,cy:0,r:3})
    const rail=add(chart,'input')
    rail.type='range';rail.min='0';rail.max=String(rows.length-1);rail.value=rail.max
    rail.disabled=rows.length===1;rail.setAttribute('aria-label',name+' · '+measure)
    const show=i=>{
      const row=rows[i]
      const label='#'+row.cycle+' · '+row.correct+'/'+row.total
      set(score,pct(row.ratio));set(detail,label);set(caption,action(row.action,dataset))
      mark.setAttribute('cx',x(i));mark.setAttribute('cy',y(row))
      rail.setAttribute('aria-valuetext',label+' · '+pct(row.ratio)+' · '+action(row.action,dataset))
    }
    show(rows.length-1)
    rail.oninput=()=>show(+rail.value)
    const inspect=btn(readout,'',()=>inspectCycle(rows[+rail.value].cycle),'lens-open')
    inspect.setAttribute('aria-label',name+' · '+txt('benchmark'))
    inspect.append(detail)
    inspect.append(document.createTextNode(' ↗'))
    caption.before(inspect)
  }
  function trends(){
    const all=completed()
    const sets=[...new Set(all.map(h=>h.dataset))]
    if(!sets.length){add(region,'p',txt('noData'));return}
    if(!sets.includes(actorData))actorData=sets[0]
    const head=add(region,'div',null,'lens-header')
    selector(head,t('Dataset'),sets.map(id=>[id,title(id)]),actorData,id=>{actorData=id;redraw()})
    const rows=all.filter(h=>h.dataset===actorData)
    add(head,'small',word('batches')+'   #'+rows.at(-1).cycle+' — #'+rows[0].cycle+'   ·   0 – 100%')
    const grid=add(region,'div',null,'lens-charts')
    for(const name of actors)miniChart(grid,name,actorData)
    add(region,'p',word('trendNote'))
  }
  function replay(){
    const all=cycles()
    if(!all.length){add(region,'p',txt('noData'));return}
    // Keep the historical selection stable as new live snapshots arrive.
    const h=all.find(h=>h.cycle===record)||all.find(h=>h.events?.length)||all[0]
    record=h.cycle
    const head=add(region,'div',null,'lens-header')
    const label=item=>'#'+item.cycle+' · '+(title(item.dataset)||txt('priority'))+' · '+
      (item.test?.fresh&&item.improved===false?word('referenceTest'):txt(item.outcome==='error'?'failed':item.outcome||(item.improved?'promoted':'retained')))
    const picker=selector(head,txt('cycle'),all.map(item=>[item.cycle,label(item)]),h.cycle,v=>{record=Number(v);redraw()})
    // Refresh only the picker as new cycles finish. The timeline must not
    // reset or jump forward beneath a user studying a historical event.
    syncTape=()=>{
      const latest=cycles()
      if(!latest.some(item=>item.cycle===h.cycle)){record=null;active='';return}
      if(!h.events?.length&&!all.some(item=>item.events?.length)&&latest.some(item=>item.events?.length)){record=null;active='';return}
      if(+picker.options[0]?.value===latest[0]?.cycle)return
      picker.replaceChildren()
      for(const item of latest)add(picker,'option',label(item)).value=item.cycle
      picker.value=h.cycle
    }
    add(head,'small',word('archive')+' · '+date(h.time)+' · '+duration(h.duration))
    if(h.test)btn(head,txt('benchmark')+' ↗',()=>inspectCycle(h.cycle))
    if(!h.events?.length){add(region,'p',word('noRecording'));return}
    const events=h.events
    const playback=add(region,'div',null,'lens-playback')
    const scene=add(playback,'div',null,'lens-panel')
    const graph=map(scene,name=>{
      const i=events.findIndex((ev,j)=>j>pos&&ev.actor===name)
      const target=i>=0?i:events.findIndex(ev=>ev.actor===name)
      if(target>=0){pause();seek(target)}
    })
    const tape=add(playback,'div',null,'lens-tape')
    const current=add(tape,'div',null,'lens-event')
    const stamp=add(current,'small'),summary=add(current,'strong'),more=add(current,'p')
    const roles=add(tape,'div',null,'lens-roles')
    const states=actors.map(name=>{
      const box=add(roles,'div')
      box.dataset.actor=name
      add(box,'b',name)
      return add(box,'small')
    })
    const controls=add(region,'div',null,'lens-header lens-player')
    const play=btn(controls,'',()=>timer?pause():run(),'lens-transport','play')
    const previous=btn(controls,'‹',()=>{pause();seek(pos-1)})
    previous.setAttribute('aria-label',word('back'))
    const rail=add(controls,'input')
    rail.type='range';rail.min=0;rail.max=events.length-1
    rail.setAttribute('aria-label',word('archive'))
    rail.oninput=()=>{pause();seek(+rail.value)}
    const next=btn(controls,'›',()=>{pause();seek(pos+1)})
    next.setAttribute('aria-label',word('forward'))
    const idx=add(controls,'output')
    const speed=selector(controls,word('eventSpeed'),[1,2,4].map(n=>[n,n+' / s']),2,()=>{if(timer){pause();run()}})
    speed.title=word('eventSpeed')
    let timer=0,pos=0
    function seek(i){
      pos=Math.min(events.length-1,Math.max(0,i))
      const e=events[pos],tasks=frame(events,pos)
      current.dataset.actor=e.actor
      set(stamp,clock(e.time)+'   /   '+duration(e.time-(h.started||events[0].time),2))
      set(summary,e.actor+' · '+task(e.task))
      set(more,info(e))
      const desc=name=>tasks[name]?task(tasks[name]):'—'
      graph([e.actor],e.actor,desc)
      states.forEach((cell,j)=>set(cell,desc(actors[j])))
      previous.disabled=pos===0;next.disabled=pos===events.length-1
      rail.value=pos
      set(idx,(pos+1)+' / '+events.length)
      rail.setAttribute('aria-valuetext',idx.textContent+' · '+summary.textContent)
      if(next.disabled)pause()
    }
    function pause(){
      clearInterval(timer);timer=0
      play.innerHTML=icon('play')
      play.setAttribute('aria-label',word('play'))
    }
    function run(){
      if(next.disabled)seek(0)
      play.innerHTML=icon('pause')
      play.setAttribute('aria-label',word('pauseFilm'))
      timer=setInterval(()=>seek(pos+1),1000/Number(speed.value))
    }
    play.disabled=events.length<2
    seek(0);pause()
    document.addEventListener('visibilitychange',pause)
    stop=()=>{pause();document.removeEventListener('visibilitychange',pause)}
  }
  function reports(){
    const all=data.reports
    if(!all.length){add(region,'p',txt('noData'));return}
    const day=all.find(r=>r.date===reportDay)||all[0]
    const head=add(region,'div',null,'lens-header')
    selector(head,word('daily'),all.map(r=>[r.date,r.date+' UTC']),day.date,d=>{reportDay=d;redraw()})
    if(day.partial)add(head,'small',word('partial'))
    if(day.interrupted)add(head,'small',txt('interrupted')+' · '+number(day.interrupted))
    const a=link(head,word('download')+' ↓','/api/reports?date='+encodeURIComponent(day.date))
    a.download='spyrm-'+day.date+'.json'
    btn(head,word('week')+' ↓',()=>{
      const save=document.createElement('a')
      save.href=URL.createObjectURL(new Blob([weekly(data,day.date)],{type:'text/markdown;charset=utf-8'}))
      save.download='spyrm-week-'+day.date+'.md'
      save.click()
      setTimeout(()=>URL.revokeObjectURL(save.href),15000)
    },'lens-link')
    const metrics=add(region,'div',null,'lens-totals')
    for(const [key,num] of Object.entries({batches:day.cycles,decisions:day.decisions,promoted:day.promoted,retained:day.retained,failed:day.failed,added:day.discovered})){
      const card=add(metrics,'div')
      add(card,'small',key==='retained'?word('kept'):txt(key));add(card,'strong',number(num))
    }
    if(!day.datasets.length)return
    const summary=add(region,'div',null,'lens-report-title')
    add(summary,'h3',word('success'))
    const counts=testCounts(day,data.cycles)
    if(counts)add(summary,'small',word('evaluated')+' '+number(counts.fresh)+' · '+word('reused')+' '+number(counts.reused))
    add(region,'p',word('testGuide'),'lens-guide')
    const table=add(region,'table',null,'lens-tests')
    const headings=[t('Dataset'),word('inScope'),word('outsideSent'),word('overall')]
    const header=add(add(table,'thead'),'tr')
    for(const heading of headings)add(header,'th',heading).scope='col'
    const rows=add(table,'tbody')
    const fraction=(n,total)=>count(n)&&count(total)&&total&&n<=total?number(n)+' / '+number(total):'—'
    for(const d of day.datasets){
      const row=add(rows,'tr',null,'lens-report')
      const name=add(row,'th')
      name.scope='row'
      const record=data.cycles.find(c=>c.cycle===d.lastCycle&&c.dataset===d.id&&c.test)
      const label=(title(d.id)||d.name)+(d.lastCycle?' · #'+d.lastCycle:'')
      if(record?.rows)btn(name,label+' ↗',()=>inspectCycle(record.cycle),'lens-link')
      else add(name,'b',label)
      if(record?.test.fresh===false)add(name,'small',txt('unchanged'))
      if(record?.test.fresh===true&&typeof record.improved==='boolean')
        add(name,'small',record.improved?txt('promoted'):word('referenceTest'))
      const parts=scoreBreakdown(d)
      const values=[fraction(parts?.knownCorrect,parts?.known),fraction(parts?.wrongOutside,parts?.outside),fraction(d.correct,d.total)]
      values.forEach((value,i)=>{
        const cell=add(row,'td')
        add(cell,'small',headings[i+1]).setAttribute('aria-hidden','true')
        add(cell,'span',value)
        if(i===2&&value!=='—')add(cell,'strong',pct(d.correct/d.total))
      })
    }
  }
  function sources(){
    const d=snapshot.discovery
    if(d){
      const header=add(region,'div',null,'lens-header')
      add(header,'b',sourceLine(d))
      if(d.problem)add(header,'small',d.problem)
      if(d.next&&snapshot.enabled&&snapshot.networkDiscovery!==false&&d.next>Date.now())add(header,'small',word('nextScan')+' · '+date(d.next))
    }
    if(snapshot.networkDiscovery===false)add(region,'p',word('inactive'))
    else if(!data.sources.length)add(region,'p',word('noSources'))
    if(data.sources.length)add(region,'p',word('splitGuide'),'lens-guide')
    for(const src of data.sources){
      const row=add(region,'div',null,'lens-source')
      const label=add(row,'div')
      add(label,'h3',t(src.name)).title=src.name
      add(label,'p',t(src.description||''))
      if(src.attribution)add(label,'small',src.attribution+' · ')
      if(/^https:\/\//.test(src.url)){
        const a=link(label,src.license+' ↗',src.url)
        a.target='_blank';a.rel='noopener noreferrer'
      }else add(label,'small',src.license)
      const stats=add(row,'div')
      add(stats,'small',date(src.fetchedAt))
      const n=src.counts
      add(stats,'b',number(n.train+n.val+n.test)+' '+txt('rows').toLowerCase())
      add(stats,'small',t('Training')+' '+number(n.train)+' · '+t('Validation')+' '+number(n.val)+' · '+txt('test')+' '+number(n.test))
      const proof=add(stats,'details')
      add(proof,'summary','SHA-256 · '+src.digest.slice(0,10)+'…')
      add(proof,'code',src.digest)
      if(src.revision)add(proof,'code',word('revision')+' · '+src.revision)
      if(completed().some(c=>c.dataset===src.id))link(stats,word('tryModel')+' ↗','/playground.html?dataset='+encodeURIComponent(src.id))
    }
  }
  function redraw(){
    stop?.();stop=null;syncTape=null
    region.replaceChildren()
    if(!loaded){if(!fault)add(region,'p','…');return}
    const render={progress:trends,playback:replay,daily:reports,sources}[view]
    render?.()
  }
  function update(s,tab,filter,connected){
    snapshot=s;online=connected
    const d=s.discovery
    const query=[s.cycle,s.phase,d?.status==='ready'?d.id:''].join(':')
    if(online&&requested!==query)refresh(query)
    if(!online)requested=''
    view=tab
    const isExtra=['progress','playback','daily','sources'].includes(view)
    region.hidden=!isExtra
    discovery.hidden=!d||!snapshot.networkDiscovery
    if(d){
      set(discoveryCaption,word('status'))
      set(discoveryStatus,!connected?t('Offline'):!s.enabled?txt('paused'):sourceLine(d))
    }
    warning.hidden=!fault
    if(fault&&warning.lang!==locale()){
      warning.lang=locale();warning.replaceChildren()
      add(warning,'span',word('notLoaded'))
      btn(warning,word('retry'),()=>refresh(query))
    }
    if(tab==='events'){
      const working=actors.filter(a=>connected&&s.phase==='running'&&isWorking(s.agents[a].task))
      const detail=a=>connected?task(s.agents[a].task):t('Offline')
      updateMap(working,filter,detail)
      set(panelTitle,word('pathways'))
      set(toChart,word('progress')+' ↗')
      const names=filter!=='All'?[filter]:working
      set(underMap,names.length?names.map(a=>a+' · '+detail(a)).join('   /   '):connected?txt(s.phase==='running'?'active':s.phase):t('Offline'))
    }
    const stamp=view==='playback'&&loaded?'film':archiveVersion+'-'+fault
    const key=[view,locale(),stamp,view==='sources'?d?.time:null].join(':')
    if(active!==key){
      active=key
      if(isExtra)redraw()
      else {stop?.();stop=null;syncTape=null}
    }
  }
  return {update,completed,sources:()=>data.sources,showReplay:cycle=>{record=cycle;active='';select('playback')},suspend:()=>{stop?.();stop=null;syncTape=null;active=''}}
}
