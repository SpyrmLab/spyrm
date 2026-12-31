// SPDX-License-Identifier: MIT
import {shell} from './locale-shell.mjs'
import {checkRecordedText} from './sample-check.mjs'
import {readerWords} from './lang/reader.mjs'
import {researchWords} from './lang/research.mjs'
import {agents,room,round,readingPair,challenge,comparisonKey,decodeComparison,containsWebAddress} from './reader-data.mjs'

const fragment=location.hash
const incoming=decodeComparison(fragment)
const {t,$,lang}=shell({...readerWords,research:researchWords.research,study:researchWords.study,
  trialOnly:researchWords.trialOnly,acceptedSample:researchWords.acceptedSample,saveSamples:researchWords.saveSamples},{initialLanguage:incoming?.lang})
const run=$('run')
const sessions=new Map()
const sides=[$('from-a'),$('from-b')]
const str=(id,value)=>{$(id).textContent=value}
const show=$('choices').querySelector('[data-key="show"]')
let school=new URL(location.href).searchParams.get('match')==='school'
const heads=()=>school?['student','teacher']:['Spyrm','Pythia']
const rail=agents.map((_,index)=>{
  const button=document.createElement('button')
  button.type='button'
  button.textContent=index+1
  button.onclick=()=>{session.index=index;draw()}
  $('rail').append(button)
  return button
})
let data,session,pending=false,failed=false

function focus(id,align=false){
  const el=$(id)
  el.focus({preventScroll:true})
  const bounds=el.getBoundingClientRect()
  if(align||bounds.top<12||bounds.bottom>innerHeight-42)
    el.scrollIntoView({block:align?'start':'center',behavior:'instant'})
}

function score(totals){
  const box=$('scores')
  box.hidden=totals.done!==rail.length
  if(box.hidden)return
  const items=[...heads(),'tie','same','skipped'].map(key=>{
    const record=document.createElement('div')
    const dt=document.createElement('dt'),dd=document.createElement('dd')
    dt.textContent=key==='same'?t('identical'):readerWords[key]?t(key):key
    dd.textContent=totals[key]
    record.append(dt,dd)
    return record
  })
  box.querySelector('dl').replaceChildren(...items)
}
const highlight=$('highlight')
function renderText(answers){
  const {canMark,left,right}=readingPair(answers,highlight.getAttribute('aria-pressed')==='true')
  highlight.hidden=!canMark
  sides.forEach((label,i)=>{
    const body=label.parentElement.querySelector('p')
    if(!answers[i].trim()){
      body.textContent=t('noText')
      return
    }
    body.replaceChildren(...(i?right:left).map(([text,mark])=>{
      if(!mark)return document.createTextNode(text)
      const span=document.createElement('mark')
      span.textContent=text
      return span
    }))
  })
}
highlight.onclick=()=>{
  highlight.setAttribute('aria-pressed',String(highlight.getAttribute('aria-pressed')!=='true'))
  renderText(session.game.view(session.index).answers)
}

const share=$('share'),link=$('link')
let copyId=0
share.onclick=async()=>{
  const id=++copyId
  const url=new URL('/read.html',location.origin)
  url.hash=comparisonKey(data,lang.value,school?'school':run.value,session.index)
  link.hidden=true
  try{
    await navigator.clipboard.writeText(url.href)
    if(id===copyId)str('link-help',t('copied'))
  }catch{
    if(id!==copyId)return
    str('link-help',t('manualCopy'))
    link.hidden=false
    link.value=url.href
    link.focus()
    link.select()
  }
}
link.onclick=()=>link.select()

function draw(){
  copyId++
  link.hidden=true
  link.value=''
  str('link-help',t('blind'))
  const {index,game}=session
  const {prompt,answers,same,picked,member,engines,instructor,model,clipped}=game.view(index)
  const side=i=>school?(engines[i]==='student'?member+' · 0.5B':t('teacher')+' · 4B'):engines[i]
  const totals=game.totals(),letter=i=>i===0?'A':'B'
  rail.forEach((btn,i)=>{
    const opened=!!game.view(i).picked
    btn.classList.toggle('seen',opened)
    btn.setAttribute('aria-pressed',String(index===i))
    btn.setAttribute('aria-label',t('pair')+' '+(i+1)+(opened?' · '+t('retired'):''))
  })
  str('count',t('progress')+' '+totals.done+' / '+rail.length)
  str('run-number',run.value)
  str('index',t('pair')+' '+(index+1)+' / '+rail.length)
  str('request',prompt)
  $('answers').classList.toggle('same',same)
  sides.forEach((label,i)=>{
    const parent=label.parentElement
    parent.hidden=same&&i===1
    const best=picked===letter(i).toLowerCase()
    parent.classList.toggle('pick',best)
    label.querySelector('em').hidden=!best
    label.querySelector('b').textContent=same?'A = B':letter(i)
    label.querySelector('span').textContent=same?t('identical'):picked?side(i):t('answer')
  })
  $('address-warning').hidden=!(answers.some(containsWebAddress)||containsWebAddress(instructor?.text))
  renderText(answers)
  $('choices').hidden=!!picked
  $('choices').firstElementChild.hidden=same
  show.textContent=t(same?'reveal':'show')
  $('reveal').hidden=!picked
  $('instructor').open=false
  $('instructor').hidden=!instructor
  str('studio-answer',instructor?.text??'')
  $('studio-limit').hidden=!instructor?.clipped
  $('selection').hidden=!model
  str('selection',model?[t(model.selected?'acceptedSample':'trialOnly'),...clipped.flatMap((hit,index)=>
    hit?[letter(index)+' · '+t('reached')]:[])].join('  '):'')
  if(picked){
    const text=same?(school?member+' = '+t('teacher'):'Spyrm = Pythia'):engines.map((_,i)=>letter(i)+' · '+side(i)).join('     /     ')
    const choice=same?t('identical'):picked==='tie'?t('tie'):picked==='show'?t('skipped'):
      t('chosen')+' '+picked.toUpperCase()
    str('verdict',choice+'   —   '+text)
    str('hint',member+(model?' · #'+model.cycle:'')+' · '+t('hint'))
    str('notes',readerWords[member].includes('|')?t(member):readerWords[member])
    $('next').hidden=totals.done===rail.length
  }
  score(totals)
}

function switchSet(){
  document.title='Spyrm · '+t('heading')
  str('message',t(failed?'missing':'busy'))
  if(!data)return
  if(!data.school)school=false
  $('matches').hidden=!data.school
  $('members').setAttribute('aria-pressed',String(!school))
  $('school').setAttribute('aria-pressed',String(school))
  $('seed-choice').hidden=school
  str('tag',school?t('schoolLabel'):'Spyrm × Pythia')
  str('invite',t(school?'schoolInvite':'invite'))
  str('scope',t(school?'schoolScope':'scope'))
  str('order',t(school?'schoolOrder':'order'))
  str('setup',school?'Qwen2.5–0.5B · Qwen3.5–4B · Echo Studio':'Qwen2.5–0.5B · CPU · LoRA 8 · Pythia 1.3.1')
  str('other',school?'Spyrm × Pythia':t('another'))
  $('study').href=school?'/research.html#samples':'/research.html?study=members#benchmark'
  $('study').querySelector('span').textContent=t(school?'saveSamples':'study')
  const key=lang.value+'-'+(school?'school':run.value)
  if(!sessions.has(key))sessions.set(key,{index:0,game:school?challenge(data,lang.value):round(data,lang.value,Number(run.value))})
  session=sessions.get(key)
  draw()
}
for(const button of $('choices').querySelectorAll('button'))button.onclick=()=>{
  if(!session.game.decide(session.index,button.dataset.key))return
  draw()
  focus('verdict')
}
$('next').onclick=()=>{
  const next=session.game.next(session.index)
  if(next<0)return
  session.index=next
  draw()
  focus('request',true)
}
function setMatch(students){
  school=students
  const location=new URL(window.location.href)
  if(school)location.searchParams.set('match','school')
  else location.searchParams.delete('match')
  try{history.replaceState(null,'',location)}catch{/* The controls also work without changing the URL. */}
  switchSet()
}
$('school').onclick=()=>setMatch(true)
$('members').onclick=()=>setMatch(false)
$('other').onclick=()=>{
  if(school)setMatch(false)
  else{
    run.value=run.value==='42'?'91':'42'
    switchSet()
  }
  focus('request',true)
}
run.value=Math.random()<.5?'42':'91'
run.onchange=switchSet
window.addEventListener('spyrm-language',switchSet)
async function load(){
  if(pending||data)return
  pending=true
  $('retry').disabled=true
  str('message',t('busy'))
  try{
    const response=await fetch('/reading.json',{cache:failed?'reload':'default',signal:AbortSignal.timeout(12000)})
    if(!response.ok)throw Error()
    const next=room(await response.json())
    await checkRecordedText([
      ...next.runs.flatMap(r=>[...r.spyrm.answers,...r.pythia.answers]),
      ...(next.school?.rows??[]),...(next.studio?.rows??[])
    ])
    data=next
  }catch{
    failed=true
    str('message',t('missing'))
    $('retry').hidden=false
    return
  }finally{
    $('retry').disabled=false
    pending=false
  }
  const recovering=failed&&[document.body,$('retry')].includes(document.activeElement)
  $('notice').hidden=true
  $('desk').hidden=false
  const shared=incoming&&lang.value===incoming.lang&&
    comparisonKey(data,incoming.lang,incoming.edition,incoming.index)===fragment
  if(fragment.startsWith('#compare=')){
    const address=new URL(location.href)
    address.hash=''
    if(shared){
      school=incoming.edition==='school'
      if(school)address.searchParams.set('match','school')
      else{
        address.searchParams.delete('match')
        run.value=incoming.edition
      }
    }else $('expired').hidden=false
    try{history.replaceState(null,'',address)}catch{/* The round still works. */}
  }
  switchSet()
  if(shared){
    session.index=incoming.index
    draw()
    focus('request',true)
  }else if(recovering)focus('request')
}
// Pasting a second comparison into the same tab must also start blind.
window.addEventListener('hashchange',()=>{
  if(location.hash.startsWith('#compare='))location.reload()
})
$('retry').onclick=load
window.addEventListener('online',()=>{if(failed)load()})
switchSet()
load()
