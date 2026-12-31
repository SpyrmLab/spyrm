// SPDX-License-Identifier: MIT
import {EvidenceIndex} from './evidence.mjs'
import {checkTables} from './tables.mjs'
import {expandParts} from './parts.mjs'
const engine=new EvidenceIndex()
self.onmessage=({data})=>{
  try{
    if(data.kind==='add')engine.add({...data.doc,parts:expandParts(data.doc.parts)})
    else if(data.kind==='remove')engine.remove(data.key)
    else if(data.kind==='withhold'){
      return self.postMessage({id:data.id,...engine.withoutEvidence(data.question,data.options)})
    }
    else if(data.kind==='ask'){
      const picked=[...engine.docs.values()].filter(d=>data.options.scope.includes(d.id))
      const table=checkTables(picked,data.question)
      if(table)return self.postMessage({id:data.id,table})
      return self.postMessage({id:data.id,references:engine.lookup(data.question,data.options)})
    }
    self.postMessage({id:data.id})
  }catch{self.postMessage({id:data.id,error:'size'})}
}
