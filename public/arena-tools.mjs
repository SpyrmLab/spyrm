// SPDX-License-Identifier: MIT
import {version,builds} from './desktop-builds.mjs'
const $=id=>document.getElementById(id)
const say=(id,s)=>{$(id).textContent=s}
let opened=false,playing
const voiceStatus=s=>say('voice-status',s)
export function stopReading(){
  if(playing){const finish=playing;playing=null;speechSynthesis.cancel();finish('Stopped.')}
}
if(typeof window!=='undefined'){
  window.addEventListener('pagehide',stopReading)
  window.addEventListener('hashchange',stopReading)
}
export function readAloud(text,notify=voiceStatus){
  if(playing)return stopReading()
  if(!text?.trim())return notify('Enter text first.')
  if(!globalThis.speechSynthesis)return notify('Speech is unavailable in this browser.')
  const voices=speechSynthesis.getVoices().filter(v=>v.localService)
  const voice=voices.find(v=>v.lang.split('-')[0]===navigator.language.split('-')[0])||voices[0]
  if(!voice)return notify('No installed voice found. Check device speech settings and try again.')
  const utterance=new SpeechSynthesisUtterance(text)
  utterance.voice=voice
  utterance.lang=voice.lang
  const finish=message=>{
    $('read-selection').textContent='Read aloud'
    $('speak').textContent='Read aloud'
    notify(message)
  }
  playing=finish
  const done=message=>{if(playing===finish){playing=null;finish(message)}}
  utterance.onerror=()=>done('Speech stopped or unavailable.')
  utterance.onend=()=>done('Finished.')
  $('read-selection').textContent='Stop reading'
  $('speak').textContent='Stop reading'
  notify('Reading with '+voice.name+'…')
  speechSynthesis.speak(utterance)
}
export function platform(ua){
  if(/iPhone|iPad|Android/.test(ua))return ''
  return /Windows/.test(ua)?'win':/Macintosh/.test(ua)?'mac':/Linux/.test(ua)?'linux':''
}
function installer(){
  const os={mac:'macOS',linux:'Linux',win:'Windows'}
  const hints={mac:'On M-series Macs choose Apple silicon. Unzip and open Spyrm.app.',
    win:'Extract the ZIP. On Intel or AMD choose x64. Open Spyrm.cmd in the extracted folder.',
    linux:'Extract the archive on a glibc desktop. Open a terminal in Spyrm and run ./Spyrm.'}
  const system=$('system'),link=$('build-link')
  let reader
  say('installer-version','v'+version+' · Preview')
  const guessed=navigator.maxTouchPoints>1&&/Macintosh/.test(navigator.userAgent)?'':platform(navigator.userAgent)
  system.add(new Option(guessed?'Choose your '+os[guessed]+' processor':'Choose your system',''))
  for(const b of builds){
    const [key,arch]=b.id.split('-')
    system.add(new Option(os[key]+' · '+(key==='mac'?(arch==='arm64'?'Apple silicon':'Intel'):arch),b.id))
  }
  function update(){
    const b=builds.find(b=>b.id===system.value)
    reader?.terminate();reader=null
    $('archive-file').value=''
    say('integrity','')
    $('archive-file').disabled=link.hidden=!b
    say('expected',b?.sha256||'')
    say('launch-instructions',b?hints[b.id.split('-')[0]]:'Choose a desktop computer to see the instructions.')
    if(!b)return
    link.href='https://github.com/SpyrmLab/spyrm/releases/download/v'+version+'/'+b.name
    link.textContent='Download · '+Math.ceil(b.bytes/1e6)+' MB ↗'
  }
  system.onchange=update
  update()
  $('archive-file').onchange=e=>{
    const file=e.target.files[0]
    reader?.terminate();reader=null
    if(!file)return say('integrity','')
    say('integrity','Computing SHA-256 locally…')
    const worker=reader=new Worker(new URL('./install-worker.mjs',import.meta.url),{type:'module'})
    function finish(message){
      if(reader===worker)say('integrity',message)
      worker.terminate()
    }
    worker.onmessage=e=>finish(e.data)
    worker.onerror=()=>finish('Verification unavailable.')
    worker.postMessage({file,id:system.value})
  }
}
function transfer(text){
  const q=$('question')
  if(!text.trim()||text.length>q.maxLength)return voiceStatus('Use 1–'+q.maxLength+' characters for Echo Pro.')
  if(q.value&&q.value!==text&&!confirm('Replace your unsent message in Echo Pro?'))return
  q.value=text
  location.hash='chat'
  requestAnimationFrame(()=>q.focus())
}
async function configure(){
  if(!document.documentElement.hasAttribute('data-local-tools')){
    say('tool-status','Browser only')
    say('media-note','Paste a passage to hear it with an installed voice. Run the source lab with local tools enabled for OCR and transcription.')
    return
  }
  const reply=await fetch('./api/studio/tools',{mode:'same-origin',redirect:'error'})
  if(!reply.ok)throw Error()
  const {image,audio,code}=await reply.json()
  const names=[image&&'Image reader',audio&&'WAV',code&&'JS repair'].filter(Boolean)
  say('tool-status',names.join(' · ')||'No local readers')
  $('input-media').hidden=!image&&!audio
  $('media-file').accept=[image&&'image/png,image/jpeg',audio&&'audio/wav'].filter(Boolean).join(',')
  $('draft-fix').hidden=!code
  if(code)say('code-note','Propose a replacement with the local model and let Node check its syntax. The original stays in the editor.')
}
export function openTools(){
  if(opened)return
  opened=true
  installer()
  configure().catch(()=>say('tool-status','Check the local server.'))
  const text=$('read-text')
  let current
  const resetCode=()=>{say('proposal','');$('proposal').hidden=true;say('repair-status','')}
  const resetMedia=()=>{stopReading();text.value='';say('image-labels','');voiceStatus('')}
  $('empty-text').onclick=()=>{resetMedia();$('media-file').value=''}
  const retained=()=>text.value?' The previous passage is still in the editor.':''
  $('media-file').onchange=()=>{
    stopReading()
    say('image-labels','')
    voiceStatus(($('media-file').files.length?'Ready to read the selected file.':'')+retained())
  }
  $('read-selection').onclick=()=>readAloud(text.value)
  $('to-echo').onclick=()=>transfer(text.value)
  $('js-source').oninput=$('issue').oninput=resetCode
  $('to-chat').onclick=()=>{
    const message=$('issue').value+'\n\n'+$('js-source').value
    if(message.length>$('question').maxLength)return say('repair-status','Shorten your example to fit Echo Pro.')
    transfer(message)
  }
  const cancel=()=>current?.abort()
  window.addEventListener('pagehide',cancel)
  window.addEventListener('hashchange',cancel)
  $('cancel-local').onclick=cancel
  $('stop-media').onclick=cancel
  async function run(kind,body){
    if(current)return
    const code=kind==='repair',status=code?'repair-status':'voice-status'
    const btn=$(code?'cancel-local':'stop-media')
    const inputs=['inspect-media','media-file','read-text','js-source','issue','draft-fix','empty-text','read-selection','to-echo','to-chat']
    current=new AbortController()
    btn.hidden=false
    inputs.forEach(id=>{$(id).disabled=true})
    say(status,code?'Checking a possible edit…':'Reading on this computer…')
    try{
      const payload=await body()
      const resp=await fetch('./api/studio/'+kind,{method:'POST',mode:'same-origin',redirect:'error',
        signal:current.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})
      const data=await resp.json()
      current.signal.throwIfAborted()
      if(!resp.ok)throw Error(data.error||'Could not analyze this input.')
      if(code){
        $('proposal').hidden=false
        say('proposal',data.proposal)
        say(status,'Syntax passed · '+data.attempt+' attempt(s) · Tests not run')
      }else{
        text.value=data.text
        say('image-labels',data.labels?.length?'Possible subjects · '+data.labels.map(t=>t.name).join(', '):'')
        say(status,data.text?'Check for recognition mistakes.':'No text detected.')
      }
    }catch(e){say(status,(current.signal.aborted?'Stopped.':e.message)+(code?'':retained()))}
    finally{current=null;btn.hidden=true;inputs.forEach(id=>{$(id).disabled=false})}
  }
  $('draft-fix').onclick=()=>{
    resetCode()
    run('repair',()=>({source:$('js-source').value,issue:$('issue').value}))
  }
  $('inspect-media').onclick=()=>{
    const file=$('media-file').files[0]
    if(!file||file.size>2200000)return voiceStatus('Choose a file up to 2.2 MB.')
    if(text.value&&!confirm('Replace the current passage with the extracted text?'))return
    stopReading()
    run('inspect',()=>new Promise((resolve,reject)=>{
      const reader=new FileReader()
      reader.onerror=()=>reject(Error('Could not read this file.'))
      reader.onload=()=>resolve({base64:reader.result.split(',')[1]})
      reader.readAsDataURL(file)
    }))
  }
}
