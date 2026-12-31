// SPDX-License-Identifier: MIT
import {shell} from './locale-shell.mjs'
import {sourceWords} from './lang/source.mjs'
const {t,$}=shell(sourceWords)
let info,timer
function render(){
  document.title=t('downloadSpyrm')
  if(!info)return
  $('version').textContent='v'+info.version
  $('size').textContent='ZIP · '+(info.bytes/1048576).toFixed(1)+' MiB · '+info.files+' '+t('fileCount')
  $('integrity').hidden=false
  $('checksum').textContent=info.sha256
  if(info.repository&&/^https:\/\/github\.com\/[a-z\d-]+\/[a-z\d_.-]+$/i.test(info.repository)){
    $('repo').href=info.repository
    $('repo').hidden=false
  }
}
window.addEventListener('spyrm-language',render)
$('copy').onclick=async()=>{
  const node=document.querySelector('pre code')
  clearTimeout(timer)
  try{
    await navigator.clipboard.writeText(node.textContent)
    $('copy-status').textContent=t('copied')
  }catch{
    const range=document.createRange()
    range.selectNodeContents(node)
    window.getSelection().removeAllRanges()
    window.getSelection().addRange(range)
    $('copy-status').textContent=t('selectedText')
  }
  timer=setTimeout(()=>$('copy-status').textContent=t('copy'),1800)
}
render()
try{
  const response=await fetch('/release.json',{signal:AbortSignal.timeout(16000)})
  if(!response.ok)throw Error()
  const data=await response.json()
  if(!/^[a-f0-9]{64}$/i.test(data.sha256)||!Number.isSafeInteger(data.files)||!Number.isSafeInteger(data.bytes)||typeof data.version!=='string')throw Error()
  info=data
  render()
}catch{$('lookup').hidden=false}

// Only display complete files from this release. Never infer the processor
// from a browser's compatibility user agent or link to an unconfirmed repo.
import('./cpu-check.mjs').then(({compareCpu})=>compareCpu({t,$})).catch(()=>{$('lookup').hidden=false})
const available=new Map()
let system=/Windows/.test(navigator.userAgent)?'win':/Linux/.test(navigator.userAgent)&&!/Android/.test(navigator.userAgent)?'linux':'mac'
const label={'mac-arm64':'Apple silicon','mac-x64':'Intel','linux-arm64':'ARM64','linux-x64':'x86-64','win-arm64':'ARM64','win-x64':'x64 · Intel / AMD'}
const systemKey={mac:'openMac',win:'openWin',linux:'openLinux'}
function part(tag,content,style=''){
  const el=document.createElement(tag)
  if(content)el.textContent=content
  if(style)el.className=style
  return el
}
function choices(){
  for(const b of $('systems').querySelectorAll('button')){
    b.setAttribute('aria-pressed',String(b.dataset.os===system))
    b.hidden=![...available.keys()].some(id=>id.startsWith(b.dataset.os+'-'))
  }
  const out=$('platforms')
  out.replaceChildren()
  for(const [id,item] of available){
    if(!id.startsWith(system+'-'))continue
    const row=part('div','','build')
    const button=part('a',label[id])
    button.href='/downloads/'+item.name
    button.download=item.name
    button.append(part('span','↓','symbol'))
    const size=part('span',(system==='linux'?'tar.gz':'ZIP')+' · '+(item.bytes/1048576).toFixed(1)+' MiB','meta')
    const sha=part('details')
    sha.append(part('summary','SHA-256'),part('code',item.sha256,'sha'))
    row.append(button,size,sha)
    out.append(row)
  }
  $('open-tip').textContent=t(systemKey[system])
  $('test-note').textContent=t(system==='mac'?'checkMac':'checkOther')
}
for(const b of $('systems').querySelectorAll('button')){
  b.onclick=()=>{system=b.dataset.os;choices()}
}
window.addEventListener('spyrm-language',choices)
try{
  const reply=await fetch('/downloads.json',{signal:AbortSignal.timeout(14000)})
  if(!reply.ok)throw Error()
  const {items}=await reply.json()
  for(const file of items){
    if(!Number.isSafeInteger(file.bytes)||file.bytes<=0||!/^[a-f0-9]{64}$/.test(file.sha256))continue
    if(file.id==='offline'){
      $('pocket-size').textContent=' · '+(file.bytes/1048576).toFixed(1)+' MiB'
      $('pocket-proof').hidden=false
      $('pocket-sha').textContent=file.sha256
    }else if(info&&Object.hasOwn(label,file.id)&&/^\d+\.\d+\.\d+$/.test(info.version)){
      const name='spyrm-'+info.version+'-'+file.id+(file.id.startsWith('linux-')?'.tar.gz':'.zip')
      if(name===file.name)available.set(file.id,file)
    }
  }
  if(available.size){
    if(![...available.keys()].some(id=>id.startsWith(system+'-')))system=available.keys().next().value.split('-')[0]
    choices()
    $('desktop').hidden=$('to-app').hidden=false
  }
}catch{$('lookup').hidden=false}
