// SPDX-License-Identifier: MIT
// Offline only. Copy a trusted lab to a fresh private directory, never into
// an existing lab. The manifest is compared as bytes, not used as paths.
import {createHash} from 'node:crypto'
import {chmodSync,closeSync,constants,copyFileSync,existsSync,lstatSync,mkdirSync,openSync,readdirSync,readFileSync,readSync,
  realpathSync,rmdirSync,unlinkSync,writeFileSync} from 'node:fs'
import {basename,dirname,join,resolve,sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import {lockWorkspace} from '../workspace.mjs'

const project=resolve(import.meta.dirname,'..')
const {version}=JSON.parse(readFileSync(join(project,'package.json')))
const usage='Usage: node scripts/snapshot.mjs save FOLDER | verify FOLDER | restore FOLDER NEW_HOME'
class Invalid extends Error{}
function check(ok,message='This copy is incomplete, changed or from a different release. Check the original and use the matching Spyrm version.'){
  if(!ok)throw new Invalid(message)
}
const inside=(path,dir)=>path===dir||path.startsWith(dir+sep)
const regular=stat=>stat.isFile()&&stat.nlink===1

function directory(path){
  check(lstatSync(path).isDirectory())
  return realpathSync(path)
}
function fresh(path,source){
  const parent=realpathSync(dirname(resolve(path)))
  const dest=join(parent,basename(resolve(path)))
  check(!inside(dest,source)&&(!inside(dest,project)||inside(dest,join(project,'runtime'))),
    'Choose a new private directory outside the input, under runtime or outside the source checkout.')
  for(let p=parent;;p=dirname(p)){
    check(!existsSync(join(p,'.studio-lock'))&&!(existsSync(join(p,'examples'))&&existsSync(join(p,'runs'))),
      'Keep the new directory separate from existing workspaces.')
    if(p===dirname(p))break
  }
  // No recursive creation. A preexisting folder, file or symlink must fail.
  mkdirSync(dest,{mode:0o700})
  return dest
}
function digest(file,buffer){
  const hash=createHash('sha256')
  const fd=openSync(file,constants.O_RDONLY|constants.O_NOFOLLOW)
  try{
    let n
    while((n=readSync(fd,buffer,0,buffer.length,null))>0)hash.update(buffer.subarray(0,n))
    return hash.digest('hex')
  }finally{closeSync(fd)}
}
function inventory(home,owned=false){
  const entries=[],buffer=Buffer.allocUnsafe(256*1024)
  const unsafe='Unexpected file or unfinished operation. Inspect the stopped workspace before copying.'
  function scan(folder,relative,depth){
    check(depth<=8,unsafe)
    for(const name of readdirSync(folder).sort()){
      const file=join(folder,name),stat=lstatSync(file)
      if(owned&&!relative&&name==='.studio-lock')continue
      if(name==='.DS_Store'&&regular(stat))continue
      check(/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name)&&!name.startsWith('draft-'),unsafe)
      const path=relative?relative+'/'+name:name
      if(stat.isDirectory()){
        entries.push({path})
        scan(file,path,depth+1)
      }else{
        check(regular(stat)&&/\.(?:json|safetensors|zip)$/.test(name),unsafe)
        entries.push({path,bytes:stat.size,sha256:digest(file,buffer)})
      }
    }
  }
  scan(home,'',0)
  for(const folder of ['runs','examples'])check(entries.some(e=>e.path===folder&&!e.sha256),unsafe)
  return entries
}
const encode=entries=>Buffer.from(JSON.stringify({format:'spyrm-workspace/1',version,entries})+'\n')
function copyVerified(input,output,entries){
  for(const item of entries){
    const to=join(output,item.path)
    if(!item.sha256){mkdirSync(to,{mode:0o700});continue}
    copyFileSync(join(input,item.path),to,constants.COPYFILE_EXCL)
    chmodSync(to,0o600)
  }
  const expected=encode(entries)
  check(expected.equals(encode(inventory(output,true))))
}
function describe(entries){
  return {files:entries.filter(e=>e.sha256).length,bytes:entries.reduce((n,e)=>n+(e.bytes||0),0),
    sha256:createHash('sha256').update(encode(entries)).digest('hex')}
}
export function snapshot(args,home=process.env.SPYRM_HOME||join(project,'.spyrm')){
  const [action,path,target]=args
  check(['save','verify','restore'].includes(action)&&path&&args.length===(action==='restore'?3:2)&&
    !args.slice(1).some(p=>!p||p.startsWith('-')),usage)
  if(action==='save'){
    const source=directory(home)
    for(const name of ['runs','examples'])directory(join(source,name))
    const unlock=lockWorkspace(source)
    try{
      const entries=inventory(source,true)
      const archive=fresh(path,source),to=join(archive,'workspace')
      mkdirSync(to,{mode:0o700})
      copyVerified(source,to,entries)
      check(encode(entries).equals(encode(inventory(source,true))))
      writeFileSync(join(archive,'manifest.json'),encode(entries),{flag:'wx',mode:0o600,flush:true})
      return describe(entries)
    }finally{unlock()}
  }
  const archive=directory(path),file=join(archive,'manifest.json')
  const source=directory(join(archive,'workspace')),entries=inventory(source)
  const actual=encode(entries),stat=lstatSync(file)
  check(regular(stat)&&stat.size===actual.length&&readFileSync(file).equals(actual))
  if(action==='restore'){
    const out=fresh(target,archive),lock=join(out,'.studio-lock'),marker=join(lock,'incomplete')
    // A failed copy must remain unstartable until manually inspected.
    mkdirSync(lock,{mode:0o700})
    writeFileSync(marker,'',{flag:'wx',mode:0o600})
    copyVerified(source,out,entries)
    unlinkSync(marker)
    rmdirSync(lock)
  }
  return describe(entries)
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  try{console.log(JSON.stringify(snapshot(process.argv.slice(2))))}
  catch(error){
    const busy=error.message?.startsWith('This workspace is already in use.')
    console.error(error instanceof Invalid||busy?error.message:
      'Snapshot failed. Check the private paths, workspace lock, free space, permissions and destination. Use a new folder.')
    process.exitCode=1
  }
}
