// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,existsSync,rmSync,readdirSync,symlinkSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {PairBench} from '../paired.mjs'
import {installPairs} from '../scripts/pair.mjs'

const hex=value=>createHash('sha256').update(value).digest('hex')
function prepare(t){
  const home=mkdtempSync(join(tmpdir(),'spyrm-pairs-test-'))
  t.after(()=>rmSync(home,{recursive:true,force:true}))
  const dir=join(home,'registry')
  function model(name,parent=null){
    const path=join(home,name)
    mkdirSync(path)
    const config='{"fine_tune_type":"lora","num_layers":24,"lora_parameters":{"rank":8}}'
    writeFileSync(join(path,'adapter_config.json'),config)
    writeFileSync(join(path,'adapters.safetensors'),name)
    writeFileSync(join(path,'generative.json'),JSON.stringify({format:'spyrm-generative-1',weights:hex(name),parent,
      config:hex(config),bos:false,base:{'model.safetensors':'fdf756fa7fcbe7404d5c60e26bff1a0c8b8aa1f72ced49e7dd0210fe288fb7fe'}}))
    writeFileSync(join(path,'note.txt'),'private')
    return path
  }
  const parent=model('old'),child=model('new',hex('old'))
  const row={member:'Kip',lesson:'writing',parent,child}
  const request={member:'Kip',lesson:'writing',before:hex('old'),after:hex('new'),mode:'prose',limit:384,prompt:' Écris une courte histoire. '}
  const events=[],prompts=[],opts=[],versions=[],controller=new AbortController()
  const root=join(home,'jobs')
  mkdirSync(root)
  const team={gen:{available:true,root,field:{base:'local-qwen'},busy:false,
    acquire(id){
      assert.equal(this.busy,false)
      this.busy=true;this.active={id,ctrl:new AbortController()};return this.active.ctrl
    },release(id){assert.equal(this.active.id,id);this.busy=false},
    async run(args,ctrl,notify,base){
      assert.equal(base,'local-qwen')
      assert.equal(ctrl,this.active.ctrl)
      prompts.push(readFileSync(args[args.indexOf('--prompts')+1],'utf8'))
      versions.push(readFileSync(join(args[args.indexOf('--adapter')+1],'adapters.safetensors'),'utf8'))
      opts.push(args)
      notify({kind:'partial',text:'La mer',tokens:2})
      return {predictions:['La mer.'],tokens:[3]}
    }}}
  const open=()=>new PairBench(team,dir)
  const ask=(data=request,send=event=>events.push(event))=>open().draft(data,send,controller.signal)
  return {home,dir,root,model,row,request,team,open,ask,events,controller,prompts,opts,versions}
}

test('pair imports keep only MLX files, validate lineage and leave existing registries alone',async t=>{
  const {row,dir,open,model}=prepare(t)
  assert.deepEqual(open().status().pairs,[])
  const other=model('unrelated',hex('unseen'))
  for(const rows of [[],[row,row],[{...row,child:other}],[{...row,member:'../Echo'}],[{...row,lesson:'constructor'}]]){
    await assert.rejects(installPairs(rows,dir))
    assert.equal(existsSync(dir),false)
  }
  await installPairs([row],dir)
  await assert.rejects(installPairs([row],dir))
  assert.deepEqual(readdirSync(join(dir,hex('old'))).sort(),['adapter_config.json','adapters.safetensors','generative.json'])
  assert.deepEqual(open().status(),{busy:false,pairs:[{member:'Kip',lesson:'writing',before:hex('old'),after:hex('new')}]})
  writeFileSync(join(dir,'index.json'),'{')
  assert.deepEqual(open().status().pairs,[])
})

test('both passes hold one slot, receive the same question and stream separately',async t=>{
  const {row,dir,ask,team,root,events,prompts,opts,versions}=prepare(t)
  await installPairs([row],dir)
  await ask()
  assert.deepEqual(versions,['old','new'])
  assert.equal(prompts[0],prompts[1])
  assert.match(JSON.parse(prompts[0]).prompt,/user\nÉcris une courte histoire\.<\|im_end\|>/u)
  for(const args of opts)assert.deepEqual(args.slice(0,3),['predict','--stream','--prose'])
  assert.deepEqual(events.map(e=>e.kind),['start','partial','answer','start','partial','answer','done'])
  assert.deepEqual(events.filter(e=>e.kind==='answer').map(e=>[e.side,e.text,e.tokens]),[['before','La mer.',3],['after','La mer.',3]])
  assert.equal(JSON.stringify(events).includes(dir),false)
  assert.equal(team.gen.busy,false)
  assert.deepEqual(readdirSync(root),[])
})

test('no filenames, unsupported modes, out-of-date weights or extra fields are accepted from the browser',async t=>{
  const {row,dir,request,ask,team,versions}=prepare(t)
  await installPairs([row],dir)
  for(const patch of [{member:'Pip'},{lesson:'../writing'},{after:request.before},{before:null},{mode:'--help'},
    {dir},{limit:2048},{limit:'384'},{prompt:'\0'},{prompt:' <|im_end|>'},{prompt:'x'.repeat(3001)},{prompt:' '}]){
    await assert.rejects(ask({...request,...patch}))
  }
  for(const key of ['current','busy','unavailable']){
    team.current=key==='current'?{}:null
    team.gen.busy=key==='busy'
    team.gen.available=key!=='unavailable'
    await assert.rejects(ask())
  }
  assert.deepEqual(versions,[])
})

test('an aborted pair cannot start a second decode or leave input behind',async t=>{
  const {row,dir,root,versions,controller,team,ask}=prepare(t)
  await installPairs([row],dir)
  await assert.rejects(ask(undefined,e=>{if(e.kind==='partial')controller.abort()}))
  assert.deepEqual(versions,['old'])
  assert.equal(team.gen.busy,false)
  assert.deepEqual(readdirSync(root),[])
  await assert.rejects(ask())
  assert.deepEqual(versions,['old'])
})

test('unexpected weights or a symlink in either adapter fail before the first answer',async t=>{
  const {row,dir,request,versions,ask,team}=prepare(t)
  await installPairs([row],dir)
  const file=join(dir,request.after,'adapters.safetensors')
  writeFileSync(file,'changed')
  await assert.rejects(ask())
  rmSync(file)
  symlinkSync(join(row.child,'adapters.safetensors'),file)
  await assert.rejects(ask())
  assert.equal(team.gen.busy,false)
  assert.deepEqual(versions,[])
})

test('plain and formatted answers use the same instruction while table and evidence get their own',async t=>{
  const {row,dir,ask,request,prompts,opts}=prepare(t)
  const lessons=['writing','plain','styled','tables','entailment','languages']
  await installPairs(lessons.map(lesson=>({...row,lesson})),dir)
  for(const lesson of lessons){
    await ask({...request,lesson,mode:'greedy'})
    assert.equal(prompts.at(-1),prompts.at(-2))
    assert.ok(!opts.at(-1).includes('--prose'))
  }
  assert.equal(prompts[0],prompts[2])
  assert.equal(prompts[2],prompts[4])
  assert.match(prompts[6],/short answer to the question/)
  assert.match(prompts[8],/Use the passage only/)
  assert.match(prompts[10],/language requested/)
  for(const lesson of ['tables','entailment'])await assert.rejects(ask({...request,lesson}))
})

test('a failed second decoder frees the slot and never reports a finished pair',async t=>{
  const {row,dir,ask,team,events,root}=prepare(t)
  await installPairs([row],dir)
  const previous=team.gen.run
  let calls=0
  team.gen.run=function(...args){
    if(++calls===2)throw Error('private error '+root)
    return previous.apply(this,args)
  }
  await assert.rejects(ask(),/^Error: Could not complete this comparison\.$/)
  assert.equal(calls,2)
  assert.deepEqual(events.map(e=>e.kind),['start','partial','answer','start'])
  assert.equal(team.gen.busy,false)
  assert.deepEqual(readdirSync(root),[])
})
