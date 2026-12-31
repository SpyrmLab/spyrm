// SPDX-License-Identifier: MIT
import {profiles} from './relay.mjs'
export {family} from './relay.mjs'
// School and leader positions are in CSS pixels, y positive downwards.
const {sin,cos,hypot,exp}=Math
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
const smooth=x=>x<=0?0:x>=1?1:x*x*(3-2*x)
const mix=(a,b,k)=>a+(b-a)*k
const lanes=[-.84,.83,-1.3,.22,1.39]
const spacing=[.28,.56,1.38,1.72,2.08]
// Echo falls in first, with the others offset across the very same wake.
const trailDistance=[.54,1.23,1.89,2.54,3.12]
const trailSide=[-.48,.68,-.84,.76,-.38]
const sizes=[1,.89,.82,.94,.76]
const response=[4.9,4.3,6.05,3.65,5.12]
const chaseOffset=[0,2.65,.75,3.65,4.42]
const firstTrip=[2,0,4,3,1]
const startX=[0,1.14,1.38,2.42,2.83]
const startY=[-.13,-.83,.48,-.19,-1.21]
export const school=sizes.map(()=>({}))

// Seek with acceleration and braking, limiting the change in heading even
// when a tap reverses the course in a single frame.
export function follow(p,x,y,seconds,limit,response=3.6){
  const dx=x-p.x,dy=y-p.y
  const gain=Math.min(response,limit/Math.max(1,hypot(dx,dy)))
  const k=1-exp(-seconds*10.5)
  p.vx+=(gain*dx-p.vx)*k
  p.vy+=(gain*dy-p.vy)*k
  p.x+=p.vx*seconds
  p.y+=p.vy*seconds
  const turn=smooth(hypot(p.vx,p.vy)/18)
  const heading=Math.atan2(p.vy,p.vx)-p.angle
  const arc=Math.atan2(sin(heading),cos(heading))*(1-exp(-seconds*10*turn))
  p.angle+=clamp(arc,-9*seconds,9*seconds)
}

// Record the head's path by distance, not by frame. A slowing parent
// leaves the same amount of room for the smaller swimmers to turn.
function wakePath(){
  const xs=new Float32Array(128),ys=new Float32Array(128)
  let first=0,count=0
  function clear(){count=0}
  function record(x,y,step){
    const d=hypot(x-xs[first],y-ys[first])
    if(count&&d<step)return
    if(d>step*32)clear()
    first=(first+1)%xs.length
    xs[first]=x;ys[first]=y
    count=Math.min(xs.length,count+1)
  }
  function back(out,x,y,dx,dy,along,across){
    for(let i=0;i<count&&along>0;i++){
      const j=(first+xs.length-i)%xs.length
      const ax=x-xs[j],ay=y-ys[j],d=hypot(ax,ay)
      if(d<.1)continue
      // Blend the normal along the arc so lanes bend with the path.
      const k=Math.min(.44,d/38)
      dx=mix(dx,ax/d,k);dy=mix(dy,ay/d,k)
      const part=Math.min(1,along/d)
      x-=ax*part;y-=ay*part;along-=d
    }
    out.aimX=x-dx*Math.max(0,along)-dy*across
    out.aimY=y-dy*Math.max(0,along)+dx*across
  }
  return {clear,record,back}
}

export function schoolMotion(group=school,relay=null){
  const path=wakePath()
  let w,h,top,deep,small,span,unit,time,calm,launch
  let ux=-1,uy=0,bond=0,rest=0,hx=0,hy=0,radius=0,pace=0
  // Offsets give each pup a separate, gently curving excursion.
  function home(p,i){
    const a=time*(.84+.051*i)+1.71*i
    const ox=small?.315*w:Math.min(.81*w,w-3.96*unit,w*.5+470)
    const oy=top+(small?Math.max(span*.259,unit*2.06):deep?span*.575:Math.min(span*.575,w*.62,585))
    p.homeX=ox+((small?-1:1)*startX[i]+.31*sin(a))*unit
    p.homeY=oy+(startY[i]+.25*sin(a*1.19+.47))*unit
  }
  function reset(width,height,mast,viewer,still=false){
    // The mobile address bar changes viewport height during a swipe.
    // Preserve the wake and all five trajectories across those resizes.
    const keep=w===width&&deep===viewer&&calm===still
    w=width;h=height;top=mast;deep=viewer;calm=still
    small=w<=760&&!deep
    span=small?Math.min(304,h*.328):h-top
    unit=small?clamp(Math.min(w*.093,span*.19),25,44):deep?clamp(w*.082,38,84):clamp(w*.044,42,72)
    if(keep)return unit*1.13
    launch=null
    time=rest=bond=radius=pace=0;ux=-1;uy=0
    path.clear()
    for(let i=0;i<group.length;i++){
      const p=group[i]
      home(p,i)
      p.size=unit*sizes[i];p.reveal=1
      const edge=.82*p.size
      p.x=clamp(p.homeX,edge,w-edge)
      p.y=clamp(p.homeY,top+edge,h-edge)
      p.phase=i*2.22;p.solo=p.vx=p.vy=0
      p.angle=small?0:Math.PI
      p.next=2.2+firstTrip[i]*3.25
      p.trip=3.1+i*.19
    }
    return unit*1.13
  }
  function step(dt,leader,pointer,browsing){
    const entry=relay?.route.entry
    if(entry&&entry!==launch){
      // Wait in the depth of the loading ring, on the inside of the
      // first bend. These same bodies will steer through the lab.
      launch=entry
      path.clear()
      rest=bond=radius=pace=0
      for(let i=0;i<group.length;i++){
        const p=group[i],side=trailSide[i]*unit*1.03
        p.vx=p.vy=0
        p.size=.48*unit*sizes[i]
        p.x=entry.from.x+(small?side:-i*unit*.08)
        p.y=entry.from.y+(small?i*unit*.1:side)
        p.reveal=0
        p.next=time+entry.release+2.2+firstTrip[i]*3.25
      }
    }
    if(!entry)launch=null
    if(entry?.waiting)return
    time+=dt
    const formation=entry?1-smooth((entry.time/entry.release-.65)/.35):0
    const v=hypot(leader.vx,leader.vy)
    const seat=relay?.leader??-1
    const escort=Math.max(formation,smooth((relay?.focus||0)/.78),.76*(relay?.lesson||0))
    const moving=v>9
    // A stop or the pause between laps keeps the last tangent and history.
    // The next stroke picks up the same trail, including on a tight U-turn.
    if(leader.life>0&&(moving||escort>.01)){
      if(rest>.7||!radius){
        path.clear()
        if(moving){ux=leader.vx/v;uy=leader.vy/v}
        else{ux=leader.x>w*.5?1:-1;uy=0}
      }
      if(moving){
        const turn=1-exp(-dt*12)
        ux=mix(ux,leader.vx/v,turn)
        uy=mix(uy,leader.vy/v,turn)
      }
      pace=mix(pace,v,1-exp(-dt*5))
      hx=leader.x;hy=leader.y;radius=leader.r
      path.record(hx,hy,Math.max(2.8,unit*.065))
      rest=0
    }else rest+=dt
    const together=radius&&rest<.65?1:0
    // A coasting parent briefly stops emitting waves between laps.
    const nearby=leader.life>0||(radius&&rest<1.5)
    bond=mix(bond,together,1-exp(-dt*(together?6:1.75)))
    const lure=smooth(pointer.life*1.65)*(1-escort)
    const base=browsing?unit*.55:unit
    const speed=clamp(w*.66,415,1200)
    const lesson=relay?.lesson||0
    const bay=!deep&&relay?.water?.near?relay.water.bay:null
    const playing=(relay?.play||0)*(1-lesson)*(1-lure)*(1-escort)
    const bottom=deep?h-85:small&&!browsing?top+span:h-18
    for(let i=0;i<group.length;i++){
      const p=group[i],a=time*(1.14+i*.07)+p.phase
      // Each takes a later stroke out of the same ring. Steering and
      // collision avoidance stay live all the way into the first lap.
      const leave=entry?smooth((entry.time-.32-i*.225)/.78):1
      p.reveal=entry?leave:Math.min(1,p.reveal+dt*2.8)
      if(time>p.next+p.trip){
        p.next=time+10.8+(sin(a)+1)*1.7
        p.trip=3.7+.54*cos(time+i)
      }
      const u=clamp((time-p.next)/p.trip,0,1)
      const role=profiles[i]
      const behind=i===seat
      const rank=behind?0:i<seat?i+1:i
      // Solo trips resume once Echo has returned to the front.
      p.solo=sin(Math.PI*u)**2*(1-.52*lesson)*(1-playing)*(1-escort)
      const depth=.48+.52*leave
      p.size=mix(p.size,base*sizes[i]*depth*(1+.051*sin(a*.56)-.09*p.solo),1-exp(-dt*3))
      home(p,i)
      if(browsing){
        p.homeX=w-base*(1.35+.36*sin(a))
        p.homeY=top+(h-top)*(.49+.26*sin(time*.49))+base*(i-2)*1.4
      }
      if(bond>.001){
        const lag=relay?(behind?1:i===4?.78:i===1?1.15:1):1
        const along=Math.max(radius*1.12,(radius*1.86+base*(spacing[i]+.48)-.126*v)*lag)
        const across=base*(lanes[i]+.18*sin(a))*(small?.77:1.14)
        // Distances along the curve delay each turn a little more. Leave
        // room for the leading tail and shorten the line in a small pool.
        const lane=base*(small?.76:deep?1:.92)
        const trail=radius*1.5+lane*trailDistance[rank]-Math.min(lane*.48,pace*.113)
        const side=lane*(trailSide[rank]+.16*sin(a*.84))
        path.back(p,hx,hy,ux,uy,mix(along,trail,escort),mix(across,side,escort))
      }else{p.aimX=p.homeX;p.aimY=p.homeY}
      const track=Math.max(bond,formation)
      let x=mix(p.homeX,p.aimX,track)
      let y=mix(p.homeY,p.aimY,track)
      if(p.solo>0){
        const px=w*(deep?.50:small?.44:.72)
        const py=top+span*(deep?.46:small?.49:.39)
        x=mix(x,px+w*(deep?.32:small?.30:.17)*cos(a*.86),p.solo*(relay?Math.min(1,role.range):1))
        y=mix(y,py+span*.29*sin(a*.98),p.solo)
      }
      if(playing>.001){
        const spin=relay.playTime,game=relay.game
        const chase=game==='chase'
        const theta=chase?spin*1.67-chaseOffset[i]:i*1.257+spin*(game==='circle'?1.36:.29)
        const r=Math.max(base*1.6,leader.r*1.23+base*.91)
        const reach=game==='scatter'?1.84:chase?1.08+.16*cos(spin*3+i):1
        const cx=leader.r?leader.x:relay.route.x,cy=leader.r?leader.y:relay.route.y
        x=mix(x,cx+cos(theta)*r*reach,playing)
        y=mix(y,cy+sin(theta)*r*reach,playing)
      }
      // Pip investigates the light while Mist keeps a little distance.
      if(lure){
        const k=lure*(1-bond*.42)
        const interest=role.lure
        if(interest<0){
          const dx=p.x-pointer.x,dy=p.y-pointer.y
          const force=k*Math.max(0,base*3-hypot(dx,dy))/Math.max(1,hypot(dx,dy))
          x+=dx*force;y+=dy*force
        }else{
          x=mix(x,pointer.x+base*(1.14+i*.23)*cos(a),k*interest)
          y=mix(y,pointer.y+base*(.97+i*.19)*sin(a),k*interest)
        }
      }
      // A lesson tightens the moving formation without pinning its
      // members to the text labels. Protect the whole bank on turns.
      const edge=p.size*.84
      const left=bay?bay.left+edge:deep||small||browsing?edge:w*.48+formation*(w*.027+unit*.23)
      const right=bay?bay.left+bay.width-edge:w-edge-(small&&!browsing?40:0)
      const ceiling=bay?bay.top+edge:top+edge+(deep?38:0)
      const floor=Math.max(ceiling,bay?bay.top+bay.height-edge:bottom-edge)
      p.aimX=clamp(x,left,right);p.aimY=clamp(y,ceiling,floor)
      // Anticipate collisions. Counter-steering starts before the two
      // silhouettes meet, and does not alter their current positions.
      let ax=0,ay=0
      for(let j=0;j<group.length;j++){
        if(j===i)continue
        const q=group[j]
        const dx=p.x-q.x+.085*(p.vx-q.vx),dy=p.y-q.y+.085*(p.vy-q.vy)
        const d=hypot(dx,dy)||1
        const push=Math.max(0,(p.size+q.size)*.60-d)/d
        ax+=dx*push;ay+=dy*push
      }
      let tx=p.aimX+ax*1.26,ty=p.aimY+ay*1.26
      // Echo can roll forward and grow larger while its path is stationary.
      // Keep the last path for following, but avoid the live silhouette.
      if(nearby){
        const dx=p.x-leader.x+.08*(p.vx-leader.vx),dy=p.y-leader.y+.08*(p.vy-leader.vy)
        const d=hypot(dx,dy)||1
        const avoid=Math.max(0,leader.r*1.22+p.size*.84-d)/d
        // Give the head priority even on the first turn out of the dock.
        const yieldToHead=3.8*avoid
        tx+=dx*yieldToHead;ty+=dy*yieldToHead
        // Steer to either side of the moving fin, including the tip.
        const fx=leader.tx-leader.x,fy=leader.ty-leader.y
        const u=clamp(((p.x-leader.x)*fx+(p.y-leader.y)*fy)/Math.max(1,fx*fx+fy*fy),.38,1)
        const sx=p.x-leader.x-u*fx,sy=p.y-leader.y-u*fy
        const gap=hypot(sx,sy)||1
        const push=bond*Math.max(0,leader.r*(.64-.39*u)+p.size*(.63+.19*escort)-gap)/gap
        tx+=sx*push*1.8;ty+=sy*push*1.8
      }
      const steering=relay?mix(response[i],5.6-.25*rank,escort):4.75-.17*i
      const limit=entry?mix(speed,Math.max(95,pace*1.14+unit),formation):speed
      follow(p,clamp(tx,left,right),clamp(ty,ceiling,floor),dt,limit*(1-.036*i)*leave,steering)
      // Let the flow displace a swimmer when Echo rises into its path.
      // Bound the drift per second instead of snapping it to a new position.
      if(nearby){
        const dx=p.x-leader.x,dy=p.y-leader.y
        const d=hypot(dx,dy)||1
        // New swimmers surface behind Echo. Only displace them once
        // they have reached the same depth as the wake.
        const slip=mix(9,2.1,formation)*leave**2
        const drift=Math.min(p.size*slip*dt,Math.max(0,leader.r+p.size*.69-d)*(1-exp(-dt*34)))/d
        p.x+=dx*drift;p.y+=dy*drift
      }
    }
    // The two passing swimmers temporarily occupy different lanes.
    // Allow the four spectators to yield without deflecting the pass.
    if(relay?.focus>0){
      const k=relay.focus
      const easeOut=1-exp(-dt*30)
      for(let i=0;i<group.length;i++){
        if(i===seat)continue
        const p=group[i]
        for(let j=0;j<2;j++){
          const q=j?relay.echo:relay.child
          const dx=p.x-q.x,dy=p.y-q.y,d=hypot(dx,dy)||1
          const gap=p.size*.51+q.size*(j?.31:.39)
          if(d>=gap)continue
          const slip=Math.min(dt*p.size*7,(gap-d)*easeOut)*Math.min(1,k*6)/d
          p.x+=dx*slip;p.y+=dy*slip
        }
      }
    }
    // Share a small lateral displacement when two routes cross at speed.
    // Each pair is considered once and the lighter swimmer yields more.
    const spread=1-exp(-dt*42)
    for(let i=0;i<group.length;i++){
      const p=group[i]
      for(let j=i+1;j<group.length;j++){
        const q=group[j],dx=p.x-q.x,dy=p.y-q.y
        const d=hypot(dx,dy)||1,size=p.size+q.size
        if(d>=size*.39)continue
        const shift=Math.min(6*dt,(.39-d/size)*spread)/d
        p.x+=dx*q.size*shift;p.y+=dy*q.size*shift
        q.x-=dx*p.size*shift;q.y-=dy*p.size*shift
      }
      // A tap adds velocity directly. Keep even a scattered swimmer onscreen.
      const margin=p.size*.65
      if(p.x<margin||p.x>w-margin){
        p.x=clamp(p.x,margin,w-margin)
        p.vx=0
      }
      if(p.y<top+margin||p.y>h-margin){
        p.y=clamp(p.y,top+margin,h-margin)
        p.vy=0
      }
    }
  }
  return {reset,step}
}
