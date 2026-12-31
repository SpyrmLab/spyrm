// SPDX-License-Identifier: MIT
// No activity data, user input or training decisions enter a field test.
import {packs,edition} from './field-pack.mjs'
export function fieldKey(group){
  const key=({places:'places',cards:'card'})[group.source?.key]??group.id
  if(!Object.hasOwn(packs,key))return null
  const expected=new Set(packs[key].map(r=>r[1]))
  expected.delete('oos')
  return expected.size===group.labels.length&&group.labels.every(l=>expected.has(l))?key:null
}
async function fingerprint(value){
  if(!globalThis.crypto?.subtle)return null
  const bytes=new TextEncoder().encode(JSON.stringify(value))
  const digest=await globalThis.crypto.subtle.digest('SHA-256',bytes)
  return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')
}
export async function examine(key,models,predict){
  if(!models.length||models.length>2||!Object.hasOwn(packs,key))throw Error('Choose a supported field test and one or two models.')
  const rows=packs[key]
  const checkpoints=await Promise.all(models.map(async model=>{
    if(fieldKey({id:key,labels:model.labels})!==key||model.format!=='spyrm-router-v1')throw Error('Incompatible labels or model')
    return {sha256:await fingerprint(model),mode:model.mode,cut:model.cut,correct:0,routed:0,wrong:0,held:0,falseForwards:0}
  }))
  const cases=rows.map(([text,expected])=>{
    const routes=models.map((model,i)=>{
      const {route}=predict(text,model)
      const c=checkpoints[i]
      if(route===expected)c.correct++
      if(expected==='oos'){
        if(route!=='oos')c.falseForwards++
      }else if(route===expected)c.routed++
      else if(route==='oos')c.held++
      else c.wrong++
      return route
    })
    return {text,expected,routes}
  })
  const outside=rows.filter(([,l])=>l==='oos').length
  return {edition,key,packSha256:await fingerprint(rows),total:cases.length,inScope:cases.length-outside,outside,checkpoints,cases}
}
