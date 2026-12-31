// SPDX-License-Identifier: MIT
import {brief,recipes} from './engine/arena.mjs'
import {catalog,savedModels,maxWeights} from './library/catalog.mjs'

export function chat($,contest){
  let stopVoice=()=>{}
  let id=0,spec,worker,download,busy=false,version=0,cache=new Map(),opened=false
  const history=recipes.map(()=>[])
  const say=text=>{$('chat-status').textContent=text}
  const info=text=>{$('model-status').textContent=text}
  const controls=()=>{
    $('send').disabled=busy||!spec
    $('speak').hidden=busy||!history[id].length||!('speechSynthesis' in globalThis)
    $('halt').hidden=!busy
    for(const b of [$('forget'),$('get'),$('model'),$('weights'),$('device'),...buttons])b.disabled=busy
  }
  function bubble(role,text){
    const p=document.createElement('p')
    const label=document.createElement('strong')
    label.textContent=role==='user'?'You':recipes[id].name
    const content=document.createTextNode(text)
    p.append(label,content)
    p.className=role
    $('thread').append(p)
    $('thread').scrollTop=$('thread').scrollHeight
    return content
  }
  function refresh(){
    if(busy)return
    controls()
    const agent=recipes[id], run=contest()?.lanes[id]
    $('role').textContent=agent.role+(run?' Current test result '+run.report.correct+'/'+run.report.total+'.':'')
    $('ask-label').textContent='Message '+agent.name
    buttons.forEach((b,i)=>b.setAttribute('aria-pressed',i===id))
    $('thread').replaceChildren()
    for(const {role,content} of history[id])bubble(role,content)
  }
  const buttons=recipes.map(({name},i)=>{
    const b=document.createElement('button')
    b.type='button'
    b.textContent=name
    b.onclick=()=>{stopVoice();id=i;say('');refresh()}
    $('agents').append(b)
    return b
  })
  for(const m of catalog)$('model').add(new Option(m.name+' · '+Math.ceil(m.size/1e6)+' MB',m.id))
  const selected=()=>catalog.find(m=>m.id===$('model').value)
  function reset(){
    worker?.terminate()
    worker=spec=undefined
    say('')
    version++
  }
  function choose(){
    const m=selected()
    reset()
    $('model-link').href='https://huggingface.co/'+m.repo+'/tree/'+m.revision
    $('get').hidden=cache.has(m.id)
    if(cache.has(m.id)){
      spec={file:cache.get(m.id),id:m.id}
      info(m.name+' available. Weights are checked on load.')
    }else info('Select Download to fetch '+m.name+'. No weights are bundled.')
    controls()
  }
  $('weights').onchange=e=>{
    const file=e.target.files[0]
    e.target.value=''
    if(!file)return
    if(busy)return
    if(file.size>maxWeights||file.size<1024)return say('Choose a valid GGUF no larger than 3 GiB.')
    reset()
    spec={file,id:'custom'}
    $('get').hidden=true
    $('model-link').hidden=true
    $('model').querySelector('[value=custom]')?.remove()
    $('model').add(new Option('Local · '+file.name,'custom',true,true))
    info('Local file. Only open weights you trust.')
    controls()
  }
  $('model').onchange=()=>{
    $('model').querySelector('[value=custom]')?.remove()
    $('model-link').hidden=false
    choose()
  }
  $('device').onchange=()=>{version++}
  $('get').onclick=()=>{
    const m=selected()
    const w=download=new Worker(new URL('./library/download-worker.mjs',import.meta.url),{type:'module'})
    busy=true
    controls()
    info('Connecting to Hugging Face…')
    const finish=file=>{
      if(download!==w)return
      download=undefined
      w.terminate()
      busy=false
      if(file)cache.set(m.id,file)
      choose()
      if(!file)info('Download failed. Retry or open a trusted GGUF from disk.')
    }
    w.onerror=()=>finish()
    w.onmessage=({data})=>{
      if(download!==w)return
      if(data.file||data.error)return finish(data.file)
      info((data.checking?'Checking':'Downloading')+' · '+Math.floor((data.bytes||0)/m.size*100)+'%')
    }
    w.postMessage({id:m.id})
  }
  $('speak').onclick=async()=>{
    const {readAloud,stopReading}=await import('./arena-tools.mjs')
    stopVoice=stopReading
    readAloud(history[id].at(-1)?.content,say)
  }
  $('forget').onclick=()=>{
    stopVoice()
    history[id]=[]
    refresh()
    say('Conversation cleared.')
  }
  $('halt').onclick=()=>{
    if(download){
      download.terminate()
      download=undefined
      choose()
    }
    worker?.terminate()
    worker=undefined
    busy=false
    controls()
    refresh()
    say('Stopped.')
  }
  $('composer').onsubmit=e=>{
    e.preventDefault()
    stopVoice()
    if(!spec||busy)return
    const question=$('question').value.trim()
    if(!question)return
    const user={role:'user',content:question}
    const recent=history[id].slice(-8)
    while(recent.length&&recent.reduce((n,m)=>n+m.content.length,0)>3600)recent.splice(0,2)
    const messages=[{role:'system',content:brief(id,contest()?.lanes[id])},...recent,user]
    const device=$('device').value
    const w=worker??=new Worker(new URL('./library/model-worker.mjs',import.meta.url),{type:'module'})
    busy=true
    controls()
    bubble('user',question)
    const response=bubble('assistant','')
    say('Preparing the model…')
    const fail=reason=>{
      if(w!==worker)return
      w.terminate()
      worker=undefined
      busy=false
      controls()
      refresh()
      say(({tooLong:'Context full. Shorten the question or clear the chat.',gpuMissing:'Select CPU or Auto.',
        noOutput:'The model produced no visible text. Try a different prompt.',
        chatTemplate:'Choose an instruct GGUF with a chat template.',format:'Invalid GGUF file.',
        digest:'Model integrity check failed. Remove this cached file and retry.'})[reason]||
        'The model could not run. Try a smaller GGUF and CPU mode.')
    }
    w.onerror=()=>fail()
    w.onmessage=({data})=>{
      if(w!==worker)return
      if(data.error)return fail(data.error)
      if(data.partial){
        response.data=data.partial
        $('thread').scrollTop=$('thread').scrollHeight
      }
      if(data.stage)say(({verify:'Checking GGUF…',loading:'Loading weights…',fallback:'Switching to CPU…',
        decoding:'Generating on '+data.runtime?.backend+'…'})[data.stage]||'Working…')
      if(!data.done)return
      history[id]=[...history[id],user,{role:'assistant',content:data.text}].slice(-40)
      if($('question').value.trim()===question)$('question').value=''
      busy=false
      controls()
      refresh()
      say(data.runtime.backend+' · '+(data.ms/1000).toFixed(2)+' s'+(data.reason==='length'?' · Output limit reached':''))
    }
    w.postMessage({spec:{...spec,key:spec.id+'-'+version,device},messages,limit:Number($('limit').value)})
  }
  return {refresh,open(){
    refresh()
    if(opened)return
    opened=true
    if(!spec)choose()
    const initial=version
    savedModels().then(saved=>{
      for(const [id,file] of saved)cache.set(id,file)
      if(!busy&&initial===version)choose()
    })
  }}
}
