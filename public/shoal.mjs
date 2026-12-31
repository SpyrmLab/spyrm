// SPDX-License-Identifier: MIT
import {currentPath,readingPool} from './current-path.mjs'
import {createRenderer} from './shoal-render.mjs'

export function runSchool(canvas,signal){
  if(typeof requestAnimationFrame!=='function')throw Error('No animation frames')
  const view=createRenderer(canvas)
  if(!view)throw Error('No WebGL 2')
  const current=currentPath()
  let running=false,frame=0,stamp=0,time=0,box,shape,shown=false
  function tick(now){
    frame=0
    if(!running||!shape)return
    const dt=stamp?Math.min(.04,(now-stamp)*.001):0
    stamp=now;time+=dt
    const poses=current.step(dt,box)
    if(view.draw(poses,dt,time,shape.width,shape.height,shape.dpr)&&!shown){
      shown=true
      signal(true)
    }
    frame=requestAnimationFrame(tick)
  }
  function stop(){
    if(frame)cancelAnimationFrame(frame)
    frame=stamp=0
  }
  function update(change){
    if(change.shape){
      shape=change.shape
      box=readingPool(shape.width,shape.height,shape.top,shape.bottom,shape.margin)
    }
    if(change.running!=null)running=change.running
    if(!running)stop()
    else if(!frame)frame=requestAnimationFrame(tick)
  }
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();stop();shown=false;signal(false)})
  canvas.addEventListener('webglcontextrestored',()=>update({}))
  return {update,dispose(){running=false;stop();view.dispose()}}
}

if(typeof document==='undefined'&&typeof self!=='undefined'){
  let instance
  self.onmessage=({data})=>{
    if(data.canvas)instance=runSchool(data.canvas,show=>self.postMessage({show}))
    instance.update(data)
  }
}
