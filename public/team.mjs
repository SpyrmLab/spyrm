// SPDX-License-Identifier: MIT
import {t,locale,number} from './i18n.mjs'
import {teamText} from './lang/team.mjs'
import {drawTrace} from './trace.mjs'

const $=id=>document.getElementById(id)
const actors=['Echo','Pip','Mist','Zip','Drift','Kip']
const roles=['compare','split','Words','Pieces','Mixed','validate']
const langs=['en','es','fr','de','pt','ja','ko','zh','id']
export const tr=key=>teamText[key]?.split('|')[langs.indexOf(locale().slice(0,2))]??t(key)
const pct=v=>v.toLocaleString(locale(),{style:'percent',maximumFractionDigits:1})
function set(el,str){if(el.textContent!==str)el.textContent=str}
function add(el,tag,text,cls){
  const item=document.createElement(tag)
  if(cls)item.className=cls
  if(text!=null)item.textContent=text
  el.append(item)
  return item
}
function button(el,label,act){
  const b=add(el,'button',label)
  b.type='button'
  b.onclick=act
  return b
}
function latest(team,actor,round){
  return team.events.findLast(e=>e.actor===actor&&(round==null||round===e.round))
}
function title(e){
  if(e.task==='search')return t(e.mode)+' · '+tr('fits')
  if(e.task==='fit')return t(e.mode)+' · '+t(e.state==='done'?'Validation':'Epoch')
  return tr(e.task)
}
function detail(e){
  switch(e.task){
    case 'split':return e.k?number(e.rows)+' × '+e.classes+'  ·  '+e.k+' × '+e.repeats+' × '+e.orders:''
    case 'diagnose':return e.rows?tr('cases')+' '+e.hard+'/'+e.rows+(e.row!=null?' · #'+(e.row+1):''):''
    case 'search':return e.done?number(e.done)+' / '+number(e.total)+' · '+pct(e.accuracy)+' · η '+e.rate:''
    case 'fit':return e.total?[e.done+'/'+e.total,e.accuracy!=null?pct(e.accuracy):'',e.epoch?t('Epoch')+' '+e.epoch:''].filter(Boolean).join(' · '):''
    case 'test':case 'accept':case 'retain':return e.rows?t(e.mode)+' · '+e.correct+'/'+e.rows:''
    case 'validate':return e.count?e.count+' × '+e.rows+' · '+tr('regression')+' '+e.lost:''
    case 'lock':return t(e.mode)+' · '+t('Epoch')+' '+e.epoch
    case 'compare':return tr('fits')+' '+number(e.total)
    default:return ''
  }
}
export function eventLine(e){
  return e.actor+' · '+title(e)+' · '+(detail(e)||tr(e.state))
}
let record,tab,actor,language,seq=-1,offline=false
function select(next,name='All'){
  tab=next;actor=name;seq=-1
  panel(record)
}
function visit(name){
  select('events',name)
  $('team-panel').scrollIntoView({block:'start',behavior:document.body.classList.contains('calm')?'instant':'smooth'})
}
export function showTeam(r,watching,displayName){
  const {team}=r,round=team.events.at(-1)?.round||0
  const progress=latest(team,'Echo',round)
  const finished=actors.slice(2,5).filter(name=>latest(team,name,round)?.curve).length
  let total=0,done=0
  const fractions=[]
  for(const name of actors.slice(2,5)){
    const last=team.events.findLast(e=>e.round===round&&e.actor===name&&e.task==='search'&&e.total)
    fractions.push(last?last.done/last.total:0)
    done+=last?.done||0
  }
  total=team.events.findLast(e=>e.task==='compare'&&e.round===round)?.total||0
  const label=tr('round')+' '+(round+1)+' / 3'
  const beacon=$('beacon')
  set(beacon.querySelector('b'),offline?t('Offline'):tr('lab'))
  set(beacon.querySelector('span > span'),label+' · '+displayName)
  const marker=document.querySelector('.record[data-training] .score')
  if(marker)set(marker,label)
  if(!watching){delete $('docking').dataset.training;return}
  set($('live-name'),displayName)
  set($('live-mode'),offline?t('Offline'):tr('lab'))
  set($('live').querySelector('strong'),offline?t('Offline'):t('Live'))
  set($('live-stage').firstElementChild,label)
  set($('live-stage').lastElementChild,total?number(done)+' / '+number(total)+' '+tr('fits').toLowerCase():tr('plan'))
  const bar=$('passes'),list=$('roster'),places=$('stations')
  bar.setAttribute('aria-valuemax',total||1);bar.setAttribute('aria-valuenow',done)
  if(places.dataset.key!=='team'){
    places.dataset.key='team';places.dataset.index='2'
    places.replaceChildren();list.replaceChildren();bar.replaceChildren()
    for(const [i,name] of actors.entries()){
      const b=button(list,'',()=>visit(name))
      b.dataset.actor=name
      add(b,'i');add(b,'b',name);add(b,'span');add(b,'small')
      if(i){
        const lane=add(places,'span')
        lane.dataset.actor=name
        add(lane,'b',name)
      }
    }
    for(const n of actors.slice(2,5))add(bar,'i').dataset.actor=n
  }
  for(const [i,v] of fractions.entries())bar.children[i].style.setProperty('--done',v)
  for(const [i,b] of [...list.children].entries()){
    const event=latest(team,actors[i],round)
    const state=offline?'offline':event?.state||'waiting'
    b.dataset.state=state
    const action=event?title(event):tr(roles[i])
    let result=state==='offline'?t('Offline'):tr(state)
    if(!offline&&event){
      if(event.task==='search'&&event.total)result=number(event.done)+' / '+number(event.total)
      else if(event.task==='fit'&&event.accuracy!=null)result=pct(event.accuracy)
      else if(event.task==='diagnose'&&event.rows)result=event.hard+' / '+event.rows
      else if(event.task==='split'&&event.k)result=event.k+' × '+event.repeats
      else if(event.task==='validate'&&event.count)result=event.count+' × '+event.rows
      else if(event.task==='compare')result=finished+' / 3'
      if(state==='done')result='✓ '+result
    }
    b.title=actors[i]+' · '+action+' · '+(offline?t('Offline'):tr(state))
    set(b.children[2],action)
    set(b.lastElementChild,result)
    if(i)places.children[i-1].dataset.state=state
  }
  const dock=$('docking')
  dock.dataset.training=r.id+'-team'
  dock.dataset.pass=String(progress?.seq??0)
}

export function disconnected(value){
  offline=value
  if(record?.status==='training'){
    showTeam(record,true,$('live-name').textContent)
    panel(record)
  }
}
// Show only complete validation curves from a single round. The final chart
// comes from the admitted checkpoint, which can belong to an earlier run.
export function fitSteps({team}){
  const round=team.events.findLast(e=>e.curve)?.round
  return team.events.filter(e=>e.curve&&e.round===round).flatMap(e=>e.curve)
}

export function ingest(r,{work,sample}){
  if(!r.team||!work||work.seq<=r.team.events.length)return
  r.team.events.push(work)
  if(sample)r.team.samples[work.actor]={seq:work.seq,sample}
}

function logView(r,reset){
  const host=$('team-records')
  if(reset){
    host.replaceChildren()
    host.scrollTop=0
  }
  const fresh=r.team.events.filter(e=>e.seq>seq&&(actor==='All'||actor===e.actor))
  const frag=document.createDocumentFragment()
  for(const e of fresh.reverse()){
    const row=add(frag,'div',null,'team-event')
    row.dataset.actor=e.actor
    add(row,'time',((e.time-r.started)/1000).toFixed(3)+'s')
    add(row,'b',e.actor)
    add(row,'span',title(e))
    add(row,'small',detail(e)||tr(e.state))
    row.title=tr('round')+' '+(e.round+1)+' · CPU #'+e.thread+(e.ms!=null?' · '+e.ms.toFixed(2)+' ms':'')
  }
  const anchored=host.scrollTop<3
  host.prepend(frag)
  if(anchored)host.scrollTop=0
}
function benchmarks(r){
  const host=$('team-compare'),team=r.team,study=team.study
  const key=[r.id,r.revision,r.status,locale(),team.events.filter(e=>e.bench).length].join('/')
  if(host.dataset.key===key)return
  host.dataset.key=key
  host.replaceChildren()
  if(study){
    const summary=add(host,'div',null,'team-result')
    const info=add(summary,'div')
    add(info,'strong',study.source==='memory'?tr('hold')+' · '+t(r.mode):t(r.mode)+' · '+tr('round')+' '+(study.source+1))
    add(info,'p',tr('score')+'  '+study.before.score.toFixed(3)+' → '+study.after.score.toFixed(3)+'   ·   '+tr('fits')+' '+number(study.fitCount))
    const test=add(summary,'div')
    add(test,'strong',r.report.correct+' / '+r.report.total+' · '+pct(r.report.accuracy))
    add(test,'p',t('Test accuracy')+' · '+t('Centroid baseline')+' '+pct(r.report.baseline))
    const verify=button(summary,tr('verify'),async()=>{
      verify.disabled=true
      set(verify,t('Running locally…'))
      try{
        const res=await fetch('/api/verify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:r.id})})
        const v=await res.json()
        if(!v.ok||v.revision!==r.revision)throw Error(v.error||t('Model has changed. Refresh to try again.'))
        set(verify,'✓ '+tr('verified')+' · '+v.total)
      }catch(err){set(verify,err.message);verify.disabled=false}
    })
    verify.className='btn'
  }
  const rows=team.events.filter(e=>e.bench)
  if(!rows.length){add(host,'p',tr('waiting'));return}
  const wrapper=add(host,'div',null,'table-wrap')
  const table=add(wrapper,'table'),head=add(table,'thead')
  const header=add(head,'tr')
  for(const h of ['round','Model','Epoch','rate','replay','Validation','score','decision'])add(header,'th',tr(h))
  const body=add(table,'tbody')
  for(const e of rows)for(const c of e.bench){
    const row=add(body,'tr')
    row.dataset.decision=c.decision
    for(const val of [e.round+1,t(c.mode),c.epoch,c.rate,pct(c.replay),c.correct+'/'+c.total,c.score.toFixed(3),
      tr(c.decision)+(c.lost?' · '+c.lost:'')])add(row,'td',val)
  }
  add(host,'p',tr('choices'),'note')
  if(r.revision)add(host,'p',t('Replayed after edits. Use a fresh test split for independent evidence.'),'note')
}
export function panel(r){
  const panel=$('team-panel')
  panel.hidden=!r?.team
  $('see-team').hidden=!r?.team||r.status==='training'
  if(!r?.team){record=null;return}
  const running=r.status==='training'
  const changed=record?.id!==r.id
  if(changed||language!==locale()||record?.status!==r.status){
    language=locale()
    if(changed){tab=running?'network':r.team.study?'benchmark':'events';actor='All'}
    seq=-1
    $('team-tabs').replaceChildren()
    for(const name of ['network','events','benchmark']){
      const b=button($('team-tabs'),tr(name),()=>select(name))
      b.dataset.view=name
    }
    set($('see-team'),tr('record')+' ↓')
    $('see-team').onclick=()=>{select(r.team.study?'benchmark':'events');panel.scrollIntoView({block:'start',behavior:'smooth'})}
  }
  record=r
  const {team}=r
  set($('team-overline'),'Echo + 5   /   '+tr('memory')+' '+team.generation+(team.parent?'   ←   '+team.parent.slice(0,8):''))
  set($('team-title'),running?(offline?t('Offline'):tr('lab')):tr('record')+' · '+t(r.status))
  for(const b of $('team-tabs').children)b.setAttribute('aria-pressed',String(tab===b.dataset.view))
  $('team-trace').hidden=tab!=='network'
  $('team-compare').hidden=tab!=='benchmark'
  $('team-records').hidden=tab!=='events'
  const bar=$('team-bar')
  if(seq<0){
    bar.replaceChildren()
    const filters=tab==='network'?['All','Echo','Mist','Zip','Drift']:['All',...actors]
    if(tab!=='benchmark')for(const a of filters){
      const b=button(bar,a==='All'?tr('all'):a,()=>select(tab,a))
      b.dataset.actor=a
      b.setAttribute('aria-pressed',String(actor===a))
    }
    if(tab==='network')add(bar,'small')
  }
  if(tab==='events')logView(r,seq<0)
  if(tab==='benchmark')benchmarks(r)
  if(tab==='network'){
    const snap=actor==='All'?Object.values(team.samples).sort((a,b)=>b.seq-a.seq)[0]:team.samples[actor]
    const el=$('team-trace')
    if(!snap){
      set(bar.lastElementChild,tr('waiting'))
      drawTrace(el,null)
    }else if(seq<0||snap.seq>seq){
      const e=team.events[snap.seq-1]
      set(bar.lastElementChild,e.actor+' · '+tr('round')+' '+(e.round+1)+' · '+t('Training row {0}',number(e.row+1))+' · '+(e.task==='search'?tr('fold')+' '+e.fold+' · '+tr('order')+' '+e.order:t('Epoch')+' '+(e.epoch??e.done)))
      drawTrace(el,snap.sample)
    }
  }
  seq=team.events.length
}
