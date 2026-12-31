// SPDX-License-Identifier: MIT
import {extract} from './extract.mjs'
import {packParts} from './parts.mjs'
self.onmessage=async({data})=>{
  try{
    const doc=await extract(data,(page,total)=>self.postMessage({page,total}))
    doc.parts=packParts(doc.parts)
    self.postMessage({doc},doc.parts.table?[doc.parts.table.buffer]:[])
  }
  catch(e){self.postMessage({error:['scan','locked','fileType','size','emptyFile'].includes(e.message)?e.message:'format'})}
}
