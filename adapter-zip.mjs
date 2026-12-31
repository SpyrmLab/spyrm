// SPDX-License-Identifier: MIT
// The desktop build must work on Windows without an external zip command.
// Three fixed members only. Do not include prompts, checkpoints, paths or mtimes.
import {readFile,lstat} from 'node:fs/promises'
import {join} from 'node:path'
import {deflateRaw} from 'node:zlib'
import {promisify} from 'node:util'
import {crc32} from './public/library/archive.mjs'
const compress=promisify(deflateRaw)
export const members=Object.freeze(['adapters.safetensors','adapter_config.json','generative.json'])
export async function adapterZip(folder){
  let offset=0,total=0
  const content=[],directory=[]
  for(const file of members){
    const path=join(folder,file),info=await lstat(path)
    total+=info.size
    if(!info.isFile()||info.size>(file.endsWith('.json')?65536:31*1024**2)||
       total>32*1024**2)throw Error('Invalid adapter member.')
    const raw=await readFile(path)
    if(raw.byteLength!==info.size)throw Error('Adapter changed during export.')
    const name=Buffer.from(file)
    let data=await compress(raw,{level:3})
    if(data.length>=raw.length||raw.length>data.length*512+65536)data=raw
    const local=Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50,0)
    local.writeUInt16LE(20,4)
    local.writeUInt16LE(data===raw?0:8,8)
    local.writeUInt16LE(0x2821,12)
    local.writeUInt32LE(crc32(raw),14)
    local.writeUInt32LE(data.length,18)
    local.writeUInt32LE(raw.length,22)
    local.writeUInt16LE(name.length,26)
    const entry=Buffer.alloc(46)
    entry.writeUInt32LE(0x02014b50,0)
    entry.writeUInt16LE(20,4)
    local.copy(entry,6,4)
    entry.writeUInt32LE(offset,42)
    content.push(local,name,data)
    directory.push(entry,name)
    offset+=local.length+name.length+data.length
  }
  const end=Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(members.length,8)
  end.writeUInt16LE(members.length,10)
  end.writeUInt32LE(directory.reduce((sum,p)=>sum+p.length,0),12)
  end.writeUInt32LE(offset,16)
  return Buffer.concat([...content,...directory,end])
}
