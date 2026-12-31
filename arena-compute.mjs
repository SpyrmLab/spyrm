// SPDX-License-Identifier: MIT
import {normalize,devices,validateWorkers} from './compute-job.mjs'

export function promptFor(labels,text){
  return 'Classify the message. Reply with exactly one of: '+labels.join(', ')+'.\nMessage: '+text+'\nLabel:'
}
export function pairsFor({train,val},base='qwen'){
  const labels=[...new Set(train.map(row=>row[1]))].sort()
  const row=([text,label])=>({prompt:promptFor(labels,text),completion:(base==='smollm'?' ':'')+label})
  return {train:train.map(row),validation:val.filter(([,label])=>label!=='oos').map(row)}
}
function workerList($,save){
  const workers=[],host=$('worker-host'),status=$('worker-status')
  const refresh=()=>{
    const model=$('base').value,device=$('accelerator').value
    const compatible=workers.filter(w=>w.model===model&&w.device===device).length
    $('worker-count').textContent=compatible+' of '+workers.length+' match '+model+' · '+device+
      '. New workers use this selection. Limit 8.'
    $('add-worker').disabled=workers.length===8
    $('save-workers').disabled=!workers.length
    $('worker-list').replaceChildren(...workers.map((worker,i)=>{
      const row=document.createElement('li'),label=document.createElement('span'),remove=document.createElement('button')
      const {host:name,model,device}=worker
      label.textContent=name+' · '+model+' · '+device
      remove.type='button'
      remove.className='small'
      remove.textContent='Remove'
      remove.setAttribute('aria-label','Remove '+name)
      remove.onclick=()=>{
        workers.splice(i,1)
        status.textContent='Removed '+name+'.'
        refresh()
        host.focus()
      }
      row.append(label,remove)
      return row
    }))
  }
  $('worker-form').onsubmit=e=>{
    e.preventDefault()
    try{
      const worker={host:host.value.trim(),model:$('base').value,device:$('accelerator').value}
      validateWorkers([...workers,worker])
      workers.push(worker)
      host.value=''
      status.textContent='Added '+worker.host+'.'
      refresh()
      host.focus()
    }catch(error){status.textContent=error.message}
  }
  $('save-workers').onclick=()=>{
    save('workers.json',validateWorkers(workers))
    status.textContent='Inventory exported. Keep worker names private.'
  }
  $('base').onchange=$('accelerator').onchange=refresh
  refresh()
  return refresh
}
export function compute($,contest,save){
  const say=text=>{$('job-status').textContent=text}
  const display=({train,validation})=>{
    refreshWorkers()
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
  const refreshWorkers=workerList($,save)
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
