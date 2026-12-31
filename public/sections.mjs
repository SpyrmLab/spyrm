// SPDX-License-Identifier: MIT
import {t} from './i18n.mjs'
import {icon} from './icons.mjs'

const $=id=>document.getElementById(id)
const links=[...document.querySelectorAll('nav a[href^="#"]')]
const sections=links.map(a=>$(a.hash.slice(1)))
const top=document.querySelector('.top'),nav=links[0].parentElement,beacon=$('beacon')
const screen=$('fullscreen')
let queued=false,initialized=false

export function jump(id='lab',instant=false,focus=true){
  const dest=$(id)
  if(!sections.includes(dest))return
  if(id!=='lab'&&beacon.dataset.active==='true')beacon.hidden=false
  if(location.hash!=='#'+id)history.pushState(null,'','#'+id)
  if(focus)dest.focus({preventScroll:true})
  const behavior=instant||document.body.classList.contains('calm')?'instant':'smooth'
  if(id==='lab')window.scrollTo({top:0,behavior})
  else window.scrollTo({top:scrollY+dest.getBoundingClientRect().top-top.offsetHeight-beacon.offsetHeight,behavior})
  schedule()
}
function viewport(){
  queued=false
  // The live strip is an overlay. Showing it never moves the document.
  top.classList.toggle('scrolled',scrollY>12)
  top.classList.toggle('reading',scrollY>innerHeight*.36)
  const base=top.offsetHeight
  const follow=beacon.dataset.active==='true'&&(
    beacon.dataset.watching!=='true'||$('live').getBoundingClientRect().bottom<base+5)
  beacon.hidden=!follow
  const height=base+(follow?beacon.offsetHeight:0)
  const css=height+'px'
  if(document.documentElement.style.getPropertyValue('--mast')!==css)
    document.documentElement.style.setProperty('--mast',css)
  const edge=height+Math.min(140,(innerHeight-height)*.23)
  let index=0
  for(let i=1;i<sections.length;i++)if(sections[i].getBoundingClientRect().top<=edge)index=i
  const distance=document.documentElement.scrollHeight-innerHeight
  if(scrollY>0&&scrollY>=distance-2){
    // Short histories fit below Models on a large monitor. Keep a requested
    // title selected when the browser cannot scroll it as high as the mast.
    const requested=sections.indexOf($(location.hash.slice(1)))
    index=requested>0&&sections[requested].getBoundingClientRect().top>=base-2
      ?requested:sections.length-1
  }
  const link=links[index]
  const marker='translateX('+link.offsetLeft+'px) scaleX('+link.offsetWidth+')'
  if(nav.style.getPropertyValue('--marker')!==marker)nav.style.setProperty('--marker',marker)
  top.style.setProperty('--depth',Math.max(0,Math.min(1,scrollY/Math.max(1,distance))).toFixed(5))
  if(document.body.dataset.page!==sections[index].id){
    document.body.dataset.page=sections[index].id
    links.forEach((a,i)=>{
      a.classList.toggle('selected',index===i)
      if(index===i)a.setAttribute('aria-current','location')
      else a.removeAttribute('aria-current')
    })
  }
}
function schedule(){
  if(!queued){queued=true;requestAnimationFrame(viewport)}
}
export function collectionsReady(){
  document.dispatchEvent(new Event('collectionchange'))
  schedule()
  if(initialized)return
  initialized=true
  const id=location.hash.slice(1)
  if(!sections.includes($(id))||id==='lab')return
  // A URL can arrive before the lists or the display font exist.
  document.fonts.ready.then(()=>requestAnimationFrame(()=>{
    if(location.hash==='#'+id)jump(id,true,false)
  }))
}
export function setupSections(toast){
  for(const anchor of document.querySelectorAll('a[href^="#"]')){
    anchor.addEventListener('click',e=>{
      if(e.button!==0||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey)return
      const id=anchor.hash.slice(1)
      if(!sections.includes($(id)))return
      e.preventDefault()
      jump(id,false,e.detail===0)
    })
  }
  window.addEventListener('scroll',schedule,{passive:true})
  window.addEventListener('resize',schedule)
  window.addEventListener('hashchange',schedule)
  const observer=new ResizeObserver(schedule)
  for(const el of [top,...links,...sections])observer.observe(el)
  new MutationObserver(schedule).observe(beacon,{attributes:true,attributeFilter:['data-active','data-watching']})
  function label(){
    const on=!!document.fullscreenElement
    screen.title=t(on?'Exit full screen':'Full screen')
    screen.setAttribute('aria-label',screen.title)
    screen.innerHTML=icon(on?'restore':'fullscreen')
  }
  if(document.fullscreenEnabled){
    screen.hidden=false
    screen.onclick=async()=>{
      try{
        if(document.fullscreenElement)await document.exitFullscreen()
        else await document.documentElement.requestFullscreen()
      }catch{toast('Full screen is unavailable in this window.')}
    }
    document.addEventListener('fullscreenchange',label)
    document.addEventListener('languagechange',label)
    label()
  }
  viewport()
}
