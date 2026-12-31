// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {runInNewContext} from 'node:vm'
import {readFileSync} from 'node:fs'
import {Vector3,Quaternion} from '../public/vendor/three.js'
import {tailMotion,swimHeading} from '../public/echo-motion.mjs'
import {waterSize,projectWake} from '../public/water-light.mjs'
import {follow,schoolMotion} from '../public/school.mjs'
import {createFamily,profiles} from '../public/relay.mjs'
import {schoolRig} from '../public/school-view.mjs'
import {acceptShapes,buildShapes,echoShape} from '../public/echo-shape.mjs'
import {glide,redirect,poolSpace,circuit,cruise,departure,labZoom,halfFrame} from '../public/swim.mjs'
import es from '../public/lang/es.mjs'
import fr from '../public/lang/fr.mjs'
import de from '../public/lang/de.mjs'
import pt from '../public/lang/pt.mjs'
import ko from '../public/lang/ko.mjs'
import {columns,copy,liveText} from '../public/lang/live.mjs'
import id from '../public/lang/id.mjs'
import ja from '../public/lang/ja.mjs'
import zh from '../public/lang/zh.mjs'
import {glass,lightPixels,studio} from '../public/echo-glass.mjs'
import {datasetArt,modelArt} from '../public/collection.mjs'
import {manifest} from '../scripts/package.mjs'
import {browserEngine} from '../broadcast/assets.mjs'

test('water budgets scale for dense displays independently of the wave simulation',()=>{
  for(const [w,h,dpr] of [[390,405,3],[1440,886,2],[1920,1080,1],[3840,2160,2],[800,4096,2]]){
    const [width,height,x,y]=waterSize(w,h,dpr)
    const [lowW,lowH,lowX,lowY]=waterSize(w,h,dpr,.6)
    assert.ok(width*height<=4510000&&width<=4096&&height<=4096)
    assert.ok(x>0&&x<=720&&y>0&&y<=500)
    assert.ok(Math.abs(w/x-h/y)<.05)
    if(Math.max(w,h)<=1920)assert.ok(width>w)
    if(h===4096)assert.equal(height,h)
    assert.ok(lowW<width&&lowH<height)
    assert.deepEqual([x,y],[lowX,lowY])
  }
})

test('pressure follows the projected head and tip through turns, zoom and dives',()=>{
  const sample={}
  for(const size of [48,320,860]){
    const center={x:520,y:420,size}
    for(const sign of [-1,1]){
      projectWake(sample,center,{x:.5*sign,y:-.3},{x:-.7*sign,y:.6},.8,145*sign,20)
      assert.equal(sample.x,center.x+sign*size*.25)
      assert.equal(sample.y,center.y+size*.15)
      assert.equal(sample.tx,center.x-sign*size*.35)
      assert.equal(sample.ty,center.y-size*.30)
      assert.equal(sample.vx,sign*145)
      assert.ok(Math.abs(sample.r-.216*size)<1e-6)
    }
  }
})

function relayFixture(){
  const f=createFamily()
  f.reset(1440,958,72,false,false)
  Object.assign(f.route,{open:true,x:950,y:480,size:380,vx:110,vy:0})
  const slots=profiles.map((_,i)=>({x:1210+i*31,y:335+i*45,size:65,vx:0,vy:0,solo:0}))
  const kids=profiles.map(()=>({}))
  function tick(dt,training=false,browsing=false){
    f.step(dt,training,browsing)
    f.project(slots,kids,dt)
  }
  tick(0)
  return {f,slots,kids,tick}
}

test('five personalities take turns with Echo and there is time for each game',()=>{
  assert.equal(new Set(profiles.map(p=>p.beat)).size,5)
  assert.equal(new Set(profiles.map(p=>p.tint.join())).size,5)
  const {f,tick}=relayFixture()
  const games=new Set(),visits=[]
  let last=-1
  for(let step=0;step<140*30;step++){
    tick(1/30)
    if(f.play>.8)games.add(f.game)
    if(f.leader>=0&&last!==f.leader)visits.push([f.leader,step/30])
    last=f.leader
  }
  assert.deepEqual([...games].sort(),['chase','circle','scatter'])
  assert.deepEqual(visits.map(p=>p[0]).sort(),[0,1,2,3,4])
  visits.forEach(([,time],i)=>{
    const delay=time-(visits[i-1]?.[1]||0)
    assert.ok(delay>=20&&delay<=35)
  })
})

test('the leader and Echo pass to opposite sides and keep continuous poses',()=>{
  for(const hz of [30,60,120]){
    const {f,kids,tick,slots}=relayFixture()
    assert.ok(f.choose(2))
    let closest=Infinity,peak=0
    for(let i=0;i<hz*3;i++){
      const p=kids[2],x=p.x,y=p.y,s=p.size
      tick(1/hz)
      closest=Math.min(closest,Math.hypot(p.x-f.echo.x,p.y-f.echo.y))
      peak=Math.max(peak,hz*Math.hypot(p.x-x,p.y-y))
      assert.ok(p.size>=s-.001&&Math.log(p.size/s)*hz<1.5)
      assert.ok(kids.every(q=>[q.x,q.y,q.size,q.vx,q.vy].every(Number.isFinite)))
    }
    assert.ok(closest>135&&peak<440)
    assert.ok(kids[2].size>slots[2].size*3)
    assert.equal(f.echo.x,slots[2].x)
    assert.equal(f.focus,1)
    assert.ok(f.choose(-1))
    for(let i=0;i<hz*3;i++)tick(1/hz)
    assert.equal(f.leader,-1)
    assert.equal(f.echo.size,f.route.size)
    assert.equal(kids[2].x,slots[2].x)
  }
})

test('rapid reselection yields to the newest swimmer and training recalls Echo',()=>{
  const {f,tick,kids}=relayFixture()
  assert.ok(!f.choose(6)&&!f.choose(.1))
  f.choose(1)
  for(let i=0;i<75;i++)tick(1/60)
  const before=f.focus
  f.choose(2);f.choose(4);tick(1/60)
  assert.ok(Math.abs(f.focus-before)<.02)
  for(let i=0;i<260;i++){
    tick(1/60)
    assert.ok(kids.filter(p=>p.focus>0).length<=1)
  }
  assert.equal(f.leader,4)
  assert.equal(f.focus,1)
  for(let i=0;i<80;i++)tick(1/60,true)
  assert.equal(f.leader,-1)
  assert.ok(f.lesson>.99&&!f.choose(0))
  for(let i=0;i<1800;i++)tick(1/60,true)
  assert.equal(f.leader,-1)
  tick(1/60,false,true)
  assert.equal(f.enabled,false)
  f.reset(390,844,92,false,true)
  for(let i=0;i<2000;i++)tick(1/60)
  assert.ok(!f.choose(2)&&!f.focus&&!f.play)
})

// Exercise steering, projection and handoff together. A fixed set of
// positions cannot catch a group leaving its leader on a pause.
function swimTogether(width,height,hz){
  const f=createFamily(),slots=profiles.map(()=>({})),kids=profiles.map(()=>({}))
  const motion=schoolMotion(slots,f),wake={},dt=1/hz
  const pointer={x:width*.93,y:height*.12,life:0}
  function resize(h){
    f.reset(width,h,0,true,false)
    motion.reset(width,h,0,true)
  }
  resize(height)
  function tick(x,y,vx,vy,size=350){
    Object.assign(f.route,{x,y,vx,vy,size,open:true})
    const b=f.focus?f.echo:f.route
    Object.assign(f.trail,{x:b.x,y:b.y,tx:b.x-b.size*.4,ty:b.y,r:b.size*.22,vx:b.vx,vy:b.vy,life:.09})
    f.step(dt,false,false)
    f.wake(wake,kids,dt)
    motion.step(dt,wake,pointer,false)
    f.project(slots,kids,dt)
  }
  return {f,kids,resize,tick,pointer,wake}
}

test('every young leader keeps Echo and the other four in its wake through a stop',()=>{
  for(const hz of [30,60,120])for(let id=0;id<5;id++){
    const {f,kids,tick,pointer,wake}=swimTogether(1440,958,hz)
    const followers=[f.echo,...kids.filter((_,i)=>i!==id)]
    const lead=kids[id]
    for(let i=0;i<=9*hz;i++){
      const t=i/hz
      if(t===1)assert.ok(f.choose(id))
      if(t>=4)pointer.life=1
      const last=lead.x
      tick(1060-105*Math.min(t,7),400,t<7?-105:0,0)
      if(t>=5){
        assert.ok(Math.abs(wake.x-last)<.001)
        assert.equal(f.focus,1)
        assert.ok(kids.every(p=>!p.solo))
        assert.ok(followers.every(p=>p.x>lead.x&&Math.hypot(p.x-lead.x,p.y-lead.y)<450))
      }
    }
    assert.ok(followers.slice(1).every(p=>p.x>f.echo.x))
    assert.ok(f.choose(-1))
    for(let i=0;i<3*hz;i++)tick(325,400,0,0)
    assert.equal(f.leader,-1)
    assert.equal(f.echo.size,350)
  }
})

test('a turn from the young leader reaches Echo before the back of the school',()=>{
  const {f,kids,tick}=swimTogether(1800,1200,60)
  for(let i=0;i<=6*60;i++){
    const t=i/60
    if(t===.5)assert.ok(f.choose(3))
    tick(350+190*Math.min(t,5),520+190*Math.max(t-5,0),t<5?190:0,t<5?0:190)
  }
  assert.ok(f.echo.vy>Math.abs(f.echo.vx))
  assert.ok(kids[4].vx>Math.abs(kids[4].vy))
  for(let i=1;i<=75;i++)tick(1300,710+190*i/60,0,190)
  assert.ok(kids[4].vy>Math.abs(kids[4].vx))
})

test('a mobile pass stays continuous across a bend and an address bar resize',()=>{
  const {f,kids,tick,resize}=swimTogether(390,844,60)
  const start={x:194,y:413,size:191}
  const lap=circuit(start,start,{left:6,top:58,width:378,height:699},191,0,true)
  let previous=start
  for(let i=0;i<60*7;i++){
    if(i===60)assert.ok(f.choose(2))
    if(i===256)resize(797)
    const p=cruise(i/60/lap.duration,lap),lead=kids[2]
    const {x,y,size}=lead
    tick(p.x,p.y,(p.x-previous.x)*60,(p.y-previous.y)*60,p.size)
    if(i>60){
      assert.ok(Math.hypot(lead.x-x,lead.y-y)<10)
      assert.ok(Math.abs(Math.log(lead.size/size))<.03)
      assert.ok(Math.hypot(lead.x-f.echo.x,lead.y-f.echo.y)>35)
    }
    if(i>=240)assert.equal(f.focus,1)
    previous=p
  }
})

test('the near pose keeps its own tail and returns to the small mesh',()=>{
  const {f,tick,kids}=relayFixture()
  const rig=schoolRig(5)
  const body=rig.scene.children[0]
  const normal=body.geometry
  const joints=body.material.uniforms.bones.value
  f.choose(3)
  for(let i=0;i<185;i++)tick(1/60)
  rig.pose(kids,1/60,3,false,3)
  assert.equal(body.material.uniforms.bones.value,joints)
  assert.notEqual(body.geometry,normal)
  assert.ok(body.geometry.index.count>normal.index.count)
  assert.ok(rig.scene.children.reduce((n,p)=>n+p.count*p.geometry.index.count/3,0)<35000)
  assert.ok([kids[3].tx,kids[3].ty].every(Number.isFinite))
  rig.pose(kids,0,3,false,-1)
  assert.equal(body.geometry,normal)
})

test('five 3D swimmers share three draw calls with separate tails and eyes',()=>{
  const group=Array.from({length:5},()=>({}))
  const m=schoolMotion(group),rig=schoolRig(group.length)
  m.reset(1440,940,72,false)
  const parts=rig.scene.children
  assert.equal(parts.length,3)
  assert.ok(parts.every(p=>p.isInstancedMesh&&p.count===5&&p.material.defines.SCHOOL_SIZE===5))
  assert.ok(parts.reduce((n,p)=>n+p.count*p.geometry.index.count/3,0)<=20000)
  assert.equal(parts[1].geometry,parts[2].geometry)
  const {bones,expressions}=parts[0].material.uniforms
  assert.equal(new Set(bones.value).size,45)
  assert.equal(expressions.value.length,15)
  rig.pose(group,0,0,false)
  for(let i=0;i<60;i++){
    group[0].vx=144
    group[1].vy=-125
    rig.pose(group,1/60,i/60,false)
  }
  assert.ok(bones.value.every(m=>m.elements.every(Number.isFinite)))
  assert.ok(expressions.value.every(Number.isFinite))
  assert.ok(expressions.value[0]>0&&expressions.value[4]>0)
  assert.equal(new Set(group.map((_,i)=>bones.value[i*9+8].elements.join())).size,5)
  rig.pose(group,0,1,true)
  assert.ok(expressions.value.every((v,i)=>v===(i%3===2?1:0)))
})

test('the school trails the leader, explores and rejoins at different frame rates',()=>{
  const results=[]
  for(const hz of [30,60,120]){
    const group=Array.from({length:5},()=>({}))
    const m=schoolMotion(group)
    m.reset(1440,940,72,false)
    const leader={life:.09,r:50,y:440,vx:85,vy:0,ty:430}
    for(let frame=0;frame<=7*hz;frame++){
      const t=frame/hz
      leader.x=620+85*t;leader.tx=leader.x-130
      m.step(1/hz,leader,{life:0},false)
      assert.ok(group.every(p=>p.x>0&&p.x<1440&&p.y>72&&p.y<940))
      if(t===2)assert.ok(group.every(p=>p.x<leader.x&&p.solo===0))
      if(t===4){
        assert.ok(group[1].solo>.9&&group[1].x>leader.x)
        assert.ok(group.filter(p=>p.x<leader.x).length===4)
      }
      if(t===6)assert.ok(!group[1].solo&&group[1].x<leader.x)
    }
    assert.ok(group[4].solo>.9)
    results.push(group)
  }
  for(const group of results.slice(1))group.forEach((p,i)=>{
    const q=results[0][i]
    assert.ok(Math.hypot(p.x-q.x,p.y-q.y)<6)
  })
})

test('a corner reaches the front swimmers before it reaches the back',()=>{
  const group=Array.from({length:5},()=>({}))
  const m=schoolMotion(group)
  m.reset(1440,958,0,true)
  const leader={x:400,y:360,r:56,vx:235,vy:0,life:.09}
  for(let frame=0;frame<=300;frame++){
    if(frame===183){leader.vx=0;leader.vy=235}
    leader.x+=leader.vx/60;leader.y+=leader.vy/60
    leader.tx=leader.x-.65*leader.vx;leader.ty=leader.y-.65*leader.vy
    m.step(1/60,leader,{life:0},false)
    if(frame===240){
      assert.ok(group[0].vy>group[0].vx)
      assert.ok(group[3].vx>Math.abs(group[3].vy))
    }
  }
  assert.ok(group[3].vy>Math.abs(group[3].vx))
})

test('every swimmer gets a turn away from the group and comes back',()=>{
  const group=Array.from({length:5},()=>({}))
  const m=schoolMotion(group),explored=new Set(),returned=new Set()
  m.reset(390,844,92,false)
  for(let i=0;i<30*21;i++){
    m.step(1/30,{life:0,vx:0,vy:0},{life:0},false)
    for(const p of group){
      if(p.solo>.95)explored.add(p)
      if(explored.has(p)&&!p.solo)returned.add(p)
    }
  }
  assert.equal(returned.size,5)
})

test('mobile resizing retains a trip and a splash cannot eject a swimmer',()=>{
  const group=Array.from({length:5},()=>({}))
  const m=schoolMotion(group),leader={life:0,vx:0,vy:0}
  m.reset(390,844,92,false)
  for(let i=0;i<217;i++)m.step(1/60,leader,{life:0},false)
  const before=group.map(p=>({...p}))
  assert.ok(group[1].solo>.9)
  m.reset(390,780,92,false)
  assert.deepEqual(group,before)
  for(const p of group){p.vx=-410;p.vy=-410}
  for(let i=0;i<180;i++){
    m.step(1/60,leader,{life:0},true)
    assert.ok(group.every(p=>Math.min(p.x,390-p.x,p.y-92,780-p.y)>=p.size*.5))
  }
  assert.ok(Math.max(...group.map(p=>p.y))-Math.min(...group.map(p=>p.y))>80)
})

test('the school reaches the light, limits speed and settles without spinning',()=>{
  for(const rate of [30,60,120]){
    const p={x:950,y:300,vx:0,vy:0,angle:Math.PI-.02}
    for(let i=0;i<rate*3;i++){
      const angle=p.angle
      follow(p,100,310,1/rate,730)
      assert.ok(Math.abs(p.angle-angle)<.32)
      assert.ok(Math.hypot(p.vx,p.vy)<=730)
      if(i===rate*2)assert.ok(Math.hypot(p.x-100,p.y-310)<10)
    }
    assert.ok(Math.hypot(p.x-100,p.y-310)<1)
    const angle=p.angle
    for(let i=0;i<rate;i++)follow(p,100,310,1/rate,730)
    assert.ok(Math.abs(p.angle-angle)<.03)
  }
})

test('Echo consists of one continuous body and two lenses with shared geometry',()=>{
  const mats=glass({})
  const {root,crown}=echoShape(mats)
  assert.equal(root.name,'Echo')
  assert.deepEqual(root.children.map(m=>m.name),['Body','Left lens','Right lens'])
  assert.equal(root.children[1].geometry,root.children[2].geometry)
  assert.equal(new Set(mats.map(m=>m.uniforms.lights.value)).size,1)
  assert.equal(mats.length,3)
  assert.equal(crown.material.transparent,false)
  assert.equal(crown.material.defines.BODY,1)
  let triangles=0
  for(const m of root.children){
    const g=m.geometry
    assert.ok(g.index.count>0)
    triangles+=g.index.count/3
    for(const name of ['normal','position'])assert.ok(g.getAttribute(name).array.every(Number.isFinite))
    assert.ok(g.index.array.every(i=>i<g.attributes.position.count))
    g.computeBoundingBox()
    for(const axis of ['x','y','z'])assert.ok(g.boundingBox.max[axis]-g.boundingBox.min[axis]>.1)
  }
  assert.ok(triangles<=15000)
})

test('the face and curled tail share a single closed, consistently oriented surface',()=>{
  const g=echoShape(glass({})).crown.geometry
  const {position,normal,flowGradient,uv}=g.attributes
  assert.ok(flowGradient.array.every(Number.isFinite))
  const neighbors=Array.from({length:position.count},()=>[])
  for(let j=0;j<position.count;j++){
    const speed=Math.hypot(flowGradient.getX(j),flowGradient.getY(j),flowGradient.getZ(j))
    if(uv.getX(j)<=0)assert.equal(speed,0)
    assert.ok(speed<1)
  }
  assert.ok(uv.getX(0)<0)
  assert.equal(uv.getX(position.count-1),1)
  const index=g.index.array,edges=new Map()
  for(let i=0;i<index.length;i+=3){
    for(let j=0;j<3;j++){
      const a=index[i+j],b=index[i+(j+1)%3]
      assert.notEqual(a,b)
      neighbors[a].push(b)
      // A reversed or pinched ring can yield a crease even on a closed surface.
      assert.ok(normal.getX(a)*normal.getX(b)+normal.getY(a)*normal.getY(b)+normal.getZ(a)*normal.getZ(b)>.56)
      const key=Math.min(a,b)+':'+Math.max(a,b)
      const faces=edges.get(key)||[]
      faces.push(a<b?1:-1)
      edges.set(key,faces)
    }
  }
  for(const faces of edges.values()){
    assert.equal(faces.length,2)
    assert.equal(faces[0],-faces[1])
  }
  const connected=new Set([0])
  for(const point of connected)for(const adjacent of neighbors[point])connected.add(adjacent)
  assert.equal(connected.size,position.count)
  assert.equal(position.count-edges.size+index.length/3,2)
})

test('the tail follows a turn, coasts after braking and preserves link lengths',()=>{
  const {spine}=echoShape(glass({}))
  const rig=tailMotion(spine),idle=tailMotion(spine)
  const tip=r=>spine[8].clone().applyMatrix4(r.joints[8])
  let travel=0
  for(let i=0;i<360;i++){
    const old=tip(rig)
    const moving=i<90
    idle.update(1/60)
    rig.update(1/60,moving?1:0,moving?480:0,moving?-100:0,moving?2:0)
    for(const [j,p] of spine.entries()){
      const end=p.clone().applyMatrix4(rig.joints[j])
      if(!j){assert.ok(end.equals(p));continue}
      assert.ok(end.distanceTo(p.clone().applyMatrix4(rig.joints[j-1]))<1e-6)
    }
    const p=tip(rig)
    assert.ok(p.distanceTo(old)<.15)
    if(i===90)assert.ok(p.distanceTo(tip(idle))>.06)
    travel=Math.max(travel,p.distanceTo(spine[8]))
  }
  assert.ok(travel>.28)
  rig.clear()
  assert.ok(tip(rig).equals(spine[8]))
})

test('Echo faces along the screen path and eases through an about-face',()=>{
  for(const rate of [30,60,120]){
    const steer=swimHeading(),dt=1/rate
    const pose=new Quaternion(),previous=pose.clone()
    const forward=new Vector3()
    for(const [x,y] of [[1,0],[-1,0],[0,1],[0,-1],[.6,.8],[0,0]]){
      for(let i=0;i<rate*2;i++){
        const course=steer.update(dt,x*280,y*280)
        previous.copy(pose)
        pose.identity().slerp(course.rotation,course.weight)
        assert.ok(previous.angleTo(pose)<=Math.min(.245,dt*11))
      }
      forward.set(0,0,1).applyQuaternion(pose)
      if(!x&&!y)assert.ok(forward.z>.999)
      else {
        assert.ok(forward.x*x-forward.y*y>.73)
        assert.ok(forward.z>.6)
      }
    }
    steer.clear()
    assert.equal(steer.update(0).extension,0)
  }
})

test('the tail opens behind the head and the stroke reaches the tip later',()=>{
  const {spine}=echoShape(glass({}))
  const rig=tailMotion(spine),steer=swimHeading()
  const near=[],far=[]
  const skin=spine.map(p=>p.clone())
  const endpoint=new Vector3()
  for(let i=0;i<300;i++){
    const course=steer.update(1/60,320,0)
    rig.update(1/60,1,320,0,0,0,course)
    for(const [j,p] of spine.entries()){
      skin[j].copy(p).applyMatrix4(rig.joints[j])
      if(!j){
        assert.ok(Math.abs(skin[j].length()-p.length())<1e-6)
      }else {
        endpoint.copy(p).applyMatrix4(rig.joints[j-1])
        assert.ok(skin[j].distanceTo(endpoint)<1e-6)
        assert.ok(Math.abs(skin[j].distanceTo(skin[j-1])-p.distanceTo(spine[j-1]))<1e-6)
      }
    }
    if(i<120)continue
    assert.ok(endpoint.applyQuaternion(course.rotation).x < -2)
    near.push(skin[3].y-skin[2].y)
    far.push(skin[6].y-skin[5].y)
  }
  // At cruising speed, the three-link delay is about 0.38 seconds.
  const crossing=a=>a.findIndex((sample,i)=>i>0&&sample>0&&a[i-1]<=0)
  const start=crossing(near)
  assert.ok(start>0)
  const lag=crossing(far.slice(start))
  assert.ok(lag>=19&&lag<=27)
  assert.ok(Math.max(...far)-Math.min(...far)>Math.max(...near)-Math.min(...near))
})

test('the fixed spring clock matches at 30, 60 and 120 Hz',()=>{
  const {spine}=echoShape(glass({}))
  const sample=rate=>{
    const rig=tailMotion(spine)
    for(let i=0;i<rate*3;i++)rig.update(1/rate,.7,320,-120,.6,.1)
    return spine[8].clone().applyMatrix4(rig.joints[8])
  }
  for(const rate of [30,120])assert.ok(sample(rate).distanceTo(sample(60))<1e-6)
})

test('repeated dataset and model illustrations keep their paints isolated',()=>{
  const names=['tools','inbox','travel','<iframe src="x">']
  const modes=['Auto','Words','Mixed','Pieces','LoRA']
  const group=()=>names.map(datasetArt).join('')+modes.map(modelArt).join('')
  const markup=group()+group()
  assert.doesNotMatch(markup,/<iframe|<script|url\(https?:|NaN|undefined/i)
  const images=[...markup.matchAll(/src="data:image\/svg\+xml,([^"]+)"/g)].map(m=>decodeURIComponent(m[1]))
  assert.equal(images.length,18)
  assert.equal(new Set(images).size,9)
  for(const svg of images){
    assert.doesNotMatch(svg,/<iframe|<script|url\(https?:|NaN|undefined/i)
    const ids=[...svg.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1])
    assert.equal(ids.length,new Set(ids).size)
    for(const ref of svg.matchAll(/url\(#([^)]+)\)/g))assert.ok(ids.includes(ref[1]))
  }
})

test('swimming arcs ease into and out of a stop at different frame rates',()=>{
  const a={x:310,y:0,size:1},b={x:-280,y:210,size:.2}
  for(const fps of [30,60,90,120]){
    const count=2*fps
    let old=a,peak=0
    for(let i=0;i<=count;i++){
      const pose=glide(i/count,a,b,55)
      const step=Math.hypot(pose.x-old.x,pose.y-old.y)
      peak=Math.max(peak,step*fps)
      if(i===1||i===count)assert.ok(step<.04)
      assert.ok(pose.x<=old.x&&pose.size<=old.size)
      assert.ok(pose.drive>=0&&pose.drive<=1)
      if(i===fps)assert.equal(pose.y,50)
      old=pose
    }
    assert.ok(peak<620)
    assert.equal(old.x,b.x)
    assert.equal(old.y,b.y)
  }
})

test('Echo carries speed through the pool and coasts at each end of a lap',()=>{
  for(const [width,height,span,deep] of [[614,596,520,false],[306,260,290,false],[1350,802,824,true]]){
    const area={left:24,top:80,width,height}
    const start={x:24+width/2,y:80+height/2,size:span}
    for(let lap=0;lap<2;lap++){
      const leg=circuit(start,start,area,span,lap,deep)
      const at=t=>cruise(t/leg.duration,leg)
      const speed=(a,b,dt)=>Math.hypot(a.x-b.x,a.y-b.y)/dt
      let moving=0,prev=start
      const frames=Math.round(leg.duration*60),dt=leg.duration/frames
      for(let i=1;i<=frames;i++){
        const p=at(i*dt)
        assert.ok(p.drive>=0&&p.drive<=1)
        assert.ok(p.x>=area.left&&p.x<=area.left+width)
        assert.ok(p.y>=area.top&&p.y<=area.top+height)
        const v=speed(p,prev,dt)
        if(v>span*.07)moving++
        if(i===1||i===frames)assert.ok(v<1)
        if(i>1&&i<frames){
          const next=at((i+1)*dt)
          const delta=Math.hypot(next.x-2*p.x+prev.x,next.y-2*p.y+prev.y)
          assert.ok(delta/(dt*dt)<span*2)
        }
        prev=p
      }
      assert.ok(moving/frames>.8)
      assert.ok(Math.hypot(prev.x-start.x,prev.y-start.y)<1e-6)
    }
  }
})

test('body roll follows the turn and relaxes while the tail coasts',()=>{
  for(const fps of [30,60,120]){
    const heading=swimHeading()
    for(let i=0;i<fps;i++)heading.update(1/fps,260,0)
    let pose
    for(let i=1;i<=fps;i++){
      const a=i/fps*Math.PI*.5
      pose=heading.update(1/fps,260*Math.cos(a),-260*Math.sin(a))
    }
    assert.ok(pose.bank>.12&&pose.bank<.3)
    for(let i=0;i<fps/5;i++)pose=heading.update(1/fps,0,0)
    assert.ok(pose.weight>0&&pose.extension>pose.weight)
    assert.ok(pose.bank>0&&pose.bank<.1)
    for(let i=0;i<fps*3;i++)pose=heading.update(1/fps)
    assert.ok(pose.extension<.001&&Math.abs(pose.bank)<.001)
  }
})

test('a new course carries the previous velocity and eases to rest',()=>{
  const from={x:830,y:350,size:280},to={x:58,y:645,size:85}
  for(const duration of [.79,1.84,2.92]){
    const leg={from,to,duration,vx:-263,vy:155,vs:-40,bow:68,arc:{x:12,y:-16}}
    const dt=1e-6
    const start=redirect(0,leg),after=redirect(dt/duration,leg)
    const before=redirect(1-dt/duration,leg),end=redirect(1,leg)
    for(const [axis,velocity] of [['x','vx'],['y','vy'],['size','vs']]){
      assert.equal(start[axis],from[axis])
      assert.equal(end[axis],to[axis])
      assert.ok(Math.abs((after[axis]-start[axis])/dt-leg[velocity])<.002)
      assert.ok(Math.abs((end[axis]-before[axis])/dt)<.001)
    }
  }
})

test('long dives clear the controls before Echo reaches the edge',()=>{
  const from={x:190,y:240,size:270},to={x:365,y:420,size:50}
  const leg={from,to,duration:1.5,shrink:.38,vx:100,vy:0,vs:-10,bow:22}
  const halfway=redirect(.5,leg)
  assert.equal(redirect(0,leg).size,from.size)
  assert.ok(halfway.x<to.x)
  assert.equal(halfway.size,to.size)
  assert.equal(redirect(1,leg).size,to.size)
  assert.ok(Math.abs(redirect(leg.shrink/leg.duration-1e-5,leg).size-to.size)<.00001)
})

test('at a mid-scroll stop Echo fits between the header and the mobile dataset control',()=>{
  const bounds={width:351,left:19.5,right:370.5,top:-13,bottom:249,height:262}
  const {pool,span,cropped,near}=poolSpace(bounds,95,844,304)
  assert.ok(near&&cropped)
  assert.equal(pool.top,95)
  assert.equal(pool.height,154)
  assert.ok(pool.top+pool.height*.48+span*.5<bounds.bottom)
  assert.equal(poolSpace(bounds,137,844,304).near,false)
  assert.equal(poolSpace({...bounds,top:95,bottom:357},95,844,304).inside,true)
})

test('one document has a single Echo canvas and four linked, visible sections in reading order',()=>{
  const page=readFileSync(new URL('../public/index.html',import.meta.url),'utf8')
  const sections=['lab','datasets','models','runs']
  const nav=page.match(/<nav\b[^>]*>([\s\S]*?)<\/nav>/)[1]
  assert.deepEqual([...nav.matchAll(/href="#(\w+)"/g)].map(m=>m[1]),sections)
  const targets=[...page.matchAll(/<section id="(lab|datasets|models|runs)"[^>]*>/g)]
  assert.deepEqual(targets.map(m=>m[1]),sections)
  for(const [tag] of targets){
    assert.doesNotMatch(tag,/\bhidden\b/)
    assert.match(tag,/tabindex="-1"/)
  }
  const ids=[...page.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1])
  assert.equal(new Set(ids).size,ids.length)
  assert.ok(ids.indexOf('start')<ids.indexOf('ds')&&ids.indexOf('ds')<ids.indexOf('tune'))
  assert.match(page,/<button id="tune"[^>]+aria-expanded="false"[^>]+aria-controls="options"/)
  assert.match(page,/<div id="options" hidden>/)
  for(const id of ['echo3d','fullscreen','pause-echo','find-runs','find-models'])assert.ok(ids.includes(id))
})

test('translated controls and metric placeholders are aligned',()=>{
  for(const lang of [es,fr,de,pt,ja,ko,zh,id]){
    assert.ok(Object.keys(lang).length>250)
    assert.deepEqual(Object.keys(lang),Object.keys(id))
    const slots=s=>(s.match(/\{\d+\}/g)||[]).sort()
    for(const [source,text] of Object.entries(lang)){
      assert.ok(text.length>0)
      assert.deepEqual(slots(source),slots(text),source)
    }
  }
})

test('the live panel covers every locale in the language menu',()=>{
  const page=readFileSync(new URL('../public/index.html',import.meta.url),'utf8')
  const menu=page.match(/<select id="language"[^>]*>(.*?)<\/select>/)[1]
  assert.deepEqual([...menu.matchAll(/value="(\w+)"/g)].map(m=>m[1]),['en',...columns])
  assert.equal(columns.at(-1),'id')
  for(const [key,translations] of Object.entries(copy)){
    assert.equal(translations.length,columns.length)
    assert.equal(liveText('en',key),key)
    for(const lang of columns){
      const text=liveText(lang,key)
      assert.ok(text.trim())
      assert.deepEqual(text.match(/\{\d+\}/g),key.match(/\{\d+\}/g))
    }
  }
})

test('the loading ring and first lap share a center, projected head size and a continuous bend',()=>{
  const layouts=[
    [{left:624,top:277,width:192},{x:998,y:431,size:562},{left:718,top:96,width:675,height:574},false],
    [{left:109,top:241,width:172},{x:191,y:230,size:295},{left:23,top:102,width:302,height:266},true]
  ]
  for(const [mark,to,box,phone] of layouts){
    const leg=departure(mark,to,box,phone)
    const at=t=>cruise(t/leg.duration,leg)
    const start=at(0)
    assert.ok(Math.abs(start.x-mark.left-mark.width*.5)<1e-6)
    assert.ok(Math.abs(start.y-mark.top-mark.width*.53)<1e-6)
    assert.ok(Math.abs(start.size*.54*1.88/halfFrame(labZoom,1)-mark.width*.73)<1e-6)
    assert.equal(start.drive,0)
    assert.ok(leg.release>=4&&leg.release<leg.duration)
    const dt=1/120
    const a=at(leg.release-dt),b=at(leg.release),c=at(leg.release+dt)
    assert.ok(Math.hypot(c.x-a.x,c.y-a.y)>dt*60)
    for(const key of ['x','y','size'])assert.ok(Math.abs(c[key]-2*b[key]+a[key])<.05)
    assert.ok(Math.hypot(at(leg.duration).x-to.x,at(leg.duration).y-to.y)<1e-6)
  }
})

test('all five swimmers wait in the ring, surface in sequence and carry the wake into the lab',()=>{
  for(const hz of [30,60,120]){
    const dt=1/hz
    const f=createFamily(),slots=profiles.map(()=>({})),pupils=profiles.map(()=>({}))
    const sim=schoolMotion(slots,f)
    f.reset(1440,910,72,false,false)
    sim.reset(1440,910,72,false)
    const leg=departure({left:624,top:277,width:192},{x:998,y:431,size:562},
      {left:718,top:96,width:675,height:574},false)
    f.route.entry=leg;f.route.open=true
    const leader={x:720,y:379,vx:0,vy:0,life:0}
    const step=()=>{
      f.step(dt,false,false)
      sim.step(dt,leader,{life:0},false)
      f.project(slots,pupils,dt)
    }
    for(let i=0;i<3*hz;i++)step()
    assert.equal(f.enabled,false)
    assert.ok(pupils.every(p=>p.reveal===0&&p.vx===0&&p.vy===0))
    leg.waiting=false
    const first=[]
    for(let frame=1;frame<=hz*5;frame++){
      leg.time=frame*dt
      if(leg.time>=leg.release)f.route.entry=null
      const p=cruise(leg.time/leg.duration,leg)
      leader.vx=(p.x-leader.x)/dt;leader.vy=(p.y-leader.y)/dt
      Object.assign(leader,{x:p.x,y:p.y,r:p.size*.19,tx:p.x-98,ty:p.y+8,life:.09})
      const before=pupils.map(p=>[p.x,p.y,p.reveal])
      step()
      for(const [i,q] of pupils.entries()){
        const [x,y,alpha]=before[i]
        if(q.reveal>.5&&first[i]===undefined)first[i]=leg.time
        assert.ok(q.reveal>=alpha&&q.reveal<=1)
        assert.ok(Math.hypot(q.x-x,q.y-y)<dt*670)
        assert.equal(q.solo,0)
      }
    }
    assert.equal(first.length,5)
    assert.ok(first.every((t,i)=>!i||t-first[i-1]>.16))
    assert.ok(pupils.every(p=>p.reveal===1&&p.x>720&&Math.hypot(p.vx,p.vy)>0))
    assert.equal(f.enabled,true)
  }
})

function opening({calm=false,reduce=false}={}){
  const script=readFileSync(new URL('../public/appearance.js',import.meta.url),'utf8')
  const queued=new Map(),listeners=new Map(),attrs=new Set(),dataset={}
  let removed=false
  const document={
    documentElement:{dataset,toggleAttribute:(key,on)=>on?attrs.add(key):attrs.delete(key),hasAttribute:key=>attrs.has(key)},
    querySelector:()=>({}),getElementById:id=>id==='arrival'?{remove:()=>{removed=true}}:null,
    addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:name=>listeners.delete(name)
  }
  runInNewContext(script,{
    document,performance:{now:()=>120},matchMedia:()=>({matches:reduce}),
    localStorage:{getItem:key=>key==='calm'&&calm?'1':null},
    setTimeout:(fn,delay)=>{queued.set(delay,fn);return delay},clearTimeout:id=>queued.delete(id)
  })
  return {dataset,fire:(name,event={})=>listeners.get(name)(event),removed:()=>removed,
    next:()=>{const delay=Math.min(...queued.keys());const fn=queued.get(delay);queued.delete(delay);fn();return delay}}
}

test('the opening fades after readiness and cannot cover the lab indefinitely',()=>{
  const normal=opening()
  assert.equal(normal.dataset.opening,'in')
  normal.fire('spyrm-ready')
  assert.ok(normal.next()<1000)
  assert.equal(normal.dataset.opening,'out')
  normal.next()
  assert.ok(normal.removed())
  const stalled=opening()
  assert.ok(stalled.next()<=5000)
  assert.ok(stalled.removed())
  stalled.fire('spyrm-ready')
  assert.equal(stalled.dataset.opening,undefined)
})

test('live departures keep the ring through the reveal and release the UI on skip',()=>{
  const stalled=opening()
  stalled.dataset.departure='echo'
  assert.equal(stalled.next(),5000)
  assert.equal(stalled.dataset.opening,'out')
  stalled.next()
  assert.ok(stalled.removed())
  for(const skip of [false,true]){
    const intro=opening()
    intro.dataset.departure='echo'
    intro.fire('spyrm-ready')
    const wait=intro.next()
    assert.equal(intro.dataset.opening,'out')
    if(skip)intro.fire('keydown',{key:'Escape'})
    else assert.ok(wait+intro.next()<5000)
    assert.ok(intro.removed())
    assert.equal(intro.dataset.departure,undefined)
  }
})

test('keyboard, reduced motion and startup errors skip the timed opening',()=>{
  for(const opts of [{calm:true},{reduce:true}]){
    const intro=opening(opts)
    intro.fire('spyrm-ready')
    assert.ok(intro.removed())
  }
  for(const key of ['Escape','Tab']){
    const intro=opening()
    intro.fire('keydown',{key})
    assert.ok(intro.removed())
  }
  const error=opening()
  error.fire('spyrm-ready',{detail:{failed:true}})
  assert.ok(error.removed())
})

test('the local asset graph is self-contained and present in the source release',()=>{
  for(const entry of manifest.filter(p=>p.startsWith('public/')&&/\.(css|m?js|html)$/.test(p))){
    const raw=readFileSync(new URL('../'+entry,import.meta.url),'utf8')
    const refs=[...raw.matchAll(/(?:from\s*|import\(|href=|src=|url\()["']?(\.?\/[^"')\s]+\.(?:js|mjs|svg|png|woff2|css))["')]/g)]
    for(const [,path] of refs){
      // Resolve URLs as served, including relative imports on subpath deployments.
      const url=new URL(path,'https://site.example/'+entry.slice('public/'.length)).pathname
      const dest=url==='/predictor.mjs'?'engine/features.mjs':browserEngine.includes(url.slice(1))?url.slice(1):'public'+url
      assert.ok(manifest.includes(dest),entry+' depends on '+dest)
    }
  }
  assert.ok(manifest.includes('public/vendor/THREE-LICENSE.txt'))
  for(const file of ['pond-life.mjs','school-view.mjs','school.mjs','relay.mjs','water-light.mjs','art/pond.png','art/pond-day.png'])
    assert.ok(manifest.includes('public/'+file))
  const page=readFileSync(new URL('../public/index.html',import.meta.url),'utf8')
  assert.match(page,/<canvas id="current-field" aria-hidden="true"><\/canvas>/)
})

test('transferring the full Echo family preserves every vertex, lens, normal, joint and light sample',()=>{
  const keys=[true,'near',false]
  const originals=keys.map(key=>echoShape([],key))
  const {shapes,transfer}=buildShapes()
  assert.equal(new Set(transfer).size,transfer.length)
  const pixels=lightPixels()
  assert.equal(pixels.length,512*512*4)
  const copy=structuredClone({pixels,shapes},{transfer:[...transfer,pixels.buffer]})
  assert.equal(pixels.byteLength,0)
  assert(transfer.every(buf=>buf.byteLength===0))
  assert.deepEqual(copy.pixels,lightPixels())
  assert.deepEqual(studio(copy.pixels).image.data,copy.pixels)
  acceptShapes(copy.shapes)
  for(const [i,key] of keys.entries()){
    const sample=echoShape([],key)
    const expected=originals[i]
    assert.equal(sample.root.children.length,3)
    assert.deepEqual(sample.spine,expected.spine)
    for(const [j,part] of sample.root.children.entries()){
      const reference=expected.root.children[j]
      assert.equal(part.name,reference.name)
      const a=part.geometry,b=reference.geometry
      assert.deepEqual(a.index.array,b.index.array)
      assert.deepEqual(Object.keys(a.attributes),Object.keys(b.attributes))
      for(const [name,attr] of Object.entries(a.attributes)){
        const original=b.attributes[name]
        assert.equal(attr.itemSize,original.itemSize)
        assert.equal(attr.normalized,original.normalized)
        assert.deepEqual(attr.array,original.array)
      }
    }
  }
})

test('secondary pages show the first WebGL pose immediately, even without a worker',()=>{
  const file=path=>readFileSync(new URL('../public/'+path,import.meta.url))
  const photo=file('art/echo-start.webp')
  assert.equal(photo.toString('ascii',0,4),'RIFF')
  assert.equal(photo.toString('ascii',8,16),'WEBPVP8X')
  assert.ok(photo[20]&16,'keep alpha for both palettes')
  assert.equal(photo.readUIntLE(24,3)+1,620)
  assert.equal(photo.readUIntLE(27,3)+1,620)
  assert.ok(photo.length<96000)
  for(const view of ['playground','source','generate','research','compose','teach']){
    const html=file(view+'.html').toString()
    assert.match(html,/<img alt="" src="\/art\/echo-start.webp" width="620" height="620" decoding="async"><canvas hidden>/)
  }
  assert.doesNotMatch(file('playground.css').toString(),/data-opening[^}]*#echo img[^}]*display:none/)
})

test('regional UI fonts wait for language selection intent and respect data saving',async()=>{
  const script=readFileSync(new URL('../public/appearance.js',import.meta.url),'utf8')
  function page(connection){
    const events=new Map(),loads=[]
    const document={
      documentElement:{dataset:{},toggleAttribute(){}},
      querySelector:()=>({}),addEventListener:(key,fn)=>events.set(key,fn),
      fonts:{load:async(font,chars)=>{loads.push([font,chars]);throw Error('Device font loader unavailable')}}
    }
    runInNewContext(script,{document,navigator:{connection},setTimeout(){},matchMedia:()=>({matches:false})})
    return {loads,fire:(key,id)=>events.get(key)?.({target:{id}})}
  }
  for(const key of ['pointerdown','focusin']){
    const visitor=page()
    visitor.fire(key,'theme')
    assert.deepEqual(visitor.loads,[])
    visitor.fire(key,'language')
    visitor.fire(key,'language')
    assert.equal(visitor.loads.length,3)
    assert.equal(new Set(visitor.loads.map(([font])=>font)).size,3)
    for(const [font,chars] of visitor.loads){
      assert.match(font,/Spyrm UI (JP|KR|SC)/)
      assert.ok(chars?.length)
    }
    for(const connection of [{saveData:true},{effectiveType:'2g'},{effectiveType:'slow-2g'}]){
      const limited=page(connection)
      limited.fire(key,'language')
      assert.deepEqual(limited.loads,[])
    }
  }
})

test('all interfaces include the small self-hosted CJK faces and their license in source',()=>{
  const file=path=>readFileSync(new URL('../public/'+path,import.meta.url))
  const css=file('regional.css').toString()
  const license=file('fonts/OFL-Noto-Sans-CJK.txt').toString()
  assert.match(license,/SIL Open Font License, Version 1.1/i)
  let bytes=0
  for(const locale of ['kr','jp','sc']){
    const path='fonts/spyrm-ui-'+locale+'.woff2'
    const face=file(path)
    assert.ok(css.includes('/'+path))
    assert.equal(face.subarray(0,4).toString(),'wOF2')
    bytes+=face.length
  }
  assert(bytes<512*1024)
  for(const name of ['index','playground','generate','live','teach','research','read','source','compose']){
    assert(file(name+'.html').toString().includes('href="/regional.css"'))
  }
})

test('real lesson signals guide the school after the entrance without restarting every tick',()=>{
  const {f,tick}=relayFixture()
  function frames(n,training=false,browsing=false){
    for(let i=0;i<n;i++){
      const prior=f.focus
      tick(1/60,training,browsing)
      assert(Math.abs(prior-f.focus)<.04,'no abrupt role changes')
    }
  }
  f.follow('Drift')
  f.route.entry={waiting:false}
  frames(410)
  assert.equal(f.leader,-1)
  assert.equal(f.following,null)
  f.route.entry=null
  frames(60)
  assert.equal(f.leader,-1)
  for(let t=0;t<18;t++){
    f.follow('Drift')
    frames(30)
  }
  assert.equal(f.following,'Drift')
  assert.equal(f.leader,3)
  assert.equal(f.focus,1)
  f.follow('Kip')
  frames(3)
  assert.equal(f.following,null)
  frames(311)
  assert.equal(f.following,'Kip')
  assert.equal(f.leader,4)
  f.follow('Echo')
  frames(240)
  assert.equal(f.leader,-1)
  assert.equal(f.following,'Echo')
  f.follow('unrecognized')
  frames(1)
  assert.equal(f.following,null)
  const visits=new Set()
  for(let i=0;i<1800;i++){tick(1/60);visits.add(f.leader)}
  assert(visits.size>=2,'idle swimming resumes')
})

test('a swimmer chosen by hand and a classifier lesson take priority over the language lab',()=>{
  const {f,tick}=relayFixture()
  f.follow('Mist')
  const frames=(n,lesson=false)=>{for(let i=0;i<n;i++)tick(1/60,lesson)}
  frames(500)
  assert.equal(f.following,'Mist')
  assert(f.choose(0))
  frames(370)
  assert.equal(f.leader,0)
  assert.equal(f.following,null)
  frames(830)
  assert.equal(f.following,'Mist')
  frames(180,true)
  assert.equal(f.leader,-1)
  assert.equal(f.following,null)
  frames(440)
  assert.equal(f.following,'Mist')
  tick(1/60,false,true)
  assert.equal(f.following,null)
  f.reset(1440,958,72,true,false)
  frames(540)
  assert.equal(f.leader,-1)
  assert.equal(f.following,null)
  f.reset(1440,958,72,false,true)
  frames(2400)
  assert.equal(f.following,null)
  assert.equal(f.leader,-1)
})

test('Echo waits until the previous swimmer has fully yielded the front lane',()=>{
  for(const hz of [30,60,120]){
    const {f,tick}=relayFixture()
    for(const {name} of profiles){
      f.follow(name)
      for(let frame=0;frame<6*hz;frame++)tick(1/hz)
      assert.equal(f.following,name)
      f.follow('Echo')
      for(let frame=0;frame<4*hz;frame++){
        tick(1/hz)
        if(f.following)assert.equal(f.leader,-1,'name appeared during the return stroke at '+hz+' Hz')
      }
      assert.equal(f.following,'Echo')
    }
  }
})

test('a classifier running behind the Swim viewer cannot take over its controls',()=>{
  const {f,tick}=relayFixture()
  f.follow('Kip')
  const running=()=>tick(1/60,true)
  for(let i=0;i<180;i++)running()
  assert.equal(f.enabled,false)
  f.reset(1440,958,0,true,false)
  running()
  assert.equal(f.enabled,true)
  assert(f.choose(2))
  for(let i=0;i<260;i++)running()
  assert.equal(f.leader,2)
  assert.equal(f.following,null)
  f.reset(1440,958,72,false,false)
  running()
  assert.equal(f.enabled,false)
  assert.equal(f.leader,-1)
  assert.equal(f.training,true)
})
