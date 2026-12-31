// SPDX-License-Identifier: MIT
// An explicit, cancellable wait in one tab. Checking availability sends
// no prompt. Resolve one pending click, never retry a generation request.
export function draftTarget(status,task,mode){
  if(mode==='echo')return status?.teacher?'echo':null
  const model=status?.tasks?.[task]
  if(!status?.model||!model?.pack)return null
  if(mode==='base')return 'base'
  const cycle=model[mode]
  return Object.hasOwn(model,mode)&&Number.isSafeInteger(cycle)&&cycle>0?cycle:null
}

function delay(ms,signal){
  return new Promise((resolve,reject)=>{
    const onAbort=()=>{clearTimeout(timer);reject(signal.reason)}
    const timer=setTimeout(()=>{
      signal.removeEventListener('abort',onAbort)
      resolve()
    },ms)
    signal.addEventListener('abort',onAbort,{once:true})
  })
}

export async function waitForDraft({task,mode,repair,target},signal,read,{
  visible=()=>!document.hidden,now=Date.now,pause=delay
}={}){
  const expires=now()+15*60000
  if(target==null)throw Error('changedModel')
  for(;;){
    signal.throwIfAborted()
    const left=expires-now()
    if(left<=0)throw Error('expiredWait')
    if(visible()){
      const s=await read()
      signal.throwIfAborted()
      if(now()>=expires)throw Error('expiredWait')
      if(draftTarget(s,task,mode)!==target||repair&&!s.teacher)throw Error('changedModel')
      if(s.busy===false&&visible())return s
    }
    await pause(Math.min(2800,left),signal)
  }
}
