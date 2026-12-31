// SPDX-License-Identifier: MIT
// Use viewport coordinates so a wheel gesture never drags the swimmer out of view.
// The arc is sampled on the renderer's clock, so a suspended tab pauses
// the whole performance. No DOM reads on the path between stops.
import {projectWake} from './water-light.mjs'
import {family} from './relay.mjs'
import {currentPath,ease} from './current-path.mjs'
import {icon} from './icons.mjs'
import {t} from './i18n.mjs'
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
const $=id=>document.getElementById(id)
export function glide(u,from,to,bow){
  const t=clamp(u,0,1)
  const d=t*t*t*(10+t*(6*t-15))
  const arc=4*d*(1-d)
  return {
    x:from.x+(to.x-from.x)*d,
    y:from.y+(to.y-from.y)*d-bow*arc,
    size:from.size+(to.size-from.size)*d,
    drive:arc
  }
}

// Retain a bounded amount of momentum when a gesture redirects a dive.
// The added tangent dies out with zero velocity and acceleration at arrival.
export function redirect(u,leg){
  const p=glide(u,leg.from,leg.to,leg.bow)
  const q=clamp(u,0,1)
  const carry=q*(1-q)**3*leg.duration
  p.x+=leg.vx*carry
  p.y+=leg.vy*carry
  if(leg.arc){
    const bend=16*q*q*(1-q)*(1-q)
    p.x+=leg.arc.x*bend
    p.y+=leg.arc.y*bend
  }
  // On a scroll, clear text before a long trip to the far edge finishes.
  if(leg.shrink){
    const t=Math.min(1,q*leg.duration/leg.shrink)
    const d=t*t*t*(10+t*(6*t-15))
    p.size=leg.from.size+(leg.to.size-leg.from.size)*d+leg.vs*t*(1-t)**3*leg.shrink
  }else p.size+=leg.vs*carry
  return p
}

// Start face-on in the rings. The tail initially points away from the
// camera, so the canvas may extend beyond the visible pool on a phone.
export const labZoom=.923
export const halfFrame=(zoom,extension)=>1.88/zoom+.69*extension
export function departure(mark,to,box,narrow){
  // The ring has radius 73 in a 200-unit viewBox. Convert the head's
  // projected diameter to the canvas size used for the entire swimmer.
  const size=mark.width*.73*halfFrame(labZoom,1)/(.54*1.88)
  const from=center(mark.left+.5*mark.width,mark.top+.53*mark.width,size)
  const leg=circuit(from,to,box,to.size,0)
  // Extend the first lap backwards. Sharing the control points through
  // the turn preserves position, velocity and curvature at the handoff.
  const x=to.x,y=to.y,s=to.size
  const bend=Math.min(box.width*.29,box.height*.32)
  const depth=Math.min(s*.79,box.height*.78)
  const first=narrow?[
    center(from.x-bend*.71,from.y-Math.max(41,(from.y-y)*.57),size*.88),
    center(x-bend,y-bend*.48,depth*1.07),
    center(x+bend*.32,y-bend*.83,depth),
    center(x+bend*.94,y+bend*.44,depth*.92)
  ]:[
    center(from.x+(x-from.x)*.22,from.y-bend*.53,size*.99),
    center(x-bend*.52,y-bend*.89,depth*.94),
    center(x+bend*.68,y-bend*.49,depth),
    center(x+bend*.42,y+bend*.59,depth*1.06)
  ]
  leg.controls.splice(3,0,...first)
  leg.duration+=4.8
  return {...leg,from,entry:true,waiting:true,release:4.6}
}

export function poolSpace(bounds,top,height,unit){
  // A mid-scroll stop leaves only part of the pool above the controls.
  // Measure that slice, including any space taken by the live strip.
  const edge=Math.max(bounds.top,top),bottom=Math.min(bounds.bottom,height)
  const room=Math.max(0,bottom-edge)
  const pool={top:edge,bottom,height:room,left:bounds.left,right:bounds.right,width:bounds.width}
  const cropped=room<bounds.height-2
  const span=Math.min(unit,pool.width*.99,cropped?Math.max(32,room-10):room*1.115)
  return {pool,span,cropped,
    near:room>Math.min(bounds.height*.56,(height-top)*.58)&&edge<height*.6,
    inside:!cropped}
}

// Each group of four controls describes a cubic B-spline. The convex hull
// keeps both the path and the changing body size inside the available water.
// Only the ends repeat. Velocity and acceleration carry through every turn.
const shallows=[
  [[-.96,.57,.62],[-1,-.84,.55],[.38,-1,.67],[1,-.28,.63],
    [.96,.95,.54],[.05,1,.69]],
  [[.62,.96,.68],[1,-.55,.58],[-.08,-.98,.61],[-1,-.4,.66],
    [-.83,.97,.52],[.93,.92,.66],[.91,-.37,.68]]
]
const deepWater=[[-.87,.81,.42],[-1,-.76,.37],[.35,-1,.47],[1,-.42,.38],
  [.91,.89,.45],[-.47,1,.37],[-.66,-.57,.46],[.79,-.74,.39],[.68,.78,.52]]
export function circuit(from,to,box,span,lap,deep=false){
  const route=deep?deepWater:shallows[lap%shallows.length]
  const controls=[from,from,from]
  const depth=deep?0:clamp((box.height/span-.93)*.62,0,.125)
  for(const [a,b,scale] of route){
    const size=Math.min(span*(scale+depth),box.width,box.height)
    const rx=Math.max(0,(box.width-size*.95)*.5-4)
    const ry=Math.max(0,(box.height-size*.95)*.5-4)
    const x=deep&&lap%2?-a:a
    controls.push(center(box.left+box.width*.5+x*rx,box.top+box.height*.5+b*ry,size))
  }
  controls.push(to,to,to)
  const stride=deep?1.37:clamp(.69+span/1580,.8,1.13)
  return {controls,duration:(controls.length-4)*stride,time:0,wait:deep?.17:.45}
}

export function cruise(u,leg){
  const points=leg.controls,n=points.length-3
  const t=clamp(u,0,1)
  // Spend less time in the low-speed ends of the spline.
  const v=t*n+.81*(1-2*t-(1-t)**n+t**n)
  const rate=(n+.81*(n*((1-t)**(n-1)+t**(n-1))-2))/leg.duration
  const i=Math.min(n-1,Math.floor(v)),s=v-i,r=1-s
  const a=points[i],b=points[i+1],c=points[i+2],d=points[i+3]
  const w1=r*r*r/6,w2=(4-6*s*s+3*s*s*s)/6,w4=s*s*s/6,w3=1-w1-w2-w4
  const x=w1*a.x+w2*b.x+w3*c.x+w4*d.x
  const y=w1*a.y+w2*b.y+w3*c.y+w4*d.y
  const size=w1*a.size+w2*b.size+w3*c.size+w4*d.size
  const h=.5*r*r,k=.5*s*s,j=1-h-k
  const dx=h*(b.x-a.x)+j*(c.x-b.x)+k*(d.x-c.x)
  const dy=h*(b.y-a.y)+j*(c.y-b.y)+k*(d.y-c.y)
  // More frequent strokes on long passes, a short glide into the bends.
  const drive=Math.tanh(Math.hypot(dx,dy)*rate/(.56*size))
  return {x,y,size,drive}
}

const center=(x,y,size)=>({x,y,size,drive:0})
function pulse(pool,x,y,diameter,opacity){
  const wave=document.createElement('i')
  wave.className='ripple'
  wave.style.cssText='left:'+x+'px;top:'+y+'px;width:'+diameter+'px;height:'+diameter+'px;margin:'+(-diameter/2)+'px'
  pool.append(wave)
  const life=wave.animate([{opacity,transform:'scale(.22)'},{opacity:0,transform:'scale(1.7)'}],{duration:1140,easing:'ease-out'})
  life.onfinish=life.oncancel=()=>wave.remove()
}
export function swimmer(host,viewer,wake){
  const dock=$('docking'),water=$('habitat'),tag=$('observation'),tank=$('turntable')
  const swim=$('swim'),tip=$('viewer-tip'),pause=$('pause-echo')
  const header=document.querySelector('.top'),library=$('library')
  const guide=()=>t('Drag to rotate')+' <span>'+t('or use arrow keys')+'</span>'
  const places=$('stations'),column=water.closest('.coast')
  const bank=currentPath()
  let sailing=false,coat=null
  const visible=new Set()
  const observer=new IntersectionObserver(items=>{
    for(const {target,isIntersecting} of items){
      if(isIntersecting)visible.add(target)
      else visible.delete(target)
    }
  })
  let point,leg,watch,scene,visit,hover
  let index=0,lastVisit=0,rest=0,hold=0,trail=0,station='',pass='',response=0
  let vx=0,vy=0,vs=0,speed=0,turn=0,dive=0,expression=0,previous=''
  let free=false,paused=false,calm=false,available=false,layout=true,scrolling=false,settle=0
  function observe(){
    observer.disconnect()
    visible.clear()
    for(const el of library.querySelectorAll('[data-perch]'))observer.observe(el)
    layout=true
  }
  observe()
  function measure(){
    const bounds=water.getBoundingClientRect()
    const width=document.documentElement.clientWidth,height=window.innerHeight
    const top=header.offsetHeight+$('beacon').offsetHeight
    const unit=Math.max(host.clientWidth,1)
    scene={width,height,top,unit,deep:viewer.open,...poolSpace(bounds,top,height,unit)}
    // Both the route and the final clip use the same measured shores.
    // No per-frame DOM reads while a lap is in progress.
    const gap=width<=760?42:0
    const right=Math.min(width-2,Math.max(bounds.right-gap,width>760?bounds.right+bounds.width*.22:0))
    const left=Math.max(2,bounds.left)
    const roof=Math.max(top+3,bounds.top-(width<=760?0:bounds.height*.11))
    const floor=Math.min(height-3,bounds.bottom-(width<=760?4:44),
      places.hidden?Infinity:places.getBoundingClientRect().top-8)
    const room=Math.max(1,floor-roof)
    const edge=Math.min(width-18,Math.ceil(column.getBoundingClientRect().right+4))
    scene.bay={left,top:roof,width:Math.max(1,right-left),height:room}
    scene.bank={left:Math.max(width-310,edge),top:top+8,width:Math.min(310,width-edge),height:Math.max(1,height-top-18)}
    scene.near=scene.near&&room>=Math.min(95,bounds.height*.4)
    scene.job=dock.dataset.training
    coat=null
    layout=false
  }
  function safe(p){
    const {width,height,top,deep}=scene
    const floor=deep?0:top
    const size=Math.min(Math.max(24,p.size),width*.995,Math.max(32,height-floor))
    const gap=size*.456+3
    return center(clamp(p.x,gap,width-gap),clamp(p.y,floor+gap,height-gap),size)
  }
  function home(){
    const {pool,width,height,unit,span,deep,near}=scene
    if(deep)return center(width/2,height/2,unit)
    if(!near)return berth()
    const bay=scene.bay
    const size=Math.min(span,bay.width*1.01,bay.height*1.04)
    return safe(center(clamp(pool.left+pool.width*.49,bay.left+size*.46,bay.left+bay.width-size*.46),
      bay.top+bay.height*.51,size))
  }
  function berth(){
    const b=scene.bank
    return center(b.left+b.width*.5,b.top+b.height*.45,Math.min(160,b.width*.97))
  }
  function protect(){
    const stop=leg?.stop||watch
    const key=viewer.open||leg?.entry&&leg.time<1.9?'open':stop||'water'
    if(coat===key)return
    coat=key
    if(key==='open'){
      dock.style.clipPath=''
      family.water=null
      return
    }
    const {bank,bay,near}=scene
    const passage=scene.width>760&&bay.height>8&&bay.left+bay.width>=bank.left
    family.water={bank,bay,near,passage}
    // Clip visits to their own illustration or the gap between headings.
    // A flying swimmer cannot cover a single line of the document.
    const zone=stop?.clear??bay
    const x=Math.floor(zone.left),y=Math.ceil(zone.top)
    const r=Math.ceil(zone.left+zone.width),b=Math.floor(zone.top+zone.height)
    const edge=bank.left,roof=bank.top
    if(!canTravel()&&!leg?.park){
      dock.style.clipPath=''
    }else if(stop){
      dock.style.clipPath='polygon('+x+'px '+y+'px,'+r+'px '+y+'px,'+r+'px '+b+'px,'+x+'px '+b+'px)'
    }else if(passage){
      // Two overlapping rectangles keep a clear route around the corner,
      // including throughout a reversal of the scroll direction.
      dock.style.clipPath='path("M '+x+' '+y+' H '+r+' V '+b+' H '+x+' Z M '+edge+' '+roof+' H '+scene.width+' V '+scene.height+' H '+edge+' Z")'
    }else if(!near){
      dock.style.clipPath='inset('+roof+'px 0 0 '+edge+'px)'
    }else{
      dock.style.clipPath='inset('+y+'px calc(100% - '+r+'px) calc(100% - '+b+'px) '+x+'px)'
    }
  }
  function hide(){
    watch?.card?.classList.remove('observed')
    watch=null
    tag.hidden=true
    host.classList.remove('traveling')
  }
  function pose(){
    protect()
    let body=family.focus?family.echo:point
    if(!viewer.open&&!watch&&!leg?.stop&&family.water&&!family.water.near){
      // A fast flick can remove the entire pool in one frame. Keep the
      // dive visible at the edge while the long axis finishes its glide.
      const {bank,passage,bay}=family.water
      if(!passage||body.y>bay.top+bay.height){
        const size=Math.min(body.size,bank.width*1.25)
        const edge=size*.29
        body=center(clamp(body.x,bank.left+edge,scene.width-edge),
          clamp(body.y,bank.top+edge,bank.top+bank.height-edge),size)
      }
    }
    if(!dock.classList.contains('floating')&&!viewer.open){
      host.style.transform='';previous=''
      return
    }
    const {width,height,deep,unit}=scene
    // Let taps reach the page if the returning swimmer crosses a field.
    host.classList.toggle('passing',!deep&&scene.cropped&&body.y+body.size*.5>scene.pool.bottom)
    const x=body.x-(deep?width:body.size)*.5
    const y=body.y-(deep?height:body.size)*.5
    const transform='translate3d('+x.toFixed(2)+'px,'+y.toFixed(2)+'px,0) scale('+(body.size/unit).toFixed(5)+')'
    if(transform!==previous){host.style.transform=transform;previous=transform}
  }
  const root=document.documentElement
  function stage(){
    if(root.dataset.opening!=='in'||!canTravel()||viewer.open||!scene.near||scrollY>4||
        (location.hash&&location.hash!=='#lab')||scene.height<340)return
    const mark=document.querySelector('.arrival-water')?.getBoundingClientRect()
    if(!mark?.width)return
    leg=departure(mark,home(),swimmingArea(),scene.width<=760)
    index=1
    point=leg.from
    root.dataset.departure='echo'
  }
  function reset(){
    hide()
    delete root.dataset.departure
    family.route.entry=null
    family.stream=null;sailing=false
    leg=visit=hover=null
    index=lastVisit=0
    vx=vy=vs=turn=dive=speed=expression=hold=settle=response=0
    free=scrolling=false;station=''
    dock.classList.toggle('floating',available&&!calm&&!paused)
    measure()
    point=home()
    stage()
    family.route.open=false
    rest=scene.near?.76:.05
    if(!scene.near&&!viewer.open)host.classList.add('traveling')
    pose()
    swim.setAttribute('aria-pressed','false')
    tip.innerHTML=guide()
    tank.classList.remove('roaming')
  }
  function go(dest,wait,stop=null,duration=0,bend=1){
    hide()
    const to=safe(dest)
    const dx=to.x-point.x,dy=to.y-point.y,r=Math.hypot(dx,dy)
    const span=Math.max(r/590,duration||clamp(.62+r/585,.76,2.35))
    const clearance=Math.min(point.y-point.size*.44,to.y-to.size*.44)-(viewer.open?0:scene.top)
    const bow=Math.min(r*.22,free?100:74,Math.max(0,clearance-3))*bend
    const cap=Math.min(720,180+r/span)
    leg={from:point,to,time:0,duration:span,wait,stop,bow,
      vx:clamp(vx,-cap,cap),vy:clamp(vy,-cap,cap),vs:clamp(vs,-to.size/span,point.size/span)}
    if(!viewer.open&&point.size>to.size*1.6&&(settle>0||stop||!scene.near))leg.shrink=Math.min(span,.38)
    if(stop||!scene.near||point.size<scene.span*.53||point.y>scene.pool.bottom)host.classList.add('traveling')
  }
  function swimmingArea(){
    const {width,height}=scene
    if(free)return {left:6,top:58,width:width-12,height:Math.max(24,height-145)}
    return scene.bay
  }
  function roam(){
    hide()
    const {width,height,unit,span}=scene
    const dest=free?center(width*.5,height*.47,unit*.76):home()
    if(!free&&(point.y>scene.pool.bottom||point.size<span*.45)){
      go(dest,.14,null,1.16)
      return
    }
    const area=swimmingArea()
    const scale=free?unit:Math.min(span,area.width,area.height*(scene.job?.84:1.04))
    leg=circuit(point,dest,area,scale,index++,free)
  }
  function guideTo(to,wait,duration){
    // A tap behind a moving swimmer needs room to carve a turn, not a
    // dead stop on the same line. Keep the bend on the current tangent.
    go(to,wait,null,duration,0)
    const dx=leg.to.x-point.x,dy=leg.to.y-point.y
    const r=Math.hypot(dx,dy)
    if(r<8)return
    const nx=-dy/r,ny=dx/r
    const side=nx*vx+ny*vy
    const box=swimmingArea()
    const room=nx*(box.left+box.width*.5-point.x)+ny*(box.top+box.height*.5-point.y)
    const sign=Math.sign(Math.abs(side)>24?side:room)||1
    const reverse=clamp(-(vx*dx+vy*dy)/(r*180),0,1)
    const bend=sign*Math.min(r*(.15+.13*reverse),free?105:48)
    leg.arc={x:nx*bend,y:ny*bend}
  }
  function inspect(job){
    const target=$(job.id)
    if(!target)return false
    const row=target.closest('section').querySelector('.head')
    if(!target.dataset.note||job.run&&target.dataset.run!==job.run)return false
    if(job.prediction&&job.prediction!==target.firstElementChild)return false
    const start=row.firstElementChild.getBoundingClientRect()
    const end=row.lastElementChild.getBoundingClientRect()
    const space=end.left-start.right-12
    const size=Math.min(innerWidth<760?56:80,space)
    const y=end.y+end.height/2
    if(size<34||y<scene.top+size/2||y>scene.height-size/2)return false
    const x=start.right+size*.5+6
    const stop={target,job,room:space-size-6,text:target.dataset.note,
      clear:{left:start.right+4,top:y-size/2,width:space,height:size},
      snapshot:target.firstElementChild,size}
    go(center(x,y,size),1.65,stop)
    return true
  }
  function look(card){
    if(!card?.isConnected)return false
    const anchor=card.querySelector('.gp-specimen,.gp-model,.signal')
    const box=anchor.getBoundingClientRect()
    const plate=card.classList.contains('dataset')
    const size=plate?clamp(box.width*.28,65,119):Math.min(104,box.width*1.25)
    const x=box.left+(plate?size*.54+4:box.width*.5)
    const y=box.top+(plate?size*.47+7:box.height*.5)
    if(!size||y<scene.top+size*.49||y>scene.height-size*.5)return false
    const stop={target:card,card,text:card.dataset.note,size,room:0,clear:box}
    if(plate)stop.room=box.right-x-size*.5-7
    else if(card.classList.contains('record')){
      const next=card.querySelector('.settings-line').getBoundingClientRect()
      const rec=card.querySelector('.rec>div')
      const rect=rec.getBoundingClientRect()
      if(next.top<rect.bottom){
        stop.room=next.left-rect.right-25
        stop.offset=rect.right+12-x
      }
    }
    go(center(x,y,size),1.56,stop)
    return true
  }
  function stale(stop){
    const {target,card,snapshot,text}=stop
    if(!target.isConnected||text!==target.dataset.note)return true
    return card?!visible.has(card):snapshot!==target.firstElementChild
  }
  function arrive(stop){
    if(stale(stop)){hide();rest=.05;return}
    watch=stop;hold=0
    stop.card?.classList.add('observed')
    if(!stop.text||stop.room<(stop.card?123:90))return
    tag.textContent=stop.text
    tag.style.maxWidth=Math.min(stop.room,245)+'px'
    tag.hidden=false
    const x=point.x+(stop.offset??stop.size*.44)
    const y=point.y-tag.offsetHeight*.5
    if(tag.offsetHeight>60||y<scene.top||x+tag.offsetWidth>scene.width-5){tag.hidden=true;return}
    tag.style.transform='translate3d('+x+'px,'+y+'px,0)'
  }
  // Only explicit card visits interrupt the continuous margin route.
  // While the reader scrolls, keep the clock and the order of the school.
  function enterBank(){
    const p=bank.poses[5]
    go(center(p.x,p.y,p.size*1.26),0,null,.67)
    leg.duration=.67
    leg.shrink=.35
    leg.bank=true
    sailing=true
    host.classList.add('traveling')
  }
  function canTravel(){return available&&!calm&&(!paused||viewer.open)}
  function steer(e,edge=false){
    if(!canTravel()||leg?.waiting||!viewer.open&&!scene.near||!edge&&e.target.closest('button,a')||viewer.open&&!free)return
    if(layout)measure()
    const box=swimmingArea()
    const distance=Math.min(e.clientX-box.left,box.left+box.width-e.clientX,
      e.clientY-box.top,box.top+box.height-e.clientY)
    const size=Math.min(free?scene.unit*.47:clamp((distance-5)/.46,scene.span*.43,scene.span*.59),
      box.width-12,box.height-12)
    const margin=size*.46+5
    const x=clamp(e.clientX,box.left+margin,box.left+box.width-margin)
    const y=clamp(e.clientY,box.top+margin,box.top+box.height-margin)
    if(!Number.isFinite(x+y))return
    visit=hover=null
    guideTo(center(x,y,size),.84,clamp(.82+Math.hypot(x-point.x,y-point.y)/535,.99,2.6))
    pulse(free?tank:dock,e.clientX,e.clientY,68,.98)
    wake()
  }
  document.querySelector('.shallow').addEventListener('click',e=>{
    if(!e.target.closest('.setup'))steer(e)
  })
  tank.addEventListener('click',e=>steer(e))
  function approach(e){
    if(viewer.open||!canTravel()||e.type==='pointerover'&&(e.pointerType==='touch'||settle>0))return
    const card=e.target.closest('[data-perch]')
    if(!card||card===watch?.card||card===leg?.stop?.card||card.contains(e.relatedTarget))return
    hover={card,delay:e.type==='pointerover'?.21:.04}
    wake()
  }
  library.addEventListener('pointerover',approach)
  library.addEventListener('pointerleave',()=>{hover=null})
  library.addEventListener('focusin',approach)
  library.addEventListener('click',e=>{if(!e.target.closest('button,a,input'))approach(e)})
  document.addEventListener('collectionchange',observe)
  document.addEventListener('echo-visit',e=>{
    if(viewer.open||!canTravel())return
    visit={...e.detail,delay:.19,expiry:1.9}
    wake()
  })
  function pauseLabel(){
    pause.hidden=calm||!available
    pause.title=t(paused?'Resume roaming':'Pause roaming')
    pause.setAttribute('aria-label',pause.title)
    pause.setAttribute('aria-pressed',String(paused))
    pause.innerHTML=icon(paused?'play':'pause')
  }
  pause.onclick=()=>{
    paused=!paused
    pauseLabel()
    if(layout)measure()
    if(paused&&scene.inside&&scene.near){
      const {pool,unit}=scene
      visit=hover=null
      guideTo(center(pool.left+pool.width*.5,pool.top+pool.height*.5,unit),0,.92)
      leg.park=true
    }else reset()
    wake()
  }
  document.addEventListener('languagechange',()=>{pauseLabel();layout=true})
  window.addEventListener('scroll',()=>{
    if(leg?.park)reset()
    if(viewer.open)return
    if(!canTravel()){measure();protect();return}
    if(settle<=0)scrolling=true
    settle=.14;layout=true;hover=null
    wake()
  },{passive:true})
  const sizes=new ResizeObserver(()=>{layout=true;wake()})
  for(const el of [water,places,header,$('beacon'),dock,water.closest('.coast'),$('workbench'),library,tank])if(el)sizes.observe(el)
  function roaming(on){
    free=on
    index=0;rest=0;visit=null
    swim.setAttribute('aria-pressed',String(on))
    tip.innerHTML=on?t('Tap the water to guide Echo'):guide()
    tank.classList.toggle('roaming',on)
    if(!on)go(home(),2)
    wake()
  }
  function decide(dt){
    if(layout||scene.job!==dock.dataset.training){
      const old=scene
      measure()
      if(old.width!==scene.width||old.deep!==scene.deep||viewer.open&&!free&&old.height!==scene.height){
        reset()
        return
      }
      // Mobile address bars resize the visible area throughout a swipe.
      if(!viewer.open&&old.height!==scene.height){
        if(settle<=0)scrolling=true
        settle=.14
      }
      if(!viewer.open&&scene.near&&(!!old.job!==!!scene.job||Math.abs(old.bay.height-scene.bay.height)>3||
        Math.abs(old.bay.top-scene.bay.top)>3)&&!scrolling&&settle<=0&&!leg?.entry){
        go(home(),.07,null,.72)
      }
    }
    if(viewer.open){
      if(free&&!leg&&(rest-=dt)<=0)roam()
      return
    }
    const previous=family.stream?.amount||0
    if(!scene.near||previous>0){
      const poses=bank.step(dt,scene.bank)
      const amount=clamp(previous+dt*(scene.near?-1.55:1.92),0,1)
      family.stream=amount?{poses,amount,blend:ease(amount)}:null
    }
    if(scrolling){
      scrolling=false
      visit=null
      if(!scene.near){
        if(!sailing||watch||leg?.stop)enterBank()
      }else if(!leg?.entry||leg.waiting)go(home(),.06,null,.62)
    }
    if(settle>0){
      settle=Math.max(0,settle-dt)
      if(!settle&&scene.near&&!leg?.entry&&!leg?.stop){
        // A long drag changes the goal after the first steering decision.
        const dest=home()
        if(Math.abs(point.y-dest.y)>scene.bay.height*.32||point.size>dest.size*1.05)
          go(dest,.05,null,.58)
      }
    }
    if(!scene.near){
      station=''
      if(!sailing||!leg&&!watch&&rest>0)enterBank()
      if(leg?.bank){
        const p=bank.poses[5]
        leg.to=center(p.x,p.y,p.size*1.26)
      }
    }else if(sailing){
      sailing=false
      go(home(),.09,null,.78)
    }
    const job=scene.near&&dock.dataset.training
    if(job){
      if(pass!==dock.dataset.pass){pass=dock.dataset.pass;response=.27}
      if(!station)visit=null
      station=job
    }else station=''
    if(!settle&&hover&&(hover.delay-=dt)<=0){look(hover.card);hover=null}
    if(!settle&&visit){
      visit.delay-=dt;visit.expiry-=dt
      if(visit.delay<=0&&(inspect(visit)||visit.expiry<0))visit=null
    }
    if(watch&&stale(watch)){hide();rest=0}
    if(leg||(rest-=dt)>0)return
    if(!scene.near){
      if(watch)enterBank()
      return
    }
    if(!job&&index-lastVisit>=2&&!watch&&family.leader<0){
      lastVisit=index
      if(inspect({id:'summary'}))return
    }
    roam()
  }
  // The renderer supplies clip coordinates after skinning and projection.
  // Use the same display transform as pose(), including zoom and dives.
  function flow(head,tip,zoom,ripple){
    if(!point||!canTravel()||!speed)return
    const hull=family.trail
    const body=family.focus?family.echo:point
    projectWake(hull,body,head,tip,zoom,body.vx??vx,body.vy??vy)
    if(!ripple||Math.max(Math.abs(tip.x),Math.abs(tip.y))>1)return
    const detail={x:hull.tx,y:hull.ty,size:clamp(point.size*.18,30,80)}
    $('current-field').dispatchEvent(new CustomEvent('echo-wake',{detail}))
  }
  function update(dt,manual,zoom=1){
    family.route.open=false
    if(!canTravel()&&!leg?.park){
      if(layout){measure();protect()}
      return {turn:0,dive:0,speed:0,lean:0,squint:0}
    }
    response=Math.max(0,response-dt)
    // Reuse the frame clock for both the reveal and the first stroke.
    // A hidden tab or delayed startup cannot advance the group offscreen.
    if(leg?.waiting&&root.dataset.opening!=='in'){
      if(root.dataset.opening!=='out'||!root.dataset.departure)reset()
      else leg.waiting=false
    }
    if(!manual&&!leg?.park)decide(dt)
    let leadX=0,leadY=0,ripple=false
    const pace=viewer.open?58:clamp(scene.span*.098,22,58)
    if(leg&&!leg.waiting&&!manual&&dt>0){
      const a=leg
      a.time+=dt
      if(a.entry&&a.time>=a.release)a.entry=false
      const u=Math.min(1,a.time/a.duration)
      const sample=a.controls?cruise:redirect
      const next=sample(u,a)
      const p=a.entry?next:safe(next)
      // Look along the upcoming arc to let the head start a turn before
      // the tail. Keep measured velocity for inertia and water effects.
      const future=sample(u+.15/a.duration,a)
      const ahead=a.entry?future:safe(future)
      leadX=(ahead.x-p.x)/.15
      leadY=(ahead.y-p.y)/.15
      vx=(p.x-point.x)/dt
      vy=(p.y-point.y)/dt
      vs=(p.size-point.size)/dt
      point={...p,drive:next.drive}
      if(u>=1){
        leg=null;rest=a.wait
        if(a.park){reset();return {turn:0,dive:0,speed:0,lean:0,squint:0}}
        if(a.stop)arrive(a.stop)
        else if(!settle){hide();if(!scene.near&&!viewer.open)host.classList.add('traveling')}
      }
      trail-=dt
      if(!a.stop&&point.drive>.31&&point.size>120&&trail<=0&&
        (free||scene.inside&&point.y>scene.pool.top&&point.y<scene.pool.bottom)){
        ripple=true
        trail=.29
      }
    }else if(sailing&&!watch&&!leg&&!manual&&dt>0){
      const p=bank.poses[5]
      vx=leadX=p.vx;vy=leadY=p.vy
      point=center(p.x,p.y,p.size*1.26)
      point.drive=Math.tanh(Math.hypot(vx,vy)/Math.max(24,p.size))
      vs=0
    }else vx=vy=vs=0
    const route=family.route
    route.entry=leg?.entry?leg:null
    route.open=canTravel()&&(viewer.open?free:scene.near&&!watch&&!leg?.stop&&settle<=0)
    route.x=point.x;route.y=point.y;route.size=point.size
    route.vx=vx;route.vy=vy;route.zoom=zoom
    pose()
    if(watch)hold+=dt
    const review=watch?.target.dataset.review==='yes'
    const cue=watch?Math.sin(Math.min(1,hold/.5)*Math.PI/2):0
    const nod=watch?Math.sin(hold*7)*Math.exp(-hold*1.65):station?.28*Math.sin(Math.PI*response/.27):0
    const damp=1-Math.exp(-dt*6.8)
    turn+=(Math.tanh(vx/390)*.9+.21*cue-turn)*damp
    dive+=(Math.tanh(vy/420)*.48+(review?-.15*cue:.36*nod)-dive)*damp
    speed+=(((leg||sailing&&!watch)&&!manual?point.drive:0)-speed)*damp
    expression+=((review?cue:0)-expression)*damp
    if(family.focus){
      const q=family.echo,k=family.focus
      const follow=k*(2-k)
      const glide=Math.tanh(Math.hypot(q.vx,q.vy)/Math.max(65,q.size))
      return {turn,dive,speed:speed+(glide-speed)*k,vx:q.vx,vy:q.vy,
        leadX:leadX+(q.vx-leadX)*follow,leadY:leadY+(q.vy-leadY)*follow,pace,ripple:false,lean:turn*-.18,squint:0}
    }
    const portrait=route.entry?1-clamp(leg.time/1.65,0,1):0
    return {turn,dive,speed,vx,vy,leadX,leadY,pace:pace+portrait*49,ripple,
      portrait:portrait*portrait*(3-2*portrait),lean:turn*-.28+.2*expression,squint:.48*expression}
  }
  reset()
  return {update,reset,roaming,steer,flow,get free(){return free},
    available(on){if(available!==on){available=on;pauseLabel();reset()}},
    calm(on){if(calm!==on){calm=on;swim.disabled=on;pauseLabel();reset()}}}
}
