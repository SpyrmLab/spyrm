// SPDX-License-Identifier: MIT
import {teach} from '/engine/teach.mjs'
import {predict} from '/predictor.mjs'
import {cardCode,readCard,unpack} from './card.mjs'

function starter(){
  const groups={
    billing:['Find my invoice','I need an invoice','Invoice total','Please send the bill','I have a billing question','Pay my bill','My bill looks wrong','A new invoice'],
    access:['Sign in to my account','Reset password','My password is wrong','Login failed','Help with my login','Password recovery','Account password reset','Forgot my password'],
    delivery:['Track my order','Where is my delivery','My delivery is late','Track delivery status','Delivery date','Track the package','Package tracking','Confirm delivery']
  }
  const rows=Object.entries(groups).flatMap(([label,examples])=>examples.map(text=>[text,label]))
  const {model}=teach(rows)
  return new Blob([JSON.stringify({...model,source:{name:'Spyrm · Inbox',license:'MIT'}})])
}
let active
self.onmessage=async({data})=>{
  try{
    if(data.text!==undefined){
      if(!active||!data.text?.trim()||data.text.length>512)throw Error('routerLength')
      const {route,score,scores,features}=predict(data.text,active)
      postMessage({route,score,scores,features})
      return
    }
    const {model,data:file,sha,incoming}=data.code?await unpack(data.code):await readCard(data.starter?starter():data.file)
    if(data.expected&&incoming!==data.expected)throw Error('digest')
    let code=''
    try{code=await cardCode(file)}catch{/* File sharing still works. */}
    active=model
    const {mode,labels,cut,source}=model
    postMessage({info:{mode,labels,cut,source,parameters:model.weights.length,sha,incoming},file,code})
  }catch(error){
    postMessage({error:['size','digest','routerLength'].includes(error.message)?error.message:'badCard'})
  }
}
