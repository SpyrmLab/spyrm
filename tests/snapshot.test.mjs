// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,linkSync,mkdirSync,mkdtempSync,readFileSync,rmSync,statSync,symlinkSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {Lab} from '../lab.mjs'
import {lockWorkspace} from '../workspace.mjs'
import {snapshot} from '../scripts/snapshot.mjs'
import {verify} from '../scripts/verify.mjs'

function setup(t){
  const root=mkdtempSync(join(tmpdir(),'spyrm-copy-')),home=join(root,'work'),store=join(root,'saved'),out=join(root,'restored')
  const lab=new Lab(home,false)
  t.after(async()=>{
    if(lab.busy)lab.stop(lab.busy.id)
    await lab.finished
    rmSync(root,{recursive:true,force:true})
  })
  const call=(...args)=>snapshot(args,home)
  return {lab,root,home,store,out,call}
}

test('a new private copy replays a trained classifier and preserves binary weights, empty folders and history',async t=>{
  const {lab,home,store,out,call}=setup(t)
  const {id}=lab.start({dataset:'tools',mode:'Mixed',epochs:2,seed:42})
  await lab.finished
  const before=verify(id,home)
  const bin=Buffer.alloc(650073,131)
  const group=join(home,'generations')
  mkdirSync(group)
  writeFileSync(join(group,'team.json'),'{"enabled":false}')
  writeFileSync(join(group,'weights.safetensors'),bin)
  const first=call('save',store)
  assert.equal(first.files,4)
  assert.ok(first.bytes>=bin.length)
  assert.match(first.sha256,/^[a-f0-9]{64}$/)
  assert.deepEqual(call('verify',store),first)
  assert.deepEqual(call('restore',store,out),first)
  assert.deepEqual(verify(id,out),before)
  assert.deepEqual(readFileSync(join(out,'generations','weights.safetensors')),bin)
  assert.equal(readFileSync(join(out,'generations','team.json'),'utf8'),'{"enabled":false}')
  assert.ok(statSync(join(out,'examples')).isDirectory())
  for(const path of [out,store,join(store,'manifest.json'),join(out,id,'0.json')])
    assert.equal(statSync(path).mode&0o077,0)
  for(const path of [home,out,join(store,'workspace')])assert.ok(!existsSync(join(path,'.studio-lock')))
  assert.throws(()=>call('save',store))
  assert.throws(()=>call('restore',store,out))
  assert.deepEqual(verify(id,out),before)
})

test('an active lab, a nested destination or an unfinished draft cannot be archived',t=>{
  const {call,home,store}=setup(t)
  const unlock=lockWorkspace(home)
  try{assert.throws(()=>call('save',store),/already in use/)}finally{unlock()}
  assert.throws(()=>call('save',join(home,'examples','foo')))
  assert.ok(!existsSync(join(home,'examples','foo')))
  mkdirSync(join(home,'generations','draft-123'),{recursive:true})
  writeFileSync(join(home,'generations','draft-123','input.gbnf'),'private prompt')
  assert.throws(()=>call('save',store))
  assert.ok(!existsSync(store))
  assert.ok(!existsSync(join(home,'.studio-lock')))
})

for(const how of ['truncated','missing','additional','changed index','moved file','directory link','hard link']){
  test('restore refuses '+how+' before creating its destination',t=>{
    const {call,home,store,out}=setup(t)
    writeFileSync(join(home,'agents.json'),'{"phase":"paused"}')
    call('save',store)
    const tree=join(store,'workspace'),file=join(tree,'agents.json')
    const manifest=join(store,'manifest.json')
    if(how==='truncated')writeFileSync(file,'{}')
    if(how==='missing')rmSync(file)
    if(how==='additional')writeFileSync(join(tree,'examples','extra.json'),'{}')
    if(how==='changed index')writeFileSync(manifest,'{"paths":["../elsewhere"]}')
    if(how==='moved file'){
      rmSync(file)
      symlinkSync(join(home,'agents.json'),file)
    }
    if(how==='directory link'){
      rmSync(join(tree,'examples'),{recursive:true})
      symlinkSync(join(home,'examples'),join(tree,'examples'),'dir')
    }
    if(how==='hard link')linkSync(file,join(home,'agents-copy.json'))
    assert.throws(()=>call('verify',store))
    assert.throws(()=>call('restore',store,out))
    assert.ok(!existsSync(out))
    assert.equal(readFileSync(join(home,'agents.json'),'utf8'),'{"phase":"paused"}')
  })
}

test('the CLI stays offline and prints only counts and an archive digest',t=>{
  const {home,store,out}=setup(t)
  writeFileSync(join(home,'agents.json'),'{"note":"do-not-print-this"}')
  const invoke=(...args)=>spawnSync(process.execPath,['scripts/snapshot.mjs',...args],{encoding:'utf8',
    env:{...process.env,SPYRM_HOME:home}})
  const saved=invoke('save',store)
  assert.equal(saved.status,0,saved.stderr)
  assert.deepEqual(Object.keys(JSON.parse(saved.stdout)).sort(),['bytes','files','sha256'])
  assert.equal(invoke('verify',store).stdout,saved.stdout)
  assert.equal(invoke('restore',store,out).stdout,saved.stdout)
  const bad=invoke('restore',store,home)
  assert.notEqual(bad.status,0)
  assert.ok(![saved.stdout,bad.stderr].some(s=>s.includes(home)||s.includes('do-not-print-this')))
})

test('a private home cannot receive a nested restore and an unrelated directory cannot be saved',t=>{
  const {call,root,home,store}=setup(t)
  call('save',store)
  const nested=join(home,'generations')
  assert.throws(()=>call('restore',store,nested))
  assert.equal(existsSync(nested),false)
  const unrelated=join(root,'unrelated')
  mkdirSync(unrelated)
  assert.throws(()=>snapshot(['save',join(root,'bad')],unrelated))
  assert.ok(!existsSync(join(root,'bad')))
})

test('a symlink to the input cannot hide a nested destination and an invalid source is left alone',t=>{
  const {call,home,root,store}=setup(t)
  const alias=join(root,'alias')
  symlinkSync(home,alias,'dir')
  assert.throws(()=>call('save',join(alias,'archive')))
  assert.ok(!existsSync(join(home,'archive')))
  writeFileSync(join(home,'agents.json'),'{}')
  symlinkSync(join(home,'agents.json'),join(home,'examples','link.json'))
  assert.throws(()=>call('save',store))
  assert.equal(existsSync(store),false)
})
