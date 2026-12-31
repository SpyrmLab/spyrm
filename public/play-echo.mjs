// SPDX-License-Identifier: MIT
// The title and the clear margin form one continuous stretch of water.
// Draw behind controls, with a physical clip at the edges of the copy.
import {currentPath,readingPool} from './current-path.mjs'

const pauses={
  en:['Pause roaming','Resume roaming'],es:['Pausar el nado','Reanudar el nado'],
  fr:['Suspendre la nage','Reprendre la nage'],de:['Schwimmen pausieren','Weiterschwimmen'],
  pt:['Pausar nado','Retomar nado'],ja:['泳ぎを止める','泳ぎを再開'],ko:['수영 일시 정지','수영 재개'],
  zh:['暂停游动','继续游动'],id:['Jeda renang','Lanjutkan renang']
}

// Keep the trajectories even on devices with no WebGL context.
function flat(canvas,signal){
  const ctx=canvas.getContext('2d'),current=currentPath()
  if(!ctx)return
  let running=false,frame=0,last=0,clock=0,box,shape
  const palette=ctx.createRadialGradient(-.08,-.1,0,0,0,.32)
  palette.addColorStop(0,'#021535')
  palette.addColorStop(.67,'#063580')
  palette.addColorStop(1,'#23ddff')
  function draw(now){
    const dt=last?Math.min(.04,(now-last)/1000):0
    last=now;clock+=dt
    ctx.clearRect(0,0,shape.width,shape.height)
    for(const p of current.step(dt,box)){
      ctx.save()
      ctx.translate(p.x,p.y)
      ctx.scale(p.size,p.size)
      const angle=Math.atan2(p.vy,p.vx),beat=Math.sin(clock*6+p.phase)*.23
      ctx.rotate(angle)
      ctx.fillStyle='#37daff'
      ctx.beginPath()
      ctx.moveTo(-.2,-.11)
      ctx.bezierCurveTo(-.45,-.12+beat,-.65,-beat,-.92,beat)
      ctx.bezierCurveTo(-.65,.05-beat,-.46,.12+beat,-.2,.11)
      ctx.fill()
      ctx.rotate(-angle)
      ctx.fillStyle=palette
      ctx.beginPath();ctx.arc(0,0,.32,0,Math.PI*2);ctx.fill()
      ctx.fillStyle='#bdff24'
      for(const x of [-.12,.11]){
        ctx.beginPath()
        ctx.ellipse(x+.035*Math.cos(angle),x*.27,.042,.098,.21,0,Math.PI*2)
        ctx.fill()
      }
      ctx.restore()
    }
    if(!clock)signal(true)
    frame=requestAnimationFrame(draw)
  }
  function update(change){
    if(change.shape){
      shape=change.shape
      const {width,height,top,bottom,margin,dpr}=shape
      box=readingPool(width,height,top,bottom,margin)
      const w=Math.round(width*dpr),h=Math.round(height*dpr)
      if(canvas.width!==w||canvas.height!==h){
        canvas.width=w;canvas.height=h
        ctx.setTransform(dpr,0,0,dpr,0,0)
      }
    }
    if(change.running!=null)running=change.running
    if(!running){cancelAnimationFrame(frame);frame=last=0}
    else if(!frame)frame=requestAnimationFrame(draw)
  }
  return {update,dispose:()=>update({running:false})}
}

export function mount(host){
  let canvas=host.querySelector('canvas')
  const image=host.querySelector('img'),lead=host.parentElement
  const copy=lead.firstElementChild,main=lead.closest('main')
  const media=matchMedia('(prefers-reduced-motion: reduce)')
  const calm=()=>media.matches||document.body.classList.contains('calm')
  let hidden=false,paused=false,running=false,shown=false,worker,local,shape,watch,queued=0
  let stage='initial'
  canvas.id='shoal'
  canvas.setAttribute('aria-hidden','true')
  document.body.append(canvas)
  const pause=document.createElement('button')
  pause.type='button';pause.id='pause-school';pause.hidden=true
  lead.append(pause)
  function describe(){
    const lang=document.documentElement.lang.split('-')[0]
    pause.title=(pauses[lang]||pauses.en)[Number(paused)]
    pause.setAttribute('aria-label',pause.title)
    pause.setAttribute('aria-pressed',String(paused))
  }
  describe()
  new MutationObserver(describe).observe(document.documentElement,{attributes:true,attributeFilter:['lang']})
  function display(show){
    shown=show
    const hide=!show||calm()
    if(canvas.hidden!==hide)canvas.hidden=hide
    if(pause.hidden!==hide)pause.hidden=hide
    if(image.hidden===hide)image.hidden=!hide
  }
  function replace(){
    const old=canvas
    canvas=old.cloneNode(false)
    old.replaceWith(canvas)
    display(false)
  }
  async function fallback(){
    if(stage==='page'||stage==='flat'||stage==='closed')return
    stage='page'
    clearTimeout(watch)
    if(worker){worker.terminate();worker=null;replace()}
    try{
      const {runSchool}=await import('./shoal.mjs')
      if(stage==='closed')return
      local=runSchool(canvas,display)
    }catch{
      stage='flat'
      replace()
      local=flat(canvas,display)
    }
    if(local)local.update({shape,running})
    else display(false)
  }
  function start(){
    // WebKit can leave a transferred WebGL canvas blank until a scroll
    // or repaint. Present the same three instanced draws directly there.
    if(!navigator.vendor?.startsWith('Apple')&&typeof Worker!=='undefined'&&typeof canvas.transferControlToOffscreen==='function'){
      try{
        worker=new Worker(new URL('./shoal.mjs',import.meta.url),{type:'module',name:'Spyrm school'})
        stage='worker'
        const offscreen=canvas.transferControlToOffscreen()
        worker.onmessage=({data})=>{
          if(stage!=='worker')return
          clearTimeout(watch)
          display(data.show)
        }
        worker.onerror=e=>{e.preventDefault();fallback()}
        worker.onmessageerror=fallback
        worker.postMessage({canvas:offscreen,shape,running},[offscreen])
        watch=setTimeout(()=>{if(running&&!shown)fallback()},9000)
        return
      }catch{/* Use the same renderer on the page. */}
    }
    fallback()
  }
  function send(change){
    if(worker){try{worker.postMessage(change)}catch{fallback()}}
    else local?.update(change)
  }
  function resume(){
    running=!hidden&&!document.hidden&&!calm()&&!paused
    display(shown)
    if(stage==='initial'&&running)start()
    else send({running})
  }
  pause.onclick=()=>{paused=!paused;describe();resume()}
  function layout(){
    queued=0
    const width=document.documentElement.clientWidth,height=innerHeight
    const rect=lead.getBoundingClientRect(),edge=copy.getBoundingClientRect().right
    const page=main.getBoundingClientRect()
    const right=Math.min(width-2,Math.ceil(page.right+4))
    const left=Math.min(right,Math.max(Math.floor(width-580),Math.ceil(edge+8)))
    const top=Math.ceil(rect.top)+41,bottom=Math.floor(rect.bottom)-5
    const next={width:width-left,height,margin:width-right,top,bottom,dpr:Math.min(2.5,Math.max(1.5,devicePixelRatio))}
    if(shape&&Object.keys(next).every(k=>shape[k]===next[k]))return
    shape=next
    canvas.style.width=shape.width+'px'
    canvas.style.height=height+'px'
    const x=right-left,y=Math.max(0,bottom)
    canvas.style.clipPath='polygon(0 '+top+'px,100% '+top+'px,100% 100%,'+x+'px 100%,'+x+'px '+y+'px,0 '+y+'px)'
    send({shape})
  }
  function measure(){if(!queued)queued=requestAnimationFrame(layout)}
  const resize=new ResizeObserver(measure)
  for(const element of [main,lead,copy,document.querySelector('header')])resize.observe(element)
  window.addEventListener('scroll',measure,{passive:true})
  window.addEventListener('resize',measure)
  media.addEventListener('change',resume)
  document.addEventListener('visibilitychange',resume)
  window.addEventListener('pagehide',event=>{
    hidden=true
    resume()
    if(!event.persisted){
      stage='closed'
      clearTimeout(watch)
      worker?.terminate()
      local?.dispose()
    }
  })
  window.addEventListener('pageshow',()=>{hidden=false;measure();resume()})
  layout()
  resume()
}
