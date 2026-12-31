// SPDX-License-Identifier: MIT
// Run independently of the generation stream. Use the editor's text rules,
// without consulting the instructor or attaching any hints to the prompt.
import {inspectDraft,validateRules} from '../engine/draft.mjs'
import {editLimit} from './edit-session.mjs'

export function compareText(texts,inputs){
  if(!Array.isArray(texts)||texts.length!==2||
     texts.some(text=>typeof text!=='string'||text.length>editLimit))throw Error('Invalid text pair.')
  const rules={}
  for(const [key,value] of Object.entries(inputs)){
    if(typeof value!=='string'||!['min','max','paragraphs','bullets','start','end','must','avoid'].includes(key))
      throw Error('Invalid check.')
    const term=value.trim()
    if(!term)continue
    if(['min','max','paragraphs','bullets'].includes(key)){
      if(!/^[1-9]\d{0,2}$/.test(term))throw Error('Invalid count.')
      rules[key]=Number(term)
    }else rules[key]=['must','avoid'].includes(key)?[term]:term
  }
  const config=validateRules(rules)
  return texts.map(text=>{
    if(!text.trim())return null
    const {words,checks}=inspectDraft(text,config)
    return {words,ok:Object.fromEntries(checks.map(c=>[c.id,c.ok]))}
  })
}

if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope){
  self.onmessage=({data:{id,texts,inputs}})=>{
    try{self.postMessage({id,result:compareText(texts,inputs)})}
    catch{self.postMessage({id,error:true})}
  }
}
