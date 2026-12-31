// SPDX-License-Identifier: MIT
import {normalize,devices} from './compute-job.mjs'

export function promptFor(labels,text){
  return 'Classify the message. Reply with exactly one of: '+labels.join(', ')+'.\nMessage: '+text+'\nLabel:'
}
export function pairsFor({train,val},base='qwen'){
  const labels=[...new Set(train.map(row=>row[1]))].sort()
  const row=([text,label])=>({prompt:promptFor(labels,text),completion:(base==='smollm'?' ':'')+label})
  return {train:train.map(row),validation:val.filter(([,label])=>label!=='oos').map(row)}
}
export function compute($,contest,save){
  const say=text=>{$('job-status').textContent=text}
  const display=({train,validation})=>{
    $('pairs').value=JSON.stringify({train,validation},null,2)
    say(train.length+' training pairs, '+validation.length+' validation pairs.')
  }
  let loaded=false
  async function example(){
    const previous=$('pairs').value
    try{
      const response=await fetch('./compute-example.json')
      const data=normalize(await response.json())
      if($('pairs').value===previous){
        $('base').value=data.model
        $('epochs').value=data.epochs
        display(data)
      }
    }catch{say('Sample not available. Try the Arena split.')}
  }
  for(const device of devices)$('accelerator').add(new Option(device,device))
  $('example').onclick=example
  $('reuse').onclick=()=>{
    if(!contest())return say('Train an Arena model first.')
    $('base').value='qwen'
    $('epochs').value='4'
    display(pairsFor(contest().split,'qwen'))
  }
  $('job').onclick=()=>{
    try{
      const pairs=JSON.parse($('pairs').value)
      if(!pairs||!Object.hasOwn(pairs,'train')||!Object.hasOwn(pairs,'validation')||Object.keys(pairs).length!==2)
        throw Error('Provide train and validation arrays only.')
      const job=normalize({schema:'spyrm-compute-v1',model:$('base').value,device:$('accelerator').value,
        epochs:Number($('epochs').value),...pairs})
      save('job.json',job)
      say('Job exported. Keep it private. No worker has started.')
    }catch(error){say(error instanceof SyntaxError?'Check the JSON syntax.':error.message)}
  }
  return {open(){
    if(!loaded){loaded=true;example()}
  }}
}
