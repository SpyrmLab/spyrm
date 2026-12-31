// SPDX-License-Identifier: MIT
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {readStudy} from '../public/study.mjs'

const [edition,raw,short,long,output]=process.argv.slice(2)
if(!output||!['field','transfer'].includes(edition))
  throw Error('Use field or transfer, the native report, both common decoder files (256 then 768), and a new output path.')
const read=file=>JSON.parse(readFileSync(file,'utf8'))
const digest=file=>createHash('sha256').update(readFileSync(new URL(file,import.meta.url))).digest('hex')
const data={...read(raw),common:[read(short),read(long)]}
readStudy(data,edition)
const info=data.common[0].results[0].meta
if(info.decoder!==digest('./generate.py')||info.script!==digest('./prose_check.py'))
  throw Error('The common decoder evidence belongs to a different release.')
writeFileSync(output,JSON.stringify(data,null,2)+'\n',{flag:'wx'})
