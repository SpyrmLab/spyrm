// SPDX-License-Identifier: MIT
import {fitLane} from './engine/arena.mjs'
import {assess,correct} from './engine/training.mjs'
self.onmessage=({data})=>{
  try{
    if(data.action==='fit'){
      const run=fitLane(data.id,data.split,point=>postMessage({point}))
      postMessage({run})
    }else if(data.action==='test'){
      postMessage({report:assess(data.split,data.model)})
    }else if(data.action==='edit'){
      postMessage({edit:correct(data.model,data.text,data.label,data.split)})
    }else throw Error('Unknown training action.')
  }catch(error){postMessage({error:error.message})}
}
