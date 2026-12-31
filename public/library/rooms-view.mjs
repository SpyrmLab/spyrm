// SPDX-License-Identifier: MIT
import {$,el,issue,metrics} from './work.mjs'
import {meeting,validInvite,validListing,directory} from './meeting.mjs'
import {catalog} from './catalog.mjs'

// The host and guest use a separate transcript. The inference boundary never
// receives the host's search object, file text, documents or previous messages.
export function roomView(desk,invitation){
  const {t,lang}=desk
  const guest=invitation!==undefined
  const loopback=['127.0.0.1','localhost'].includes(location.hostname)
  let current,stage='',extra='',clock,approval,link='',active=false
  let listed=false,requesting
  function family(m){
    if(m.type==='router')return 'router'
    if(m.adapter||m.tuned||m.reader)return 'lora'
    return m.catalog?.id||({coach:'qwen35',smol:'smol135',qwen:'qwen05'})[m.id]||'gguf'
  }
  async function showListings(){
    if(!desk.lab.directory||active||requesting)return
    requesting=new AbortController()
    $('open-models').replaceChildren()
    $('get-list').disabled=true
    $('list-count').textContent=t('connecting')
    const timeout=setTimeout(()=>requesting?.abort(),12000)
    try{
      const rows=await directory(requesting.signal)
      for(const item of rows){
        const name=catalog.find(m=>m.id===item.kind)?.name||
          ({router:t('router'),gguf:'GGUF',qwen35:'Qwen3.5',lora:'LoRA'})[item.kind]
        if(typeof name!=='string')continue
        const tile=el('article','model')
        const info=item.language.toUpperCase()+' · '+Math.ceil(item.ttl/60000)+' min'
        const link=el('a','outline',t('join')+' ↗')
        link.href=location.origin+'/library#meet='+item.id
        link.target='_blank'
        link.rel='noopener noreferrer'
        tile.append(el('strong','',name),el('span','file-tag',info),link)
        $('open-models').append(tile)
      }
      $('list-count').textContent=rows.length?'':t('emptyList')
    }catch{$('list-count').textContent=t('off')}
    finally{clearTimeout(timeout);requesting=null;$('get-list').disabled=false}
  }
  const status=guest?$('guest-state'):$('room-state')
  const log=guest?$('guest-log'):$('room-log')
  const input=$('guest-text'),form=$('guest-form')
  function say(key,value=''){
    stage=key;extra=value
    status.textContent=t(key)+(value?' · '+value:'')
  }
  function row(text,mine=false){
    const p=el('p',mine?'mine':'',text)
    p.dir='auto';log.append(p)
    log.scrollTop=log.scrollHeight
    return p
  }
  function state(){
    if(guest){
      if(stage)say(stage,extra)
      return
    }
    const ok=desk.current.type!=='quotes'
    $('choose-room').hidden=ok||active
    $('start-room').hidden=active||!ok||!desk.lab.rooms
    $('start-room').disabled=desk.locked
    $('list-preview').hidden=active||!ok||!desk.lab.directory
    $('list-model').disabled=desk.locked||!$('list-consent').checked
    $('directory').hidden=active||!desk.lab.directory
    const visible=desk.lab.directory&&desk.page==='share'&&!active
    if(visible&&listed!==lang.value){listed=lang.value;showListings()}
    if(!visible)listed=false
    $('choose-room').disabled=desk.locked
    $('room-tools').hidden=!active&&!log.childElementCount
    $('stop-room').hidden=!active
    $('countdown').hidden=!active
    $('copy-room').hidden=!link||!active
    $('approve').hidden=!approval
    $('room-caution').textContent=desk.lab.rooms?t(loopback?'loopback':'privateLink'):''
    if(stage&&(active||['ended','limit','busy','loadError'].includes(stage)))say(stage,extra)
    else status.textContent=!desk.lab.rooms?t('off'):ok?desk.current.name:t('needModel')
    if(['ended','limit','busy','loadError'].includes(stage)&&!active)stage=''
  }
  function end(key='ended'){
    const prior=current
    if(!prior)return
    current=null
    clearInterval(clock)
    prior.control.abort()
    approval?.(false);approval=undefined;link=''
    active=false
    if(!guest){$('list-consent').checked=false;$('list-preview').open=false}
    say(key)
    if(guest){
      form.hidden=true
      input.value=''
      $('leave').hidden=true
      $('join').hidden=true
    }else{
      log.replaceChildren()
      desk.compute.unload()
      desk.lock('')
    }
  }
  function requireActive(task){
    if(current!==task||task.control.signal.aborted)throw Error('ended')
  }
  async function start(listing){
    const task={control:new AbortController()}
    current=task
    active=true
    log.replaceChildren()
    if(guest){
      $('join').hidden=true
      $('leave').hidden=false
    }else{
      desk.compute.unload()
      desk.lock('room')
    }
    say('connecting')
    const room=await meeting(invitation,task.control.signal,listing)
    requireActive(task)
    task.room=room
    room.watch().catch(e=>{if(current===task)failed(e)})
    const deadline=Date.now()+room.ttl
    const tick=()=>{
      const seconds=Math.ceil((deadline-Date.now())/1000)
      if(seconds<=0)return end()
      if(!guest)$('countdown').textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+' · '+room.remaining+' / 12'
    }
    clock=setInterval(tick,1000);tick()
    return task
  }
  function failed(e){
    const key=issue(e,'ended')
    end(['busy','loadError'].includes(key)?key:'ended')
  }
  async function host(open=false){
    if(open&&(!desk.lab.directory||!$('list-consent').checked))return
    if(current||desk.locked||!desk.lab.rooms||desk.current.type==='quotes')return
    const m=desk.current,language=lang.value,id=++hostId
    try{
      const task=await start(open?{kind:family(m),language}:undefined)
      const {room}=task
      link=open?'':location.origin+'/library#join='+room.code
      say(open?'listed':'waiting')
      state()
      const first=await room.read()
      requireActive(task)
      if(first?.kind!=='hello'||typeof first.check!=='string'||!/^\d{6}$/.test(first.check))throw Error('ended')
      link=''
      say(open?'requestCode':'confirm',first.check)
      const consent=await new Promise(resolve=>{approval=resolve;state()})
      if(!consent)return
      requireActive(task)
      approval=null
      state()
      const name=m.type==='browser'?(m.catalog?.name||'GGUF')+(m.adapter?' + LoRA':''):
        m.type==='router'?'Spyrm · '+m.info.mode:m.tuned?'Spyrm · LoRA':m.name
      await room.send({kind:'hello',name})
      while(room.remaining){
        requireActive(task)
        say('connected',name)
        const event=await room.read()
        requireActive(task)
        if(event?.kind!=='question'||typeof event.question!=='string'||!event.question.trim()||
           event.question.length>512||/[\0\uD800-\uDFFF]/u.test(event.question))throw Error('ended')
        const question=event.question.trim()
        row(question,true)
        say('decoding')
        let answer
        try{
          const r=await desk.compute.answer(m,{question,lang:language,history:[],references:[],limit:128,signal:task.control.signal})
          requireActive(task)
          answer=r.text.slice(0,3800).replace(/[\uD800-\uDFFF]/gu,'')
          row(answer)
          const meta=metrics(r)
          if(meta)log.append(el('small','meta',meta))
        }catch(e){
          requireActive(task)
          row(t(Object.hasOwn(desk.words,e.message)?e.message:'loadError'))
        }
        await room.send(answer?{kind:'reply',text:answer}:{kind:'error'})
      }
      // The last answer must remain available until the guest receives it.
      say('limit')
      await new Promise(resolve=>{
        const timer=setTimeout(resolve,12000)
        task.control.signal.addEventListener('abort',()=>{clearTimeout(timer);resolve()},{once:true})
      })
      if(current===task)end('limit')
    }catch(e){if(id===hostId)failed(e)}
  }
  let hostId=0
  async function join(){
    if(current||!validInvite(invitation)&&!validListing(invitation))return
    try{
      const task=await start()
      const check=String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,'0')
      await task.room.send({kind:'hello',check})
      say(task.room.listed?'requestCode':'confirm',check)
      const answer=await task.room.read()
      requireActive(task)
      if(answer?.kind!=='hello'||typeof answer.name!=='string'||answer.name.length>160)throw Error('ended')
      task.name=answer.name
      say('connected',task.name)
      form.hidden=false;input.focus()
    }catch(e){failed(e)}
  }
  async function ask(event){
    event.preventDefault()
    const task=current,question=input.value.trim()
    if(!task?.name||task.waiting||!question||question.length>512)return
    task.waiting=true
    input.value='';form.querySelector('button').disabled=true
    row(question,true)
    say('decoding')
    try{
      await task.room.send({kind:'question',question})
      const response=await task.room.read()
      requireActive(task)
      if(response?.kind==='error')row(t('loadError'))
      else if(response?.kind==='reply'&&typeof response.text==='string'&&response.text.length<=3800)row(response.text)
      else throw Error('ended')
      if(!task.room.remaining)return end('limit')
      say('connected',task.name+' · '+task.room.remaining+' / 12')
    }catch(e){failed(e)}
    finally{task.waiting=false;form.querySelector('button').disabled=false}
  }
  if(guest){
    $('open-risk').hidden=!validListing(invitation)
    if(!validInvite(invitation)&&!validListing(invitation)){say('ended');$('join').hidden=true}
    $('join').onclick=join
    $('leave').onclick=()=>end()
    $('guest-clear').onclick=()=>{log.replaceChildren();input.value=''}
    form.onsubmit=ask
    input.onkeydown=e=>{
      if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();form.requestSubmit()}
    }
  }else{
    $('choose-room').onclick=()=>desk.show('models')
    $('copy-room').onclick=()=>{if(link)desk.copy(link)}
    $('start-room').onclick=()=>host()
    $('list-consent').onchange=state
    $('list-model').onclick=()=>host(true)
    $('get-list').onclick=showListings
    $('approve').onclick=()=>approval?.(true)
    $('stop-room').onclick=()=>end()
  }
  return {end,state}
}
