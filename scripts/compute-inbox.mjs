// SPDX-License-Identifier: MIT
// Fixed before/after check for the Arena inbox job on Apple silicon.
// Evaluate all original test rows once a checkpoint has been locked.
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {parseLesson} from '../engine/arena.mjs'
import {chatPrompt} from '../engine/field-lessons.mjs'
import {pairsFor,promptFor} from '../public/arena-compute.mjs'
import {python,qwen} from '../local.mjs'
import {verify,digest} from '../compute/jobs.mjs'
import {archive} from '../public/library/archive.mjs'

const root=resolve(import.meta.dirname,'..')
const inbox=JSON.parse(readFileSync(join(root,'datasets/inbox.json')))
const split=parseLesson(inbox.train.map(([text,label])=>label+', '+text).join('\n'))
const job={schema:'spyrm-compute-v1',model:'qwen',device:'mlx-gpu',epochs:4,...pairsFor(split)}
const labels=[...new Set(split.train.map(row=>row[1]))].sort()
const dir=mkdtempSync(join(tmpdir(),'spyrm-inbox-'))
try{
  const jobPath=join(dir,'job.json')
  writeFileSync(jobPath,JSON.stringify(job))
  const output=join(dir,'result')
  execFileSync(process.execPath,[join(root,'compute/cli.mjs'),'local',jobPath,output],{timeout:900000})
  const receipt=JSON.parse(readFileSync(join(output,'receipt.json')))
  const bytes=readFileSync(join(output,'adapter.zip'))
  await verify(job,{receipt,bytes})
  const zip=archive(bytes)
  for(const name of ['adapters.safetensors','adapter_config.json','generative.json'])writeFileSync(join(dir,name),await zip.read(name))
  const prompts=join(dir,'prompts.jsonl')
  const rows=inbox.test.map(([text])=>JSON.stringify({
    prompt:chatPrompt({system:{writing:'You are a helpful assistant.'}},'writing',promptFor(labels,text))
  }))
  writeFileSync(prompts,rows.join('\n')+'\n')
  const check=adapter=>{
    const reply=execFileSync(python,['-B',join(root,'scripts/generate.py'),'predict','--device','gpu',
      '--base',qwen,'--prompts',prompts,'--max-tokens','8',...(adapter?['--adapter',dir]:[])],
      {env:{...process.env,HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1'},encoding:'utf8',timeout:300000})
    const {predictions}=JSON.parse(reply.trim().split('\n').at(-1))
    if(predictions.length!==inbox.test.length)throw Error('Incomplete predictions.')
    let correct=0,known=0,outside=0,outsideRouted=0
    for(const [i,[,label]] of inbox.test.entries()){
      const guess=predictions[i].trim()
      if(label==='oos'){
        outside++
        if(labels.includes(guess))outsideRouted++
      }else{
        known++
        if(guess===label)correct++
      }
    }
    return {correct,known,outsideRouted,outside}
  }
  const {bestEpoch,baseLoss,validationLoss,steps}=receipt
  console.log(JSON.stringify({job:digest(job),bestEpoch,steps,baseLoss,validationLoss,before:check(false),after:check(true)},null,2))
}finally{
  rmSync(dir,{recursive:true,force:true})
}
