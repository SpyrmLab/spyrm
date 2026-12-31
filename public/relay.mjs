// SPDX-License-Identifier: MIT
// A route is a place in the water. It belongs to whoever is in front.
// Each swimmer keeps the same blink clock and skeleton through a pass.
const {sin,cos,hypot,exp,PI}=Math
const mix=(a,b,k)=>a+(b-a)*k
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
const ease=x=>x*x*x*(10+x*(6*x-15))
export const profiles=[
  {name:'Pip',beat:1.01,lure:1,range:1.04,tint:[.06,.86,1]},   // curious
  {name:'Mist',beat:.88,lure:-.48,range:.74,tint:[.65,.48,1]}, // shy
  {name:'Zip',beat:1.21,lure:.68,range:1.18,tint:[.11,1,.71]}, // sprinter
  {name:'Drift',beat:.77,lure:.28,range:.86,tint:[.37,.55,1]}, // glider
  {name:'Kip',beat:1.09,lure:.1,range:.58,tint:[1,.5,.77]}     // shadows Echo
]
const turns=[0,2,1,4,3]
const intervals=[23,31,25,34,27]
const games=['chase','circle','scatter']

export function createFamily(){
  const route={x:0,y:0,size:0,vx:0,vy:0,zoom:1,open:false,entry:null}
  const echo={x:0,y:0,size:0,vx:0,vy:0}
  const child={x:0,y:0,size:0}
  const trail={life:0}
  const state={route,echo,child,trail,wake,water:null,stream:null,grid:false,leader:-1,focus:0,training:false,lesson:0,play:0,game:'',
    enabled:false,following:null,follow,choose,step,project,reset}
  let age=0,next=21,turn=0,phase=0,remaining=0,requested=-1,side=1
  let offsetX=0,offsetY=0,near=0,bank=0,depth=0,slotX=0,slotY=0
  // The language feed supplies a name only while work is current. Keep
  // that separate from the visual role until the pass has taken place.
  let actor=null,seat=-1,steady=0,personal=0,waterTime=0
  let gameAt=5.2,playAge=0,round=0,rate=0
  let w,h,top,deep,still,previous=false
  function reset(width,height,mast,viewer,calm){
    const keep=w===width&&deep===viewer&&still===calm
    w=width;h=height;top=mast;deep=viewer;still=calm
    if(keep)return
    age=phase=remaining=round=playAge=rate=0;next=21;gameAt=5.2
    state.leader=requested=-1
    trail.life=depth=near=offsetX=offsetY=0
    state.focus=state.lesson=state.play=0
    state.game='';state.enabled=false
    waterTime=personal=0
    state.following=null
  }
  function follow(name){
    if(actor===name)return
    seat=profiles.findIndex(p=>p.name===name)
    actor=seat>=0||name==='Echo'?name:null
    steady=0
    state.following=null
  }
  function choose(id){
    if(!state.enabled||!Number.isInteger(id)||id< -1||id>=profiles.length)return false
    requested=id
    personal=id<0?9:13.5
    remaining=id<0?0:personal
    if(id>=0&&turns[turn%5]===id)turn++
    next=age+intervals[turn%5]
    return true
  }
  function step(dt,training,browsing,ready=true){
    // The full-screen pool has its own controls. The background lab
    // retains its real training state and resumes directing the front lane on exit.
    if(deep)training=false
    const open=ready&&route.open&&!browsing&&!still&&!route.entry?.waiting
    state.enabled=open&&!training
    state.training=training
    state.lesson=mix(state.lesson,training&&!browsing&&!still&&!route.entry?1:0,1-exp(-dt*4))
    if(route.entry)waterTime=0
    else if(state.enabled)waterTime+=dt
    if(actor)steady+=dt
    personal=Math.max(0,personal-dt)
    const live=state.enabled&&!deep&&actor!==null&&steady>=.55&&waterTime>1.8&&!personal
    if(!state.enabled){
      requested=-1
      if(training&&previous)next=age+21
    }else{
      age+=dt
      if(live){
        // Use the normal dive and follow-through. Never move a swimmer
        // directly to the front or alter the interactive Swim view.
        requested=seat
        remaining=.8
        next=age+14
      }else if(age>=next&&!personal){
        const i=turn++%turns.length
        requested=turns[i];remaining=11+i*.74
        next=age+intervals[i]
      }
      remaining-=dt
      if(remaining<=0)requested=-1
    }
    previous=state.enabled
    // Retapping mid-pass reverses the current dive. The next swimmer only
    // takes the near lane once the previous one has cleared it.
    if(state.leader<0&&requested>=0){
      state.leader=requested
      near=0
    }
    if(state.leader>=0){
      const entering=state.leader===requested
      const duration=entering?2.65:(training||!open)?.98:requested>=0?1.78:2.54
      rate=mix(rate,(entering?1:-1)/duration,1-exp(-dt*10))
      phase=clamp(phase+rate*dt,0,1)
      if(!phase||phase===1)rate=0
      if(!phase&&!entering)state.leader=-1
    }
    // Travel and buoyancy have different rhythms. Spread the depth
    // change over the full stroke so the last few inches never pop.
    depth=phase*phase*(3-2*phase)
    state.focus=clamp(ease(phase),0,1)
    // A returning pupil keeps the front lane through the last few
    // percent of the dive. Wait until the slot is free to label Echo.
    const aligned=seat<0?state.leader<0:seat===state.leader&&state.focus>.94
    state.following=live&&aligned?actor:null
    if(state.enabled&&state.leader<0&&!route.entry)playAge+=dt
    if(playAge>gameAt+4.9){
      gameAt=playAge+4.45+1.12*cos(age)
      round=(round+1)%3
    }
    const u=clamp((playAge-gameAt)/4.9,0,1)
    state.game=games[round]
    const playing=state.enabled&&state.leader<0?sin(PI*u)**2:0
    state.play=mix(state.play,playing,1-exp(-dt*6))
    state.playTime=playAge-gameAt
  }
  // Sample the last rendered poses before the next steering step. The
  // simulation and the water must agree on which head left the wake.
  function wake(out,school,dt){
    trail.life=Math.max(0,trail.life-dt)
    const k=state.focus
    if(!k&&!trail.life){out.life=0;return}
    if(!k){Object.assign(out,trail);return}
    const p=school[state.leader]
    const a=trail.life?trail:route
    // Both swimmers bank outwards to pass. The group carries straight
    // through the gap, then picks up the new head and articulated tail.
    const f=ease(clamp((k-.5)*2,0,1))
    const hold=1-ease(clamp(k*2,0,1))
    out.x=route.x+(a.x-route.x)*hold+(p.x-route.x)*f
    out.y=route.y+(a.y-route.y)*hold+(p.y-route.y)*f
    out.vx=route.vx+(a.vx-route.vx)*hold+(p.vx-route.vx)*f
    out.vy=route.vy+(a.vy-route.vy)*hold+(p.vy-route.vy)*f
    out.tx=mix(mix(out.x,a.tx??a.x,hold),p.tx??p.x,f)
    out.ty=mix(mix(out.y,a.ty??a.y,hold),p.ty??p.y,f)
    out.r=mix(mix(route.size*.19,a.r??route.size*.23,hold),p.size*.34,f)
    out.life=.09
  }
  function project(slots,school,dt){
    const k=state.focus,index=state.leader
    const small=w<=760&&!deep
    const left=deep||small?0:w*.46,right=w-(small?41:0)
    const roof=top+(deep?50:0)
    const floor=deep?h-94:small?top+Math.min(317,h*.343):h-28
    const gain=1-exp(-dt*12)
    const watch=k*(1-state.lesson)*.58
    for(let i=0;i<slots.length;i++){
      const a=slots[i],p=school[i],lead=i===index
      let x=a.x,y=a.y,size=a.size
      p.focus=lead?k:0
      // As they coast, the followers turn a little toward the new leader.
      // At speed the heading takes over, just as it does for Echo.
      const gaze=lead?0:watch
      const range=Math.max(1,size*4)
      p.lookX=clamp((route.x-x)/range,-.46,.46)*(state.lesson+gaze)
      p.lookY=clamp((route.y-y)/range,-.46,.46)*gaze-.43*state.lesson
      if(lead&&k>0){
        // Follow the direction of travel with a short glide. The swimmer
        // can slow down or reverse without a sudden change of scale.
        const scale=clamp(route.zoom,.76,1.58)
        const v=hypot(route.vx,route.vy)
        const headroom=Math.max(a.size,Math.min((right-left)*.66,(floor-roof)*.66))
        const target=clamp(route.size*(.75-.09*Math.tanh(v/190))*scale,a.size*1.55,headroom)
        const glide=Math.min(.13,route.size*.104/Math.max(v,1))
        const catchUp=1-exp(-dt*6)
        offsetX=mix(offsetX,glide*route.vx,catchUp)
        offsetY=mix(offsetY,glide*route.vy,catchUp)
        const leadX=route.x+offsetX,leadY=route.y+offsetY
        // Both swimmers pass the same point. Filter lateral corrections
        // in the wake without delaying either end of the pass.
        const crossing=4*k*(1-k)
        if(!near){slotX=a.x;slotY=a.y}
        slotX=mix(slotX,a.x,catchUp)
        slotY=mix(slotY,a.y,catchUp)
        const ax=mix(a.x,slotX,crossing),ay=mix(a.y,slotY,crossing)
        const dx=leadX-ax,dy=leadY-ay
        const bearing=Math.atan2(dy,dx)
        if(!near){
          near=target
          bank=bearing
          // Give the approaching swimmer the side with more open water.
          const room=(left+right-2*leadX)*-sin(bank)+(roof+floor-2*leadY)*cos(bank)
          side=room<0?-1:1
        }
        near=mix(near,target,1-exp(-dt*3.9))
        size=a.size*(near/a.size)**depth
        // Bank around the passing lane. Limit rotation of the normal when
        // the formation bends back on itself or a tap redirects the lead.
        const angle=bearing-bank
        const turn=Math.atan2(sin(angle),cos(angle))*(1-exp(-dt*12))
        bank+=clamp(turn,-dt*3.25,dt*3.25)
        const arc=side*crossing*Math.min(headroom*.34,route.size*.236+a.size*.24)
        const bx=-sin(bank)*arc,by=cos(bank)*arc
        const edge=size*.38
        x=mix(ax,clamp(leadX,left+edge,right-edge),k)+bx
        y=mix(ay,clamp(leadY,roof+edge,floor-edge),k)+by
        x=clamp(x,edge,w-edge)
        y=clamp(y,roof+edge,floor-edge)
        const s=route.size*(a.size*1.82/route.size)**depth
        const ex=clamp(mix(route.x,ax,k)-bx,s*.39,w-s*.39)
        const ey=clamp(mix(route.y,ay,k)-by,top+s*.39,h-s*.39)
        if(dt){
          echo.vx=mix(echo.vx,(ex-echo.x)/dt,gain)
          echo.vy=mix(echo.vy,(ey-echo.y)/dt,gain)
        }
        echo.x=ex;echo.y=ey;echo.size=s
        child.x=x;child.y=y;child.size=size
      }
      if(lead&&k>0&&dt&&p.size){
        p.vx=mix(p.vx,(x-p.x)/dt,gain)
        p.vy=mix(p.vy,(y-p.y)/dt,gain)
      }else if(!lead||!k){p.vx=a.vx;p.vy=a.vy}
      p.reveal=a.reveal??1
      p.x=x;p.y=y;p.size=size;p.angle=a.angle;p.phase=a.phase;p.solo=a.solo
    }
    if(!k){echo.x=route.x;echo.y=route.y;echo.size=route.size;echo.vx=route.vx;echo.vy=route.vy}
  }
  return state
}
export const family=createFamily()
