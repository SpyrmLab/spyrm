// SPDX-License-Identifier: MIT
// Exercise the job lifecycle with an injected runner. No MLX installation required.
import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {createLab} from '../server.mjs'
import {randomUUID} from 'node:crypto'
import {mkdtempSync,rmSync,writeFileSync,readFileSync,readdirSync,mkdirSync,symlinkSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {GenerativeTeam} from '../auto-generation.mjs'
import {Generation,checkExamples} from '../generative.mjs'

function workspace(t){
  const dir=mkdtempSync(join(tmpdir(),'spyrm-generation-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  return {dir,talking:false}
}
const rows=Array.from({length:10},(_,i)=>({prompt:'Private '+i,completion:' Reply '+i}))
const data={train:rows.slice(0,8),validation:rows.slice(8),epochs:3}
const files=['adapters.safetensors','adapter_config.json','generative.json']
const read=path=>JSON.parse(readFileSync(path))
const option=(args,key)=>args[args.indexOf(key)+1]
function adapter(args){
  const dir=option(args,'--out')
  mkdirSync(join(dir,'state'),{recursive:true})
  for(const file of [...files,'state/optimizer.safetensors','notes.txt'])writeFileSync(join(dir,file),file)
  return {epoch:2,loss:.5,validationLoss:.75,baseLoss:2,steps:6,parameters:9,seconds:1}
}

test('generative input rejects duplicate prompts, malformed pairs and out-of-range limits',()=>{
  checkExamples(data)
  for(const invalid of [
    {train:data.train.slice(1)},{validation:rows.slice(-1)},{epochs:1.5},{epochs:0},{epochs:9},
    ...[null,{prompt:'hello'},{...rows[8],extra:1},{...rows[8],completion:'  '},
      {...rows[8],prompt:'z'.repeat(4097)},{...rows[8],prompt:'  ＰＲＩＶＡＴＥ   1 '}]
      .map(pair=>({validation:[pair,rows[9]]}))
  ])assert.throws(()=>checkExamples({...data,...invalid}))
})

test('generation locks the lab, saves progress, selects the best epoch and clears private rows',async t=>{
  const lab=workspace(t)
  const wait=Promise.withResolvers()
  const gen=new Generation(lab,{available:true,run:async(args,ctrl,progress)=>{
    assert.equal(args[0],'train')
    assert.equal(option(args,'--select'),'best')
    assert.deepEqual(readFileSync(option(args,'--train'),'utf8').trim().split('\n').map(s=>JSON.parse(s)),data.train)
    progress({epoch:1,bestEpoch:1,loss:1,validationLoss:1.5})
    await wait.promise
    return adapter(args)
  }})
  assert.throws(()=>new Generation(lab,{available:false}).start(data),/MLX/)
  for(const lock of ['talking','busy','verifying']){
    lab[lock]=true
    assert.throws(()=>gen.start(data),/busy/)
    lab[lock]=false
  }
  const {id}=gen.start(data),dir=join(gen.root,id)
  assert.equal(lab.talking,true)
  assert.throws(()=>gen.start(data),/busy/)
  assert.equal(gen.status().runs[0].epoch,1)
  assert.equal(read(join(dir,'status.json')).validationLoss,1.5)
  await assert.rejects(gen.export(id),/finished/)
  wait.resolve()
  await gen.finished
  assert.equal(lab.talking,false)
  assert.equal(gen.busy,false)
  const run=gen.runs[0]
  assert.equal(run.status,'ready')
  assert.equal(run.epoch,3)
  assert.equal(run.bestEpoch,2)
  assert.equal(run.validationLoss,.75)
  assert.deepEqual(readdirSync(dir).sort(),['adapter','status.json'])
  assert.doesNotMatch(JSON.stringify(gen.status()),/Private|Reply/)
  const reopened=new Generation(lab,{available:true,run:async args=>{
    assert.equal(args[0],'predict')
    assert.equal(option(args,'--max-tokens'),'12')
    assert.deepEqual(read(option(args,'--prompts')),{prompt:'Private query'})
    return {predictions:[' Reply']}
  }})
  assert.deepEqual(reopened.runs,[run])
  for(const invalid of [{maxTokens:1025},{maxTokens:0},{prompt:' '},{id:'../run'}])
    await assert.rejects(reopened.predict({id,prompt:'Private query',...invalid}))
  assert.deepEqual(await reopened.predict({id,prompt:'Private query',maxTokens:12}),{text:' Reply'})
  assert.deepEqual(readdirSync(dir).sort(),['adapter','status.json'])
})

test('stop and shutdown discard late results and never expose an aborted checkpoint',async t=>{
  const lab=workspace(t)
  const gen=new Generation(lab,{available:true,run:async(args,ctrl)=>{
    await new Promise(resolve=>ctrl.signal.addEventListener('abort',resolve,{once:true}))
    return adapter(args)
  }})
  for(const shutdown of [false,true]){
    const {id}=gen.start(data)
    assert.throws(()=>gen.stop('unknown'),/matching/)
    if(shutdown)gen.close()
    else gen.stop(id)
    await gen.finished
    assert.equal(gen.runs[0].status,'stopped')
    assert.equal(gen.busy,false)
    assert.deepEqual(readdirSync(join(gen.root,id)).sort(),['adapter','status.json'])
    await assert.rejects(gen.export(id),/finished/)
  }
})

test('restarting after interruption cleans up examples even for unreadable job metadata',t=>{
  const lab=workspace(t)
  const gen=new Generation(lab,{available:true})
  const id=randomUUID()
  for(const [key,raw] of [[id,JSON.stringify({id,status:'training'})],[randomUUID(),'null'],[randomUUID(),'{']]){
    const dir=join(gen.root,key)
    mkdirSync(dir)
    writeFileSync(join(dir,'status.json'),raw)
    for(const name of ['train','validation','prompts'])writeFileSync(join(dir,name+'.jsonl'),'Private')
  }
  const next=new Generation(lab,{available:true})
  assert.deepEqual(next.runs,[{id,status:'stopped'}])
  assert.equal(read(join(gen.root,id,'status.json')).status,'stopped')
  for(const key of readdirSync(gen.root))assert.deepEqual(readdirSync(join(gen.root,key)),['status.json'])
})

test('invalid results, missing adapters and final write failures release the worker',async t=>{
  const lab=workspace(t)
  for(const run of [
    async()=>({epoch:1,loss:NaN,validationLoss:1}),
    async()=>({epoch:1,loss:2,validationLoss:1}),
    async args=>{
      const out=adapter(args)
      mkdirSync(join(option(args,'--out'),'..','status.json.tmp'))
      return out
    }
  ]){
    const gen=new Generation(lab,{available:true,run})
    const {id}=gen.start(data)
    await gen.finished
    assert.equal(gen.runs[0].status,'failed')
    assert.equal(gen.busy,false)
    await assert.rejects(gen.export(id))
    assert.ok(!readdirSync(join(gen.root,id)).some(s=>s.endsWith('.jsonl')))
  }
})

test('export contains only inference files and rejects symlinks and unknown IDs',async t=>{
  const lab=workspace(t)
  const gen=new Generation(lab,{available:true,run:async args=>adapter(args)})
  const {id}=gen.start(data)
  await gen.finished
  const zip=join(lab.dir,'weights.zip')
  writeFileSync(zip,await gen.export(id))
  assert.deepEqual(execFileSync('unzip',['-Z1',zip],{encoding:'utf8'}).trim().split('\n').sort(),[...files].sort())
  await assert.rejects(gen.export('../other'))
  const path=join(gen.root,id,'adapter',files[0])
  rmSync(path)
  symlinkSync('notes.txt',path)
  await assert.rejects(gen.export(id),/Incomplete adapter/)
})

test('a cancelled prediction discards the response and keeps the trained model ready',async t=>{
  const lab=workspace(t)
  const gen=new Generation(lab,{available:true,run:async(args,ctrl)=>{
    if(args[0]==='train')return adapter(args)
    await new Promise(resolve=>ctrl.signal.addEventListener('abort',resolve,{once:true}))
    return {predictions:['late']}
  }})
  const {id}=gen.start(data)
  await gen.finished
  const prediction=gen.predict({id,prompt:'Private query'})
  assert.equal(gen.busy,true)
  gen.stop(id)
  await assert.rejects(prediction,{name:'AbortError'})
  assert.equal(gen.busy,false)
  assert.equal(gen.runs[0].status,'ready')
  assert.deepEqual(readdirSync(join(gen.root,id)).sort(),['adapter','status.json'])
})

test('private generation routes reject cross-origin access and invalid jobs before spawning',async t=>{
  const {dir}=workspace(t)
  const {server}=createLab(dir,false)
  try{
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
  }catch(error){
    if(error.code==='EPERM')return t.skip('Loopback binding is restricted.')
    throw error
  }
  try{
    const url='http://127.0.0.1:'+server.address().port+'/api/generative'
    assert.equal((await fetch(url,{headers:{Origin:'https://unrelated.invalid'}})).status,403)
    for(const action of ['train','predict','stop','auto']){
      const res=await fetch(url+'/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})
      assert.equal(res.status,400)
      assert.ok((await res.json()).error)
    }
    assert.equal((await fetch(url+'/export?id=unknown')).status,400)
    const state=await (await fetch(url)).json()
    assert.equal(state.busy,false)
    assert.deepEqual(state.runs,[])
  }finally{
    const close=once(server,'close')
    server.close()
    server.closeAllConnections()
    await close
  }
})

test('batch evaluation excludes both training splits, withholds answers and compares the base on identical prompts',async t=>{
  const lab=workspace(t),sent=[]
  const gen=new Generation(lab,{available:true,run:async args=>{
    if(args[0]==='train')return adapter(args)
    sent.push(read(option(args,'--prompts')))
    return {predictions:[args.includes('--adapter')?' Answer ':'No']}
  }})
  const {id}=gen.start(data)
  await gen.finished
  assert.equal('seen' in gen.status().runs[0],false)
  const pair={prompt:'Fresh prompt',completion:'Answer'}
  for(const examples of [[],[rows[9]],[{...pair,prompt:' private   0 '}],[pair,pair]])
    await assert.rejects(gen.evaluate({id,examples}))
  const result=await gen.evaluate({id,examples:[pair]})
  assert.equal(result.before.exact,0)
  assert.equal(result.after.exact,1)
  assert.deepEqual(sent,[{prompt:pair.prompt},{prompt:pair.prompt}])
  assert.deepEqual(readdirSync(join(gen.root,id)).sort(),['adapter','status.json'])
  assert.equal(gen.busy,false)
})

test('a rejected enable cannot leave an automatic timer behind',t=>{
  const lab=workspace(t)
  const gen=new Generation(lab,{available:true})
  const auto=new GenerativeTeam(gen,null,{ready:true})
  t.after(()=>auto.close())
  mkdirSync(auto.file+'.tmp')
  assert.throws(()=>auto.control(true))
  assert.equal(auto.state.enabled,false)
  assert.equal(auto.state.phase,'paused')
  assert.ok(!auto.timer)
})

test('manual long prompts are accepted and batch budgets are enforced before inference',async t=>{
  const lab=workspace(t)
  const long='遠'.repeat(4096)
  const gen=new Generation(lab,{available:true,run:async args=>{
    if(args[0]==='train')return adapter(args)
    assert.equal(option(args,'--max-tokens'),'1024')
    assert.equal(read(option(args,'--prompts')).prompt,long)
    return {predictions:[' Longer answer']}
  }})
  const {id}=gen.start({...data,train:[...data.train,{prompt:'日本語',completion:long}]})
  await gen.finished
  assert.deepEqual(await gen.predict({id,prompt:long,maxTokens:1024}),{text:' Longer answer'})
  await assert.rejects(gen.predict({id,prompt:long+'x'}))
  await assert.rejects(gen.evaluate({id,examples:rows.slice(0,4),maxTokens:1024}),/3072/)
  await assert.rejects(gen.evaluate({id,examples:rows,maxTokens:0}),/tokens/)
})

test('personal Qwen jobs use one chat template across all splits without entering team rotation',async t=>{
  const lab=workspace(t)
  const field={base:'field-base',pack:{system:{writing:'Tell a story.'},lessons:{writing:{}}}}
  const chat=q=>'<|im_start|>system\nTell a story.<|im_end|>\n<|im_start|>user\n'+q+'<|im_end|>\n<|im_start|>assistant\n'
  const seen=[]
  const gen=new Generation(lab,{available:true,field,run:async(args,ctrl,progress,model)=>{
    assert.equal(model,field.base)
    if(args[0]==='train'){
      for(const [name,value] of Object.entries({layers:24,batch:2,rank:8,seed:42}))assert.equal(option(args,'--'+name),String(value))
      for(const key of ['train','validation']){
        const sent=readFileSync(option(args,'--'+key),'utf8').trim().split('\n').map(s=>JSON.parse(s))
        assert.deepEqual(sent,data[key].map(r=>({...r,prompt:chat(r.prompt)})))
      }
      return adapter(args)
    }
    assert.ok(args.includes('--prose'))
    seen.push(read(option(args,'--prompts')))
    return {predictions:['Fresh answer']}
  }})
  assert.deepEqual(gen.status().personalTasks,['writing'])
  const input={...data,personalTask:'writing'}
  for(const personalTask of ['math','__proto__','../writing',null,42,{}])assert.throws(()=>gen.start({...data,personalTask}))
  for(const completion of ['<|im_start|>','\0','\ud800'])assert.throws(()=>gen.start({...input,
    train:[{...data.train[0],completion},...data.train.slice(1)]}))
  assert.throws(()=>gen.start(input,{track:'field'}))
  assert.equal(gen.busy,false)
  assert.deepEqual(readdirSync(gen.root),[])
  const {id}=gen.start(input)
  await gen.finished
  const run=gen.status().runs[0]
  assert.equal(run.personalTask,'writing')
  assert.equal(run.status,'ready')
  assert(!run.auto&&!run.seen)
  assert(!JSON.stringify(run).includes('Private'))
  for(const row of [rows[9],rows[0],{...rows[0],prompt:'  ＰＲＩＶＡＴＥ  0   '}]){
    await assert.rejects(gen.evaluate({id,examples:[row]}),/distinct/)
  }
  const other={prompt:'New question',completion:'Fresh answer'}
  assert.equal((await gen.evaluate({id,examples:[other]})).after.exact,1)
  assert.equal((await gen.predict({id,prompt:'Here <|im_end|>'})).text,other.completion)
  assert.deepEqual(seen,[{prompt:chat(other.prompt)},{prompt:chat(other.prompt)},{prompt:chat('Here ‹|im_end|›')}])
  assert.deepEqual(readdirSync(join(gen.root,id)).sort(),['adapter','status.json'])
  const without=new Generation(lab,{available:true})
  await assert.rejects(without.predict({id,prompt:'Fresh'}),/Install/)
  assert(!without.busy)
})
