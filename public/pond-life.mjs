// SPDX-License-Identifier: MIT
// A single transparent layer follows the lab into the larger pool.
// Positions, velocities and impulses are in CSS pixels and seconds.
import {t as tText} from './i18n.mjs'
import {family,profiles} from './relay.mjs'
import {school,schoolMotion} from './school.mjs'
import {schoolView} from './school-view.mjs'
import {hull,waterLight} from './water-light.mjs'
const {sin,cos,PI,hypot,exp}=Math
const tau=2*PI
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
const smooth=x=>x<=0?0:x>=1?1:x*x*(3-2*x)

function sprite(size,paint){
  const c=document.createElement('canvas')
  c.width=c.height=size
  const g=c.getContext('2d')
  g.translate(size/2,size/2)
  paint(g,size/2)
  return c
}
function circle(g,x,y,r,color){
  g.fillStyle=color
  g.beginPath()
  g.arc(x,y,r,0,tau)
  g.fill()
}
function light(color){
  return sprite(160,(g,r)=>{
    const glow=g.createRadialGradient(0,0,0,0,0,r)
    for(const [p,a] of [[0,'ff'],[.14,'c7'],[.47,'4a'],[1,'00']])glow.addColorStop(p,color+a)
    circle(g,0,0,r,glow)
  })
}
function paints(night){
  const cyan=night?'#62f5ff':'#007da5'
  const sheen=night?'#dbfeff':'#127baa'
  const head=sprite(64,g=>{
    const gel=g.createRadialGradient(-7,-10,1,0,0,25)
    gel.addColorStop(0,'#2f83a8')
    gel.addColorStop(.6,'#022849')
    gel.addColorStop(.84,'#045590')
    gel.addColorStop(1,cyan)
    circle(g,0,0,25,gel)
    g.strokeStyle='#d2fbff'
    g.lineWidth=2
    g.beginPath();g.arc(0,0,21,3.74,4.84);g.stroke()
    for(const x of [1,13]){
      g.beginPath()
      g.ellipse(x,x===1?-3:2,3.6,x===1?8:6,.18,0,tau)
      g.fillStyle='#caff4e';g.fill()
    }
  })
  const bubble=sprite(52,g=>{
    const glaze=g.createRadialGradient(0,0,4,0,0,23)
    glaze.addColorStop(0,cyan+'00')
    glaze.addColorStop(.7,cyan+'0a')
    glaze.addColorStop(.96,cyan+'6a')
    glaze.addColorStop(1,sheen+'c0')
    circle(g,0,0,23,glaze)
    g.strokeStyle='#ffffff';g.lineWidth=3
    g.beginPath();g.arc(0,0,18,3.79,4.5);g.stroke()
    circle(g,11,12,2.5,sheen)
  })
  return {head,bubble,cyan,sheen,glow:light(night?'#25d8fb':'#41eaeb'),
    pearl:light(night?'#ccff71':'#ffffff'),night}
}

// Kept for browsers without WebGL 2 and for context recovery.
function flatSwimmer(g,p,t,paint){
  const s=p.size/44
  const bend=sin(7*t+p.phase)
  g.save()
  g.translate(p.x,p.y)
  g.scale(s,s)
  g.drawImage(paint.glow,-19,-19,38,38)
  g.rotate(p.angle)
  g.fillStyle=paint.cyan
  g.beginPath()
  g.moveTo(-4,-3.7)
  g.bezierCurveTo(-12,-4-6*bend,-15,8*bend-2,-24,3*bend)
  g.bezierCurveTo(-16,11*bend+2,-11,4-6*bend,-4,3.7)
  g.fill()
  g.drawImage(paint.head,-11,-11,22,22)
  g.restore()
}

export function install(surface){
  const field=document.getElementById('current-field')
  const viewer=document.getElementById('viewer'),dialog=document.getElementById('dialog')
  const ctx=field.getContext('2d',{alpha:true})
  if(!ctx)return
  const scene=document.getElementById('pond-scene')
  const header=document.querySelector('.top')
  const slots=school.map(()=>({}))
  const motion=schoolMotion(slots,family)
  let water=surface??undefined,view,flatEcho
  try{view=schoolView(school,()=>draw(0))}
  catch(err){console.warn('Using the small 2D swimmers.',err)}
  family.portrait=view?.portrait
  const pointer={x:0,y:0,life:0}
  const rings=[],drops=[],specks=[]
  let w=0,h=0,top=0,t=0,scale=1,frame=0,last=0,still=false,deep=false
  let palette=paints(document.documentElement.dataset.theme==='dark')
  let nextSpark=0
  const rnd=Math.random
  function reset(){
    w=field.clientWidth;h=field.clientHeight
    if(!w||!h)return
    top=deep?0:header.offsetHeight
    scale=clamp(w/1320,.62,1.32)
    // Avoid a full Retina framebuffer on wide screens. The small sprites
    // have their own supersampled textures, independent of Echo's WebGL.
    const dpr=Math.min(Math.max(1.25,devicePixelRatio),2.5,Math.sqrt(3145728/(w*h)))
    const width=Math.round(w*dpr),height=Math.round(h*dpr)
    if(field.width!==width)field.width=width
    if(field.height!==height)field.height=height
    ctx.setTransform(field.width/w,0,0,field.height/h,0,0)
    if(!still&&water===undefined){
      try{water=waterLight(scene,viewer)}
      catch(err){water=null;console.warn('Using the 2D water effects.',err)}
    }
    water?.reset(deep,still)
    pointer.life=0;last=0
    rings.length=drops.length=specks.length=0
    const count=clamp(Math.round(w*h/9900),48,180)
    for(let i=0;i<count;i++){
      specks.push({x:rnd()*w,y:rnd()*h,vx:0,vy:0,phase:rnd()*tau,
        r:i%10===0?3+rnd()*6:.48+1.1*rnd(),rise:6+17*rnd(),bubble:i%10===0})
    }
    family.reset(w,h,top,deep,still)
    const maxSize=motion.reset(w,h,top,deep,still)
    view?.resize(maxSize,dpr)
    draw(0)
    start()
  }
  function poolHeight(){
    return w<=760&&!deep?Math.min(285,h*.32):h-top
  }
  function disturb(x,y,size,tap){
    if(still||document.hidden||dialog.open)return
    if(tap)water?.touch(x,y,Math.max(14,size*.23))
    if(tap||!water?.active){
      if(rings.length>=12)rings.shift()
      rings.push({x,y,r:size,age:0,tap})
    }
    for(const p of [...slots,...specks]){
      const dx=p.x-x,dy=p.y-y,d=hypot(dx,dy)||1
      if(d>size*1.9)continue
      const push=(tap?410:85)*Math.max(0,1-d/(size*1.9))/d
      p.vx+=dx*push;p.vy+=dy*push
    }
    for(let i=0;i<(tap?16:5);i++)spark(x,y,tap?124:55,i%5===0)
  }
  function spark(x,y,v,bubble){
    if(drops.length>=74)drops.shift()
    const angle=tau*rnd(),speed=(.38+rnd()*.62)*v
    drops.push({x,y,vx:cos(angle)*speed,vy:sin(angle)*speed-12,
      r:bubble?3+4*rnd():.6+rnd(),life:1,bubble})
  }
  // Pick from the visible pose at pointer-down so a fast swimmer cannot
  // slip away between the press and release. Never capture scrolling.
  const excluded='header,a,button:not(#specimen),input,select,textarea,label,.view-head,.view-panel,#workbench,#library,[contenteditable]'
  const title=document.getElementById('spec-title')
  const lead=document.getElementById('lead-name')
  let shown=null
  const tip=document.getElementById('viewer-tip')
  const tank=document.getElementById('turntable')
  const beacon=document.getElementById('beacon')
  let pressed=null,hover=-1,caption='',pointerX=-1,pointerY=-1
  const crewOpen=()=>!deep&&!dialog.open&&document.body.classList.contains('crew-view')
  // Pair the roster with the swimmers' projected positions. This only
  // illuminates an identity, never changes the lesson or the front lane.
  const crew=document.getElementById('crew')
  const pause=document.getElementById('pause-echo')
  let target=-1,linked=-1,lit=null
  const intensity=new Float32Array(school.length+1)
  function indicate(index){
    if(index===linked)return
    lit?.removeAttribute('data-linked')
    linked=index
    lit=index<0?null:crew?.children[index]
    lit?.setAttribute('data-linked','')
  }
  function locate(node){
    if(!crew||!crewOpen()||still)return -1
    const tag=node.closest('#crew [data-actor], #stations[data-key=autonomy] [data-actor]')
    if(!tag)return -1
    if(tag.dataset.actor==='Echo')return 0
    const pupil=profiles.findIndex(p=>p.name===tag.dataset.actor)
    return pupil<0?-1:pupil+1
  }
  function clearTarget(){
    pointerX=target=-1
    indicate(-1)
    if(hover>=0){
      hover=-1
      document.body.classList.remove('over-swimmer')
    }
  }
  document.addEventListener('focusin',e=>{
    pointerX=-1
    target=e.target.matches(':focus-visible')?locate(e.target):-1
  })
  document.addEventListener('focusout',()=>{target=-1})
  window.addEventListener('blur',clearTarget)
  window.addEventListener('scroll',clearTarget,{passive:true})
  function outline(index,p,dt,alpha){
    let amount=intensity[index]
    if(linked!==index&&amount===0)return
    amount+=((linked===index?1:0)-amount)*(1-exp(-dt*16))
    intensity[index]=amount<.004?0:amount
    if(!p.size||!alpha||!intensity[index])return
    const r=Math.max(21,p.size*(index ? .58 : .42))*(1.18-.18*amount)
    ctx.globalAlpha=alpha*amount*.91
    ctx.lineWidth=1.7
    ctx.lineCap='round'
    ctx.strokeStyle=palette.night?'#c0fff3':'#075475'
    ctx.beginPath()
    for(let j=0;j<4;j++){
      const angle=j*PI/2
      ctx.moveTo(p.x+cos(angle-.4)*r,p.y+sin(angle-.4)*r)
      ctx.arc(p.x,p.y,r,angle-.4,angle+.4)
    }
    ctx.stroke()
    ctx.lineCap='butt'
  }
  function pick(x,y,touch=false){
    if((!family.enabled&&!crewOpen())||dialog.open||!deep&&family.water&&!family.water.near)return -1
    let best=Infinity,id=-1
    for(let i=0;i<school.length;i++){
      const p=school[i]
      if(p.reveal<.6)continue
      const r=Math.max(touch?23:16,p.size*.42)
      const d=hypot(x-p.x,y-p.y)/r
      if(d<=1&&d<best){best=d;id=i}
    }
    return id
  }
  function choose(i){
    if(!family.choose(i))return
    pointer.life=0
    if(i<0)return
    const p=school[i]
    water?.touch(p.x,p.y,Math.min(45,p.size*.42))
    for(let j=0;j<8;j++)spark(p.x,p.y,65,j%3===0)
  }
  document.addEventListener('pointerdown',e=>{
    pressed=null
    if(!e.isPrimary||e.button!==0||e.target.closest(excluded))return
    const i=pick(e.clientX,e.clientY,e.pointerType!=='mouse')
    if(i<0)return
    pressed={i,x:e.clientX,y:e.clientY,id:e.pointerId}
    if(e.target.closest('#specimen'))e.stopPropagation()
  },true)
  document.addEventListener('pointercancel',()=>{pressed=null},true)
  document.addEventListener('click',e=>{
    const origin=pressed
    pressed=null
    if((!family.enabled&&!crewOpen())||!e.detail||e.target.closest(excluded)||dialog.open)return
    if(origin&&hypot(e.clientX-origin.x,e.clientY-origin.y)>15)return
    const i=origin?.i??pick(e.clientX,e.clientY)
    if(i<0)return
    e.stopPropagation()
    if(crewOpen()){
      document.dispatchEvent(new CustomEvent('spyrm:agent',{detail:{actor:profiles[i].name}}))
      return
    }
    choose(family.leader===i?-1:i)
  },true)
  document.addEventListener('keydown',e=>{
    if(!family.enabled||dialog.open||e.altKey||e.metaKey||e.ctrlKey||e.repeat)return
    if(!deep&&e.target.id!=='specimen'||!/^\d$/.test(e.key)||Number(e.key)>school.length)return
    e.preventDefault()
    choose(Number(e.key)-1)
  })
  function labels(){
    if(lead&&shown!==family.following){
      shown=family.following
      lead.textContent=shown||''
      if(shown)lead.dataset.actor=shown
      else delete lead.dataset.actor
    }
    const next=family.training||family.focus<.5?'Echo':profiles[family.leader].name
    if(caption!==next){
      title.textContent=next
      caption=next
    }
    if(deep&&tank.classList.contains('roaming')){
      const help=tText(family.training?'Echo is training':view?.ready?'Tap a swimmer to lead or tap the water to steer':'Tap the water to guide Echo')
      if(tip.textContent!==help)tip.textContent=help
    }
    const over=pointerX<0?-1:pick(pointerX,pointerY)
    const onCrew=crew&&!still&&(target>=0||pointerX>=0)&&crewOpen()&&
      !family.route.entry?.waiting&&pause?.getAttribute('aria-pressed')!=='true'
    const echo=family.echo
    const atEcho=onCrew&&pointerX>=0&&hypot(pointerX-echo.x,pointerY-echo.y)<echo.size*.36
    indicate(onCrew?(over>=0?over+1:atEcho?0:target):-1)
    if(over!==hover){
      hover=over
      document.body.classList.toggle('over-swimmer',hover>=0)
    }
  }
  function lightAt(e){
    pointerX=target=-1
    if(family.route.entry?.waiting||still||!e.isPrimary||e.pointerType==='touch'||dialog.open)return
    if(e.target.closest('header,.view-head,.view-panel,input,textarea,select,[contenteditable]'))return
    target=locate(e.target)
    if(target>=0){pointer.life=0;return}
    if(!e.target.closest(excluded)){
      pointerX=e.clientX;pointerY=e.clientY
      if(pick(pointerX,pointerY)>=0){pointer.life=0;return}
    }
    pointer.x=e.clientX;pointer.y=e.clientY;pointer.life=1
    if(t>=nextSpark){
      spark(pointer.x,pointer.y,36,false)
      nextSpark=t+.036
    }
  }
  document.addEventListener('pointermove',lightAt,{passive:true})
  document.addEventListener('pointerleave',()=>{pointer.life=0;clearTarget()})
  document.addEventListener('click',e=>{
    if(still||!e.detail||e.target.closest('header,button,a,input,textarea,select,label,[contenteditable],#dialog'))return
    if(e.clientY<top)return
    pointer.x=e.clientX;pointer.y=e.clientY;pointer.life=1.22
    disturb(pointer.x,pointer.y,128*scale,true)
  },{passive:true})
  field.addEventListener('echo-wake',({detail:p})=>disturb(p.x,p.y,p.size,false))

  function plankton(p,a){
    if(p.bubble){
      ctx.globalAlpha=a*.74
      const r=p.r*scale
      ctx.drawImage(palette.bubble,p.x-r,p.y-r,r*2,r*2)
    }else{
      const r=p.r
      ctx.globalAlpha=a*.55
      ctx.drawImage(palette.glow,p.x-5*r,p.y-5*r,r*10,r*10)
      ctx.globalAlpha=a
      circle(ctx,p.x,p.y,r,palette.sheen)
    }
  }
  // Fade gradually at the edge of the copy, so a swimmer never blinks out.
  function visibility(x,y){
    if(deep)return 1
    if(w<=760&&document.body.dataset.page==='lab')return 1-.89*smooth((y-top-poolHeight())/58)
    const u=x/w,v=(y-top)/Math.max(1,h-top)
    return 1-.87*smooth((u-.045)/.08)*smooth((.52-u)/.08)*
      smooth((v-.1)/.12)*smooth((.83-v)/.1)
  }
  function draw(dt){
    // A palette change or the first RAF can precede ResizeObserver.
    // Wait for the initial school positions before advancing any joints.
    if(!w||!h)return
    const paused=!deep&&pause?.getAttribute('aria-pressed')==='true'
    if(flatEcho)flatEcho(dt)
    if(paused)dt=0
    t+=dt
    ctx.clearRect(0,0,w,h)
    const waterline=deep?null:family.water
    const browsing=waterline?!waterline.near:!deep&&document.body.dataset.page!=='lab'
    const training=beacon.dataset.active==='true'||document.body.classList.contains('running')||document.body.classList.contains('crew-busy')
    family.step(dt,training,browsing,!still&&!!view?.ready)
    family.wake(hull,school,dt)
    motion.step(dt,hull,pointer,browsing)
    family.project(slots,school,dt)
    if(waterline){
      const {bay,bank,near,passage}=waterline
      const group=family.stream
      for(let i=0;i<school.length;i++){
        const p=school[i]
        if(group){
          const to=group.poses[i],k=group.blend
          p.x+=(to.x-p.x)*k;p.y+=(to.y-p.y)*k
          p.vx+=(to.vx-p.vx)*k;p.vy+=(to.vy-p.vy)*k
          p.size+=(to.size-p.size)*k
          p.angle=Math.atan2(p.vy,p.vx)
        }
        if(!near&&(!passage||p.y>bay.top+bay.height)){
          p.size=Math.min(p.size,bank.width*.74)
          const edge=.42*p.size
          p.x=clamp(p.x,bank.left+edge,bank.left+bank.width-edge)
          p.y=clamp(p.y,bank.top+edge,bank.top+bank.height-edge)
        }else if(near&&(!passage||!group||p.x<bank.left)){
          // Bound the enlarged leader during a pass as well as the
          // ordinary five. The latter already steer around these edges.
          const edge=Math.min(.42*p.size,.47*bay.width,.47*bay.height)
          p.x=clamp(p.x,bay.left+edge,bay.left+bay.width-edge)
          p.y=clamp(p.y,bay.top+edge,bay.top+bay.height-edge)
        }
      }
    }
    labels()
    const drive=hull.life?smooth(hypot(hull.vx,hull.vy)/136)*smooth(hull.r/26):0
    if(!still)water?.draw(t,dt,palette.night,drive)
    if(waterline){
      const {near,passage,bay,bank}=waterline
      ctx.save()
      ctx.beginPath()
      if(near||passage)ctx.rect(bay.left,bay.top,bay.width,bay.height)
      if(!near||passage)ctx.rect(bank.left,bank.top,bank.width,bank.height)
      ctx.clip()
    }
    const light=smooth(pointer.life*2.1)
    pointer.life=Math.max(0,pointer.life-dt*.38)
    const px=pointer.x,py=pointer.y
    if(light){
      const r=178*scale
      ctx.globalAlpha=light*(palette.night?.21:.47)
      ctx.drawImage(palette.glow,px-r,py-r,2*r,2*r)
      ctx.globalAlpha=light*.8
      ctx.drawImage(palette.pearl,px-26,py-26,52,52)
      circle(ctx,px,py,2.4+sin(6*t)*.48,palette.night?'#d5ff64':'#057c79')
    }
    const drag=exp(-3*dt)
    for(const p of specks){
      const dx=p.x-px,dy=p.y-py
      const pull=light*Math.max(0,1-(dx*dx+dy*dy)/24500)
      p.vx=(p.vx-dy*pull*3*dt)*drag
      p.vy=(p.vy+dx*pull*3*dt)*drag
      // A moving sphere displaces the suspended particles laterally and
      // draws them back into the current after the swimmer passes.
      if(drive){
        const x=p.x-hull.x,y=p.y-hull.y
        const d2=Math.max(hull.r**2,x*x+y*y)
        if(d2<12*hull.r**2){
          const force=drive*dt*6*(hull.r**2/d2)
          const along=(x*hull.vx+y*hull.vy)/d2
          p.vx+=force*(2*x*along-hull.vx)
          p.vy+=force*(2*y*along-hull.vy)
        }
      }
      p.x+=dt*(p.vx+9*sin(t*.6+p.phase))
      p.y+=dt*(p.vy-p.rise)
      if(p.y<top-12){p.y=h+12;p.x=rnd()*w}
      if(p.x< -12)p.x=w+12
      if(p.x>w+12)p.x=-12
      plankton(p,visibility(p.x,p.y)*(.39+.24*sin(t*1.5+p.phase))+.35*pull)
    }
    for(let i=rings.length-1;i>=0;i--){
      const p=rings[i],u=p.age+=dt/(p.tap?1.35:1.05)
      if(u>=1){rings.splice(i,1);continue}
      const r=p.r*(.1+u*(1.8-.9*u))
      ctx.globalAlpha=(1-u)**2*(p.tap?.85:.49)
      ctx.strokeStyle=palette.cyan
      ctx.lineWidth=1.3
      ctx.beginPath()
      ctx.ellipse(p.x,p.y,r,r*.81,.13,0,tau)
      ctx.stroke()
      ctx.globalAlpha*=.71
      ctx.strokeStyle=palette.sheen
      ctx.lineWidth=.9
      ctx.beginPath()
      ctx.ellipse(p.x,p.y,r*.8,r*.66,.13,t,p.tap?t+5.4:t+3.8)
      ctx.stroke()
    }
    for(let i=drops.length-1;i>=0;i--){
      const p=drops[i]
      p.life-=dt*(p.bubble?.78:1.3)
      if(p.life<=0){drops.splice(i,1);continue}
      p.x+=dt*p.vx;p.y+=dt*(p.vy-18)
      p.vx*=drag;p.vy*=drag
      plankton(p,p.life)
    }

    let live=false
    try{live=view?.render(dt,t,still)}
    catch(err){
      console.warn('Using the small 2D swimmers.',err)
      view=null;family.portrait=null
    }
    outline(0,family.echo,dt,1)
    for(let i=school.length-1;i>=-1;i--){
      if(i===family.leader)continue
      const index=i<0?family.leader:i
      const p=school[index]
      if(!p.reveal)continue
      const a=p.reveal*(waterline?1:visibility(p.x,p.y))
      if(hover===index||p.focus>0){
        const r=p.size*(hover===index?.87:.69)
        ctx.globalAlpha=a*(hover===index?.42:.16*p.focus)
        ctx.drawImage(palette.glow,p.x-r,p.y-r,2*r,2*r)
      }
      outline(index+1,p,dt,a)
      ctx.globalAlpha=a
      if(live)view.draw(ctx,p,index)
      else flatSwimmer(ctx,p,t,palette)
    }
    if(waterline)ctx.restore()
    ctx.globalAlpha=1
  }
  function tick(now){
    const elapsed=now-last
    if(!last||elapsed>=15){
      draw(last?Math.min(.04,elapsed/1000):0)
      last=now
    }
    frame=requestAnimationFrame(tick)
  }
  function start(){
    // Hovering a swimmer changes the body's cursor class. Only reset the
    // clock when the loop actually starts or stops.
    const active=!still&&!document.hidden&&!dialog.open
    if(active===!!frame)return
    if(!active){
      clearTarget()
      intensity.fill(0)
    }
    if(frame)cancelAnimationFrame(frame)
    last=0
    frame=active?requestAnimationFrame(tick):0
  }
  function sync(){
    const calm=document.body.classList.contains('calm')
    flatEcho?.calm(calm)
    const changed=deep!==viewer.open||still!==calm
    still=calm
    if(deep!==viewer.open){
      deep=viewer.open
      if(deep)viewer.insertBefore(field,document.getElementById('turntable'))
      else scene.after(field)
    }
    if(changed){clearTarget();intensity.fill(0);reset()}
    else start()
  }
  const observer=new MutationObserver(sync)
  observer.observe(document.body,{attributes:true,attributeFilter:['class']})
  for(const d of [viewer,dialog])observer.observe(d,{attributes:true,attributeFilter:['open']})
  document.addEventListener('visibilitychange',start)
  document.addEventListener('palettechange',()=>{
    palette=paints(document.documentElement.dataset.theme==='dark')
    draw(0)
  })
  // Keep drawing-buffer writes out of ResizeObserver delivery. A header and
  // scene resize can arrive together when a device rotates or fonts settle.
  let resizeFrame=0
  const sizes=new ResizeObserver(()=>{
    if(!resizeFrame)resizeFrame=requestAnimationFrame(()=>{resizeFrame=0;reset()})
  })
  sizes.observe(field)
  sizes.observe(header)
  sizes.observe(scene)
  sync()
  // If the main WebGL context is unavailable, share the school clock
  // and draw a jointed silhouette on Echo's existing transparent canvas.
  return function startFlat(swimmer){
    const host=document.getElementById('specimen'),canvas=document.getElementById('echo3d')
    const brush=canvas.getContext('2d')
    if(!brush)return
    canvas.width=canvas.height=640
    brush.translate(320,320)
    const pose={x:0,y:0,size:556,angle:0,phase:0}
    const swim=swimmer(host,viewer,start)
    flatEcho=dt=>{
      const action=swim.update(dt,false)
      const {size,vx,vy}=family.route
      if(!size||still)return
      if(Math.hypot(vx,vy)>2){
        const a=Math.atan2(vy,vx)-pose.angle
        pose.angle+=Math.atan2(sin(a),cos(a))*(1-exp(-dt*9))
      }
      brush.clearRect(-320,-320,640,640)
      flatSwimmer(brush,pose,t,palette)
      swim.flow({x:0,y:0},{x:-.91*cos(pose.angle),y:.91*sin(pose.angle)},.66,action.ripple)
    }
    flatEcho.calm=on=>swim.calm(on)
    host.classList.add('ready2d')
    swim.calm(still)
    swim.available(true)
  }
}
