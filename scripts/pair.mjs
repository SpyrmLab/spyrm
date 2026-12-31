// SPDX-License-Identifier: MIT
// Offline, operator-only enrollment. No path is accepted by the HTTP API.
import {fileURLToPath} from 'node:url'
import {resolve,join,dirname} from 'node:path'
import {readFile,mkdir,writeFile,rm} from 'node:fs/promises'
import {pairRoot,pairKey,validatePairs,readAdapter,checkLineage} from '../paired.mjs'

export async function installPairs(rows,dir=pairRoot){
  if(!Array.isArray(rows)||!rows.length||rows.length>36)throw Error('Provide 1–36 parent and child pairs.')
  const seen=new Set()
  const pairs=[]
  await mkdir(dirname(dir),{recursive:true,mode:0o700})
  await mkdir(dir,{mode:0o700})
  try{
    const save=async(file,data)=>writeFile(file,data,{mode:0o600,flag:'wx'})
    for(const {member,lesson,parent,child} of rows){
      pairKey(member,lesson)
      const left=await readAdapter(resolve(parent)),right=await readAdapter(resolve(child))
      checkLineage(left.meta,right.meta)
      for(const {meta,files} of [left,right]){
        if(seen.has(meta.weights))continue
        const folder=join(dir,meta.weights)
        await mkdir(folder,{mode:0o700})
        for(const [name,data] of Object.entries(files))await save(join(folder,name),data)
        seen.add(meta.weights)
      }
      pairs.push({member,lesson,before:left.meta.weights,after:right.meta.weights})
    }
    validatePairs(pairs)
    await save(join(dir,'index.json'),JSON.stringify({format:'spyrm-pairs-1',pairs})+'\n')
    return pairs.length
  }catch(error){
    await rm(dir,{recursive:true,force:true})
    throw error
  }
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  if(process.argv.length!==3||process.argv[2]==='--help'){
    console.log('node scripts/pair.mjs local-pairs.json\nSee docs/pairs.md for the private, read-only comparison setup.')
  }else{
    const rows=JSON.parse(await readFile(process.argv[2],'utf8'))
    console.log('Local comparisons installed:',await installPairs(rows))
  }
}
