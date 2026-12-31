// SPDX-License-Identifier: MIT
import {parseLesson,recipes,rounds,feedLabel} from './engine/arena.mjs'
import {predict} from './engine/features.mjs'
import {portableResult} from './engine/teach.mjs'
import {Arena} from './arena-pool.mjs'
import {chat} from './arena-chat.mjs'
import {compute} from './arena-compute.mjs'

const $=id=>document.getElementById(id)
const pages=document.documentElement.dataset.host==='pages'
const show=(id,str)=>{$(id).textContent=str}
const el=(name,value='')=>Object.assign(document.createElement(name),{textContent:value})
const pct=n=>(100*n).toFixed(1)+'%'
const count=metric=>metric.correct+'/'+metric.total
function save(name,value){
  const a=el('a')
  const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)+'\n'],{type:'application/json'}))
  a.href=url
  a.download=name
  a.click()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
$('theme').onclick=()=>{
  const root=document.documentElement
  root.dataset.theme=root.dataset.theme==='dark'?'light':'dark'
  globalThis.spyrmPrefs?.write('theme',root.dataset.theme)
  document.querySelector('[name="theme-color"]').content=root.dataset.theme==='dark'?'#060d18':'#f4fafb'
}
let result,active=0,busy=false,pool,sample='',dataset='',undo=[]
const workshop=chat($,()=>result)
const jobs=compute($,()=>result,save)
function navigate(){
  const hash=['#chat','#compute','#tools'].includes(location.hash)?location.hash:'#arena'
  for(const section of document.querySelectorAll('.view'))section.hidden='#'+section.id!==hash
  for(const link of document.querySelectorAll('nav a')){
    if(link.hash===hash)link.setAttribute('aria-current','page')
    else link.removeAttribute('aria-current')
  }
  if(hash==='#chat')workshop.open()
  if(hash==='#compute')jobs.open()
  if(hash==='#tools')import('./arena-tools.mjs').then(m=>m.openTools()).catch(()=>show('tool-status','Could not load tools. Reload Studio.'))
  document.title='Spyrm Studio · '+$(hash.slice(1)).querySelector('h1').textContent.slice(0,-1)
  scrollTo(0,0)
}
window.addEventListener('hashchange',navigate)
navigate()

function trace(parent,points){
  const ns='http://www.w3.org/2000/svg'
  const svg=document.createElementNS(ns,'svg')
  const path=document.createElementNS(ns,'polyline')
  svg.setAttribute('viewBox','0 0 96 32')
  svg.setAttribute('aria-hidden','true')
  const losses=points.map(p=>p.loss)
  const min=Math.min(...losses), span=Math.max(.01,Math.max(...losses)-min)
  path.setAttribute('points',losses.map((x,i)=>(i*8.5+1)+','+(28-24*(x-min)/span)).join(' '))
  path.setAttribute('fill','none')
  path.setAttribute('stroke','currentColor')
  path.setAttribute('stroke-width',2)
  svg.append(path)
  parent.replaceChildren(svg)
}
const rows=recipes.map(({name,title},id)=>{
  const btn=el('button')
  btn.type='button'
  btn.className='lane'
  btn.append(el('b',name),el('span',title),el('span'),el('span','–'),el('span','–'))
  for(const child of [...btn.children].slice(3))child.className='score'
  btn.onclick=()=>{active=id;inspect()}
  $('lanes').append(btn)
  return btn
})
function controls(){
  for(const id of ['rerun','teach'])$(id).disabled=busy
  for(const id of ['download','try','publish','edit','report'])$(id).disabled=busy||!result
  $('undo').disabled=busy||!undo[active]
  for(const row of rows)row.disabled=busy||!result
}
function test(){
  const text=$('query').value.trim()
  const box=$('verdict')
  box.replaceChildren()
  show('edit-status','')
  if(!text||!result)return
  const votes=result.lanes.map(run=>predict(text,run.model))
  const {route,best,score}=votes[active]
  const support=votes.filter(x=>x.route===route).length
  box.append(el('strong',route==='oos'?'Human review':route),
    el('div',support+'/6 agree · '+pct(score)+' top score for '+best))
  const list=el('details')
  list.append(el('summary','All predictions'))
  votes.forEach((v,id)=>list.append(el('div',recipes[id].name+' · '+(v.route==='oos'?'Review':v.route)+' · '+pct(v.score))))
  box.append(list)
}
$('epoch').max=rounds
$('epoch').oninput=()=>{
  const run=result.lanes[active]
  const point=run.curve[Number($('epoch').value)-1]
  show('trace-label',recipes[active].name+' · epoch '+point.epoch+' / '+rounds)
  show('point','Validation '+count(point)+' · loss '+point.loss.toFixed(4)+' · utility '+point.score.toFixed(3)+' · replayed '+point.rehearsed)
}
function inspect(message=''){
  controls()
  if(!result)return
  const {lanes,winner,split}=result
  lanes.forEach(({best,report,curve,model},id)=>{
    const b=rows[id]
    b.classList.toggle('new',winner===id)
    b.setAttribute('aria-pressed',id===active)
    b.title=recipes[id].title+' · checkpoint '+best.epoch+' · validation loss '+best.loss.toFixed(4)
    trace(b.children[2],curve)
    b.children[3].textContent=count(best)
    b.children[4].textContent=count(report)+(model.memory.length?'*':'')
    b.setAttribute('aria-label',[recipes[id].name,recipes[id].title,id===winner?'Original winner':'',
      'validation '+count(best),'test '+count(report)].join(' '))
  })
  const {best,report,model}=lanes[active]
  $('timeline').hidden=false
  $('epoch').value=best.epoch
  show('checkpoint','Selected epoch '+best.epoch)
  $('epoch').oninput()
  const edits=model.memory.length
  $('suggest').hidden=dataset!=='Support inbox'||active!==3||edits>0
  show('picked',recipes[active].name+' · '+recipes[active].title)
  show('badge',edits?edits+' edits *':active===winner?'Winner':'Epoch '+best.epoch)
  const metric=(label,value)=>{
    const item=el('span')
    item.append(el('b',value),label)
    return item
  }
  $('metrics').replaceChildren(metric('Test accuracy',pct(report.accuracy)),metric('Sent to review',report.review))
  $('target').replaceChildren(...model.labels.map(l=>new Option(l,l)))
  $('edits').hidden=false
  $('audit').hidden=false
  test()
  show('edit-status',message)
  const failures=report.details.filter(row=>row.route!==row.label)
  show('caption',recipes[active].name+' · '+count(report)+' correct. '+failures.length+' missed. '+
    (edits?'* Test results reflect edits. Use new data for a fresh evaluation.':'Original held-out results.')+
    ' “oos” means review.')
  const cases=$('cases')
  cases.replaceChildren()
  const add=(text,label,route)=>{
    const line=el('div')
    line.className='case'
    line.append(el('span',text),el('span',label),el('span',route))
    cases.append(line)
  }
  if(failures.length)add('Message','Expected','Predicted')
  for(const {text,label,route} of failures)add(text,label,route)
  show('dataset',dataset)
  show('counts',split.train.length+' train  /  '+split.val.length+' validation  /  '+split.test.length+' test')
}

async function start(split,title){
  if(busy)return
  busy=true
  controls()
  $('stop').hidden=false
  $('timeline').hidden=$('audit').hidden=$('edits').hidden=true
  $('events').replaceChildren()
  show('dataset',title)
  show('counts','12 epochs per agent')
  show('status','Training in this tab')
  show('picked','Selecting a checkpoint')
  show('badge','')
  show('verdict','')
  show('metrics','Waiting for all six validation runs.')
  const curves=rows.map(row=>{
    row.classList.remove('new')
    row.removeAttribute('aria-pressed')
    row.removeAttribute('aria-label')
    row.title=''
    row.children[2].textContent='Queued'
    row.children[3].textContent=row.children[4].textContent='–'
    return []
  })
  const startTime=performance.now()
  pool=new Arena()
  try{
    const contest=await pool.run(split,(id,stage,point)=>{
      const line=rows[id]
      const series=curves[id]
      const now=Math.round(performance.now()-startTime)
      let action=stage
      if(point){
        series.push(point)
        trace(line.children[2],series)
        line.children[3].textContent=count(point)
        action='Epoch '+point.epoch+' · loss '+point.loss.toFixed(4)+' · validation '+count(point)
      }else if(!series.length)line.children[2].textContent=stage
      else line.children[4].textContent=stage==='Testing'?'…':'–'
      $('events').prepend(el('li',now+' ms · '+recipes[id].name+' · '+action))
    })
    result=contest
    dataset=title
    active=contest.winner
    undo=[]
    show('status','Complete · '+Math.round(performance.now()-startTime)+' ms')
    workshop.refresh()
  }catch(e){
    show('status',e.message+(result?' Previous contest restored.':''))
    if(!result){
      show('metrics','No checkpoint saved.')
      for(const row of rows)row.children[2].textContent='–'
    }
  }finally{
    busy=false
    $('stop').hidden=true
    inspect()
  }
}
$('stop').onclick=()=>pool.cancel()
$('rerun').onclick=()=>result?start(result.split,dataset):load()
$('teach').onclick=()=>{$('lesson').showModal();show('lesson-error','')}
$('close').onclick=()=>$('lesson').close()
$('clear').onclick=()=>{$('rows').value='';$('rows').focus()}
$('restore').onclick=()=>{$('rows').value=sample}
$('upload').onchange=async e=>{
  const file=e.target.files[0]
  e.target.value=''
  if(!file)return
  if(file.size>512000)return show('lesson-error','Choose a smaller file.')
  try{$('rows').value=await file.text();show('lesson-error','')}
  catch{show('lesson-error','Could not open this file.')}
}
$('lesson-form').onsubmit=e=>{
  e.preventDefault()
  try{
    const text=$('rows').value
    const split=parseLesson(text)
    $('lesson').close()
    start(split,text===sample?'Support inbox':'Custom lesson')
  }catch(error){show('lesson-error',error.message)}
}
$('trial').onsubmit=e=>{e.preventDefault();if(!busy)test()}
$('query').oninput=()=>{show('verdict','');show('edit-status','')}
$('suggest').onclick=()=>{
  $('query').value='My package broke'
  $('target').value='returns'
  test()
  show('edit-status','The customer wants a replacement. Choose Learn this to teach returns.')
}
$('edit').onclick=async()=>{
  const run=result.lanes[active]
  const text=$('query').value.trim()
  if(!text)return show('edit-status','Enter a message first.')
  busy=true
  controls()
  $('query').disabled=$('target').disabled=true
  let message
  try{
    const {edit}=await new Arena().task({action:'edit',split:result.split,text,label:$('target').value,model:run.model})
    if(edit.accepted){
      undo[active]=run
      result.lanes[active]={...run,model:edit.model,report:edit.report}
    }
    message=edit.message
  }catch(error){message=error.message}
  finally{
    busy=false
    $('query').disabled=$('target').disabled=false
    inspect(message)
  }
}
$('undo').onclick=()=>{
  result.lanes[active]=undo[active]
  delete undo[active]
  inspect('Last correction undone.')
}
const model=()=>portableResult(result.split,result.lanes[active]).model
$('download').onclick=()=>save('spyrm-'+recipes[active].name+'.json',model())
$('report').onclick=()=>save('arena-results.json',{
  schema:'spyrm-arena-v1',winner:recipes[result.winner].name,dataset,
  counts:Object.fromEntries(Object.entries(result.split).map(([k,v])=>[k,v.length])),
  lanes:result.lanes.map(({id,best,curve,report,model})=>{
    const {name,mode,rate,replay}=recipes[id]
    const {correct,total,wrong,unknownSent,review,loss}=report
    return {name,mode,rate,replay,seed:model.seed,curve,best,edits:model.memory.length,
      test:{correct,total,wrong,unknownSent,review,loss}}
  })
})
$('publish').onclick=()=>{
  try{
    sessionStorage.setItem('spyrm-market-draft',JSON.stringify(model()))
    location.assign('./market.html#publish')
  }catch{show('verdict','Save the model first and open it in Market. Session storage is unavailable.')}
}
async function load(){
  controls()
  $('rerun').disabled=true
  try{
    const resp=await fetch('./studio-inbox.json')
    if(!resp.ok)throw Error()
    const {train}=await resp.json()
    sample=train.map(([text,label])=>label+', '+text).join('\n')
    $('rows').value=sample
    start(parseLesson(sample),'Support inbox')
  }catch{controls();show('status','Inbox unavailable. Choose your own examples or retry.')}
}
function research(){
  if(pages){
    show('feed','Browser session only')
    $('watch').href='https://github.com/SpyrmLab/spyrm/blob/main/docs/agents.md'
    show('watch','Run the research lab on your hardware ↗')
    return
  }
  let stream
  function clear(status){
    $('crew').replaceChildren()
    show('feed',status)
  }
  function connect(){
    stream?.close()
    if(document.hidden||!window.EventSource)return clear('Disconnected')
    clear('Connecting')
    const feed=stream=new EventSource('./api/agents/events')
    feed.onmessage=e=>{
      if(feed!==stream)return
      let snapshot
      try{snapshot=JSON.parse(e.data)}catch{return clear('Invalid feed')}
      if(snapshot?.offline||!snapshot?.agents)return clear('Feed offline')
      show('feed',feedLabel(snapshot))
      $('crew').replaceChildren(...recipes.map(({name})=>{
        const task=snapshot.agents[name]?.task
        const cell=el('div')
        cell.append(el('strong',name),typeof task==='string'?task:'Waiting for data')
        return cell
      }))
    }
    feed.onerror=()=>{if(feed===stream)clear('Disconnected')}
  }
  document.addEventListener('visibilitychange',connect)
  window.addEventListener('pagehide',()=>stream?.close())
  window.addEventListener('pageshow',e=>{if(e.persisted)connect()})
  connect()
}
$('boot').hidden=true
document.dispatchEvent(new Event('spyrm-ready'))
research()
load()
