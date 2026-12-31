// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,symlinkSync,writeFileSync} from 'node:fs'
import {lockWorkspace} from '../workspace.mjs'
import {randomUUID} from 'node:crypto'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

function setup(t){
  const root=mkdtempSync(join(tmpdir(),'spyrm-start-')),active=new Set()
  const dir=join(root,'private')
  t.after(async()=>{
    await Promise.all([...active].map(async p=>{
      const stopped=once(p,'close')
      p.kill('SIGKILL')
      await stopped
    }))
    rmSync(root,{recursive:true,force:true})
  })
  async function launch(home=dir,port=0){
    const child=spawn(process.execPath,['server.mjs'],{
      cwd:join(import.meta.dirname,'..'),stdio:['ignore','pipe','pipe'],
      env:{...process.env,SPYRM_HOME:home,PORT:String(port),SPYRM_MANAGED:'0',SPYRM_AUTONOMY:'0',
        SPYRM_DISCOVERY:'',SPYRM_DISCOVERY_SOCKET:'',SPYRM_BASE:'',SPYRM_TEACHER:'',
        SPYRM_WORLD_BASE:join(root,'empty'),SPYRM_PAIRS:join(root,'absent')}
    })
    active.add(child)
    let err='',stdout=''
    child.stderr.on('data',part=>err+=part)
    const closed=once(child,'close').then(([code,signal])=>{
      active.delete(child)
      return {code,signal,err}
    })
    const ready=new Promise(resolve=>child.stdout.on('data',part=>{
      stdout+=part
      const match=/Spyrm\s+http:\/\/127\.0\.0\.1:(\d+)\n/.exec(stdout)
      if(match)resolve({port:+match[1],stop:signal=>{child.kill(signal);return closed}})
    }))
    return Promise.race([ready,closed])
  }
  return {dir,launch}
}

// This file belongs to an in-progress draft. Crash recovery would
// remove it if a second process reached Generation's constructor.
function draft(dir){
  const folder=join(dir,'generations','draft-'+randomUUID())
  mkdirSync(folder,{recursive:true})
  const file=join(folder,'input')
  writeFileSync(file,'draft still in use')
  return file
}
function listen(t,app){
  if(!app.port&&/listen (?:EACCES|EPERM)/.test(app.err)){
    t.skip('No access to loopback')
    return false
  }
  assert.ok(app.port,app.err)
  return true
}

test('a busy port cannot start recovery or seed an unrelated workspace',{timeout:20000},async t=>{
  const {dir,launch}=setup(t),first=await launch()
  if(!listen(t,first))return
  const other=dir+'-other',file=draft(other)
  const duplicate=await launch(other,first.port)
  assert.match(duplicate.err,/EADDRINUSE|already in use/)
  assert.equal(existsSync(file),true)
  assert.equal(existsSync(join(other,'runs')),false)
})

test('a second port cannot recover active drafts and regular exit releases the workspace',{timeout:20000},async t=>{
  const {dir,launch}=setup(t),first=await launch()
  if(!listen(t,first))return
  const file=draft(dir)
  const duplicate=await launch()
  assert.equal(duplicate.code,1)
  assert.match(duplicate.err,/workspace is already in use/i)
  assert.equal(readFileSync(file,'utf8'),'draft still in use')
  assert.equal((await fetch('http://127.0.0.1:'+first.port+'/api/state')).status,200)
  assert.equal((await first.stop('SIGTERM')).code,0)
  assert(!existsSync(join(dir,'.studio-lock')))
  const next=await launch()
  assert.ok(next.port,next.err)
  assert.equal(existsSync(file),false)
})

test('after a hard stop, exactly one concurrent restart can recover the workspace',{timeout:20000},async t=>{
  const {dir,launch}=setup(t),first=await launch()
  if(!listen(t,first))return
  const file=draft(dir)
  await first.stop('SIGKILL')
  const starts=await Promise.all([launch(),launch(),launch()])
  assert.equal(starts.filter(s=>s.port).length,1)
  assert.equal(starts.filter(s=>s.code===1&&/workspace is already in use/i.test(s.err)).length,2)
  assert.equal(existsSync(file),false)
})

test('an unrecognized lock is preserved for the owner',{timeout:20000},async t=>{
  const {dir,launch}=setup(t)
  const file=draft(dir),hold=join(dir,'.studio-lock')
  mkdirSync(hold)
  writeFileSync(join(hold,'operator'),'hold')
  const result=await launch()
  if(!result.port&&/listen (?:EACCES|EPERM)/.test(result.err))return t.skip('No access to loopback')
  assert.equal(result.code,1)
  assert.match(result.err,/workspace lock/i)
  assert.equal(readFileSync(join(hold,'operator'),'utf8'),'hold')
  assert.equal(existsSync(file),true)
})

test('alias directories share a lock and late cleanup cannot remove a new lease',t=>{
  const {dir}=setup(t)
  const first=lockWorkspace(dir)
  const link=dir+'-link'
  symlinkSync(dir,link,process.platform==='win32'?'junction':'dir')
  assert.throws(()=>lockWorkspace(link),/already in use/)
  first()
  const second=lockWorkspace(link)
  first()
  assert.throws(()=>lockWorkspace(dir),/already in use/)
  second()
  assert(!existsSync(join(dir,'.studio-lock')))
})

test('a lock pointing outside the workspace is never followed',t=>{
  const {dir}=setup(t)
  mkdirSync(dir)
  const outside=dir+'-outside'
  mkdirSync(outside)
  const file=join(outside,'2000000000-'+randomUUID())
  writeFileSync(file,'protected')
  symlinkSync(outside,join(dir,'.studio-lock'),process.platform==='win32'?'junction':'dir')
  assert.throws(()=>lockWorkspace(dir))
  assert.equal(readFileSync(file,'utf8'),'protected')
})
