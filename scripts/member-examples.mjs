// SPDX-License-Identifier: MIT
// Export only the first training rotation and validation batches to a local
// benchmark subprocess. No independent review or test labels in this path.
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import {loadField} from '../field-training.mjs'
import {fieldTasks} from '../engine/field-lessons.mjs'
import {members,memberSplit} from '../engine/members.mjs'

const digest=text=>createHash('sha256').update(text).digest('hex')
export function memberExamples(pack){
  if(!pack.supplement)throw Error('Prepare the pinned member supplement first.')
  const used=new Set()
  function decode({prompt,completion}){
    const matches=/^<\|im_start\|>system\n([^]*?)<\|im_end\|>\n<\|im_start\|>user\n([^]*?)<\|im_end\|>\n<\|im_start\|>assistant\n$/u.exec(prompt)
    const topic=matches&&fieldTasks.find(t=>pack.system[t]===matches[1])
    if(!topic)throw Error('Unexpected chat prompt.')
    return {key:digest(prompt),topic,question:matches[2],answer:completion}
  }
  const batches={}
  for(const name of members){
    const data=memberSplit(pack,name,0)
    const train=data.train.map(decode)
    for(const {key} of train){
      if(used.has(key))throw Error('Repeated prompt in training.')
      used.add(key)
    }
    batches[name]={train,validation:data.validation.map(decode)}
  }
  if(used.size!==600)throw Error('Unexpected training size.')
  for(const b of Object.values(batches))if(b.validation.some(r=>used.has(r.key)))throw Error('Repeated validation prompt.')
  return batches
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const [, ,base,root]=process.argv
  const field=loadField(base,join(root,'practice.json'))
  process.stdout.write(JSON.stringify(memberExamples(field.pack)))
}
