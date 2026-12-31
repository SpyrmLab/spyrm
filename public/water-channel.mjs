// SPDX-License-Identifier: MIT
import {waterLight,waterBounds,hull,lightTime} from './water-light.mjs'

// Create the water context on its own thread before either swimmer asks
// for WebGL. Only the latest wake is useful, even on slow graphics hardware.
export function prepareWater(){
  if(document.body.classList.contains('calm')||typeof Worker==='undefined'||
     !HTMLCanvasElement.prototype.transferControlToOffscreen)return null
  const scene=document.getElementById('pond-scene'),viewer=document.getElementById('viewer')
  if(!scene||!viewer)return null
  let worker,available=false,flight=false,queued=0,waiting=0,geometry,backup,timer
  const canvas=document.createElement('canvas')
  canvas.className='water-light'
  canvas.dataset.engine='worker'
  canvas.hidden=true
  let resolve
  const ready=new Promise(done=>{resolve=done})
  const fallback=()=>{
    if(!worker)return
    clearTimeout(timer)
    worker.terminate()
    worker=null
    available=false
    canvas.remove()
    resolve()
    try{
      backup=waterLight(scene,viewer)
      if(geometry)backup?.reset(geometry[0],geometry[1])
    }catch{backup=null}
  }
  const post=(data,transfer=[])=>{
    try{worker.postMessage(data,transfer)}catch{fallback()}
  }
  try{
    worker=new Worker(new URL('./water-worker.mjs',import.meta.url),{type:'module'})
    worker.onerror=e=>{e.preventDefault();fallback()}
    worker.onmessageerror=fallback
    worker.onmessage=({data})=>{
      if(!worker)return
      if(data==='drawn'){flight=false;waiting=0;return}
      if(data==='fallback')return fallback()
      if(data!=='ready'&&data!=='lost')return
      available=data==='ready'
      canvas.hidden=!available||!geometry||geometry[1]
      if(available){
        flight=false
        clearTimeout(timer)
        resolve()
      }
    }
    const surface=canvas.transferControlToOffscreen()
    timer=setTimeout(fallback,3000)
    post({canvas:surface},[surface])
  }catch{
    worker?.terminate()
    return null
  }
  return {ready,get active(){return available||!!backup?.active},
    reset(open,still){
      if(!worker)return backup?.reset(open,still)
      queued=0
      geometry=waterBounds(canvas,scene,viewer,open,still)
      canvas.hidden=still||!available
      post({size:geometry})
    },
    touch(x,y,r){
      if(!worker)return backup?.touch(x,y,r)
      post({tap:[x,y,r]})
    },
    draw(t,dt,night,drive){
      if(!worker)return backup?.draw(t,dt,night,drive)
      lightTime.value=t
      queued=Math.min(.07,queued+dt)
      if(!available)return
      if(flight){
        // Count only visible animation time. A background tab can be frozen.
        waiting+=Math.min(.05,dt)
        if(waiting>2)fallback()
        return
      }
      waiting=0
      flight=true
      post({t,dt:queued,night,drive,wake:hull})
      queued=0
    }
  }
}
