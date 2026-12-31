// SPDX-License-Identifier: MIT
import {sha256} from './vendor/hash.mjs'
import {builds} from './desktop-builds.mjs'
self.onmessage=async ({data:{file,id}})=>{
  try{
    const build=builds.find(r=>r.id===id)
    if(!build||file.size!==build.bytes)return postMessage('Size mismatch. Check the selected platform and file.')
    const hash=sha256.create(),block=4*1024**2
    for(let i=0;i<file.size;i+=block)hash.update(new Uint8Array(await file.slice(i,i+block).arrayBuffer()))
    const actual=Array.from(hash.digest(),b=>b.toString(16).padStart(2,'0')).join('')
    postMessage(actual===build.sha256?'SHA-256 matches this build.':'Checksum mismatch. Do not open this copy.')
  }catch{postMessage('Could not read the archive.')}
}
