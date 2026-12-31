// SPDX-License-Identifier: MIT
import * as T from './vendor/three.js'
import {echoShape} from './echo-shape.mjs'
import {profiles,family} from './relay.mjs'
import {glass} from './echo-glass.mjs'
import {swimHeading,tailMotion} from './echo-motion.mjs'

// One small, live 3D view shared by all five swimmers. Each instance has a
// separate skeleton and expression. Render one batch per part, then place
// the five transparent views on the existing particle canvas at native size.
const span=9.6
const echo={beat:1,tint:[.03,.64,1]}
export function schoolRig(count,{direct=false}={}){
  const scene=new T.Scene()
  const camera=new T.OrthographicCamera(-span*count/2,span*count/2,span/2,-span/2,.1,direct?64:32)
  camera.position.z=10
  const expressions=new Float32Array(count*3)
  const bones=[],markings=new Float32Array(count*4)
  const materials=glass({markings:{value:markings},expressions:{value:expressions},bones:{value:bones},grid:{value:0}},count)
  const {root,spine}=echoShape(materials,true)
  const detail=echoShape(materials,'near').root
  let high=false
  for(const part of root.children){
    const mesh=new T.InstancedMesh(part.geometry,part.material,count)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.frustumCulled=false
    scene.add(mesh)
  }
  const rigs=Array.from({length:count},(_,i)=>{
    const tail=tailMotion(spine)
    bones.push(...tail.joints)
    const profile=profiles[i]??echo
    markings.set(profile.tint,i*4)
    return {tail,steer:swimHeading(),beat:profile.beat,offset:i*1.89}
  })
  const axis=new T.Object3D(),bank=new T.Quaternion(),turn=new T.Vector3()
  const point=new T.Vector3()
  function pose(pupils,dt,t,still,near=-1){
    // Hysteresis avoids swapping meshes on each stroke as Echo changes depth.
    let detailed=near>=0
    if(direct)for(let i=0;i<count;i++)if(pupils[i].size>(high?84:104)){detailed=true;break}
    if(high!==detailed){
      high=detailed
      scene.children.forEach((mesh,i)=>{mesh.geometry=(high?detail:root).children[i].geometry})
    }
    materials[0].uniforms.grid.value=Number(!!family.grid)
    for(let i=0;i<count;i++){
      const p=pupils[i],{tail,steer,beat,offset}=rigs[i]
      if(still){tail.clear();steer.clear()}
      const vx=still?0:p.vx,vy=still?0:p.vy
      const amount=p.focus||0
      markings[i*4+3]=amount
      const pace=direct?T.MathUtils.clamp(p.size*.46,14,48):T.MathUtils.clamp(p.size*1.28,24,78)
      const course=steer.update(dt,vx,vy,pace)
      const drive=Math.tanh(Math.hypot(vx,vy)/Math.max(1,p.size*(2.6-1.4*amount)))
      const kick=tail.update(dt*beat,drive,vx,vy,0,0,course)
      const phase=t*beat+offset
      axis.rotation.set(.05*Math.sin(phase)+(p.lookY||0),-.2+.14*Math.sin(phase*.8)+(p.lookX||0),-.11+.11*Math.cos(phase*1.36))
      // Keep both small lenses readable while banking through a turn.
      axis.quaternion.slerp(course.rotation,course.weight*(.83+.14*amount))
      turn.set(course.x,course.y,0).normalize()
      if(kick)axis.quaternion.multiply(bank.setFromAxisAngle(turn,kick))
      if(direct){
        // One world unit per CSS pixel. Give each overlapping silhouette
        // its own depth range so a tail cannot pierce another lens.
        axis.position.set(p.x,-p.y,7*(i-count+1))
        axis.scale.setScalar(Math.max(.01,p.size)/3.6)
      }else{
        // During a pass the front swimmer gets a four-times-wider tile.
        // Pack its four siblings down the remaining column in the same draw.
        const large=near===i,slot=i-(i>near?1:0)
        const col=near<0?i+.5:large?2:4.5,row=near<0?.5:large?2:slot+.5
        axis.position.set(span*(col-count*.5),span*(.5-row),0)
        axis.scale.setScalar(large?4:1)
      }
      if(!direct&&amount>0){
        // Match the projected wake to the last articulated vertebra.
        point.copy(spine[8]).applyMatrix4(tail.joints[8])
        const taper=1-.055*point.y
        point.set(point.x*1.16*taper,point.y*1.03,point.z*1.07*taper).applyQuaternion(axis.quaternion)
        const z=43-32.5*amount
        const pixels=p.size/3.6*z/(z-point.z)
        p.tx=p.x+pixels*point.x;p.ty=p.y-pixels*point.y
      }
      axis.updateMatrix()
      for(const mesh of scene.children)mesh.setMatrixAt(i,axis.matrix)
      const blink=(t+offset+.8)%(4.3+i*.41)
      expressions[3*i]=course.x*.057
      expressions[3*i+1]=course.y*.046
      expressions[3*i+2]=still?1:1-.96*Math.exp(-(((blink-.24)/.082)**2))
    }
    for(const mesh of scene.children)mesh.instanceMatrix.needsUpdate=true
  }
  function dispose(){
    for(const mesh of scene.children)mesh.dispose()
    for(const material of materials)material.dispose()
    for(const group of [root,detail]){
      // The left and right lenses share the same geometry.
      for(const geometry of new Set(group.children.map(m=>m.geometry)))geometry.dispose()
    }
  }
  return {scene,camera,pose,dispose}
}

export function schoolView(pupils,refresh){
  const canvas=document.createElement('canvas')
  canvas.id='echo-school'
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power',
    failIfMajorPerformanceCaveat:true})
  if(!gl)return null
  const renderer=new T.WebGLRenderer({canvas,context:gl,alpha:true,antialias:true})
  const {scene,camera,pose}=schoolRig(pupils.length)
  let tile=0,available=true,near=-1,rows=1
  // Start shader compilation before drawing into the particle layer.
  // A still frame is refreshed once the programs become available.
  let compiling=!!gl.getExtension('KHR_parallel_shader_compile')&&typeof renderer.compileAsync==='function'
  if(compiling){
    const prepared=renderer.compileAsync(scene,camera)
    // The atlas is never attached to the document. Queue its programs
    // immediately instead of waiting for a visible canvas to flush them.
    gl.flush()
    const finish=()=>{
      clearTimeout(timer)
      compiling=false
      if(tile&&available)refresh()
    }
    const timer=setTimeout(finish,240)
    prepared.catch(()=>{}).then(()=>{if(compiling)finish()})
  }
  canvas.addEventListener('webglcontextlost',()=>{available=false;refresh()})
  canvas.addEventListener('webglcontextrestored',()=>{available=true;refresh()})
  function viewport(){
    // Keep a fixed backing store when a swimmer comes forward. Only
    // clear and shade the rows currently in use, starting at the top.
    const y=(4-rows)*tile
    renderer.setViewport(0,y,5*tile,rows*tile)
    renderer.setScissor(0,y,5*tile,rows*tile)
    renderer.setScissorTest(true)
  }
  function resize(maxSize,dpr){
    const pixels=T.MathUtils.clamp(Math.ceil(maxSize*span*dpr/3.6/16)*16,144,240)
    if(pixels===tile)return
    tile=pixels
    renderer.setSize(tile*pupils.length,tile*4,false)
    viewport()
  }
  function render(dt,t,still){
    if(!available||compiling)return false
    near=pupils.findIndex(p=>p.focus>.001)
    const height=near<0?1:4
    if(rows!==height){
      rows=height
      camera.bottom=span*(.5-rows)
      camera.updateProjectionMatrix()
      viewport()
    }
    pose(pupils,dt,t,still,near)
    renderer.render(scene,camera)
    return true
  }
  function draw(ctx,p,i){
    const side=p.size*span/3.6
    const col=near<0?i:i===near?0:4
    const row=near<0||i===near?0:i-(i>near?1:0)
    const size=tile*(i===near?4:1)
    ctx.drawImage(canvas,tile*col,tile*row,size,size,p.x-side*.5,p.y-side*.5,side,side)
  }
  function portrait(size){
    if(!available||near<0)throw Error('No near swimmer')
    // Crop the camera to the near tile only. Re-render from the live
    // matrices at export resolution without changing the animation clock.
    const close=camera.clone()
    close.setViewOffset(5,4,0,0,4,4)
    const eyes=scene.children[0].material.uniforms.expressions.value
    const i=near*3+2,blink=eyes[i]
    try{
      eyes[i]=1
      renderer.setScissorTest(false)
      renderer.setSize(size,size,false)
      renderer.render(scene,close)
      return new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
    }finally{
      eyes[i]=blink
      renderer.setSize(tile*pupils.length,tile*4,false)
      viewport()
    }
  }
  return {resize,render,draw,portrait,get ready(){return available&&!compiling}}
}
