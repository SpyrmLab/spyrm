// SPDX-License-Identifier: MIT
// One bounded computation per child. No wallets or RPC credentials in the child.
import {fork} from 'node:child_process'
import {setPriority,constants} from 'node:os'
import {fileURLToPath} from 'node:url'

const worker=fileURLToPath(import.meta.url)
if(process.argv[1]===worker&&process.send){
  process.once('message',async input=>{
    try{
      // Some OS sandboxes lock scheduling. Keep the time and memory caps.
      try{setPriority(0,constants.priority.PRIORITY_BELOW_NORMAL)}
      catch(error){if(!['EPERM','EACCES'].includes(error.info?.code))throw error}
      const {runTrial}=await import('./trial.mjs')
      const result=await runTrial({...input,onProgress:p=>process.send({p})})
      process.send({result},()=>process.disconnect())
    }catch{process.exitCode=1;process.disconnect()}
  })
}

export function execute(input,onProgress=()=>{}){
  return new Promise((resolve,reject)=>{
    const child=fork(worker,[],{execArgv:['--max-old-space-size=256'],env:{},stdio:['ignore','ignore','ignore','ipc']})
    let done,failed=false
    function stop(){failed=true;child.kill('SIGKILL')}
    const timer=setTimeout(stop,60000)
    child.on('error',stop)
    child.on('message',({p,result})=>{
      if(p)onProgress({...p,time:Date.now()})
      if(result)done=result
    })
    child.once('close',code=>{
      clearTimeout(timer)
      if(!failed&&code===0&&done?.report?.seed===input.seed)resolve(done)
      else reject(Error('Worker did not finish'))
    })
    child.send(input)
  })
}
