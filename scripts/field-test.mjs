// SPDX-License-Identifier: MIT
import {readFileSync} from 'node:fs'
import {predict} from '../engine/features.mjs'
import {examine} from '../public/field-test.mjs'

const [task,...paths]=process.argv.slice(2)
if(!paths.length||paths.length>2){
  console.error('Usage: node scripts/field-test.mjs <tools|inbox|travel|places|card> model-a.json [model-b.json]')
  process.exitCode=1
}else{
  const models=paths.map(p=>JSON.parse(readFileSync(p,'utf8')))
  console.log(JSON.stringify(await examine(task,models,predict),null,2))
}
