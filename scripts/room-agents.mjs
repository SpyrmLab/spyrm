// SPDX-License-Identifier: MIT
// Reuse the private Studio's model selection and generation path. Copy only
// six reviewed checkpoints to a new scratch lab. Never start the owner lab.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createReadStream,existsSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {dirname,join,relative,sep} from 'node:path'
import {loadField} from '../field-training.mjs'
import {Generation} from '../generative.mjs'
import {candidateFor} from '../member-training.mjs'
import {Composer} from '../compose.mjs'
import {agents,languages} from '../public/reader-data.mjs'

const [home,out,flag]=process.argv.slice(2)
assert(home&&out&&(!flag||flag==='--plan'),'Use an idle lab home or private snapshot and a new private JSON path.')
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
const read=src=>{
  assert(lstatSync(src).isFile())
  return readFileSync(src)
}
const outside=relative(realpathSync(home),realpathSync(dirname(out)))
assert(outside==='..'||outside.startsWith('..'+sep),'Keep the recording outside the data directory.')
const root=join(home,'generations')
assert(lstatSync(root).isDirectory())
const before=read(join(root,'team.json')),state=JSON.parse(before)
assert(!state.actor&&Number.isInteger(state.cycle)&&Array.isArray(state.history))
const field=loadField()
assert(field,'Set up field lessons first.')
const cards=read(new URL('./reader_cards.json',import.meta.url)),deck=JSON.parse(cards)
const questions=digest(cards)
assert.equal(questions,'d2d36820e54dd52890ad7b07095fd8815d46e6946e5783d95c4613659600dc03')
const prompts=agents.flatMap(member=>languages.map(lang=>{
  const task=deck[member].task
  assert(field.pack.lessons[task])
  return {member,lang,task,prompt:deck[member][lang]}
}))
const base=createHash('sha256')
for await(const bytes of createReadStream(join(field.base,'model.safetensors')))base.update(bytes)
const weights=base.digest('hex')
assert.equal(weights,'fdf756fa7fcbe7404d5c60e26bff1a0c8b8aa1f72ced49e7dd0210fe288fb7fe')
const code=createHash('sha256')
for(const src of ['./room-agents.mjs','./generate.py','../compose.mjs','../generative.mjs','../member-training.mjs',
                    '../engine/output-language.mjs','../engine/field-lessons.mjs'])code.update(read(new URL(src,import.meta.url)))
const runner=code.digest('hex')
const dir=mkdtempSync(join(dirname(out),'spyrm-class-'))
const ctrl=new AbortController(),stop=()=>ctrl.abort()
process.once('SIGINT',stop)
process.once('SIGTERM',stop)
try{
  const models=agents.map(name=>{
    const winner=state.champions[name]
    const id=winner||state.history.find(h=>h.track==='member'&&h.task===name)?.id
    assert.match(id,/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
    const folder=join(root,id),dest=join(dir,'generations',id)
    assert(lstatSync(folder).isDirectory()&&lstatSync(join(folder,'adapter')).isDirectory())
    mkdirSync(join(dest,'adapter'),{recursive:true,mode:0o700})
    for(const f of ['status.json','adapter/generative.json','adapter/adapter_config.json','adapter/adapters.safetensors'])
      writeFileSync(join(dest,f),read(join(folder,f)),{flag:'wx',mode:0o600})
    const task=JSON.parse(read(join(dest,'status.json')))
    const meta=JSON.parse(read(join(dest,'adapter/generative.json')))
    assert(task.id===id&&task.status==='ready'&&task.auto.task===name&&task.auto.owner==='team-v1'&&task.auto.track==='member')
    assert(Number.isSafeInteger(task.auto.cycle)&&task.auto.cycle>0&&task.auto.cycle<=state.cycle)
    assert(meta.format==='spyrm-generative-1'&&meta.base['model.safetensors']===weights)
    assert.equal(meta.weights,digest(read(join(dest,'adapter/adapters.safetensors'))))
    assert.equal(meta.config,digest(read(join(dest,'adapter/adapter_config.json'))))
    return {name,cycle:task.auto.cycle,selected:!!winner,weights:meta.weights,config:meta.config}
  })
  assert(before.equals(read(join(root,'team.json'))),'Lab changed during snapshot.')
  const gen=new Generation({dir},{field})
  const team={gen,state},studio=new Composer(team)
  for(const a of models){
    const run=candidateFor(team,a.name)
    assert(run&&run.auto.cycle===a.cycle&&run.seen?.length)
    for(const p of prompts)assert(gen.fresh(run.id,p.prompt),'Training overlap in the private snapshot.')
  }
  const meta={model:'Qwen2.5-0.5B-Instruct',limit:256,outputLanguage:'auto',weights,questions,runner,models}
  const result=existsSync(out)?JSON.parse(read(out)):{...meta,rows:[]}
  assert.deepEqual(result,{...meta,rows:result.rows})
  assert(Array.isArray(result.rows)&&result.rows.length<=prompts.length)
  for(const [i,r] of result.rows.entries())
    assert(r.lang===prompts[i].lang&&r.member===prompts[i].member&&digest(r.text)===r.hash)
  console.log('Verified 6 checkpoints,',result.rows.length,'of',prompts.length,'complete.')
  if(flag!=='--plan'){
    for(const {member,lang,task,prompt} of prompts.slice(result.rows.length)){
      ctrl.signal.throwIfAborted()
      const mode='agent:'+member
      let done
      await studio.draft({task,prompt,mode,limit:meta.limit,repair:false,outputLanguage:meta.outputLanguage},
        event=>{if(event.kind==='done')done=event},ctrl.signal)
      assert(done?.mode===mode&&done.cycle===models.find(m=>m.name===member).cycle&&done.task===task&&!done.edit&&!done.first.trimmed)
      const {text,tokens,clipped}=done.first
      assert(text.trim()&&text.length<=8192&&Number.isInteger(tokens)&&tokens>0&&tokens<=meta.limit)
      result.rows.push({member,lang,text,tokens,clipped,hash:digest(text)})
      const partial=join(dir,'response.json')
      writeFileSync(partial,JSON.stringify(result)+'\n',{flag:'wx',mode:0o600})
      renameSync(partial,out)
      console.log(member,lang,tokens,clipped?'at limit':'done')
    }
  }
}finally{
  process.off('SIGINT',stop)
  process.off('SIGTERM',stop)
  rmSync(dir,{recursive:true,force:true})
}
