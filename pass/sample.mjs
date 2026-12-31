// SPDX-License-Identifier: MIT
// Generate one real, fixed-seed archive. Never run automatically at build time.
import {randomBytes} from 'node:crypto'
import {writeFileSync} from 'node:fs'
import {execute} from './runner.mjs'
const [output,choice='Auto',raw='42']=process.argv.slice(2)
if(!output)throw Error('Provide a new path for the recorded JSON.')
const events=[],created=Date.now()
const result=await execute({seed:Number(raw),preference:choice},row=>events.push(row))
const sample={id:randomBytes(16).toString('hex'),created,finished:Date.now(),status:'done',events,...result}
writeFileSync(output,JSON.stringify(sample)+'\n',{flag:'wx'})
console.log(JSON.stringify({id:sample.id,events:events.length,ms:sample.finished-created,pass:result.report.pass,
  test:result.report.test.checkpoints.map(r=>r.correct),field:result.report.field.checkpoints.map(r=>r.correct)}))
