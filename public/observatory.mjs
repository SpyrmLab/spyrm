// One WebGL context travels with Echo between the lab and the specimen viewer.
import * as T from './vendor/three.js'
import {echoShape} from './echo-shape.mjs'
import {t as translate} from './i18n.mjs'
import {swimmer,labZoom,halfFrame} from './swim.mjs'
import {tailMotion,swimHeading} from './echo-motion.mjs'
import {glass} from './echo-glass.mjs'
import {family,profiles} from './relay.mjs'
const $=id=>document.getElementById(id)
const clamp=T.MathUtils.clamp
export async function install(gl){
  const canvas=gl.canvas,host=$('specimen'),viewer=$('viewer'),dock=$('docking')
  const inspect=$('inspect-echo'),home=$('home-pose')
  const renderer=new T.WebGLRenderer({context:gl,canvas,alpha:true,antialias:true})
  renderer.outputColorSpace=T.SRGBColorSpace
  renderer.setClearColor(0,0)
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-2,2,2,-2,.1,18)
  camera.position.z=7
  const U={bones:{value:null},grid:{value:0},lid:{value:1},gaze:{value:new T.Vector2()}}
  const mats=glass(U),echo=echoShape(mats)
  const tail=tailMotion(echo.spine),heading=swimHeading()
  U.bones.value=tail.joints
  // Centre the turntable slightly behind the mantle to balance the fin.
  const axis=new T.Group()
  echo.root.position.z=.23
  axis.add(echo.root)
  scene.add(axis)
  // Prepare the actual materials while the arrival animation is visible.
  // Never let a lost context or a stalled driver block the page indefinitely.
  if(gl.getExtension('KHR_parallel_shader_compile')&&renderer.compileAsync){
    let timeout
    try{
      const prepared=renderer.compileAsync(scene,camera)
      // The canvas is still hidden. Flush once so the driver receives
      // the queued builds even if it skips painting the hidden element.
      gl.flush()
      await Promise.race([prepared,new Promise(done=>{timeout=setTimeout(done,240)})])
    }catch{/* The first render can still compile the programs normally. */}
    finally{clearTimeout(timeout)}
  }
  const pivot=echo.crown.position.clone().add(echo.root.position)
  const head=new T.Vector3(),tip=new T.Vector3()
  const anchor=new T.Vector2()
  const pose=new T.Quaternion(),manual=new T.Quaternion(),angles=new T.Euler(0,0,0,'YXZ')
  // Keep the face ahead of the center while leaving space for the stroke.
  // Allow deliberate cropping only when the viewer has zoomed in.
  function frameSwimmer(course,bob,dt){
    const e=course.extension
    const zoom=viewer.open?.915:labZoom
    axis.position.set(0,-.092+.063*bob,0)
    if(!e){anchor.set(0,0);return zoom}
    // Let the head lead the turn while the framing catches up gently.
    const catchUp=1-Math.exp(-dt*5.5)
    anchor.x+=(course.x-anchor.x)*catchUp
    anchor.y+=(course.y-anchor.y)*catchUp
    head.copy(pivot).applyQuaternion(axis.quaternion).add(axis.position)
    let x0=-1.24,x1=1.24,y0=-1.2,y1=1.2
    for(let i=1;i<echo.spine.length;i++){
      tip.copy(echo.spine[i]).applyMatrix4(tail.joints[i])
      const taper=1-.055*tip.y
      tip.set(tip.x*1.16*taper,tip.y*1.03,tip.z*1.07*taper).applyQuaternion(axis.quaternion)
      const r=.09+.89*(1-i/8)
      x0=Math.min(x0,tip.x-r);x1=Math.max(x1,tip.x+r)
      y0=Math.min(y0,tip.y-r);y1=Math.max(y1,tip.y+r)
    }
    const half=Math.max(halfFrame(zoom,e),(x1-x0)*.5,(y1-y0)*.5)
    const x=head.x*(1-e)+anchor.x*e*.83
    const y=head.y*(1-e)+anchor.y*e*.83
    // Release the framing correction gradually, including for a manual
    // pose that has turned the resting curl toward a corner of the canvas.
    const fit=T.MathUtils.smoothstep(e,0,.22)
    axis.position.x+=(clamp(x,-half-x0,half-x1)-head.x)*fit
    axis.position.y+=(clamp(y,-half-y0,half-y1)-head.y)*fit
    return T.MathUtils.lerp(zoom,1.88/half,fit)
  }
  let frame=0,stamp=0,elapsed=.1,width=0,visible=true,dirty=true,lost=false
  let photoTimer=0,velocity=0,coast=0,mag=1,quality=1,late=0,steady=0
  let yaw=0,pitch=0,ty=0,tx=0,spin=false,wire=false,zoom=1,press=null,blocked=false
  let until=0,running=false,calm=false,obscured=false
  const tilt=new T.Vector2(),aim=new T.Vector2()
  const swim=swimmer(host,viewer,refresh)
  let budget=2048
  function resize(){
    const w=host.clientWidth
    if(!w)return
    const size=Math.round(Math.min(budget,w*Math.min(3,Math.max(2,devicePixelRatio)))*quality)
    if(width!==size){
      width=size
      renderer.setSize(width,width,false)

    }
    dirty=true
  }
  const rotate=v=>{
    spin=v
    $('spin').setAttribute('aria-pressed',String(v))
    refresh()
  }
  function meshMode(on){
    wire=on
    $('wire').setAttribute('aria-pressed',String(on))
    U.grid.value=Number(on)
    family.grid=on
    refresh()
  }
  function distance(value){
    zoom=clamp(value,.76,1.6)
    $('minus').disabled=zoom<=.76
    $('plus').disabled=zoom>=1.6
    refresh()
  }
  function reset(){
    swim.reset()
    rotate(false);meshMode(false);distance(1)
    tx=ty=0;yaw=calm?0:Math.atan2(Math.sin(yaw),Math.cos(yaw));pitch=calm?0:pitch
    aim.set(0,0);press=null;until=0;velocity=coast=0
    refresh()
  }
  function open(){
    if(viewer.open||lost)return
    // A direct Swim link opens a top-layer dialog during startup.
    const arrival=$('arrival')
    if(arrival)viewer.append(arrival)
    viewer.showModal()
    $('photo-status').textContent=''
    $('turntable').append(host)
    swim.reset()
    host.setAttribute('aria-label',translate('Rotate Echo with the arrow keys'))
    host.focus({preventScroll:true})
    visible=true;aim.set(0,0)
    resize();refresh()
  }
  function restore(){
    if(viewer.open)return
    dock.append(host)
    host.setAttribute('aria-label',lost?translate('Ask Echo'):translate('Inspect Echo in 3D. Drag to rotate.'))
    reset();resize()
    if(!lost)inspect.focus({preventScroll:true})
    if(['#echo','#swim'].includes(location.hash))history.replaceState(null,'','#lab')
  }
  inspect.onclick=open
  $('exit-viewer').onclick=()=>viewer.close()
  viewer.onclose=restore
  viewer.addEventListener('click',e=>{if(e.target===viewer)viewer.close()})
  $('wire').onclick=()=>meshMode(!wire)
  $('spin').onclick=()=>{
    if(swim.free)swim.roaming(false)
    rotate(!spin)
  }
  $('swim').onclick=()=>{
    rotate(false)
    velocity=0
    ty=Math.round(yaw/(Math.PI*2))*Math.PI*2;tx=0
    distance(1)
    swim.roaming(!swim.free)
  }
  $('minus').onclick=()=>distance(zoom-.14)
  $('plus').onclick=()=>distance(zoom+.14)
  home.onclick=reset
  // Render a clean, transparent portrait without the HTML instrument panels.
  // Capture in the same task as render so the WebGL buffer can be discarded.
  $('portrait').onclick=async()=>{
    const button=$('portrait'),notice=$('photo-status')
    button.disabled=true
    clearTimeout(photoTimer)
    const size=Math.min(2048,renderer.capabilities.maxTextureSize,gl.getParameter(gl.MAX_RENDERBUFFER_SIZE))
    const child=swim.free&&family.focus>=.5&&family.portrait
    const subject=child?profiles[family.leader].name.toLowerCase():'echo-04'
    const name=subject+(wire?'-grid.png':'.png')
    const blink=U.lid.value
    try{
      notice.textContent=translate('Rendering…')
      let saving
      if(child)saving=family.portrait(size)
      else{
        U.lid.value=1
        renderer.setSize(size,size,false)
        renderer.render(scene,camera)
        saving=new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
        renderer.setSize(width,width,false)
        U.lid.value=blink
        renderer.render(scene,camera)
      }
      const blob=await saving
      if(!blob||lost)throw Error()
      const link=document.createElement('a')
      link.href=URL.createObjectURL(blob)
      link.download=name
      link.click()
      setTimeout(()=>URL.revokeObjectURL(link.href),30000)
      notice.textContent=translate('PNG ready')+' · '+size+' × '+size
    }catch{
      U.lid.value=blink;renderer.setSize(width,width,false);refresh()
      notice.textContent=translate('Could not render the portrait. Try a different browser.')
    }finally{
      button.disabled=false
      photoTimer=setTimeout(()=>notice.textContent='',3400)
    }
  }
  function keys(e){
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','+','-','='].includes(e.key))return
    if(swim.free)swim.roaming(false)
    e.preventDefault();rotate(false);velocity=0;until=performance.now()+2600
    if(e.key==='Home')return reset()
    if(e.key==='ArrowLeft')ty-=.31
    if(e.key==='ArrowRight')ty+=.31
    if(e.key==='ArrowUp')tx-=.21
    if(e.key==='ArrowDown')tx+=.21
    if(viewer.open&&['+','=','-'].includes(e.key))distance(zoom+(e.key==='-'?-.14:.14))
    tx=clamp(tx,-1.33,1.33);refresh()
  }
  viewer.addEventListener('keydown',keys)
  host.addEventListener('keydown',e=>{if(!viewer.open)keys(e)})
  host.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0||lost)return
    blocked=false
    host.setPointerCapture(e.pointerId)
    ty=yaw;tx=pitch;velocity=coast=0
    press={id:e.pointerId,x:e.clientX,y:e.clientY,yaw,pitch,k:4.1/host.getBoundingClientRect().width,last:e.timeStamp}
    rotate(false)
  })
  host.addEventListener('pointermove',e=>{
    if(!press||press.id!==e.pointerId)return
    const dx=e.clientX-press.x,dy=e.clientY-press.y
    if(!blocked&&Math.hypot(dx,dy)<3)return
    blocked=true
    const next=press.yaw+dx*press.k
    const speed=1000*(next-ty)/Math.max(6,e.timeStamp-press.last)
    velocity=.56*velocity+.44*clamp(speed,-4,4)
    press.last=e.timeStamp
    ty=next;tx=clamp(press.pitch+dy*press.k,-1.33,1.33)
    aim.set(0,0);refresh()
  })
  function release(e){
    if(press?.id!==e.pointerId)return
    if(calm||e.timeStamp-press.last>65)velocity=0
    press=null;until=performance.now()+1900;refresh()
  }
  host.addEventListener('pointerup',release)
  host.addEventListener('pointercancel',release)
  host.addEventListener('lostpointercapture',release)
  host.addEventListener('click',e=>{
    if(lost)return
    if(!viewer.open&&(!blocked||e.detail===0)){
      const r=host.getBoundingClientRect()
      const x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5
      if(!calm&&$('docking').classList.contains('floating')&&e.detail&&Math.hypot(x,y)>.38)swim.steer(e,true)
      else if(document.body.classList.contains('crew-view')){
        document.dispatchEvent(new CustomEvent('spyrm:agent',{detail:{actor:'Echo'}}))
      }else open()
    }
    blocked=false
  })
  let cursorX=0,cursorY=0,look=false
  window.addEventListener('pointermove',e=>{
    if(e.pointerType!=='mouse'||press||viewer.open||calm||!visible||obscured)return
    cursorX=e.clientX;cursorY=e.clientY;look=true
  },{passive:true})
  document.addEventListener('pointerleave',()=>{look=false;aim.set(0,0)})
  function refresh(){
    dirty=true
    if(!frame&&visible&&!document.hidden&&!lost&&!obscured)frame=requestAnimationFrame(render)
  }
  function render(now){
    frame=0
    if(!visible||document.hidden||lost||obscured)return
    const active=!calm||spin||press
    if(!dirty&&!active)return
    const raw=stamp?(now-stamp)*.001:0
    const dt=clamp(raw,0,1/30)
    stamp=now;dirty=false
    if(!width)resize()
    if(!width)return
    // Leave timing headroom on a busy GPU, then recover resolution after
    // several seconds of smooth frames. An isolated slow frame costs nothing.
    if(active&&raw>0){
      late=raw>.024?late+(raw>.046?3:1):Math.max(0,late-1)
      steady=raw<.020?steady+dt:0
      if(late>=9&&quality>.66){quality=Math.max(.66,quality*.83);late=0;resize()}
      if(steady>5&&quality<1){quality=Math.min(1,quality+.10);steady=0;resize()}
    }
    const follow=calm?1:1-Math.exp(-dt*(press?43:12))
    if(look&&!viewer.open&&!press&&!calm){
      look=false
      const rect=host.getBoundingClientRect()
      if(rect.width)aim.set(clamp((cursorX-rect.left)/rect.width-.5,-1,1),clamp((cursorY-rect.top)/rect.height-.5,-1,1))
    }
    const action=swim.update(dt,press||now<until&&!viewer.open,mag)
    // Reallocate once on reaching the margin, never on every scroll tick.
    const limit=!viewer.open&&family.stream?.amount===1&&!family.focus
      ?Math.max(320,Math.ceil(family.water.bank.width*4)):2048
    if(limit!==budget){budget=limit;resize()}
    if(!calm)elapsed+=dt*(1+action.speed*1.38+Number(running)*.28)
    coast+=(Number(spin)-coast)*(calm?1:1-Math.exp(-dt*8))
    if(!press){
      ty+=dt*(coast*.64+velocity)
      velocity*=Math.exp(-dt*6.1)
    }
    if(!viewer.open&&!press&&!calm&&now>until){
      // Shortest path home, eased through a second target, without
      // discontinuities at +/- pi or jumps when releasing the pointer.
      const turns=Math.round(ty/(2*Math.PI))*2*Math.PI
      const home=1-Math.exp(-dt*2.85)
      ty+=(turns-ty)*home;tx*=1-home
    }
    // Bound the angular step if the browser delivers a batch of pointer
    // events after a pause. A long drag still reaches its exact target.
    const step=calm?Infinity:Math.min(.18,dt*10.8)
    const prevYaw=yaw,prevPitch=pitch
    yaw+=clamp((ty-yaw)*follow,-step,step)
    pitch+=clamp((tx-pitch)*follow,-step,step)
    tilt.lerp(aim,calm?1:1-Math.exp(-dt*4.8))
    const t=calm?0:elapsed
    const bob=Math.sin(t*1.72)
    const headingPose=heading.update(dt,action.leadX,action.leadY,action.pace)
    // Face the viewer with the spine extended into the water. Keep the
    // heading integrator independent so it takes over without a second kick.
    const portrait=action.portrait||0
    const course=portrait?{...headingPose,extension:T.MathUtils.lerp(headingPose.extension,1,portrait)}:headingPose
    const idle=1-course.weight
    U.gaze.value.set(idle*(tilt.x*.046+action.turn*.072)+course.x*.068,
      idle*(-tilt.y*.045-action.dive*.063)+course.y*.061)
    const blink=(t+1.56)%6.72
    U.lid.value=calm?1:1-.97*Math.exp(-Math.pow((blink-.32)/.092,2))
    if(portrait){
      const wink=1-.95*Math.exp(-(((now-640)/78)**2))
      U.lid.value=T.MathUtils.lerp(U.lid.value,wink,portrait)
    }
    U.lid.value*=1-action.squint
    const rest=1-course.extension
    // Blend only the idle and swimming poses. A drag can cross a full
    // turn and must never change which arc the heading interpolates along.
    angles.set(rest*(action.dive+tilt.y*.082+.042*Math.sin(t*1.72+.67)),
      rest*(action.turn*.665+tilt.x*.114-.215+.068*Math.sin(t*1.12)),
      rest*(-.092+.042*bob+action.lean))
    angles.x-=portrait*.09;angles.y+=portrait*.041
    pose.setFromEuler(angles).slerp(course.rotation,course.weight)
    if(!calm&&dt>0){
      const kick=tail.update(dt,action.speed,action.vx,action.vy,
        (yaw-prevYaw)/dt,(pitch-prevPitch)/dt,course)
      angles.set(course.x*kick,course.y*kick,0)
      pose.multiply(manual.setFromEuler(angles))
    }
    pose.premultiply(manual.setFromEuler(angles.set(pitch,yaw,0)))
    if(calm||!dt)axis.quaternion.copy(pose)
    else axis.quaternion.rotateTowards(pose,Math.min(.245,dt*13))
    mag+=(zoom-mag)*follow
    camera.zoom=mag*frameSwimmer(course,bob,dt)
    axis.position.y+=portrait*.078*Math.sin(t*1.9)
    camera.updateProjectionMatrix()
    if(action.speed>.005&&course.extension){
      echo.crown.updateWorldMatrix(true,false)
      // frameSwimmer leaves the last spine point relative to the head.
      tip.add(head.setFromMatrixPosition(echo.crown.matrixWorld)).project(camera)
      swim.flow(head.project(camera),tip,camera.zoom,action.ripple)
    }
    renderer.render(scene,camera)
    if(!canvas.dataset.draws){
      const {render:r,memory:m}=renderer.info
      canvas.dataset.draws=r.calls
      canvas.dataset.triangles=r.triangles
      window.__THREE_GAME_DIAGNOSTICS__={renderer:{calls:r.calls,triangles:r.triangles,geometries:m.geometries,textures:m.textures}}
    }
    if(active)frame=requestAnimationFrame(render)
  }
  function sync(){
    calm=document.body.classList.contains('calm')
    running=document.body.classList.contains('running')
    obscured=$('dialog').open
    swim.calm(calm)
    if(calm){tilt.set(0,0);aim.set(0,0);velocity=0;heading.clear();tail.clear()}
    refresh()
  }
  const observer=new MutationObserver(sync)
  observer.observe(document.body,{attributes:true,attributeFilter:['class']})
  observer.observe($('dialog'),{attributes:true,attributeFilter:['open']})
  let resizeFrame=0
  new ResizeObserver(()=>{
    if(!resizeFrame)resizeFrame=requestAnimationFrame(()=>{resizeFrame=0;resize();refresh()})
  }).observe(host)
  // Keep moving between the pool and the workbench, even across a scroll.
  new IntersectionObserver(entries=>{
    visible=entries.at(-1).isIntersecting
    if(visible)stamp=0
    refresh()
  }).observe(document.querySelector('main'))
  document.addEventListener('visibilitychange',()=>{stamp=0;refresh()})
  function available(on){
    lost=!on
    host.classList.toggle('ready3d',on)
    inspect.hidden=!on
    swim.available(on)
    if(on){
      host.removeAttribute('data-action');host.setAttribute('aria-label',translate('Inspect Echo in 3D. Drag to rotate.'))
    }else{
      if(viewer.open)viewer.close()
      host.dataset.action='chat';host.setAttribute('aria-label',translate('Ask Echo'))
    }
  }
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();available(false)})
  canvas.addEventListener('webglcontextrestored',()=>{available(true);resize();refresh()})
  function deepLink(){
    if(location.hash==='#echo'||location.hash==='#swim'){
      open()
      if(!calm&&location.hash==='#swim'&&viewer.open&&!swim.free)swim.roaming(true)
    }else if(viewer.open)viewer.close()
  }
  window.addEventListener('hashchange',deepLink)
  document.addEventListener('languagechange',()=>available(!lost))
  available(!gl.isContextLost())
  sync();resize();deepLink()
}
