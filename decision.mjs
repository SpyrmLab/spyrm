// SPDX-License-Identifier: MIT
import {spawn} from 'node:child_process'
import {existsSync} from 'node:fs'
import {join} from 'node:path'

const weights=process.env.SPYRM_TEACHER??join(import.meta.dirname,'runtime/qwen3.5.gguf')
export const available=!!weights&&existsSync(weights)

// One shared, bounded local inference slot. Only internal tool names and
// aggregate observations are sent to the model. No shell or network tools.
export function decide({actor,goal,options,seed},signal){
  if(!available)throw Error('weights')
  if(!options.length||!options.every(x=>/^[a-z_]{1,28}$/.test(x)))throw Error('invalid')
  const prompt='<|im_start|>system\nYou are '+actor+', an autonomous ML researcher. Choose one allowed action using the evidence. Output the action ID only.<|im_end|>\n<|im_start|>user\n'+goal+'\nAllowed: '+options.join(', ')+'.<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n'
  const grammar='root ::= '+options.map(x=>JSON.stringify(x)).join(' | ')
  return new Promise((resolve,reject)=>{
    signal.throwIfAborted()
    const child=spawn('llama-completion',['--offline','-m',weights,'--device','none','-ngl','0','-c','1024',
      '-t','2','-tb','2','--no-warmup','--seed',String(seed>>>0),'--temp','0.32','--no-display-prompt',
      '--no-conversation','--simple-io','--grammar',grammar,'-p',prompt,'-n','14'],
      {stdio:['ignore','pipe','ignore'],timeout:90000,signal})
    let out=''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data',chunk=>{out+=chunk})
    let failure
    child.once('error',e=>{failure=Error(e.code==='ENOENT'?'runtime':signal.aborted?'stopped':'inference')})
    child.once('close',code=>{
      if(failure||signal.aborted)return reject(failure||Error('stopped'))
      // Only spawn's deadline terminates a live child here. A manual abort,
      // missing executable, malformed output or nonzero exit stays distinct.
      if(child.killed)return reject(Object.assign(Error('timeout'),{code:'SPYRM_DECISION_TIMEOUT'}))
      const id=out.replace(/\[end of text\]\s*$/i,'').trim()
      if(code!==0||!options.includes(id))reject(Error('inference'))
      else resolve(id)
    })
  })
}
