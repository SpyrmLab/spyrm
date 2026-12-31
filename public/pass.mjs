// SPDX-License-Identifier: MIT
import {shell} from './locale-shell.mjs'
import {passCopy} from './lang/pass.mjs'
import {localLabel} from './play-labels.mjs'
import {predict} from './predictor.mjs'
import {examine} from './field-test.mjs'
import {checkedModel} from './play-models.mjs'

const {t,$,lang}=shell(passCopy)
const message=$('message'),choice=$('preference')
const valid=id=>typeof id==='string'&&/^[a-f0-9]{32}$/.test(id)
const link=id=>'/pass.html?job='+id
const label=value=>value==='oos'?t('review'):localLabel(value,lang.value)
const format=n=>new Intl.NumberFormat(document.documentElement.lang,{style:'percent',maximumFractionDigits:1}).format(n)
const option=name=>name==='Auto'?t('auto'):name+' · '+t(({Mist:'Words',Zip:'Pieces',Drift:'Mixed'})[name])
function node(tag,text,cls=''){
  const el=document.createElement(tag)
  el.textContent=text
  el.className=cls
  return el
}
let status={},job,archive=false,pending=false,feedback='',current=-1
function access(){
  if(status.enabled!==true)return
  const open=status.open===true&&!pending&&location.protocol==='https:'
  $('admission').hidden=false
  choice.disabled=$('request').disabled=!open
  for(const o of choice.options)o.textContent=option(o.value)
  $('contract').textContent=status.token
  $('chain').textContent=status.chainId
  $('minimum').textContent=status.minimum
  $('snapshot').textContent=status.snapshot+' · '+status.week+' UTC'
  $('answer').textContent=feedback?t(feedback):open?'':t(status.open?'offline':'capacity')
}
$('request').onclick=async()=>{
  if(pending||!status.enabled||!status.open||$('request').disabled)return
  pending=true;feedback='requesting';access()
  try{
    const {requestPass}=await import('./pass-wallet.mjs')
    const {id}=await requestPass(status,choice.value)
    if(!valid(id))throw Error('offline')
    location.assign(link(id))
  }catch(error){
    feedback=['wallet','network','rejected','ineligible','quota','capacity'].includes(error.message)?error.message:'offline'
    pending=false;access()
  }
}
function activity(){
  const p=job.progress
  $('activity').hidden=false
  $('job').textContent=t(job.status==='failed'?'interrupted':job.status)
  $('job-id').textContent='#'+job.id.slice(0,8)
  $('permalink').href=link(job.id)
  $('stage').textContent=p?[p.actor,t(p.stage),p.step+' / '+p.total].join(' · '):''
  $('steps').hidden=!p||!p.total
  if(p?.total){$('steps').max=p.total;$('steps').value=p.step}
  $('previous').href=valid(status.latest)?link(status.latest):'/pass.html?archive'
}
function log(){
  const {events,report}=job
  if(!events?.length)return
  $('timeline').hidden=false
  $('strategy').textContent=t('specialist')+' · '+option(report.preference||'Auto')
  $('splits').textContent=[t('training')+' '+report.trainCount,t('validation')+' '+report.validationCount,
    t('testing')+' '+report.test.total].join(' · ')
  // Show each contiguous stage's last recorded count, including repeats.
  const rows=events.filter((e,i)=>e.step>0&&(e.actor!==events[i+1]?.actor||e.stage!==events[i+1]?.stage))
  $('events').replaceChildren(...rows.map(e=>{
    const row=node('div','')
    row.append(node('strong',e.actor),node('span',t(e.stage)),node('span',e.step+' / '+e.total),node('small','+'+(e.time-job.created)+' ms'))
    return row
  }))
}
function results(){
  const {report:r,baseline,challenger}=job
  $('source').textContent=t(archive?'archived':'completed')
  const date=new Date(job.finished)
  $('date').dateTime=date.toISOString()
  $('date').textContent=date.toLocaleString(document.documentElement.lang,{dateStyle:'medium',timeStyle:'short'})
  $('verdict-title').textContent=t(r.pass?'passed':'missed')
  $('name-a').textContent=(r.baselineSource==='builtin'?'Zip · ':'')+t(baseline.mode)
  $('name-b').textContent=r.actor+' · '+t(challenger.mode)
  const rows=[
    ['correctCount','correct','total'],['known','routed','inScope'],['wrong','wrong','inScope'],
    ['held','held','inScope'],['falseForwards','falseForwards','outside']
  ]
  const [a,b]=r.test.checkpoints
  const unmet=rows.filter(([,key])=>{
    if(key==='held')return false // Diagnostic only, outside the four pass criteria.
    if(key==='wrong')return b.wrong>a.wrong
    if(key==='falseForwards')return b.falseForwards>=a.falseForwards
    return b[key]<a[key]
  })
  $('reason').hidden=!unmet.length
  $('reason').textContent=[t('unmet'),...unmet.map(([label,k])=>t(label)+' ('+a[k]+' → '+b[k]+')')].join(' · ')
  $('results').tBodies[0].replaceChildren(...rows.map(([key,n,d])=>{
    const tr=node('tr',''),th=node('th',t(key))
    th.scope='row';tr.append(th)
    for(const c of r.test.checkpoints){
      const td=node('td',c[n]+' / '+r.test[d]),bar=node('span','')
      bar.style.setProperty('--ratio',c[n]/r.test[d])
      td.append(bar);tr.append(td)
    }
    return tr
  }))
  log()
  examples()
  compare()
  $('workbench').hidden=false
}
function examples(){
  const {cases,checkpoints}=job.report.field
  $('field-count').textContent=checkpoints.map((c,i)=>(i?'B':'A')+' '+c.correct+'/'+cases.length).join(' · ')
  $('strip').replaceChildren()
  $('cases').replaceChildren()
  cases.forEach(({text,routes,expected},i)=>{
    const button=node('button',''),row=node('div',''),sample=node('button',text)
    const detail=routes.map((route,j)=>(j?'B':'A')+(route===expected?' ✓ ':' × ')+label(route))
    button.title=[text,...detail].join(' · ')
    button.setAttribute('aria-label',button.title)
    button.onclick=sample.onclick=()=>select(i,true)
    sample.lang='en'
    const prompt=node('div','')
    const target=node('small',t('expected')+' · '+label(expected))
    target.title=expected
    prompt.append(sample,target)
    row.append(prompt)
    routes.forEach((route,j)=>{
      const cls=route===expected?'hit':'miss'
      const result=node('span',detail[j],cls)
      result.title=route
      row.append(result)
      button.append(node('span',cls==='hit'?'✓':'×',cls))
    })
    $('strip').append(button)
    $('cases').append(row)
  })
}
function compare(){
  const q=message.value.trim()
  $('length').textContent=message.value.length+' / 512'
  const item=job.report.field.cases[current],routes=[]
  for(const [i,m] of [job.baseline,job.challenger].entries()){
    const card=$('models').children[i]
    const p=q?predict(q,m):null
    card.querySelector('strong').textContent=(i?'B · ':'A · ')+t(i?'challenger':'baseline')
    const prediction=card.querySelector('.prediction')
    prediction.textContent=p?label(p.route):'—'
    prediction.title=p?.route||''
    card.querySelector('.detail').textContent=p?(p.features?t('score')+' '+format(p.score):t('unseen'))+' · '+t('cut')+' '+format(m.cut):''
    routes.push(p?.route)
  }
  for(const [i,b] of [...$('strip').children].entries())b.setAttribute('aria-pressed',String(i===current))
  $('verdict').textContent=item?t('expected')+' · '+label(item.expected):q?t(routes[0]===routes[1]?'agree':'differ'):''
}
function select(i,focus){
  current=i
  message.value=i<0?'':job.report.field.cases[i].text
  compare()
  if(focus){message.focus({preventScroll:true});message.scrollIntoView({block:'center'})}
}
message.oninput=()=>{current=-1;compare()}
$('clear').onclick=()=>select(-1,true)
$('sample').onclick=()=>select((current+1)%job.report.field.cases.length,false)
function file(id,name,value){
  const el=$(id)
  el.download='spyrm-'+job.id+'-'+name+'.json'
  el.href=URL.createObjectURL(new Blob([JSON.stringify(value)],{type:'application/json'}))
}
async function completed(){
  const {baseline,challenger,report,events,id,created,finished}=job
  const pair=[baseline,challenger]
  pair.forEach((m,i)=>checkedModel(m,report.test.checkpoints[i],['docs','human','releases','status']))
  const field=await examine('tools',pair,predict)
  // Reproduce all public decisions before displaying a saved report.
  if(field.checkpoints.some((c,i)=>c.sha256&&c.sha256!==report.field.checkpoints[i].sha256)||
      JSON.stringify(field.cases)!==JSON.stringify(report.field.cases))throw Error('Mismatched experiment')
  current=Math.max(0,field.cases.findIndex(item=>item.routes[0]!==item.routes[1]))
  message.value=field.cases[current].text
  results()
  file('record','report',{...report,id,created,finished,events})
  file('file-a','baseline',baseline)
  file('file-b','candidate',challenger)
}
async function get(path){
  const r=await fetch(path,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(9000)})
  if(!r.ok)throw Error('Unavailable')
  return r.json()
}
async function observe(id){
  try{
    if(!archive&&!valid(id))throw Error('Invalid experiment')
    const data=await get(archive?'/pass-sample.json':'/lab-pass/jobs/'+id)
    if((!archive&&data.id!==id)||!['done','queued','running','failed'].includes(data.status))throw Error('Invalid response')
    job=data
    if(job.status==='done'){
      await completed()
      $('activity').hidden=true
    }else{
      activity()
      if(job.status!=='failed')setTimeout(()=>observe(id),document.hidden?5000:900)
    }
    $('notice').hidden=true
  }catch{
    job=null
    $('activity').hidden=$('workbench').hidden=true
    $('notice').hidden=$('retry').hidden=false
    $('notice').firstElementChild.dataset.text='failed'
    $('notice').firstElementChild.textContent=t('failed')
  }
}
$('retry').onclick=()=>location.reload()
window.addEventListener('spyrm-language',()=>{
  access()
  if(job?.status==='done'&&!$('workbench').hidden)results()
  else if(job)activity()
})
const query=new URLSearchParams(location.search)
status=await get('/lab-pass/status').catch(()=>({enabled:false}))
access()
const id=query.get('job')??(query.has('archive')?null:status.active||status.latest)
archive=id==null
await observe(id)
