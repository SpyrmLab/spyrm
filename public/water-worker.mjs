// SPDX-License-Identifier: MIT
import {waterSurface,hull} from './water-light.mjs'

let layer
const active=ok=>postMessage(ok?'ready':'lost')
self.onmessage=({data})=>{
  try{
    if(data.canvas){
      layer=waterSurface(data.canvas,active)
      postMessage(layer?'ready':'fallback')
    }else if(data.size)layer.reset(...data.size)
    else if(data.tap)layer.touch(...data.tap)
    else{
      Object.assign(hull,data.wake)
      layer.draw(data.t,data.dt,data.night,data.drive)
      postMessage('drawn')
    }
  }catch{
    postMessage('fallback')
  }
}
