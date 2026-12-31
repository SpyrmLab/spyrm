// SPDX-License-Identifier: MIT
import {Matrix4,Vector3,Euler,Quaternion} from './vendor/three.js'
const dt=1/480
const limit=(v,cap)=>cap*Math.tanh(v/cap)
const blend=(a,b,k)=>a+(b-a)*k

const forward=new Vector3(0,0,1)
const ease=x=>x*x*(3-2*x)

// Smooth the projected velocity as a vector. A reversal passes through a
// front view rather than rotating the face upside down at the angle wrap.
export function swimHeading(){
  const state={x:0,y:0,weight:0,extension:0,bank:0,rotation:new Quaternion()}
  const direction=new Vector3(),roll=new Quaternion()
  let glide=0
  function clear(){
    state.x=state.y=state.weight=state.extension=state.bank=glide=0
    state.rotation.identity()
  }
  function update(seconds,vx=0,vy=0,pace=58){
    const speed=Math.hypot(vx,vy)
    const goal=ease(Math.min(1,speed/pace))
    const g=goal/Math.max(speed,1)
    const dx=vx*g-state.x,dy=-vy*g-state.y
    const maxFollow=Math.min(.245,seconds*11)/Math.max(.001,Math.hypot(dx,dy))
    const slowing=goal<state.weight&&state.x*vx-state.y*vy>=0
    const k=Math.min(maxFollow,1-Math.exp(-seconds*(slowing?5.8:14)))
    // Bank into signed curvature in screen space. The roll relaxes a
    // little after the head straightens, even if the next input is zero.
    const turn=(state.x*dy-state.y*dx)*k/Math.max(seconds,.001)
    state.bank+=(.29*Math.tanh(turn*.52)-state.bank)*(1-Math.exp(-seconds*7))
    glide+=(Math.min(1,speed/(pace*3))-glide)*(1-Math.exp(-seconds*5))
    state.x+=dx*k
    state.y+=dy*k
    state.weight=Math.min(1,Math.hypot(state.x,state.y))
    const opening=state.weight>state.extension
    state.extension+=(state.weight-state.extension)*(1-Math.exp(-seconds*(opening?6.4:3.65)))
    if(speed===0&&state.extension<.0001&&state.weight<.0001)clear()
    const n=1/Math.max(state.weight,1e-6)
    direction.set(state.x*n,state.y*n,1.12-.25*glide).normalize()
    state.rotation.setFromUnitVectors(forward,direction)
    state.rotation.multiply(roll.setFromAxisAngle(forward,state.bank))
    return state
  }
  return {update,clear}
}

export function tailMotion(spine){
  const joints=spine.map(()=>new Matrix4())
  const angles=new Float64Array(27),previous=angles.slice(),velocity=angles.slice(),target=angles.slice()
  const rot=new Euler(0,0,0,'ZYX'),base=new Vector3(),shift=new Vector3()
  // Removing each rest bend in parent space progressively straightens
  // the curl. The root is a pure rotation about the center of the face.
  const back=new Vector3(0,0,-1)
  const tangents=spine.slice(1).map((p,i)=>p.clone().sub(spine[i]).normalize())
  const unfold=tangents.map((d,i)=>new Quaternion().setFromUnitVectors(d,i?tangents[i-1]:back))
  unfold.push(new Quaternion())
  const chain=new Quaternion(),delta=new Quaternion(),wave=new Quaternion(),lead=new Quaternion()
  const trail=spine.map(()=>new Quaternion())
  const swingAxis=new Vector3()
  let time=0,phase=0,rate=2.87,remainder=0,h=0,v=0,spin=0,tilt=0,drive=0
  function clear(){
    rate=2.87
    time=phase=remainder=h=v=spin=tilt=drive=0
    for(const a of [angles,previous,velocity,target])a.fill(0)
    for(const m of joints)m.identity()
    for(const q of trail)q.identity()
  }
  function tick(speed,x,y,yaw,pitch,open){
    // Use the change of swimming velocity, not a change in page position:
    // a scroll or resize must not throw the tip forward.
    const ax=(x-h)*13,ay=(y-v)*13
    h+=dt*ax;v+=dt*ay
    spin+=dt*16*(yaw-spin);tilt+=dt*16*(pitch-tilt)
    drive+=dt*9*(speed-drive)
    time+=dt
    rate=2.87+2.35*drive+open*(1.45+2.75*drive)+.22*Math.sin(time*1.54)
    phase+=dt*rate
    const dragX=limit(h+.112*ax,1.42),dragY=limit(v+.112*ay,1.42)
    previous.set(angles)
    for(let i=1;i<=8;i++){
      const j=i*3,f=i/8
      // A traveling stroke rolls down the curve. Tilt, drag and inertia
      // bend it out of the screen plane as well as opening the curl.
      const a=phase-i*.48+.25*Math.sin(time*1.33)
      const flex=f*(.85+.15*f),pulse=(1+.27*drive)*(1-Math.exp(-time*6))
      target[j]=flex*(.21*pulse*Math.sin(a+1.74)-.23*tilt-.13*dragY)
      target[j+1]=flex*(.37*pulse*Math.sin(a+.46)+.30*dragX-.43*spin)
      target[j+2]=flex*(.35*pulse*Math.sin(a)+.135*dragX+.09*dragY-.10*spin-.034*drive-.077)
      const omega=2*Math.PI*(3.9-2.15*f),damping=2*omega*(.70-.18*f)
      for(let k=j;k<j+3;k++){
        // Carry through the parent's residual bend, including its recoil.
        const rest=target[k]+.57*(angles[k-3]-target[k-3])
        velocity[k]+=dt*((rest-angles[k])*omega*omega-velocity[k]*damping)
        angles[k]+=dt*velocity[k]
      }
    }
  }
  function update(seconds,speed=0,vx=0,vy=0,yawRate=0,pitchRate=0,course){
    const open=course?.extension||0
    const elapsed=Math.min(.05,Math.max(0,seconds))
    remainder+=elapsed
    const x=Math.tanh(vx/360),y=Math.tanh(vy/360)
    const yaw=Math.tanh(yawRate/4),pitch=Math.tanh(pitchRate/3)
    chain.identity()
    if(course){
      trail[0].identity().slerp(course.rotation,course.weight)
      lead.copy(trail[0]).invert()
      // Sweep around the silhouette when the curl changes sides.
      // Without the lateral arc, the fin passes directly behind the face.
      const arc=2.8*open*(1-open)*Math.max(0,course.x)
      swingAxis.set(course.x,course.y,0).normalize()
      chain.setFromAxisAngle(swingAxis,arc)
    }
    while(remainder>=dt){
      tick(speed,x,y,yaw,pitch,open)
      if(open>0){
        for(let i=1;i<=8;i++)trail[i].slerp(trail[i-1],dt*20)
      }
      remainder-=dt
    }
    const u=remainder/dt
    const beat=phase+remainder*rate+.12*Math.sin(1.71*time)
    for(let i=0;i<=8;i++){
      const f=i/8
      const straight=open-.62*f*open*(1-open)
      chain.multiply(delta.identity().slerp(unfold[i],straight))
      if(i===0){
        joints[0].makeRotationFromQuaternion(chain)
        continue
      }
      const j=i*3,m=joints[i]
      // Resist inward curl before the flexible tip can touch the cheek.
      const bend=blend(previous[j+2],angles[j+2],u)
      rot.set(blend(previous[j],angles[j],u),blend(previous[j+1],angles[j+1],u),
        bend>0?limit(bend,.205):limit(bend,.55))
      // Rotate at the parent’s current endpoint to keep bone lengths fixed.
      base.copy(spine[i]).applyMatrix4(joints[i-1])
      wave.setFromEuler(rot)
      if(straight>0){
        // Carry the old heading down the spine as the head turns. Bend
        // across that heading, with the biggest stroke at the thin end.
        swingAxis.copy(forward).applyQuaternion(trail[i])
        swingAxis.z=0
        const amplitude=Math.min(1,swingAxis.length()*1.6)
        swingAxis.normalize()
        const stroke=(.22+1.03*f)*Math.sin(beat-8.55*f)*amplitude*(.68+.32*drive)
        delta.setFromAxisAngle(swingAxis,stroke)
        delta.multiply(trail[i]).premultiply(lead)
        wave.slerp(delta,straight)
      }
      m.makeRotationFromQuaternion(wave.multiply(chain))
      shift.copy(spine[i]).applyMatrix4(m)
      m.setPosition(base.sub(shift))
    }
    // The head counters the first stroke by a few degrees.
    return -.043*open*drive*Math.sin(beat-1.07)
  }
  return {joints,update,clear}
}
