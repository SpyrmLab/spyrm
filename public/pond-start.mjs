// SPDX-License-Identifier: MIT
import {prepareWater} from './water-channel.mjs'

function prepareShapes(){
  if(typeof Worker==='undefined')return
  return new Promise(resolve=>{
    const worker=new Worker(new URL('./echo-build.mjs',import.meta.url),{type:'module'})
    const done=()=>{clearTimeout(timer);worker.terminate();resolve()}
    const timer=setTimeout(done,700)
    worker.onerror=e=>{e.preventDefault();done()}
    worker.onmessageerror=done
    worker.onmessage=async e=>{
      try{
        const [shape,glass]=await Promise.all([import('./echo-shape.mjs'),import('./echo-glass.mjs')])
        shape.acceptShapes(e.data.shapes)
        glass.studio(e.data.pixels)
      }catch{/* Build the original mesh locally. */}
      done()
    }
  }).catch(()=>{})
}

// Both the private lab and the visitor site use the same rendering path.
// Only finite work belongs here. The event stream stays open indefinitely.
export function startPond(...other){
  const geometry=prepareShapes()
  const surface=prepareWater()
  const warm=surface?Promise.race([surface.ready,new Promise(r=>setTimeout(r,450))]):Promise.resolve()
  // Reserve the main context before the school's shader work. On WebKit
  // a second context request can otherwise wait for the first compile.
  const context=warm.then(()=>{
    const canvas=document.getElementById('echo3d')
    return canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power',premultipliedAlpha:true})
  }).catch(()=>null)
  const water=Promise.all([import('./pond-life.mjs'),warm,geometry]).then(([m])=>m.install(surface)).catch(()=>console.warn('Using the still pond.'))
  const portrait=Promise.all([import('./observatory.mjs'),context,geometry]).then(async([m,gl])=>{
    if(!gl){
      const {swimmer}=await import('./swim.mjs')
      const startFlat=await water
      startFlat?.(swimmer)
      return
    }
    await new Promise(done=>setTimeout(done,20))
    await m.install(gl)
  }).catch(()=>console.warn('3D unavailable. Using the Echo portrait.')).finally(()=>{
    const host=document.getElementById('specimen')
    if(!host?.classList.contains('ready3d'))host?.querySelector('img')?.setAttribute('data-fallback','')
  })
  const startup=[...other,water,portrait,document.fonts.ready]
  let settled=0
  Promise.allSettled(startup.map(task=>task.finally(()=>{
    document.getElementById('arrival')?.style.setProperty('--progress',String(++settled/startup.length))
  }))).then(()=>{
    requestAnimationFrame(()=>requestAnimationFrame(()=>document.dispatchEvent(new Event('spyrm-ready'))))
  })
}
