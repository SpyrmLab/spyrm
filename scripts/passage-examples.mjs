// SPDX-License-Identifier: MIT
// Freeze the first full rotation. Never send review or test material to the trainer.
import {join} from 'node:path'
import {loadField} from '../field-training.mjs'
import {readingBatch} from '../engine/reading.mjs'
import {trainingSplit} from '../engine/field-lessons.mjs'

const [, ,base,root]=process.argv
const {pack}=loadField(base,join(root,'practice.json'))
if(!pack.articles)throw Error('Prepare both reading courses first.')
const {train,validation}=pack.lessons.reading
const out={train:readingBatch(train,'full',0),validation}
const lab=trainingSplit(pack,'reading','full',1,0)
for(const key of ['train','validation']){
  const a=out[key],b=lab[key]
  if(a.length!==b.length||a.some((r,i)=>!b[i].prompt.includes('\n'+r.question+'<|im_end|>')||b[i].completion!==r.answer)){
    throw Error('The first reading rotation has changed.')
  }
}
process.stdout.write(JSON.stringify(out))
