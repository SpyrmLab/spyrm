// SPDX-License-Identifier: MIT
// One private service per local workspace. Assumes a trusted directory,
// a local filesystem with atomic rename and one shared PID namespace.
import {randomUUID} from 'node:crypto'
import {lstatSync,mkdirSync,readdirSync,renameSync,rmdirSync,unlinkSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'

const busy='This workspace is already in use. Open the running lab or set SPYRM_HOME to a different directory.'
const unknown='Cannot verify the workspace lock. Check .studio-lock and confirm the previous lab has stopped.'

function release(dir,name){
  // Two restarts might see the same dead PID. Neither may delete the
  // other's marker or recursively remove an active lock directory.
  try{unlinkSync(join(dir,name))}
  catch(error){if(error.code==='ENOENT')return;throw error}
  try{rmdirSync(dir)}
  catch(error){if(!['ENOENT','ENOTEMPTY','EEXIST'].includes(error.code))throw error}
}

function recover(lock){
  try{
    if(!lstatSync(lock).isDirectory())throw Error(unknown)
    const entries=readdirSync(lock)
    if(!entries.length)return
    const owner=entries[0]
    const match=/^([1-9]\d{0,9})-([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/.exec(owner)
    if(entries.length!==1||!match||!lstatSync(join(lock,owner)).isFile())throw Error(unknown)
    try{process.kill(Number(match[1]),0)}
    catch(error){
      if(error.code!=='ESRCH')throw Error(unknown)
      release(lock,owner)
      return
    }
    throw Error(busy)
  }catch(error){
    if(error.code!=='ENOENT')throw error
  }
}

export function lockWorkspace(home){
  const dir=resolve(home),lock=join(dir,'.studio-lock')
  const name=process.pid+'-'+randomUUID(),pending=join(dir,'.starting-'+name)
  mkdirSync(dir,{recursive:true,mode:0o700})
  mkdirSync(pending,{mode:0o700})
  try{
    writeFileSync(join(pending,name),'',{mode:0o600,flag:'wx'})
    // Atomically publish a nonempty directory. An existing nonempty
    // directory cannot be replaced, even if two services start together.
    for(let attempt=0;attempt<5;attempt++){
      try{
        renameSync(pending,lock)
        return ()=>release(lock,name)
      }catch(error){
        if(!['ENOTEMPTY','EEXIST','ENOTDIR','EPERM'].includes(error.code))throw error
        recover(lock)
      }
    }
    throw Error(busy)
  }catch(error){
    release(pending,name)
    throw error
  }
}
