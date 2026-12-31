// SPDX-License-Identifier: MIT
import {shell} from '../locale-shell.mjs'
import {words} from './words.mjs'
import {$,Compute,issue} from './work.mjs'
import {chatView} from './chat.mjs'
import {studyView} from './study.mjs'
import {modelView} from './models.mjs'
import {roomView} from './rooms-view.mjs'

const fragment=location.hash.slice(1)
if(fragment)history.replaceState(null,'',location.pathname)
if(document.documentElement.hasAttribute('data-desktop')){
  for(const key of ['pin','cache'])document.querySelector('[data-text="'+key+'"]').dataset.text=key+'Desktop'
}
const {t,lang}=shell(words)
let flash,chosen='chat',lock=''
const pages=Array.from(document.querySelectorAll('[data-page]'))
const desk={
  t,lang,words,pending:'',restore:!fragment,compute:new Compute(),lab:{models:[],devices:[],local:false,rooms:false},
  get locked(){return Boolean(lock)},
  get mode(){return lock},
  get page(){return chosen},
  notice(key,prefix=''){
    clearTimeout(flash)
    $('notice-space').textContent=prefix+t(Object.hasOwn(words,key)?key:'loadError')
    flash=setTimeout(()=>$('notice-space').textContent='',5200)
  },
  report(e,name=''){desk.notice(issue(e,'loadError'),name?name+' · ':'')},
  async copy(value){
    try{await navigator.clipboard.writeText(value);desk.notice('copied')}
    catch{
      $('clip-data').value=value
      $('clipboard').showModal()
      $('clip-data').select()
    }
  },
  show(page){
    if(desk.locked||!pages.some(b=>b.dataset.page===page))return
    const drop=desk.pending&&page!=='models'
    if(drop)desk.pending=''
    chosen=page
    if(drop)desk.models?.language()
    for(const b of pages){
      const on=b.dataset.page===page
      b.setAttribute('aria-pressed',String(on))
      $('pane-'+b.dataset.page).hidden=!on
    }
    desk.sync()
  },
  lock(kind){
    lock=kind
    desk.sync()
  },
  sync(){
    for(const b of pages)b.disabled=desk.locked&&b.dataset.page!==chosen
    desk.models?.state()
    desk.chat?.state()
    desk.rooms?.state()
  }
}
for(const b of pages)b.onclick=()=>desk.show(b.dataset.page)
$('close-copy').onclick=()=>$('clipboard').close()
$('clipboard').onclose=()=>{$('clip-data').value=''}
const guest=fragment.startsWith('join=')||fragment.startsWith('meet=')
if(guest){
  $('privacy').dataset.text='guest'
  $('tagline').dataset.text='inviteTitle'
  for(const id of ['privacy','tagline'])$(id).textContent=t($(id).dataset.text)
  $('guest').hidden=false
  desk.rooms=roomView(desk,(fragment.startsWith('meet=')?'open.':'')+fragment.slice(5))
}else{
  desk.models=modelView(desk)
  desk.chat=chatView(desk)
  desk.rooms=roomView(desk)
  const openStudy=studyView(desk)
  desk.show(fragment==='model-study'?'models':['models','share'].includes(fragment)?fragment:'chat')
  $('library-desk').hidden=false
  function revealStudy(){
    if(desk.locked)return
    if(desk.page!=='models')desk.show('models')
    openStudy()
  }
  if(fragment==='model-study')revealStudy()
  window.addEventListener('hashchange',()=>{
    const next=location.hash.slice(1)
    if(!['chat','models','share','model-study'].includes(next))return
    history.replaceState(null,'',location.pathname)
    if(next==='model-study')revealStudy()
    else desk.show(next)
  })
  if(/^model=[a-f0-9]{64}$/.test(fragment))desk.models.card({expected:fragment.slice(6)})
  if(fragment.startsWith('card=')){
    desk.show('share')
    desk.models.card({code:fragment.slice(5)},'share')
  }
  fetch('/api/library',{cache:'no-store'}).then(r=>r.json()).then(lab=>{
    desk.lab=lab
    desk.models.updateLab(lab)
    desk.sync()
  }).catch(()=>desk.notice('deviceError'))
}
desk.compute.onExpiry=()=>desk.models?.state()
window.addEventListener('spyrm-language',()=>{
  desk.models?.language()
  desk.chat?.language()
  desk.sync()
})
window.addEventListener('pagehide',()=>{
  desk.rooms?.end()
  desk.chat?.dispose()
  desk.models?.dispose()
  desk.compute.unload(true)
})
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
