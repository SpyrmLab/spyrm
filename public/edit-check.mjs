// SPDX-License-Identifier: MIT
// Loaded as a module worker on the private lab only.
import {inspectDraft,validateRules} from '../engine/draft.mjs'
import {switches} from './text-language.mjs'
import {editLimit} from './edit-session.mjs'

export function inspectCopy({rules,prompt,style},text){
  if(typeof text!=='string'||text.length>editLimit||rules.json)throw Error('Invalid copy.')
  return inspectDraft(text,validateRules(rules),false,prompt,style)
}

if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope){
  self.onmessage=({data:{seq,source,text}})=>{
    try{
      const stats=inspectCopy(source,text)
      let languages=[]
      try{languages=switches(text)}catch{/* Optional hints must never block format checks. */}
      self.postMessage({seq,stats,languages})
    }
    catch{self.postMessage({seq,error:true})}
  }
}
