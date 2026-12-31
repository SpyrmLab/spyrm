// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {schoolRig} from '../public/school-view.mjs'
import {createRenderer,shoalScale} from '../public/shoal-render.mjs'

test('a shared light and three batches draw the whole family directly at CSS coordinates',()=>{
  const {scene,pose,camera,dispose}=schoolRig(6,{direct:true})
  const poses=Array.from({length:6},(_,i)=>Object.freeze({
    x:23+36*i,y:71-i*8,size:i===5?126:28,vx:i%2?80:-80,vy:6,focus:i===5?1:0
  }))
  assert.equal(scene.children.length,3)
  for(let tick=0;tick<60;tick++)pose(poses,1/60,tick/60,false)
  const body=scene.children[0],uniforms=body.material.uniforms
  assert.equal(new Set(uniforms.bones.value).size,54)
  assert.equal(uniforms.expressions.value.length,18)
  assert.ok(uniforms.bones.value.every(m=>m.elements.every(Number.isFinite)))
  assert.equal(new Set(poses.map((_,i)=>uniforms.bones.value[i*9+8].elements.join())).size,6)
  for(const part of scene.children){
    assert.ok(part.isInstancedMesh&&part.count===6)
    const a=part.instanceMatrix.array
    for(const [i,p] of poses.entries()){
      const j=i*16
      assert.equal(a[j+12],p.x)
      assert.equal(a[j+13],-p.y)
      assert.ok(camera.position.z-a[j+14]<camera.far-4)
      assert.ok(i===0||a[j+14]-a[j-2]>=6)
      assert.ok(Math.abs(Math.hypot(a[j],a[j+1],a[j+2])-p.size/3.6)<.001)
      assert.equal(Math.sign(uniforms.expressions.value[i*3]),Math.sign(p.vx))
    }
  }
  const detailed=body.geometry
  pose(poses.map(p=>({...p,size:30})),1/60,1,false)
  assert.notEqual(detailed,body.geometry)
  assert.ok(scene.children.reduce((n,p)=>n+p.count*p.geometry.index.count/3,0)<24000)
  const released=new Set()
  for(const obj of [body.geometry,detailed,...scene.children])obj.addEventListener('dispose',()=>released.add(obj))
  dispose()
  assert.equal(released.size,5)
})

test('the school limits backing store memory and permits the no-WebGL fallback',()=>{
  for(const [w,h,dpr] of [[128,840,2],[430,730,3],[600,4096,2],[12288,720,3],[50,430,1]]){
    const scale=shoalScale(w,h,dpr)
    assert.ok(scale>0&&scale<=2.5)
    assert.ok(w*scale<=4096&&h*scale<=4096)
    assert.ok(w*h*scale*scale<1500000)
    if(w<200)assert.ok(scale>=dpr)
  }
  assert.equal(createRenderer({getContext(){return null}}),null)
})
