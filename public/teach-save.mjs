// SPDX-License-Identifier: MIT
// Appended to the download only, inside the same module as the in-memory model.
$('save-tool').onclick=()=>{
  if(!result)return
  const link=document.createElement('a')
  link.download='spyrm-router.html'
  link.href=URL.createObjectURL(new Blob([portable(result.model)],{type:'text/html;charset=utf-8'}))
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),15000)
}

const pause=$('pause-school')
pause.hidden=calm
pause.onclick=()=>{
  pause.setAttribute('aria-pressed',String(pause.getAttribute('aria-pressed')!=='true'))
}
