// SPDX-License-Identifier: MIT
import {shell} from './locale-shell.mjs'
import {draftWords} from './lang/draft.mjs'
import {pairWords} from './lang/pair.mjs'
import {markChanges,sparseChanges} from './draft-diff.mjs'
import {repeatsAtEnd} from './repetition.mjs'
import {readPair} from './pair-events.mjs'

const {t,$}=shell({...draftWords,...pairWords})
const lessons=['writing','languages','plain','styled','tables','entailment']
const suggestion={
  writing:'Write a short story about an apprentice lighthouse keeper who sees a second light at sea for the first time. End with a question.',
  languages:'Tuliskan undangan pindah rumah yang singkat dan ramah dalam bahasa Indonesia. Ingatkan teman untuk membawa tanaman kecil.',
  plain:'Write a postcard from an island that only appears at midnight. Give it a title between << and >>. Use exactly two paragraphs after the title.',
  tables:'Table (tab-separated)\nStop\tTime\tDistance\nOrchid\t09.15\t14\nHazel\t09.52\t30\nOak\t10.37\t47\n\nQuestion\nWhich stop has the greatest distance?',
  entailment:'Passage\nSeluruh kelas berangkat ke museum dengan dua bus. Nadia ikut dengan bus kedua.\n\nClaim\nNadia ikut ke museum.'
}
const names={languages:'dialogue'}
const sides=['before','after']
const label=lesson=>t(names[lesson]||lesson)
const requested=new URLSearchParams(location.search)
const agent=$('agent'),study=$('lesson'),mode=$('mode'),limit=$('limit'),prompt=$('prompt')
let lastError='',roster=[],busy=false,unavailable='',ctrl=null,issue='',active='',used,answers,delta,poll
function set(id,value){
  if($(id).textContent!==value)$(id).textContent=value
}
function fill(select,options,value){
  select.replaceChildren(...options.map(([id,text])=>new Option(text,id)))
  if(options.some(([id])=>value===id))select.value=value
}
function choose(prefer=study.value){
  fill(study,lessons.filter(k=>roster.some(p=>p.member===agent.value&&p.lesson===k)).map(k=>[k,label(k)]),prefer)
  const id=study.value
  mode.value=['writing','languages'].includes(id)?'prose':'greedy'
  mode.disabled=id==='entailment'||id==='tables'
  limit.value=({tables:'40',entailment:'8',languages:'256',writing:'512'})[id]||'384'
  controls()
}
function controls(){
  const running=!!ctrl,content=prompt.value
  const invalid=/[\0\uD800-\uDFFF]|<\||\|>/u.test(content)||content.length>3000
  const state=issue||(invalid?'invalid':busy&&!running?'busy':'')
  set('counter',content.length+' / 3000')
  $('inputs').disabled=running
  $('go').disabled=running||busy||!roster.length||invalid||!content.trim()||unavailable==='failed'
  $('go').hidden=running
  $('stop').hidden=!running
  $('clear').hidden=!content
  $('example').hidden=!!content
  $('start-message').hidden=!unavailable
  $('retry-load').hidden=!unavailable||unavailable==='loading'
  $('bench').hidden=!roster.length
  if(unavailable)set('roster-status',t(unavailable))
  set('stage',state?t(state):running?t('generating')+(active==='before'?' 1/2':active==='after'?' 2/2':''):'')
}
function render(){
  controls()
  if(!used)return
  $('record').hidden=false
  set('used-what',[used.member,label(used.lesson),t(used.mode),used.limit+' '+t('tokens')].join(' · '))
  for(const side of sides){
    const item=answers[side]
    $(side).classList.toggle('active',side===active)
    const node=$(side+'-draft')
    set(side+'-weight',used[side].slice(0,10))
    if(!delta){
      set(side+'-draft',item?.text||t(item?.ms!=null?'emptyReply':lastError||(
        active===side?'generating':side==='after'?'pairWaiting':'loading')))
    }else if(!item?.text)set(side+'-draft',t('emptyReply'))
    node.classList.toggle('quiet',!item?.text)
    set(side+'-stat',item?item.tokens+' '+t('tokens')+(item.ms!=null?' · '+(item.ms/1000).toFixed(1)+' s':''):'')
    const note=item?.ms==null?'':item.tokens>=used.limit?'truncated':item.loop?'loopNote':''
    set(side+'-warn',note?t(note):'')
  }
  checkPanel.hidden=!delta
  $('verdict-bar').hidden=!delta
  $('mark-control').hidden=delta?.mode!=='changed'
  $('record').classList.toggle('highlight',delta?.mode==='changed'&&marks.checked)
  if(delta){
    const view=delta.mode==='changed'&&!marks.checked?'plain':delta.mode
    set('change',t(({identical:'pairSame',changed:'pairChanged',spacing:'pairSpacing',plain:'pairPlain'})[view]))
  }
}
const marks=$('mark-mode')
let markPreference
marks.onchange=()=>{
  markPreference=marks.checked
  render()
}
const checkPanel=$('compare-checks'),fields=Array.from(checkPanel.querySelectorAll('input'))
let worker,delay,requestId=0,checked,state=''
function paintChecks(){
  const counts=[]
  for(const [index,side] of sides.entries()){
    const result=checked?.[index]
    const words=result?result.words+' '+t('words'):checked?t('emptyReply'):''
    set(side+'-words',words)
    const values=Object.values(result?.ok||{})
    if(values.length)counts.push(t(side+'Lesson')+' '+values.filter(Boolean).length+'/'+values.length+' '+t('checks'))
    for(const {name} of fields){
      const cell=$('check-'+name+'-'+side)
      const pass=result?.ok[name]
      if(pass===undefined){
        cell.textContent=''
        delete cell.dataset.result
      }else{
        cell.dataset.result=pass?'pass':'miss'
        const icon=document.createElement('span')
        icon.setAttribute('role','img')
        icon.setAttribute('aria-label',t(pass?'metCheck':'missedCheck'))
        icon.textContent=pass?'✓':'×'
        cell.replaceChildren(icon)
      }
    }
  }
  $('check-status').dataset.state=state
  set('check-status',state==='ready'?counts.join(' · '):state==='invalid'?t('ruleError'):state?t(state):'')
}
function stopChecks(){
  clearTimeout(delay)
  requestId++
  worker?.terminate()
  worker=null
}
function checkPair(wait=0){
  if(!checkPanel.open||!delta)return
  const id=++requestId
  clearTimeout(delay)
  checked=undefined
  state='editPending'
  paintChecks()
  const failed=()=>{
    if(id!==requestId)return
    stopChecks()
    state='noChecks'
    paintChecks()
  }
  delay=setTimeout(()=>{
    try{
      if(!worker)worker=new Worker(new URL('./pair-check.mjs',import.meta.url),{type:'module'})
      worker.onerror=worker.onmessageerror=failed
      worker.onmessage=({data})=>{
        if(data.id!==requestId)return
        clearTimeout(delay)
        checked=data.result
        state=checked?'ready':'invalid'
        paintChecks()
      }
      const inputs=Object.fromEntries(fields.map(field=>[field.name,field.value]))
      worker.postMessage({id,texts:sides.map(side=>answers[side].text),inputs})
      delay=setTimeout(failed,8000)
    }catch{failed()}
  },wait)
}
function clearChecks(){
  stopChecks()
  for(const field of fields)field.value=''
  checked=undefined
  state=''
  paintChecks()
}
checkPanel.oninput=()=>checkPair(180)
checkPanel.ontoggle=()=>checkPanel.open?checkPair():stopChecks()
$('empty-checks').onclick=()=>{
  clearChecks()
  fields[0].focus({preventScroll:true})
  checkPair()
}
function finish(){
  delta=markChanges(answers.before.text,answers.after.text)
  marks.checked=markPreference??sparseChanges(delta)
  for(const [i,parts] of [delta.left,delta.right].entries()){
    const item=answers[sides[i]]
    item.loop=repeatsAtEnd(item.text)
    $(sides[i]+'-draft').replaceChildren(...parts.map(([chunk,changed])=>{
      if(!changed)return document.createTextNode(chunk)
      const el=document.createElement('mark')
      el.textContent=chunk
      return el
    }))
  }
}
function update(e){
  active=e.kind==='answer'?'':e.side
  if(e.kind!=='start')answers[e.side]=e
  render()
}
function later(){
  clearTimeout(poll)
  if(!ctrl&&!document.hidden&&roster.length)poll=setTimeout(load,6000)
}
let revision=0
async function load(){
  if(ctrl)return
  clearTimeout(poll)
  const id=++revision
  try{
    const res=await fetch('/api/pairs',{signal:AbortSignal.timeout(5000)})
    if(!res.ok)throw Error()
    const data=await res.json()
    if(id!==revision)return
    busy=data.busy
    if(JSON.stringify(data.pairs)!==JSON.stringify(roster)){
      roster=data.pairs
      const members=['Echo','Pip','Mist','Zip','Drift','Kip'].filter(m=>roster.some(p=>p.member===m))
      fill(agent,members.map(k=>[k,k]),agent.value||requested.get('agent'))
      if(roster.length)choose(study.value||requested.get('lesson'))
    }
    unavailable=roster.length?'':'noPairs'
  }catch{
    if(id!==revision)return
    unavailable='failed'
  }
  controls()
  later()
}
async function compare(event){
  event.preventDefault()
  const pair=roster.find(p=>p.member===agent.value&&p.lesson===study.value)
  if(!pair||ctrl||$('go').disabled)return
  clearTimeout(poll)
  revision++
  const submitted=document.activeElement===$('go')
  const input={...pair,limit:Number(limit.value),mode:mode.value,prompt:prompt.value.trim()}
  used=input
  $('used').open=false
  set('used-text',used.prompt)
  checkPanel.open=false
  clearChecks()
  answers={}
  delta=null
  issue=lastError=''
  active=''
  const run=new AbortController()
  ctrl=run
  render()
  if(submitted)$('stop').focus({preventScroll:true})
  $('record').scrollIntoView({block:'nearest'})
  try{
    const res=await fetch('/api/pairs',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(input),signal:run.signal})
    if(!res.ok)throw Error(res.status===409?'busy':'bad')
    const pair=await readPair(res.body,used.limit,update)
    run.signal.throwIfAborted()
    answers=pair
    finish()
  }catch(e){
    issue=lastError=run.signal.aborted?'stopped':e.message==='size'?'shorter':e.message==='busy'?'busy':'bad'
  }finally{
    const focus=document.activeElement===$('stop')
    ctrl=null
    active=''
    render()
    if(focus)$('go').focus({preventScroll:true})
    load()
  }
}

function changed(){issue='';controls()}
agent.onchange=()=>{choose();changed()}
study.onchange=()=>{choose();changed()}
prompt.oninput=changed
$('clear').onclick=()=>{prompt.value='';changed();prompt.focus()}
$('example').onclick=()=>{prompt.value=suggestion[study.value]||suggestion.plain;changed();prompt.focus()}
$('both').onsubmit=compare
$('stop').onclick=()=>ctrl?.abort()
$('retry-load').onclick=load
$('save').onclick=()=>{
  if(!delta||ctrl)return
  const file=new Blob([JSON.stringify({format:'spyrm-pair-replies-1',request:used,answers},null,2)+'\n'],{type:'application/json'})
  const button=document.createElement('a')
  button.download='spyrm-'+used.member+'-'+used.lesson+'.json'
  button.href=URL.createObjectURL(file)
  button.click()
  setTimeout(()=>URL.revokeObjectURL(button.href),5000)
}
window.addEventListener('spyrm-language',()=>{
  for(const option of study.options)option.textContent=label(option.value)
  render()
  if(delta)paintChecks()
})
document.addEventListener('visibilitychange',()=>{if(document.hidden)clearTimeout(poll);else load()})
window.addEventListener('pagehide',()=>{clearTimeout(poll);ctrl?.abort();stopChecks()})
window.addEventListener('pageshow',e=>{if(e.persisted){load();checkPair()}})
unavailable='loading'
controls()
load()
