// SPDX-License-Identifier: MIT
// A small independent view of the lab's actual three-mesh swimmer.
import * as T from './vendor/three.js'
import {lightTime} from './water-light.mjs'
import {echoShape} from './echo-shape.mjs'
import {glass} from './echo-glass.mjs'
import {tailMotion} from './echo-motion.mjs'

export function drawEcho(canvas,display){
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power'})
  if(!gl)return null
  const renderer=new T.WebGLRenderer({canvas,context:gl,alpha:true,antialias:true})
  const scene=new T.Scene(), camera=new T.OrthographicCamera(-2,2,2,-2,.1,18)
  camera.position.z=7
  const U={bones:{value:null},grid:{value:0},gaze:{value:new T.Vector2()},lid:{value:1}}
  const echo=echoShape(glass(U)),tail=tailMotion(echo.spine)
  U.bones.value=tail.joints
  scene.add(echo.root)
  let shown=false,size=0
  const ready=value=>{if(shown!==value){shown=value;display(value)}}
  let visible=false,frame=0,stamp=0,t=0,x=0,y=0,ax=0,ay=0
  function draw(now){
    frame=0
    if(!visible||gl.isContextLost())return
    const dt=stamp?Math.min(.04,(now-stamp)/1000):0
    stamp=now
    t+=dt
    lightTime.value=t
    x+=(ax-x)*(1-Math.exp(-dt*5))
    y+=(ay-y)*(1-Math.exp(-dt*5))
    U.gaze.value.set(.055*x,-.055*y)
    U.lid.value=1-.97*Math.exp(-Math.pow((t%5.82-3)/.088,2))
    echo.root.rotation.set(.1*y+.06*Math.cos(1.14*t),-.22+.16*x+.09*Math.sin(t),-.1+.046*Math.sin(1.7*t),'YXZ')
    echo.root.position.set(.14*Math.sin(.68*t),-.1+.09*Math.sin(1.6*t),.2)
    tail.update(dt,.12)
    renderer.render(scene,camera)
    ready(true)
    frame=requestAnimationFrame(draw)
  }
  function resume(){
    cancelAnimationFrame(frame)
    frame=stamp=0
    if(gl.isContextLost()){ready(false);return}
    if(!visible)return
    if(canvas.width!==size||canvas.height!==size)renderer.setSize(size,size,false)
    frame=requestAnimationFrame(draw)
  }
  canvas.addEventListener('webglcontextlost',resume)
  canvas.addEventListener('webglcontextrestored',resume)
  return {
    fit(px){
      size=px
      visible=size>0
      resume()
    },
    look(a,b){ax=a;ay=b}
  }
}

// The same view also runs on browsers that expose WebGL only on the page.
if(typeof document==='undefined'&&typeof self!=='undefined'){
  let view
  self.onmessage=({data})=>{
    if(data.canvas){
      try{
        if(typeof requestAnimationFrame==='function')
          view=drawEcho(data.canvas,show=>self.postMessage({show}))
      }catch{/* A transferable canvas need not support WebGL2. */}
      if(!view){self.postMessage({fallback:true});return}
    }
    if(!view)return
    if(data.px!==undefined)view.fit(data.px)
    else view.look(data.x,data.y)
  }
}
