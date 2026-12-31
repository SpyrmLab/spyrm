// SPDX-License-Identifier: MIT
import {t,locale,number} from './i18n.mjs'
import {icon} from './icons.mjs'
import {agentText} from './lang/agents.mjs'
import {teamText} from './lang/team.mjs'
import {createLens,word,duration,actors as names} from './agents-observe.mjs'
import {localLabel} from './play-labels.mjs'
import {drawTrace} from './trace.mjs'

const $=id=>document.getElementById(id)

const languages=['en','es','fr','de','pt','ja','ko','zh','id']
const tr=key=>teamText[key]?.split('|')[languages.indexOf(locale().slice(0,2))]??t(key)
const displayLabel=label=>locale()==='id-ID'&&typeof label==='string'?localLabel(label,'id'):label
const title=id=>{
  if(!id)return ''
  const builtIn={inbox:'Support inbox',tools:'Tool router',travel:'Travel desk'}[id]
  return t(builtIn||s?.titles?.[id]||lens?.sources().find(src=>src.id===id||src.key===id)?.name||id)
}
const txt=id=>agentText[id]?.split('|')[languages.indexOf(locale().slice(0,2))]??word(id)??tr(id)
let timeFormat,percentFormat,formattedLocale
function prepareFormats(){
  const lang=locale()
  if(formattedLocale===lang)return
  timeFormat=new Intl.DateTimeFormat(lang,{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})
  percentFormat=new Intl.NumberFormat(lang,{maximumFractionDigits:1})
  formattedLocale=lang
}
function pct(n){prepareFormats();return percentFormat.format(n*100)+'%'}
function action(id,dataset,topics){
  if(!id)return ''
  const choice=id.match(/^(.+)_(balanced|safe)$/)
  if(!choice)return txt(id)
  const field=choice[1].match(/^field_([a-z])$/)
  const source=field&&topics?.[field[1].charCodeAt(0)-97]
  const topic=source?t(source):title(field?dataset:choice[1])
  return [topic,txt(choice[2])].filter(Boolean).join(' · ')
}
function clock(ms){
  prepareFormats()
  const stamp=new Date(ms)
  return Number.isFinite(stamp.getTime())?timeFormat.format(stamp):'—'
}
const set=(el,value)=>{if(el.textContent!==value)el.textContent=value}
const hide=(el,value)=>{if(el.hidden!==value)el.hidden=value}
function el(parent,tag,content,cls){
  const n=document.createElement(tag)
  if(content!=null)n.textContent=content
  if(cls)n.className=cls
  parent.append(n)
  return n
}
function button(parent,label,click){
  const b=el(parent,'button',label)
  b.type='button';b.onclick=click
  return b
}
function label(id,kind,str){
  const b=$(id)
  if(b.dataset.label===str)return
  b.dataset.label=str;b.innerHTML=icon(kind);b.append(document.createTextNode(str))
}
let s,online=false,foreground=false,view='events',filter='All'
let lens,controller,activeCycle=0,shown='',lastSeq=-1,traceKey='',bioKey=''
const isWorking=k=>['thinking','fit','test','audit','prepare','prioritize','probe','admit','baseline','profile','searching','selecting','collecting','validating'].includes(k)
const task=k=>txt(k==='prioritize'?'priority':k)
function info(e){
  const bits=[]
  if(e.action)bits.push(action(e.action,null,e.topics))
  if(e.label&&Number.isFinite(e.missed))bits.push(displayLabel(e.label)+' · '+word('mistakes')+' '+number(e.missed)+' / '+number(e.total))
  if(e.mode)bits.push(t(e.mode))
  if(e.name)bits.push(t(e.name))
  if(Number.isFinite(e.count))bits.push(number(e.count))
  if(e.total&&Number.isFinite(e.done))bits.push(number(e.done)+' / '+number(e.total))
  if(Number.isFinite(e.rows))bits.push(number(e.rows)+' '+tr('rows').toLowerCase())
  if(e.accuracy!=null)bits.push(pct(e.accuracy))
  if(e.ms)bits.push(duration(e.ms,2))
  if(e.topics?.length&&!e.action){
    bits.push(e.topics.map(name=>t(name)).join(', '))
    if(e.options)bits.push(txt('balanced')+' / '+txt('safe'))
  }else if(e.options)bits.push(e.options.map(option=>action(option)).join(' · '))
  if(e.problem)bits.push(e.problem)
  return bits.join('  ·  ')
}
function lastChoice(a){
  const choice=a.last
  const known=s.history.find(h=>h.cycle===choice.cycle)
  const chosen=s.log.find(e=>e.actor===a.actor&&e.task==='chose'&&e.cycle===choice.cycle)
  return action(choice.action,known?.dataset||(choice.cycle===s.cycle?s.dataset:null),known?null:chosen?.topics)
}
export function select(tab,actor='All',scroll=false){
  controller?.selected?.(tab,actor)
  view=tab;filter=actor;lastSeq=-1;shown='';traceKey='';bioKey=''
  details()
  if(scroll)$('observations').scrollIntoView({block:'start',behavior:document.body.classList.contains('calm')?'instant':'smooth'})
}
function setupRoster(){
  for(const actor of names){
    const row=button($('crew'),'',()=>select('events',actor,true))
    row.dataset.actor=actor
    el(row,'i');el(row,'strong',actor)
    el(row,'span');el(row,'em');el(row,'small')
    el($('crew-progress'),'i').dataset.actor=actor
  }
}
function markers(running){
  const dock=$('docking'),places=$('stations')
  if(!running){
    if(dock.dataset.training==='autonomy'){
      delete dock.dataset.training
      places.setAttribute('aria-hidden','true')
      places.hidden=true;places.classList.remove('team-stations')
    }
    return
  }
  if(places.dataset.key!=='autonomy'){
    places.replaceChildren()
    places.dataset.key='autonomy'
    places.dataset.index='2'
    for(const name of names.slice(1)){
      const tag=el(places,'span')
      tag.dataset.actor=name
      const marker=button(tag,'',()=>select('events',name,true))
      el(marker,'b',name)
    }
  }
  places.removeAttribute('aria-hidden')
  places.hidden=false;places.classList.add('team-stations')
  for(const tag of places.children){
    const a=s.agents[tag.dataset.actor]
    tag.dataset.state=isWorking(a.task)?'working':'waiting'
    tag.firstElementChild.title=tag.dataset.actor+' · '+task(a.task)
  }
  dock.dataset.training='autonomy'
  dock.dataset.pass=String(s.completed)
}
function trend(parent,values){
  if(!values?.length){
    if(parent.firstChild){parent.replaceChildren();delete parent.dataset.lang;parent.removeAttribute('title')}
    return
  }
  const key=values.join(',')
  if(parent.firstChild?.dataset.points===key)return
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  const line=document.createElementNS(svg.namespaceURI,'polyline')
  const lo=Math.min(...values),span=Math.max(.03,Math.max(...values)-lo)
  line.setAttribute('points',values.map((v,i)=>i*7+','+(18-15*(v-lo)/span)).join(' '))
  svg.dataset.points=key
  svg.setAttribute('viewBox','-1 0 '+(values.length*7-5)+' 21')
  svg.setAttribute('aria-hidden','true')
  svg.append(line)
  parent.replaceChildren(svg)
}
function roster(){
  const running=s.enabled&&s.phase==='running'&&online
  const last=s.history[0]
  const id=s.dataset||(!running&&last?.dataset)
  $('autopilot').dataset.status=running?'busy':online?s.phase:'offline'
  set($('crew-state'),!online?t('Offline'):running?txt('live'):txt(s.phase))
  const recovering=controller.controls&&s.problem==='memory'
  set($('crew-cycle'),recovering?'':txt('cycle')+' '+number(s.cycle))
  set($('crew-title'),controller.heading?.()??txt('auto'))
  const currentSource=['searching','selecting','collecting','validating'].includes(s.discovery?.status)&&running
  set($('crew-name'),recovering?'':currentSource?s.discovery.name?t(s.discovery.name):txt(s.discovery.status):title(id)||txt('priority'))
  set($('crew-count'),!online?t('Offline'):running?s.completed+' / 6  '+txt('decisions').toLowerCase():
      s.next&&s.enabled?txt('next')+'  '+clock(s.next):txt('off'))
  for(const [i,name] of names.entries()){
    const a=s.agents[name],row=$('crew').children[i],stage=$('crew-progress').children[i]
    const done=a.last?.cycle===s.cycle
    const active=running&&isWorking(a.task)
    stage.dataset.step=active?'current':done&&s.enabled?'done':''
    row.dataset.state=active?'working':''
    const summary=last?.cycle===s.cycle&&s.phase==='scheduled'&&online
    const measured=s.log.find(e=>e.actor===name&&e.cycle===s.cycle&&e.task==='measured')
    const chosen=a.last?lastChoice(a):''
    const sub=done&&(summary||['candidate','slice','prepared'].includes(a.task))?chosen:txt('role'+name)
    trend(row.children[3],s.curves?.[name])
    if(s.curves?.[name]?.length&&row.children[3].dataset.lang!==locale()+row.children[3].firstChild.dataset.points){
      row.children[3].dataset.lang=locale()+row.children[3].firstChild.dataset.points
      row.children[3].title=t('Validation accuracy')+' · '+s.curves[name].map(pct).join(' → ')
    }
    set(row.children[2],sub)
    const decision=last?.rows.find(e=>e.reason==='promoted')||last?.before
    const result=summary?(name==='Echo'?txt(last.improved?'promoted':'retained'):
      name==='Pip'?(last.sliceSize?decision.slice+' / '+last.sliceSize:'—'):name==='Kip'?(last.stressSize?decision.stress+' / '+last.stressSize:'—'):
      pct(last.rows[i-2].accuracy)):''
    const state=!online?t('Offline'):result?result:a.task==='thinking'?task('thinking'):
      a.task==='queued'&&measured?t('Validation')+' '+pct(measured.accuracy)+' · '+txt('queued'):
      a.task==='candidate'?pct(a.accuracy):
      (a.task==='collecting'||a.task==='fit')&&a.total&&Number.isFinite(a.done)?number(a.done)+' / '+number(a.total):task(a.task)
    set(row.lastElementChild,state)
    row.title=txt('role'+name)+' · '+(summary?(name==='Pip'?txt(last.actions.Pip):name==='Kip'?txt('stress'):t('Validation'))+' · ':'')+state+(chosen?' · '+chosen:'')
  }
  const problem=$('crew-problem')
  problem.hidden=!s.problem
  if(s.problem)set(problem,recovering?txt('recovery'):(s.enabled?txt('error'):txt('paused'))+' · '+s.problem)
  label('crew-activity','pulse',controller.controls?tr('events'):word('observatory'))
  document.body.classList.toggle('crew-busy',running)
  markers(running)
}
function activity(rebuild){
  const bio=$('ob-bio'),lines=$('ob-lines'),a=s.agents[filter]
  const key=[locale(),filter,s.cycle,a?.time,online,s.phase,s.history[0]?.cycle].join('-')
  if(key!==bioKey||rebuild){
    bioKey=key;bio.replaceChildren()
    if(a){
      bio.dataset.actor=filter
      el(bio,'b',filter+' · '+txt('role'+filter))
      el(bio,'span',online?task(a.task):t('Offline'))
      if(a.last)el(bio,'span',txt('idle')+' · '+lastChoice(a)+'   /   '+clock(a.last.time))
      el(bio,'small',txt('decisions')+' '+number(a.decisions)+(a.thread?'   /   CPU #'+a.thread:''))
    }else{
      const last=s.history[0]
      delete bio.dataset.actor
      el(bio,'b',txt('agents')+'  /  06')
      if(last){
        el(bio,'span',txt('cycle')+' '+last.cycle+' · '+title(last.dataset))
        el(bio,'strong',last.test.correct+' / '+last.test.total+'  '+t('Test accuracy'))
        button(bio,tr('benchmark')+' ↗',()=>select('benchmark'))
      }else el(bio,'span',txt('note'))
    }
  }
  // Reading scrollTop on the first frame forces layout of the whole lab.
  const reset=rebuild||lastSeq<0||s.seq<lastSeq
  const first=lines.firstElementChild
  if(reset)lastSeq=-1
  if(lastSeq===s.seq)return
  const initial=!reset&&first?lines.scrollTop:0
  const frag=document.createDocumentFragment()
  for(const e of s.log.filter(e=>e.seq>lastSeq&&(filter==='All'||filter===e.actor))){
    const row=el(frag,'div',null,'ob-line');row.dataset.actor=e.actor
    const time=el(row,'time',clock(e.time))
    if(time.textContent!=='—')time.dateTime=new Date(e.time).toISOString()
    el(row,'b',e.actor)
    el(row,'span',task(e.task))
    el(row,'small',info(e)||txt('cycle')+' '+e.cycle)
    row.title=txt('cycle')+' '+e.cycle+(e.thread?' · CPU #'+e.thread:'')
  }
  if(reset){
    lines.replaceChildren(frag)
    if(first)lines.scrollTop=0
  }else lines.prepend(frag)
  while(lines.childElementCount>96)lines.lastElementChild.remove()
  // A reader below the newest event should keep the same rows in view.
  // scrollHeight alone misses new rows when the oldest ones are trimmed.
  if(!reset&&first&&first!==lines.firstElementChild){
    if(initial<3||first.parentElement!==lines)lines.scrollTop=0
    else lines.scrollTop=initial+first.offsetTop-lines.firstElementChild.offsetTop
  }
  lastSeq=s.seq
}
function benchmark(refresh){
  const host=$('ob-results')
  const history=lens.completed()
  const h=history.find(x=>x.cycle===activeCycle)||history[0]
  const key=locale()+'-'+h?.cycle+'-'+history[0]?.cycle+'-'+history.length
  if(!refresh&&host.dataset.key===key)return
  host.dataset.key=key
  host.replaceChildren()
  if(!h){el(host,'p',txt('noData'));return}
  const hero=el(host,'div',null,'ob-result')
  const name=el(hero,'div')
  const choice=h.improved?h.chosen:txt('previous')
  const picked=h.rows.find(r=>r.reason==='promoted')||h.before
  el(name,'b',title(h.dataset)+' · '+choice)
  el(name,'small',txt('cycle')+' '+h.cycle+'  /  '+duration(h.duration)+'  /  '+txt(h.goal))
  const test=el(hero,'div')
  el(test,'strong',h.test.correct+' / '+h.test.total+'  ·  '+pct(h.test.accuracy))
  el(test,'small',h.test.fresh?t('Test accuracy'):txt('unchanged'))
  const gain=el(hero,'div')
  el(gain,'strong',h.before.correct+' → '+picked.correct+' / '+picked.total)
  el(gain,'small',t('Validation'))
  const controls=el(hero,'div')
  const picker=el(controls,'select');picker.setAttribute('aria-label',txt('cycle'))
  for(const e of history){
    const o=el(picker,'option','#'+e.cycle+' · '+title(e.dataset)+' · '+txt(e.improved?'promoted':'retained'))
    o.value=e.cycle;o.selected=e===h
  }
  picker.onchange=()=>{activeCycle=+picker.value;benchmark(true)}
  if(h.events?.length)button(controls,word('playback')+' ↗',()=>lens.showReplay(h.cycle))
  if(controller.inspect)button(controls,txt('inspect')+' ↗',()=>controller.inspect(h.id))
  el(host,'p',word('splitGuide'),'lens-guide')
  if(h.weak?.errors){
    const audit=el(host,'div',null,'lens-diagnosis')
    audit.dataset.actor='Kip'
    el(audit,'b','Kip · '+word('weak'))
    el(audit,'strong',displayLabel(h.weak.label)).title=h.weak.label
    el(audit,'small',word('mistakes')+'   '+number(h.weak.errors)+' / '+number(h.weak.total))
  }
  const wrap=el(host,'div',null,'ob-scroll'),table=el(wrap,'table')
  const row=el(el(table,'thead'),'tr')
  for(const heading of [txt('agents'),txt('strategy'),t('Validation'),txt(h.actions.Pip),txt(h.actions.Kip),txt('lost'),tr('decision')])el(row,'th',heading)
  const body=el(table,'tbody')
  for(const [i,r] of [h.before,...h.rows].entries()){
    const line=el(body,'tr')
    const name=i?names[i+1]:txt('previous')
    line.dataset.won=r===picked?'yes':''
    for(const value of [name,i?action(h.actions[name]):t(r.mode),r.correct+'/'+r.total,h.sliceSize?r.slice+'/'+h.sliceSize:'—',
      h.stressSize?r.stress+'/'+h.stressSize:'—',r.lost??'—',r.reason?txt(r.reason):'—'])el(line,'td',value)
  }
  controller.verify?.(host,h)
  const play=el(host,'a',word('tryModel')+' ↗','lens-link')
  play.href='/playground.html?dataset='+encodeURIComponent(h.dataset)
  const falseAccepts=h.test.unknown?'   ·   '+t('False accepts')+'  '+h.test.unknownSent+' / '+h.test.unknown:''
  el(host,'p',word('centroid')+' '+pct(h.test.baseline)+' (n = '+number(h.test.total)+')'+falseAccepts+'   ·   '+tr('choices'))
}
function network(rebuild){
  const host=$('ob-trace')
  const snap=filter==='All'?Object.entries(s.samples).filter(([,item])=>item?.sample).sort((a,b)=>b[1].time-a[1].time)[0]:[filter,s.samples[filter]]
  const [name,x]=snap||[]
  const key=[locale(),name,x?.time,s.cycle].join('-')
  if(!rebuild&&traceKey===key)return
  traceKey=key
  set($('ob-origin'),x?name+'  ·  '+t(x.sample.mode)+'  ·  '+t('Training row {0}',1)+'  /  '+clock(x.time):txt('noData'))
  drawTrace(host,x?.sample||null)
}
function details(){
  if(!s)return
  const key=[view,locale(),filter].join('-')
  const rebuild=shown!==key
  shown=key
  if(rebuild){
    set($('ob-kicker'),'Echo + 5   /   Qwen 3.5   /   CPU')
    set($('ob-title'),word('observatory'))
    $('ob-lines').setAttribute('aria-label',txt('events'))
    const tabs=$('ob-tabs'),filters=$('ob-filters')
    const focused=document.activeElement
    const prev=tabs.contains(focused)?'view':filters.contains(focused)?'actor':''
    tabs.replaceChildren();filters.replaceChildren()
    for(const tab of ['events','progress','playback','benchmark','network','sources','daily']){
      const b=button(tabs,txt(tab),()=>select(tab))
      b.setAttribute('aria-pressed',view===tab)
      b.dataset.view=tab
    }
    filters.hidden=!['events','network'].includes(view)
    const by=view==='events'?names:names.slice(2,5)
    if(!filters.hidden)for(const name of ['All',...by]){
      const b=button(filters,name==='All'?tr('all'):name,()=>select(view,name))
      b.dataset.actor=name
      b.setAttribute('aria-pressed',filter===name)
    }
    if(prev==='view')tabs.querySelector('[aria-pressed=true]')?.focus({preventScroll:true})
    if(prev==='actor')filters.querySelector('[aria-pressed=true]')?.focus({preventScroll:true})
    if(view==='network')el(filters,'small').id='ob-origin'
    $('ob-activity').hidden=view!=='events'
    $('ob-results').hidden=view!=='benchmark'
    $('ob-trace').hidden=view!=='network'
    set($('ob-note'),txt('note'))
  }
  lens.update(s,view,filter,online)
  if(view==='events')activity(rebuild)
  if(view==='benchmark')benchmark(rebuild)
  if(view==='network')network(rebuild)
}
export function agentView(busy=false){
  foreground=busy
  if(!controller)return
  const visible=controller.controls?!!s?.available&&!controller.manual&&!busy:!!s
  document.body.classList.toggle('crew-view',visible)
  hide($('autopilot'),!visible);hide($('observations'),!visible)
  controller.controls?.({snapshot:s,online,visible,busy,label,txt})
  controller.status?.(s,online)
  if(!visible){
    lens?.suspend()
    document.body.classList.remove('crew-busy')
    markers(false)
    return
  }
  $('lab').setAttribute('aria-labelledby','crew-title')
  roster();details()
}
export function connectView(options){
  controller=options
  const {api,changed}=options
  lens=createLens({txt,task,info,title,action,clock,select,isWorking,api,
    paint:()=>{if(!$('observations').hidden)details()},
    inspectCycle:cycle=>{activeCycle=cycle;select('benchmark')}})
  document.addEventListener('spyrm:agent',e=>{
    if(!$('observations').hidden&&names.includes(e.detail?.actor))select('events',e.detail.actor,true)
  })
  setupRoster()
  $('crew-activity').onclick=()=>select('events','All',true)
  function offline(){
    online=false
    agentView(foreground)
  }
  function apply(snapshot){
    if(snapshot.offline)return offline()
    const prior=s
    if(prior&&snapshot.seq<prior.seq&&snapshot.cycle===prior.cycle&&online)return
    s=snapshot
    online=true
    agentView(foreground)
    if(prior&&s.history[0]&&prior.history[0]?.cycle!==s.history[0].cycle)changed?.(s.history[0].id)
  }
  // The visitor relay emits a named pulse every 15 seconds, even on
  // standby. A silently stalled connection must not look live forever.
  // The private lab sends comments instead and uses native reconnection.
  let feed,retry,watchdog
  function stop(){
    clearTimeout(retry)
    clearTimeout(watchdog)
    feed?.close()
    feed=null
  }
  function start(){
    stop()
    if(typeof EventSource==='undefined')return offline()
    const stream=feed=new EventSource(options.lesson?'/api/agents/events?lessons=1':'/api/agents/events')
    if(options.lesson)stream.addEventListener('lesson',event=>{
      if(feed!==stream||event.data.length>1024)return
      let packet
      try{packet=JSON.parse(event.data)}catch{return}
      if(packet&&Object.hasOwn(packet,'pulse'))options.lesson(packet)
    })
    let received=false
    function reconnect(delay){
      if(feed!==stream)return
      stop()
      offline()
      retry=setTimeout(start,delay)
    }
    function arm(){
      if(!options.pulses||feed!==stream)return
      clearTimeout(watchdog)
      watchdog=setTimeout(()=>reconnect(1000),45000)
    }
    if(options.pulses){
      arm()
      stream.addEventListener('pulse',()=>{if(received)arm()})
    }
    stream.onmessage=e=>{
      if(feed!==stream)return
      let snapshot
      try{snapshot=JSON.parse(e.data)}catch{return reconnect(20000)}
      if(!snapshot||(!snapshot.offline&&!snapshot.agents))return reconnect(20000)
      received=true
      arm()
      apply(snapshot)
    }
    stream.onerror=()=>{
      if(feed!==stream)return
      // A non-200 response at capacity permanently closes EventSource.
      if(stream.readyState===EventSource.CLOSED)return reconnect(20000)
      received=false
      offline()
    }
  }
  start()
  // After network recovery, only restart a dead or reconnecting stream.
  // Leave an open one alone, including an online relay waiting for data.
  window.addEventListener('online',()=>{
    if(!feed||feed.readyState!==EventSource.OPEN)start()
  })
  window.addEventListener('pagehide',stop)
  window.addEventListener('pageshow',e=>{
    if(e.persisted){
      if(options.pulses)offline()
      start()
    }
  })
  return {apply,refresh:()=>agentView(foreground)}
}
