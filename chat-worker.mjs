// SPDX-License-Identifier: MIT
// Private studio only. Keep at most one local model briefly after a reply.
// The child reads complete, independent requests. It has no chat identifier,
// network listener or command for changing files or running training.
import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {statSync} from 'node:fs'
import {join} from 'node:path'
import {createInterface} from 'node:readline'
import {python} from './local.mjs'
import {torchPython,torchScript,requireDevice} from './accelerators.mjs'
import {members} from './adapter-zip.mjs'

const files=['config.json','tokenizer.json','tokenizer_config.json','model.safetensors']
function identity({device,base,adapter,span}){
  const paths=(span?[...files,'special_tokens_map.json','added_tokens.json']:files).map(name=>join(base,name))
  if(adapter)paths.push(...members.map(name=>join(adapter,name)))
  return JSON.stringify([device,...paths.map(path=>{
    const s=statSync(path,{bigint:true})
    return [path,s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].map(String)
  })])
}
function launch({base,adapter,device,span}){
  if(!span)requireDevice(device)
  const torch=device.startsWith('torch-')
  return spawn(span||torch?torchPython:python,span?['-B',join(import.meta.dirname,'scripts/span_reader.py'),'--base',base]:[
    '-B',torch?torchScript:join(import.meta.dirname,'scripts/generate.py'),'predict',
    '--base',base,'--stream','--pipe',...(adapter?['--adapter',adapter]:[]),
    ...(device==='mlx-default'?[]:['--device',device.split('-')[1]])
  ],{stdio:['pipe','pipe','ignore'],windowsHide:true,env:{...process.env,
    TOKENIZERS_PARALLELISM:'false',PYTHONUTF8:'1',HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1'}})
}
const retain=process.env.SPYRM_LOW_MEMORY==='1'||process.env.SPYRM_CHAT_CACHE==='0'?0:45000

export class ChatWorker{
  constructor({start=launch,idle=retain}={}){
    this.start=start
    this.idle=idle
  }
  open(options,key){
    const child=this.start(options)
    const worker={child,key}
    this.worker=worker
    const fail=()=>this.stop(worker,'loadError')
    child.on('error',fail)
    child.stdin.on('error',fail)
    child.stdout.on('error',fail)
    worker.closed=new Promise(resolve=>{
      child.once('close',()=>{
        clearTimeout(worker.force)
        fail()
        resolve()
      })
    })
    const output=createInterface({input:child.stdout})
    output.on('line',line=>{
      const active=worker.active
      if(this.worker!==worker||!active)return
      try{
        const data=JSON.parse(line)
        if(data.kind==='error'){
          this.stop(worker,/^Each example must fit/.test(data.error)?'tooLong':'loadError')
        }else if(data.kind==='partial')active.partial(data)
        else if(data.kind==='done'){
          if(data.predictions?.length!==1||typeof data.predictions[0]!=='string'||
            data.tokens?.length!==1||!Number.isInteger(data.tokens[0]))return fail()
          if(this.idle){
            worker.lease=randomUUID()
            data.lease=worker.lease
            data.idleMs=this.idle
          }
          active.finish(null,data)
          if(!this.idle)this.stop(worker)
          else worker.timer=setTimeout(()=>this.stop(worker),this.idle).unref()
        }
      }catch{fail()}
    })
    return worker
  }
  stop(worker=this.worker,reason='stopped'){
    if(!worker||worker!==this.worker)return
    this.worker=null
    clearTimeout(worker.timer)
    this.retired=worker.closed
    worker.active?.finish(Error(reason))
    worker.child.stdin.destroy()
    if(worker.child.exitCode===null&&worker.child.signalCode===null&&worker.child.pid){
      worker.child.kill('SIGTERM')
      worker.force=setTimeout(()=>worker.child.kill('SIGKILL'),1800).unref()
    }
  }
  release(lease){
    // Only the most recent completed turn can give up an idle model.
    // A stale tab or cancelled comparison cannot stop anyone else's answer.
    if(!lease||this.worker?.lease!==lease||this.worker.active)return false
    this.stop()
    return true
  }
  async answer(options,signal,partial){
    if(this.worker?.active||this.switching)throw Error('busy')
    signal.throwIfAborted()
    const key=identity(options)
    if(this.worker?.key!==key){
      this.stop()
      this.switching=true
      try{await this.retired}finally{this.switching=false}
      signal.throwIfAborted()
    }
    const worker=this.worker||this.open(options,key)
    clearTimeout(worker.timer)
    return new Promise((resolve,reject)=>{
      const abort=()=>this.stop(worker)
      worker.active={partial,finish:(error,data)=>{
        worker.active=null
        signal.removeEventListener('abort',abort)
        if(error)reject(error)
        else resolve(data)
      }}
      signal.addEventListener('abort',abort,{once:true})
      try{
        const {prompt,limit}=options
        worker.child.stdin.write(JSON.stringify({prompt,limit})+'\n')
      }catch{this.stop(worker,'loadError')}
    })
  }
}
