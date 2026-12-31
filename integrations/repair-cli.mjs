// SPDX-License-Identifier: MIT
import {propose} from './repair.mjs'
try{
  let source=''
  process.stdin.setEncoding('utf8')
  for await(const part of process.stdin){
    source+=part
    if(source.length>2400)throw Error('Select a module of at most 2400 characters.')
  }
  console.log(JSON.stringify(await propose({source,issue:process.argv[2]},AbortSignal.timeout(120000)),null,2))
}catch(e){console.error(e.message);process.exitCode=1}
