// SPDX-License-Identifier: MIT
import * as T from './vendor/three.js'
import {lightTime} from './water-light.mjs'
import {schoolRig} from './school-view.mjs'

// Keep fine details at low DPR. Limit GPU work on wide and Retina displays.
export function shoalScale(width,height,dpr=1){
  return Math.min(2.5,Math.max(1.5,dpr),Math.sqrt(1400000/(width*height)),4096/Math.max(width,height))
}

// Both OffscreenCanvas and HTMLCanvasElement receive the final image directly.
// The caller owns the animation clock and handles context loss or page hiding.
export function createRenderer(canvas){
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power'})
  if(!gl)return null
  const renderer=new T.WebGLRenderer({canvas,context:gl,alpha:true,antialias:true})
  const rig=schoolRig(6,{direct:true})
  const {camera,scene}=rig
  let disposed=false,px=0,py=0
  function draw(poses,dt,time,width,height,dpr){
    if(disposed||width<=0||height<=0||gl.isContextLost())return false
    const scale=shoalScale(width,height,dpr)
    const w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale))
    if(w!==px||h!==py){
      renderer.setSize(w,h,false)
      px=w;py=h
    }
    if(camera.right!==width||camera.bottom!==-height||camera.left!==0){
      camera.left=camera.top=0
      camera.right=width
      camera.bottom=-height
      camera.updateProjectionMatrix()
    }
    lightTime.value=time
    rig.pose(poses,Math.min(.05,Math.max(0,dt)),time,false)
    renderer.render(scene,camera)
    return true
  }
  function dispose(){
    if(disposed)return
    disposed=true
    rig.dispose()
    renderer.dispose()
  }
  return {draw,dispose}
}
