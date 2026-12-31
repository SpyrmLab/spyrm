// SPDX-License-Identifier: MIT
// Only the private lab can control workers or request model verification.
import {t,number} from './i18n.mjs'
import {tr} from './team.mjs'
import {connectView} from './agents-view.mjs'
export {agentView} from './agents-view.mjs'
const $=id=>document.getElementById(id)
let controller
export function manualLab(value=true){
  if(!controller)return
  controller.manual=value
  controller.rerender()
}
export function connectAgents({api,rerender,inspect,error,changed}){
  let s,online,pending=false
  function controls({snapshot,online:connected,visible,busy,label,txt}){
    s=snapshot;online=connected
    $('auto-lab').hidden=!s||visible||busy
    if(s)$('auto-lab').textContent=s.available?'← '+txt('auto'):txt('unavailable')
    $('auto-lab').disabled=!s?.available
    $('go-generate').querySelector('span').textContent=txt('generative')
    if(!visible)return
    label('crew-toggle',s.enabled?'pause':'play',txt(s.enabled?'pause':'resume'))
    $('crew-toggle').disabled=pending||!online||s.problem==='memory'
    $('manual-lab').textContent=txt('manual')+' ↗'
  }
  function verify(host,h){
    const verify=document.createElement('button')
    verify.type='button';verify.className='btn verify-agent'
    verify.textContent=tr('verify')
    host.append(verify)
    verify.onclick=async()=>{
      verify.disabled=true
      verify.textContent=t('Running locally…')
      try{
        const result=await api('verify',{id:h.id})
        if(!result.ok||result.revision!==0||result.correct!==h.test.correct||result.total!==h.test.total)
          throw Error(t('Model has changed. Refresh to try again.'))
        verify.textContent='✓ '+tr('verified')+' · '+number(result.total)
      }catch(err){verify.textContent=err.message;verify.disabled=false}
    }
  }
  controller={api,rerender,inspect,changed,controls,verify,manual:false}
  const view=connectView(controller)
  $('manual-lab').onclick=()=>manualLab()
  $('auto-lab').onclick=()=>manualLab(false)
  $('crew-toggle').onclick=async()=>{
    if(pending||!s||!online)return
    pending=true
    try{view.apply(await api('agents',{enabled:!s.enabled}))}
    catch(err){error(err)}
    finally{pending=false;view.refresh()}
  }
}
