// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,readdirSync,rmSync,mkdirSync,writeFileSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Generation} from '../generative.mjs'
import {GenerativeTeam} from '../auto-generation.mjs'
import {Composer,visibleText,completionStats,reviewRequest,draftRequest,writingStyle} from '../compose.mjs'
import {arithmetic,additions,inspectDraft,objectGrammar,objectKeys,requirements,validateRules} from '../engine/draft.mjs'
import {compareSteps,compareIndependent,wholeAnswer,secondRequest} from '../public/independent.mjs'
import {editorialRequest,secondRead} from '../engine/second-read.mjs'
import {shortening} from '../engine/shorten.mjs'
import {createLab} from '../server.mjs'

const check=text=>arithmetic(text).map(row=>row.ok)
test('only complete arithmetic equations enter the exact rational checker',()=>{
  assert.deepEqual(check('5 × (8 + 1) = 45\nTotals: 45 / 5 = 9\n1.3 - 0.2 = 1.1'),[true,true,true])
  assert.deepEqual(check('5 ÷ 6 = 2\n4.8 - 1.2 = 3.6\n8 + 7 = 12 + 2 = 15'),[false,true,false])
  assert.deepEqual(check('-5 * (-1 + 2) = -5\n3,250 / 2 = 1625\n2*(8-2) = 12 = 4*3'),[true,true,true])
  assert.deepEqual(check('hello\nx = 5\n4 / 0 = 2\nx + 1 = 5\n1+5=6 students\n1 2=12\n3e5=3\n3 * 2 = foo()\nalert(1)=42'),[])
  assert.deepEqual(check('9'.repeat(160)+'=1\n1 / 3 = 0.33'),[false])
  assert.equal(arithmetic('2 + 2 = 4\n'.repeat(200)).length,32)
})
test('JSON checks track top-level key order, escaped strings, duplicate fields and malformed drafts',()=>{
  assert.deepEqual(objectKeys('{"2":0,"1":{"x":1},"a\\"b":["{}",{},":"]}'),['2','1','a"b'])
  for(const text of ['[]','"ok"','null','42','{"n":2,"n":1}','{"x":{"y":1,"\\u0079":1}}','{"x":}','~~','~~~json\n{}\n~~~'])
    assert.equal(objectKeys(text),null,text)
  const rules=validateRules({keys:['work','year'],json:true})
  assert.equal(inspectDraft('{"work":"A","year":1971}',rules).failed,0)
  assert.equal(inspectDraft('{"year":1971,"work":"A"}',rules).failed,1)
  assert.equal(inspectDraft('[]',rules).failed,2)
})
test('user checks reject contradictions, count real words and tolerate Unicode equivalents',()=>{
  for(const bad of [null,[],{extra:1},{min:4,max:1},{must:['Hi','hi']},{keys:['x']},{json:true,bullets:2},
      {avoid:['']},{min:1.2},{max:801},{must:['a b'],avoid:['A']},{must:['x\nx']},{must:Array(10).fill('word')}]){
    assert.throws(()=>validateRules(bad))
  }
  const rules=validateRules({must:['café'],avoid:['fish'],bullets:2,min:3,max:8})
  assert.ok(requirements(rules).includes('café'))
  assert.equal(inspectDraft('- Café at dawn\n- Water',rules).failed,0)
  assert.equal(inspectDraft('fish',rules).failed,4)
  assert.ok(inspectDraft('猫が泳ぐ。',validateRules()).words>=1)
  assert.equal(inspectDraft('4*4=12',validateRules(),true).failed,1)
})
test('draft streaming omits partial control tags, notes and stop markers',()=>{
  const prefix='Here is the draft.'
  for(const tag of ['<think>private</think>','<|im_end|>tail','[end of text]','<|endoftext|>']){
    for(let i=1;i<=tag.length;i++)assert.equal(visibleText(prefix+tag.slice(0,i),false),prefix)
  }
  assert.equal(visibleText('<think>\nremove\n</think>\nFinal words.\n[end of text]'),'Final words.')
  assert.equal(visibleText('<think>not finished'),'')
  assert.equal(visibleText('house < map'),'house < map')
})
function fresh(t){
  const dir=mkdtempSync(join(tmpdir(),'spyrm-drafts-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const gen=new Generation({dir},{available:true,field:{base:'local-model',pack:{system:{writing:'write'},lessons:{writing:{}}}}})
  const team=new GenerativeTeam(gen,null,{ready:true})
  t.after(()=>team.close())
  const messages=[]
  const compose=new Composer(team,{available:true})
  const draft=(patch,signal=new AbortController().signal)=>compose.draft({
    task:'writing',mode:'echo',prompt:'A day by the sea.',...patch
  },m=>messages.push(m),signal)
  return {dir,gen,team,messages,compose,draft}
}
test('complete equations may include a description or a single currency',()=>{
  assert.deepEqual(check('Cost of sandwiches = 2 * $2.50 = $5\nChange: $20 - $9 = $11'),[true,true])
  assert.deepEqual(check('Amount = €125 / 5 = €20\n- 2 + 4 = 2\n$2 + 3 = 5$'),[false,true,true])
  assert.deepEqual(check('Total = 75\n£4 + $3 = £7\n$3x = 100$\n$3 / 0 = $8'),[])
})

test('paragraphs, opening and ending phrases are checked on the complete draft',()=>{
  const r=validateRules({paragraphs:2,start:'Hello',end:'ENCORE ?'})
  assert.equal(inspectDraft('Hello river,\r\none tree.\r\n \r\nEncore ?',r).failed,0)
  assert.equal(inspectDraft('Hello\nEncore ?',r).failed,1)
  assert.equal(inspectDraft('A\n\nB\n\nC',r).failed,3)
  assert.ok(requirements(r).includes('2 paragraphs'))
  for(const bad of [{start:'a\nb'},{end:'x\0'},{end:42},{paragraphs:35},{paragraphs:1.2},
    {json:true,start:'{'},{json:true,paragraphs:1},{start:'Apple',avoid:['apple']}])assert.throws(()=>validateRules(bad))
})

test('token cutoffs distinguish EOG and absent telemetry from a confirmed quota',()=>{
  const tail='common_perf_print: prompt eval time = 104 ms / 73 tokens\ncommon_perf_print: eval time = 214.7 ms / 127 runs'
  assert.deepEqual(completionStats('A story',tail,128),{tokens:128,clipped:true})
  assert.deepEqual(completionStats('All done. [end of text]\n',tail,128),{tokens:127,clipped:false})
  assert.deepEqual(completionStats('All done.','',128),{tokens:null,clipped:false})
  assert.equal(visibleText(' keeper listens. [end of text]',true,'A lighthouse'),'A lighthouse keeper listens.')
  assert.equal(visibleText('ept',true,'k'),'kept')
})
test('a continuation preserves the original, checks combined text and never stores the previous draft',async t=>{
  const {gen,compose,messages,draft}=fresh(t)
  const prefix='A city under glass'
  gen.run=async(args,ctrl,progress)=>{
    assert.equal(readFileSync(args[args.indexOf('--prefill')+1],'utf8'),prefix)
    assert(args.includes('--prose'))
    progress({kind:'partial',text:' glows'})
    return {predictions:[' glows blue.'],tokens:[4],trimmed:true}
  }
  await draft({prefix,mode:'base',rules:{must:['city','blue']}})
  assert.equal(messages.at(-2).text,prefix+' glows')
  const first=messages.at(-1).first
  assert.equal(first.text,prefix+' glows blue.')
  assert.equal(first.trimmed,true)
  assert.equal(first.stats.failed,0)
  compose.teach=async(task,request,file,limit,ctrl,partial,previous,usage)=>{
    assert.equal(previous,prefix)
    usage.tokens=128
    usage.clipped=true
    return prefix+' shines'
  }
  await draft({prefix,limit:128})
  assert.equal(messages.at(-1).first.clipped,true)
  for(const patch of [{expectedCycle:19},{prefix:'<|im_start|>'},
    {prefix:'\0'},{prefix:128},{prefix:'x'.repeat(32001)},{repair:true}])
    await assert.rejects(draft({prefix,...patch}))
  assert.deepEqual(readdirSync(gen.root),[])
})
test('revision requests include measured length and unchanged copies cannot become a revision',async t=>{
  const r=validateRules({min:4,max:8,paragraphs:2})
  const text='The boat was missing. At sunrise it came home again.'
  const request=reviewRequest('a tale',{text,stats:inspectDraft(text,r)},r)
  assert.match(request,/Measured length: 10 words\. Cut about 4 words/)
  assert.match(request,/2 paragraphs, about 3 words each/)
  const {compose,draft,messages}=fresh(t)
  compose.teach=async()=>text
  await draft({rules:r,repair:true})
  assert.equal(messages.at(-1).accepted,false)
  assert.equal(messages.at(-1).edit,null)
  assert.equal(messages.at(-1).first.text,text)
})

test('copy checks detect valid JSON with a missing character, swapped source and ambiguous data',async t=>{
  const rules={json:true,keys:['work','by','year'],from:['Title','Artist','Date']}
  const r=validateRules(rules)
  const source='Title: U.S.S.R.\nArtist: Dan Weiner\nDate：1957\n\nExtract three fields.'
  const check=text=>inspectDraft(text,r,false,source)
  const correct='{"work":"U.S.S.R.","by":"Dan Weiner","year":1957}'
  assert.equal(check(correct).failed,0)
  assert.equal(check(correct.replace('U.S.S.R.','U.S.R.')).failed,1)
  assert.equal(check('{"work":"Dan Weiner","by":"U.S.S.R.","year":1957}').failed,2)
  assert.equal(check('{"work":"U.S.S.R.","by":{},"year":1957}').failed,1)
  assert.equal(check('not json').failed,5)
  assert.throws(()=>inspectDraft(correct,r,false,source+'\ntitle: x'),/source field/)
  assert.throws(()=>validateRules({...rules,from:['Title']}))
  assert.throws(()=>validateRules({...rules,from:['title','Title','Date']}))
  assert.throws(()=>validateRules({...rules,from:['Title:','Name','Date']}))
  const {compose,draft,messages}=fresh(t)
  compose.teach=async(task,question)=>{
    if(question.includes('Corrections required'))return correct
    return correct.replace('U.S.S.R.','U.S.R.')
  }
  await draft({prompt:source,rules,repair:true,task:'brief'})
  assert.equal(messages.at(-1).accepted,true)
  assert.equal(messages.at(-1).first.stats.failed,1)
  assert.equal(messages.at(-1).edit.stats.failed,0)
  await assert.rejects(draft({rules,task:'brief'}),/source field/)
})

test('a phrase must first appear in the requested paragraph, across scripts and line breaks',()=>{
  const r=validateRules({place:'kotak biru',at:2,paragraphs:3,min:44,max:80})
  const request=draftRequest('writing','Tulis cerita.',r)
  assert(request.includes('First use "kotak biru" in paragraph 2.'))
  assert(request.endsWith('Tulis cerita.'))
  const place=s=>inspectDraft(s,r).checks.find(x=>x.id==='place')
  assert(place('Toko roti.\r\n \r\nSebuah KOTAK BIRU.\n\nKotak biru itu.').ok)
  assert(!place('Kotak biru.\n\nKotak biru.\n\nTamat.').ok)
  assert(!place('Toko.\n\nKotak putih.\n\nTamat.').ok)
  assert.equal(inspectDraft('一日。\u2029青い箱。',validateRules({at:2,place:'青い箱'})).failed,0)
  for(const bad of [{at:1},{place:'a'},{at:2.1,place:'a'},{place:'hi',at:3,paragraphs:2},
     {at:2,place:'a',json:true},{at:1,place:'sea\nsalt'},{at:1,place:'boat',avoid:['boat']}])
    assert.throws(()=>validateRules(bad))
})

test('bounded cuts keep required text, lines and the first and last sentences',async t=>{
  const {draft,compose,messages}=fresh(t)
  const text='The island had one pier. A boat was late. That boat was often late.\n\nThe gold watch stopped. It was dark outside. At dawn the bell rang.'
  const r=validateRules({max:24,min:22,start:'The island',end:'bell rang.',paragraphs:2,must:['gold watch']})
  const first={text,stats:inspectDraft(text,r)}
  const options=shortening('writing','A short story.',first,r)
  assert.match(options.grammar,/^root ::= \[A[A-F]*X\]$/)
  for(const key of 'ABCDEF'){
    const edit=options.pick(key)
    if(!edit)continue
    assert.equal(edit.stats.failed,0)
    assert(edit.text.startsWith('The island had one pier.'))
    assert(edit.text.endsWith('At dawn the bell rang.'))
    assert(edit.text.includes('The gold watch stopped.'))
    assert(edit.removed.every(item=>text.includes(item.text)))
  }
  assert.equal(options.pick('X'),null)
  assert.equal(options.pick('A, B'),null)
  assert.equal(shortening('brief','Task',first,r),null)
  assert.equal(shortening('writing','Task',{...first,clipped:true},r),null)
  assert.equal(shortening('writing','Task',first,{...r,bullets:1}),null)
  for(const answer of ['A','X','__proto__']){
    compose.teach=async(task,request,input,limit,ctrl,partial,prefix,usage,grammar)=>{
      if(task==='writing')return text
      assert.equal(task,'shorten')
      assert.equal(grammar,options.grammar)
      partial('private letter')
      return answer
    }
    await draft({rules:r,repair:true})
    assert.equal(messages.at(-1).accepted,answer==='A')
    assert.equal(messages.at(-1).first.text,text)
    if(answer==='A'){
      assert.equal(messages.at(-1).edit.method,'shorten')
      assert.equal(messages.at(-1).edit.text,options.pick(answer).text)
    }else assert.equal(messages.at(-1).edit,null)
  }
  assert.equal(messages.filter(e=>e.kind==='partial').length,0)
})

test('one voluntary revision stays distinct from the first model and cannot hide regressions',async t=>{
  const {gen,draft,messages,compose}=fresh(t)
  let calls=0
  compose.teach=async(task,request,path,limit,ctrl,partial)=>{
    assert.equal(task,'writing')
    assert.equal(gen.busy,true)
    assert.ok(request.includes('Output checks'))
    writeFileSync(path,request)
    partial('The')
    return ++calls===1?'A boat returns.':'A lighthouse and a boat.'
  }
  await draft({rules:{must:['lighthouse','boat']},repair:true})
  assert.deepEqual(messages.map(m=>m.kind),['start','partial','review','partial','done'])
  const {first,edit,accepted}=messages.at(-1)
  assert.equal(first.stats.failed,1)
  assert.equal(edit.stats.failed,0)
  assert.equal(accepted,true)
  calls=0
  await draft({rules:{must:['boat','lighthouse','sand'],max:4},repair:true})
  assert.equal(messages.at(-1).accepted,false)
  calls=0
  await draft({rules:{must:['boat']},repair:true})
  assert.equal(calls,1)
  assert.equal(messages.at(-1).edit,null)
  assert.equal(gen.busy,false)
  assert.deepEqual(readdirSync(gen.root),[])
})
test('draft model selection is private, validated and serialized with the scheduler',async t=>{
  const {gen,team,draft,messages,compose}=fresh(t)
  assert.equal(compose.status().tasks.writing.selected,null)
  for(const patch of [{mode:'trial'},{mode:'../path'},{mode:'selected'},{task:'x'},{limit:1100},{prompt:'bad\0'}])
    await assert.rejects(draft(patch))
  team.current={}
  await assert.rejects(draft({}),/training/)
  team.current=null
  gen.run=async(args,ctrl,progress,base)=>{
    assert.equal(base,'local-model')
    assert.ok(!args.includes('--adapter'))
    const row=JSON.parse(readFileSync(args[args.indexOf('--prompts')+1]))
    assert.ok(row.prompt.startsWith('<|im_start|>system\nwrite'))
    assert.equal(gen.busy,true)
    progress({kind:'partial',text:'My story.'})
    return {predictions:['The house at sea.'],tokens:[6]}
  }
  await draft({mode:'base'})
  assert.equal(messages.at(-1).first.tokens,6)
  assert.deepEqual(readdirSync(gen.root),[])
  compose.teach=async()=>{throw Error('No teacher')}
  await assert.rejects(draft({}),/No teacher/)
  assert.equal(gen.busy,false)
  assert.deepEqual(readdirSync(gen.root),[])
})
test('a closed request cancels work, and startup cleans only recognized temporary draft names',async t=>{
  const {gen,draft,compose}=fresh(t)
  const controller=new AbortController()
  compose.teach=async(task,request,path,limit,ctrl)=>{
    writeFileSync(path,request)
    controller.abort()
    ctrl.signal.throwIfAborted()
  }
  await assert.rejects(draft({},controller.signal),{name:'AbortError'})
  assert.equal(gen.busy,false)
  assert.deepEqual(readdirSync(gen.root),[])
  for(const id of ['draft-work','draft-12345678-1234-1234-1234-123456789abc']){
    const dir=join(gen.root,id)
    mkdirSync(dir)
    const temporary=['input','input.gbnf','prompts.jsonl']
    for(const name of temporary)writeFileSync(join(dir,name),'private')
    writeFileSync(join(dir,'other'),'keep')
    new Generation(gen.lab)
    for(const name of temporary)assert.equal(existsSync(join(dir,name)),id==='draft-work')
    assert.equal(existsSync(join(dir,'other')),true)
  }
  const orphan=join(gen.root,'draft-12345678-1234-1234-1234-123456789aff')
  mkdirSync(orphan)
  writeFileSync(join(orphan,'input.gbnf'),'private grammar')
  new Generation(gen.lab)
  assert.equal(existsSync(orphan),false)
})
test('private HTTP stream has final stats and releases the worker on browser cancellation',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'spyrm-stream-'))
  const {server,composer,shutdown}=createLab(dir,false)
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve))
  t.after(()=>{shutdown();rmSync(dir,{recursive:true,force:true})})
  const base='http://127.0.0.1:'+server.address().port
  const post=(input,signal)=>fetch(base+'/api/compose',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(input),signal})
  const req={prompt:'A three-word sentence.',task:'writing',mode:'echo',rules:{max:3}}
  composer.teacher=true
  composer.teach=async(t,r,f,l,c,p)=>{p('Wave');return 'Waves return home.'}
  assert.equal((await post({...req,task:'foo'})).status,400)
  for(const pin of [null,3,'base']){
    const rejected=await post({...req,waitFor:pin})
    assert.equal(rejected.status,409)
    assert.equal((await rejected.json()).reason,'model')
    assert.equal(composer.gen.busy,false)
  }
  const ok=await post({...req,waitFor:'echo'})
  assert.match(ok.headers.get('content-type'),/x-ndjson/)
  const events=(await ok.text()).trim().split('\n').map(line=>JSON.parse(line))
  assert.deepEqual(events.map(x=>x.kind),['start','partial','done'])
  assert.equal(events[2].first.stats.words,3)
  const stop=new AbortController()
  const closed=Promise.withResolvers()
  composer.teach=async(t,r,f,l,c)=>new Promise((_,reject)=>c.signal.addEventListener('abort',()=>{
    closed.resolve();reject(Error('closed'))
  }))
  const response=await post(req,stop.signal)
  assert.equal(response.ok,true)
  assert.equal((await post(req)).status,400)
  const racing=await post({...req,waitFor:'echo'})
  assert.equal(racing.status,409)
  assert.equal((await racing.json()).reason,'busy')
  stop.abort()
  await Promise.race([closed.promise,new Promise((_,reject)=>setTimeout(()=>reject(Error('did not abort')),3000).unref())])
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(composer.gen.busy,false)
  assert.equal((await (await fetch(base+'/api/compose')).json()).busy,false)
})

test('Studio selects the latest ready personal model and refuses to continue with different weights',async t=>{
  const {gen,compose,draft,messages}=fresh(t)
  const brief={mode:'personal',prefix:'On deck',expectedCycle:1700000000002}
  await assert.rejects(draft(brief),/checkpoint/)
  const record=(id,created,status='ready',task='writing')=>({id,created,status,personalTask:task})
  gen.runs=[
    record('other',1700000000009,'ready','math'),
    record('failed',1700000000008,'failed'),
    {...record('auto',1700000000007),auto:{task:'writing',cycle:88}},
    record('mine',1700000000002),record('older',1700000000001)
  ]
  gen.ready=id=>{assert.equal(id,'mine');return 'my-lora'}
  gen.run=async args=>{
    assert.equal(args[args.indexOf('--adapter')+1],'my-lora')
    return {predictions:[' we waited.'],tokens:[3]}
  }
  const status=compose.status().tasks.writing
  assert.equal(status.personal,brief.expectedCycle)
  assert.equal(status.selected,null)
  assert.equal(status.trial,null)
  await assert.rejects(draft({...brief,expectedCycle:1700000000001}),/unavailable/)
  await draft(brief)
  assert.equal(messages.at(-1).first.text,'On deck we waited.')
  assert.equal(messages.at(-1).cycle,brief.expectedCycle)
  assert.equal(gen.busy,false)
  assert.deepEqual(readdirSync(gen.root),[])
})

test('incomplete equations and structured replies can continue without treating a fragment as a failed revision',async t=>{
  const {compose,draft,messages}=fresh(t)
  const cases=[
    {task:'math',head:'5 * 4 =',tail:' 20\n20 + 1 = 21'},
    {task:'brief',head:'{"count":2',tail:'1}',rules:{json:true,keys:['count']}}
  ]
  for(const {task,head,tail,rules} of cases){
    compose.teach=async(name,request,path,limit,ctrl,partial,prefix,usage)=>{
      assert.equal(name,task)
      usage.clipped=!prefix
      return prefix?prefix+tail:head
    }
    await draft({task,rules,limit:128,repair:true})
    const fragment=messages.at(-1)
    assert.equal(fragment.first.clipped,true)
    assert.equal(fragment.edit,null)
    await draft({task,rules,prefix:head})
    const reply=messages.at(-1).first
    assert.equal(reply.text,head+tail)
    assert.equal(reply.stats.failed,0)
    assert.equal(reply.stats.checks.length,2)
    compose.teach=async()=>head
    await assert.rejects(draft({task,rules,prefix:head}),/return text/)
  }
})

test('word counts, letter case and comma checks use literal text and can be combined',()=>{
  const r=validateRules({term:'café',uses:2,letterCase:'upper',noComma:true})
  const inspect=v=>inspectDraft(v,r).failed
  assert.equal(inspect('CAFÉ CAFÉ'),0)
  assert.equal(inspect('CAFÉ，CAFÉS'),2)
  assert.equal(inspect('café，café'),2)
  assert.equal(inspect('12345'),2)
  assert.equal(inspectDraft('rain | train | rain',validateRules({term:'rain',uses:2,letterCase:'lower'})).failed,0)
  assert.equal(inspectDraft('NEW YORK new  york',validateRules({term:'New York',uses:2})).failed,0)
  assert.equal(inspectDraft('.*',validateRules({term:'.*',uses:1})).failed,0)
  for(const bad of [{term:'Hi'},{uses:2},{uses:1,term:'sea',avoid:['ea']},{term:'hi',uses:4,max:3},
    {json:true,noComma:true},{letterCase:'both'},{term:'\nhi',uses:2},{noComma:true,end:'bye, now'}])
    assert.throws(()=>validateRules(bad))
})
test('required numeric JSON fields reject strings, overflows and missing or duplicate values',()=>{
  const r=validateRules({keys:['work','year'],from:['Title','Date'],numbers:['year'],json:true})
  const run=s=>inspectDraft(s,r,false,'Title: Beacon\nDate: 1983').failed
  assert.equal(run('{"work":"Beacon","year":1983}'),0)
  assert.equal(run('{"work":"Beacon","year":"1983"}'),1)
  for(const text of ['{"work":"Beacon","year":1e999}','{"work":"Beacon"}','{"work":"Beacon","year":1983,"year":1983}'])
    assert(run(text)>0)
  assert.throws(()=>validateRules({keys:['work'],numbers:['year'],json:true}))
  assert.throws(()=>validateRules({numbers:['year']}))
})

test('a literal ending can drop one period with an explicit editorial choice and no failed checks',()=>{
  const rules=validateRules({end:'À bientôt'})
  const proposal=text=>shortening('writing','Write a note.',{text,stats:inspectDraft(text,rules)},rules)
  const option=proposal('Merci ! À bientôt.')
  assert.equal(option.pick('X'),null)
  assert.deepEqual(option.pick('A'),{text:'Merci ! À bientôt',stats:inspectDraft('Merci ! À bientôt',rules),period:true})
  for(const s of ['Merci ! À bientôt...','Merci ! À bientôt?','À demain.','À bientôt!'])assert.equal(proposal(s),null)
})

test('a single missing phrase can be edited in one bullet without touching the others',async t=>{
  const {draft,compose,messages}=fresh(t)
  const text='- La cour sent le pain frais.\r\n- Les rues se réveillent.\r\n- Le soir tombe.'
  const rules={bullets:3,term:'frais',uses:2}
  let returned='Le soir tombe dans un air frais.'
  compose.teach=async(task,request,path,limit,ctrl,partial)=>{
    if(task==='writing')return text
    assert.equal(task,'line')
    assert.match(request,/item 3/i)
    assert.match(request,/expression "frais" 1 time/)
    partial('private suggestion')
    return returned
  }
  await draft({rules,repair:true})
  const {accepted,edit,first}=messages.at(-1)
  assert.ok(accepted)
  assert.equal(first.text,text)
  assert.equal(edit.text,text.replace('Le soir tombe.',returned))
  assert.equal(edit.method,'line')
  assert.equal(edit.line,3)
  for(returned of ['Frais\n- Une rue','Frais frais','plus fraîche','- frais','']){
    await draft({rules,repair:true})
    assert.ok(!messages.at(-1).accepted)
    assert.equal(messages.at(-1).edit,null)
  }
  assert.ok(messages.every(v=>v.kind!=='partial'))
})

test('the named model must have finished review, match its owner and preserve the pinned cycle',async t=>{
  const {gen,team,compose,draft,messages}=fresh(t)
  const sample=(id,cycle,task='Pip')=>({id,status:'ready',auto:{owner:'team-v1',task,cycle,focus:'lists',track:'member'}})
  gen.runs=[sample('candidate',8),sample('best',5),sample('other',4,'Echo')]
  gen.ready=id=>id
  let chosen
  gen.run=async args=>{
    chosen=args[args.indexOf('--adapter')+1]
    assert.equal(args.includes('--prose'),true)
    assert.match(readFileSync(args[args.indexOf('--prompts')+1],'utf8'),/write/)
    return {predictions:[' storm.'],tokens:[3]}
  }
  assert.deepEqual(compose.status().agents,{})
  await assert.rejects(draft({mode:'agent:Pip'}),/checkpoint/)
  team.state.history=[{track:'member',task:'Pip',id:'candidate'}]
  assert.equal(compose.status().agents['agent:Pip'].selected,false)
  await draft({mode:'agent:Pip'})
  assert.equal(chosen,'candidate')
  team.state.champions.Pip='best'
  assert.equal(compose.status().agents['agent:Pip'].cycle,5)
  await assert.rejects(draft({mode:'agent:Pip',prefix:'A',expectedCycle:8}),/unavailable/)
  await draft({mode:'agent:Pip',prefix:'A',expectedCycle:5})
  assert.equal(chosen,'best')
  assert.equal(messages.at(-1).first.text,'A storm.')
  team.state.champions.Pip='other'
  await assert.rejects(draft({mode:'agent:Pip'}),/checkpoint/)
  for(const mode of ['agent:echo','agent:../Pip','agent:toString','agent:constructor','Pip'])
    await assert.rejects(draft({mode}),/task/)
})

test('a clear correspondence brief and a fictional letter have different voices',()=>{
  for(const prompt of ['Write an email.', 'Tulis surat untuk panitia.', 'Escribe una carta.', 'Rédige une lettre.',
    'Schreibe einen Brief an Mia.', 'Faça um convite.', '手紙を書いて', '편지 써 줘', '写一封信'])assert.equal(writingStyle('writing',prompt),'letter')
  for(const prompt of ['A short story about a letter.', 'Tulis cerpen soal surat.', '写一封虚构的信'])assert.equal(writingStyle('writing',prompt),'fiction')
  assert.equal(writingStyle('writing','Write a brief summary.'),'writing')
  assert.equal(writingStyle('writing','Write the letter Z.'),'writing')
  assert.equal(writingStyle('writing','Write a letter.','fiction'),'fiction')
  assert.equal(writingStyle('math','email 2 people'),'math')
  assert.equal(writingStyle('writing','Tulis pengumuman dari catatan berikut.'),'notes')
  assert.throws(()=>writingStyle('writing','Brief','__proto__'))
  assert.throws(()=>writingStyle('brief','Brief','letter'))
})
test('literal times and numbers introduced in practical writing are visible, even when no checks were requested',async t=>{
  const source='We packed 28 lunches on Thursday.'
  assert.deepEqual(additions('We packed ２８ on THURSDAY.',source),[])
  assert.deepEqual(additions('We packed 8 on Thursday. Tomorrow, another 8!',source),['8','Tomorrow'])
  assert.deepEqual(additions('１２人 明日, besok, hari ini, lundi, martes',source),['12','明日','besok','hari ini','lundi','martes'])
  const {draft,messages,compose}=fresh(t)
  let tries=0
  compose.teach=async(kind,query)=>{
    assert.equal(kind,'letter')
    if(tries++)assert.match(query,/Delete the added times and numbers listed under unsourced/)
    return tries===1?'We packed 30 lunches yesterday.':'We packed 28 lunches on Thursday.'
  }
  await draft({style:'letter',prompt:source,repair:true})
  const {first,edit,accepted}=messages.at(-1)
  assert.deepEqual(first.stats.checks,[{id:'unsourced',ok:false,detail:'30 · yesterday'}])
  assert.equal(edit.stats.failed,0)
  assert.equal(accepted,true)
  assert.equal(inspectDraft('We packed 300 lunches yesterday.',validateRules(),false,source,'fiction').failed,0)
})

test('a closing question can survive an editorial cut without repetition',async t=>{
  const {draft,compose,messages}=fresh(t)
  const before='A neighbor picked up the forgotten parcel. How did it get there?'
  const text=before+' Nobody knew.'
  compose.teach=async(kind,request)=>{
    if(kind==='writing')return text
    assert.equal(kind,'shorten')
    assert.match(request,/Nobody knew/)
    return 'A'
  }
  await draft({rules:{end:'?'},repair:true})
  const {accepted,edit}=messages.at(-1)
  assert(accepted)
  assert.equal(edit.text,before)
  assert.deepEqual(edit.removed,[{sentence:3,text:'Nobody knew.'}])
})
test('the closing editor may write one new question, without replacing the rest of the piece',async t=>{
  const {draft,compose,messages}=fresh(t)
  const original='The blue boat was missing. Who took it? Nobody knew the answer, so the friends set out for a very long walk along the island.'
  for(const reply of ['Where would the tide take them?', 'Who took it?', 'No. Why?', 'Sure.']){
    compose.teach=async kind=>kind==='writing'?original:reply
    await draft({rules:{end:'?'},repair:true})
    const result=messages.at(-1)
    assert.equal(result.accepted,reply.startsWith('Where'))
    if(result.accepted){
      assert.equal(result.edit.method,'closing')
      assert.equal(result.edit.text,'The blue boat was missing. Who took it? '+reply)
    }
  }
})

test('ordered JSON constrains keys and types without placing source answers in the grammar',async t=>{
  const key='a" | "end" \\danger'
  const r=validateRules({json:true,keys:[key,'n'],from:['Title','Items'],numbers:['n']})
  const grammar=objectGrammar(r,['Blue pencil','732'])
  assert.equal(grammar.split('\n')[0],'root ::= "{" ws '+JSON.stringify(JSON.stringify(key))+' ws ":" ws string ws "," ws "\\"n\\"" ws ":" ws number ws "}"')
  assert(!/Blue pencil|732/u.test(grammar))
  assert.equal(objectGrammar(validateRules({json:true})),null)
  const {draft,compose,messages}=fresh(t)
  const prompt='Title: Blue pencil\nItems: 732'
  compose.teach=async(kind,request,input,limit,ctrl,partial,prefix,usage,schema)=>{
    assert.equal(schema,grammar)
    return JSON.stringify({[key]:'Blue pencil',n:732})
  }
  await draft({task:'brief',prompt,rules:r})
  assert.equal(messages.at(-1).first.structured,true)
  assert.equal(messages.at(-1).first.stats.failed,0)
})

test('a declined end cut stays opt-in, with the original selected',async t=>{
  const {draft,compose,messages}=fresh(t)
  compose.teach=async kind=>kind==='writing'?'The mayor looked at the empty house. Where had the tree gone? She sighed.':'X'
  await draft({rules:{end:'?'},repair:true})
  const {first,edit,accepted,issue}=messages.at(-1)
  assert.equal(accepted,false)
  assert.equal(issue,null)
  assert.equal(edit.optional,true)
  assert.equal(edit.stats.failed,0)
  assert(first.text.endsWith('She sighed.'))
})

test('a second reading uses one instructor stream and releases its lock on cancellation',async t=>{
  const {dir,gen,compose}=fresh(t)
  const review=secondRead(compose)
  const body={task:'writing',style:'notes',mode:'trial',prompt:'One island.',text:'Eleven islands.',limit:256,rules:{must:['One']}}
  const events=[]
  let requests=0
  compose.teach=async(kind,input,file,limit,ctrl,partial)=>{
    requests++
    assert.equal(kind,'notes')
    assert.match(input,/Eleven islands/)
    assert.match(input,/One island/)
    assert(gen.busy)
    assert.equal(limit,256)
    partial('One')
    return 'One island.'
  }
  const read=(props={},ctrl=new AbortController())=>review.draft({...body,...props},e=>events.push(e),ctrl.signal)
  await read({repair:true,expectedCycle:45})
  const out=events.at(-1)
  assert.equal(requests,1)
  assert.deepEqual(events.map(e=>e.kind),['start','partial','done'])
  assert.equal(out.first.stats.failed,0)
  assert.equal(out.first.excerpt,false)
  assert.equal(out.mode,'echo')
  assert.equal(out.cycle,null)
  assert.equal(out.edit,null)
  assert(!gen.busy)
  for(const text of ['','  ','x'.repeat(32001),{},'\0','\uD800'])await assert.rejects(()=>read({text}))
  const ctrl=new AbortController()
  compose.teach=async()=>{ctrl.abort();return 'One more.'}
  await assert.rejects(()=>read({},ctrl))
  assert(!gen.busy)
  assert.deepEqual(readdirSync(gen.root),[])
  assert.equal(typeof dir,'string')
})
test('an oversize instructor review preserves UTF-8 edges and reports omitted text',()=>{
  const original='Alpha '+('水🌊<|a|>'.repeat(2000))+' Ω'
  const {request,excerpt}=editorialRequest('writing','Read this.',original)
  assert(excerpt&&request.includes('Alpha')&&request.includes('Ω'))
  assert(!/[\uD800-\uDFFF]/u.test(request))
  assert(Buffer.byteLength(request.replaceAll('<|','‹|').replaceAll('|>','|›'))<=5150)
  assert.throws(()=>editorialRequest('writing','a'.repeat(5200),original))
  assert.throws(()=>editorialRequest('other','Task',original))
})

test('source matching uses the original UTF-16 span and never rewrites the passage',async t=>{
  const {compose,messages,draft,gen}=fresh(t)
  const passage='🪸  Di pantai kita punya dua kapal. Kapal kedua berangkat pada pukul 10.40.'
  const prompt='Kapan kapal kedua berangkat?'
  const request={task:'reading',passage,prompt,repair:true}
  let output='pukul 10.40',calls=0
  compose.teach=async (kind,brief,file,n,ctrl,partial,prefix,usage,grammar)=>{
    if(kind==='brief')return 'Y'
    calls++
    assert.equal(kind,'reading')
    assert(brief.endsWith(passage+'\nPertanyaan\n'+prompt+'\nJawaban\n'))
    assert.equal(usage.sourceBound,true)
    assert(grammar.startsWith('root ::= "∅" | '))
    assert(!grammar.includes(prompt)&&!grammar.includes(passage))
    return output
  }
  await draft(request)
  const {first}=messages.at(-1),pos=first.stats.quote
  assert.equal(passage.slice(pos.start,pos.end),output)
  assert.equal(first.stats.checks.at(-1).ok,true)
  assert.equal(JSON.stringify(first).includes(passage),false)
  for(const invalid of ['Pukul 10.40','∅','10.40!']){
    output=invalid
    await draft(request)
    assert.equal(messages.at(-1).first.stats.quote,null)
    assert.equal(messages.at(-1).first.stats.checks.at(-1).ok,false)
    assert.equal(messages.at(-1).edit,null)
  }
  assert.equal(calls,4)
  assert.equal(gen.busy,false)
  for(const bad of [{prompt:'a'.repeat(501)},{passage:''},{passage:'\ud800'},{passage:'a'.repeat(2201)},{rules:{max:8}}])
    await assert.rejects(draft({...request,...bad}))
  assert.equal(calls,4)
})

test('independent requests preserve the brief without sending any earlier answer or checkpoint',()=>{
  for(const task of ['math','reading']){
    const input={task,prompt:'Original?',passage:'Original passage.',limit:256,outputLanguage:'auto',
      style:'auto',rules:{},mode:'trial',repair:true,prefix:'First answer',expectedCycle:87,text:'Private response'}
    const call=secondRequest(input,'Untrusted text')
    assert.equal(call.path,'/api/compose')
    assert.equal(call.body.mode,'echo')
    assert.equal(call.body.repair,false)
    for(const key of ['task','prompt','passage','limit','outputLanguage','style','rules'])
      assert.deepEqual(call.body[key],input[key])
    assert.doesNotMatch(JSON.stringify(call.body),/First answer|Private response|Untrusted text|expectedCycle/)
    assert.equal(input.mode,'trial')
  }
  const edit=secondRequest({task:'writing',prompt:'Invitation'},'First answer')
  assert.equal(edit.path,'/api/compose/review')
  assert.equal(edit.body.text,'First answer')
})

test('separate answer comparisons abstain on ambiguous, incomplete or unsupported values',()=>{
  for(const [s,n] of [['A box.\n#### 45',45],['Result is \\(\\boxed{45}\\).',45],['54 − 9 = 45',45],
    ['−8 degrees',-8],['Nothing remains.\n0',0],['Jawabannya 5 hari.',5],['Answer: $4',4],['The total = $91',91],
    ['Total €65.',65],['Harga Rp 90',90],['Total: 45 €',45]])
    assert.equal(wholeAnswer(s),n,s)
  for(const s of ['','No answer','1,200','5.2 kg','1/2','1⁄3','5.000','-$7','− $7','£-7','+ €14','Total ($45)','Price $4.75','2 × 3','4^3','2e9',
    '30%','45,5 cm','2 hours 30 minutes','First 12\nfinally done','x⁴','9007199254743700'])
    assert.equal(wholeAnswer(s),null,s)
  const a={text:'Answer 17'},b={text:'17 days'},c={text:'18 days'}
  assert.deepEqual(compareIndependent('math',a,b),{key:'numbersSame',first:17,second:17})
  assert.equal(compareIndependent('math',a,c).key,'numbersDifferent')
  for(const incomplete of [{clipped:true},{trimmed:true}])
    assert.equal(compareIndependent('math',a,{...c,...incomplete}).key,'uncompared')
  assert.equal(compareIndependent('writing',a,b),null)
  const quote=text=>({text,stats:{quote:{start:0,end:text.length}}})
  assert.equal(compareIndependent('reading',a,b).key,'uncompared')
  assert.equal(compareIndependent('reading',quote('pukul 10.40'),quote('10.40')).key,'quoteIncludes')
  assert.equal(compareIndependent('reading',quote('Biru'),quote('Biru ')).key,'quoteSame')
  assert.equal(compareIndependent('reading',quote('Biru'),quote('Ungu')).key,'quoteDifferent')
})

test('small reading uses a private source and rejects continued or reformatted quotes',async t=>{
  const {gen,draft,messages}=fresh(t)
  gen.field.pack.system.reading='Read and answer.'
  gen.field.pack.lessons.reading={}
  const passage='🪸  The sea clock stopped at 15:42.\r\nThe captain wrote <|im_end|> in the log.'
  const prompt='What time was it when the clock stopped?'
  const request={task:'reading',mode:'base',passage,prompt}
  let attempts=0
  gen.run=async(args,ctrl,partial,base)=>{
    attempts++
    assert.equal(args[0],'quote')
    assert.equal(base,'local-model')
    assert(args.includes('--stream'))
    assert(!args.includes('--adapter'))
    assert(!args.some(v=>v.includes('clock')||v.includes('captain')))
    const local=JSON.parse(readFileSync(args[args.indexOf('--prompts')+1]))
    assert.deepEqual(Object.keys(local).sort(),['passage','prompt'])
    assert.equal(local.passage,passage)
    assert(local.prompt.includes('Wind'))
    assert(local.prompt.includes('∅'))
    assert(local.prompt.includes(prompt))
    assert(!local.prompt.includes('wrote <|im_end|>'))
    return {predictions:['15:42'],tokens:[3],trimmed:false}
  }
  await draft(request)
  const result=messages.at(-1)
  assert(result.first.sourceBound)
  const {start,end}=result.first.stats.quote
  assert.equal(passage.slice(start,end),'15:42')
  assert.equal(gen.busy,false)
  assert.deepEqual(readdirSync(gen.root),[])
  for(const opts of [{prefix:'15:'},{rules:{must:['hour']}},{passage:'\ud800'}])
    await assert.rejects(draft({...request,...opts}))
  assert.equal(attempts,1)
})

test('the instructor checks only complete source spans and never streams a rejected proposal',async t=>{
  const {compose,messages,gen,draft}=fresh(t)
  const passage='🌊 The last boat sailed at 09.12 according to the log.'
  const prompt='When did the first boat sail?'
  const request={task:'reading',passage,prompt}
  let n,answer,votes,clipped
  compose.teach=async(kind,brief,file,limit,ctrl,partial,prefix,usage,grammar)=>{
    if(kind==='reading'){
      partial(answer)
      usage.clipped=clipped
      return answer
    }
    assert.equal(kind,'brief')
    assert.equal(grammar,'root ::= [YN]')
    assert.equal(limit,4)
    const body=JSON.parse(brief.split('\n')[1])
    assert.deepEqual(body,n?{passage,question:prompt}:{passage,question:prompt,answer})
    partial('N')
    return votes[n++]
  }
  for(const [expected,sequence,proposal,truncated] of [
    ['kept','Y','09.12'],['mixed','NY','09.12'],['withheld','NN','09.12'],
    [undefined,'','∅'],[undefined,'','yesterday'],[undefined,'','09',true],
    ['unchecked','','09.12']
  ]){
    messages.length=0
    n=0;votes=sequence;answer=proposal;clipped=!!truncated
    const source=expected==='unchecked'?passage+'海'.repeat(1660):passage
    await draft({...request,passage:source})
    assert.equal(n,sequence.length)
    assert.deepEqual(messages.map(m=>m.kind),expected?['start','checking','done']:['start','done'])
    assert.equal(JSON.stringify(messages.slice(0,-1)).includes('09.12'),false)
    const first=messages.at(-1).first
    assert.equal(first.text,expected==='withheld'?'∅':proposal)
    assert.equal(first.support,expected)
    if(expected==='withheld'){
      assert.equal(first.stats.quote,null)
      assert.equal(source.slice(first.proposal.start,first.proposal.end),proposal)
      assert(!JSON.stringify(first).includes(proposal))
    }else assert.equal(first.proposal,undefined)
    assert.equal(gen.busy,false)
    assert.deepEqual(readdirSync(gen.root),[])
  }
})

test('cancelling a support check never reveals the pending excerpt or blocks later drafts',async t=>{
  const {compose,draft,gen,messages}=fresh(t)
  const request={task:'reading',passage:'The city is on the bay.',prompt:'Where is the city?'}
  const abort=new AbortController()
  compose.teach=async kind=>{
    if(kind==='reading')return 'the bay'
    abort.abort()
    return 'Y'
  }
  await assert.rejects(draft(request,abort.signal),{name:'AbortError'})
  assert.deepEqual(messages.map(m=>m.kind),['start','checking'])
  assert.equal(gen.busy,false)
  assert.deepEqual(readdirSync(gen.root),[])
  compose.teach=async kind=>kind==='reading'?'the bay':'yes'
  await assert.rejects(draft(request),/Incomplete source check/)
  assert.equal(gen.busy,false)
  assert(!messages.some(m=>m.kind==='done'))
  compose.teach=async kind=>kind==='reading'?'the bay':'Y'
  await draft(request)
  assert.equal(messages.at(-1).first.support,'kept')
  assert.deepEqual(readdirSync(gen.root),[])
})

test('optional evidence checker takes only a source and question, never sees a draft, and releases the slot',async t=>{
  const {hasReader,checkSource}=await import('../engine/source-check.mjs')
  const {dir,gen,team}=fresh(t)
  const source=join(dir,'checker'),probe=(data,signal=new AbortController().signal)=>checkSource(team,data,signal,source)
  const input={question:'Kapan dibuka?',passage:'Bangunan ini dekat laut.'}
  assert.equal(hasReader(gen,source),false)
  gen.field.pack.lessons.reading={}
  mkdirSync(source)
  for(const name of ['adapter_config.json','adapters.safetensors','generative.json','source-check.json'])
    writeFileSync(join(source,name),'{}')
  assert.equal(hasReader(gen,source),true)
  const cancelled=new AbortController()
  cancelled.abort()
  await assert.rejects(probe(input,cancelled.signal),{name:'AbortError'})
  for(const row of [{...input,answer:'Never pass this'}, {...input,passage:' '}, {prompt:'a',text:'b'}, {...input,question:'?'.repeat(501)}])
    await assert.rejects(probe(row))
  assert(!gen.busy)
  gen.run=async (args,controller,report,model)=>{
    assert.equal(model,'local-model')
    assert(gen.busy)
    assert.equal(report,null)
    assert.deepEqual(args.slice(0,4),['source','--adapter',source,'--prompts'])
    assert(!args.join(' ').includes(input.question))
    assert.deepEqual(JSON.parse(readFileSync(args[4])),input)
    return {flagged:true,text:'Unrelated worker data'}
  }
  assert.deepEqual(await probe(input),{flagged:true})
  assert.deepEqual(readdirSync(gen.root),[])
  const ctrl=new AbortController()
  gen.run=async()=>{
    await assert.rejects(probe(input),/busy/)
    ctrl.abort()
    return {flagged:false}
  }
  await assert.rejects(probe(input,ctrl.signal),{name:'AbortError'})
  assert.deepEqual(readdirSync(gen.root),[])
  gen.run=async()=>({flagged:1})
  await assert.rejects(probe(input),/Incomplete/)
  assert(!gen.busy)
  assert.deepEqual(readdirSync(gen.root),[])
})

test('math drafts report numeric equalities inside a sentence with original offsets',()=>{
  const text='🐟 At first he has 8 + 18 + 3 = 39 points.\r\nShe has $1.99 × 3 = $5.97.\nCost = 2 * $37 = $74\nOut of 100 he took 100 x 20/100 = 20.\nTotal = 260'
  const report=inspectDraft(text,validateRules(),true)
  assert.equal(report.unchecked,1)
  assert.equal(report.failed,1)
  assert.equal(report.checks[0].mismatch,'29 ≠ 39')
  assert.deepEqual(report.checks.map(t=>t.row),[1,2,3,4])
  assert.deepEqual(report.checks.map(t=>text.slice(t.start,t.end)),[
    '8 + 18 + 3 = 39','$1.99 × 3 = $5.97','Cost = 2 * $37 = $74','100 x 20/100 = 20'])
  assert.equal(inspectDraft(text,validateRules(),false).checks.length,0)
})
test('rounding is shown separately and cannot earn an exact pass',()=>{
  const text='A day costs $20 / 3 = $6.67.\n12/7=1.71\n0.1 + 0.2 = 0.3\nA bag costs 23/6.50=3.57 today.\n4 * 4.25 = 16.5'
  const r=inspectDraft(text,validateRules(),true)
  assert.equal(r.estimates.length,2)
  assert.equal(r.checks.length,3)
  assert.equal(r.failed,2)
  assert.equal(r.checks[1].mismatch,'46/13 ≠ 3.57')
  assert.equal(r.checks[2].mismatch,'17 ≠ 16.5')
})
test('inline checks skip an incomplete expression, variables, conversions and mixed units',()=>{
  const lines=['2 kg + 3 = 5 kg','x = 7','3 ^ 4 * 5 = 20','3 plus 2 * 3 = 6 apples.',
    'A 3% of 3 * 5 = 15','At 50 / 100 = 50%','4 x 6 = 24 x y baskets',
    'He pays 12 * €3 = $36 per trip.','a + 2 * 4 = 8','3 / 0 = 1.5','At 2.2e4 * 3 = 12.',
    '3 divided by 2 + 2 = 4','Before 3 * 2 = 6 now there are 4 left.','4 * 2 = 8 + y',
    '1.5 * 2 = 3 squared.','2 + 3 = 5 ^ 2','Cost: 12.. = 12', '2 + 7 = 9 apples = 8']
  const r=inspectDraft(lines.join('\n'),validateRules(),true)
  assert.deepEqual(r.checks,[])
  assert.equal(r.unchecked,lines.length)
  assert.equal(inspectDraft('The answer is 1+2=3.\n'.repeat(2000),validateRules(),true).checks.length,32)
})

test('contrasting two independent solutions traces actual steps without assuming a winner',()=>{
  const draft=text=>({text,stats:inspectDraft(text,validateRules({}),true)})
  const compare=(one,two)=>{
    const a=draft(one),b=draft(two)
    const pair=compareIndependent('math',a,b)
    return compareSteps(a,b,pair)
  }
  const left='54 - 9 = 45\n45 - 8 + 3 = 40\n40 passengers.'
  const right='54 - 9 = 45\n45 + 8 = 53\n53 - 3 = 50\n50'
  const result=compare(left,right)
  assert(result.signs)
  assert.deepEqual(result.first.map(x=>x.detail),['45 - 8 + 3 = 40'])
  assert.deepEqual(result.coach.map(x=>x.detail),['45 + 8 = 53','53 - 3 = 50'])
  for(const row of result.coach)assert.equal(right.slice(row.start,row.end),row.detail)
  assert.equal(compare(left,'5 * 10 = 50\n50').signs,false)
  assert.equal(compare(left,'45 + 8 = 50\n50'),null)
  assert.equal(compare(left,'45 + 8 = 53\n50'),null)
  assert.equal(compare(left,'50'),null)
  assert.equal(compare(left,right+'%'),null)
  assert.equal(compare(left,left),null)
  assert.equal(compare(left,'5 + 2 = 7\n7 + 8 = 15\n15').signs,false)
})

test('the repeat check catches loops at the end while leaving deliberate short phrases and structured tasks alone',async()=>{
  const {canRestart,repeatsAtEnd}=await import('../public/repetition.mjs')
  for(const text of [' j'.repeat(24),'Water passes under the pier. '.repeat(7)+'Wa',
      'Pagi kembali. '.repeat(16),'雨が降る。'.repeat(12),'여기서 다시 '.repeat(14),
      'j '.repeat(8),'One bright autumn day ending with x x x x x x x x',
      Array.from({length:9},(_,i)=>i+' requests left in line').join(' '),'同样的短语'.repeat(40)+'结束。','..'.repeat(65)])assert.equal(repeatsAtEnd(text),true,text)
  for(const s of [null,'','The rain falls again. '.repeat(3),
      'Lo and behold. '.repeat(10)+'But the water rose and we all climbed higher together. '.repeat(1),
      Array.from({length:150},(_,i)=>'Sample '+i).join(' ')])assert.equal(repeatsAtEnd(s),false)
  for(const task of ['math','lists','reading'])assert.equal(canRestart(task,{},'x '.repeat(300)),false)
  assert.equal(canRestart('brief',{json:true},'y '.repeat(25)),false)
})

test('a fresh draft starts from the original brief and keeps its checks and request budget',async t=>{
  const {compose,gen}=fresh(t)
  const replay=secondRead(compose)
  const events=[]
  let runs=0
  const ask=(overrides={})=>replay.draft({
    task:'brief',prompt:'Ask for a clear map.',limit:512,rules:{must:['map']},
    restart:true,text:'a stray fragment '.repeat(30),...overrides
  },e=>events.push(e),new AbortController().signal)
  compose.teach=async(kind,input,file,limit,ctrl,progress,prefix)=>{
    runs++
    assert.equal(kind,'writing')
    assert.equal(limit,512)
    assert(!prefix)
    assert.match(input,/Ask for a clear map/)
    assert.doesNotMatch(input,/stray fragment/)
    progress('Could')
    return 'Could you send a clear map?'
  }
  await ask()
  assert.equal(events.at(-1).first.restart,true)
  assert.equal(events.at(-1).first.stats.failed,0)
  assert.equal(events.at(-1).task,'brief')
  await assert.rejects(ask({text:'One full sentence.'}),/repeated/)
  await assert.rejects(ask({task:'math'}),/repeated/)
  await assert.rejects(ask({rules:{json:true}}),/repeated/)
  await assert.rejects(ask({restart:1}),/repeated/)
  assert.equal(runs,1)
  assert(!gen.busy)
})

test('restart keeps the content sketch private and restores the original letter quota',async t=>{
  const {compose,gen}=fresh(t)
  const replay=secondRead(compose)
  const events=[], calls=[]
  const ask=prompt=>replay.draft({
    task:'brief',prompt,limit:384,restart:true,text:'a discarded fragment '.repeat(12)
  },e=>events.push(e),new AbortController().signal)
  compose.teach=async(kind,input,file,limit,ctrl,progress,prefix)=>{
    calls.push([kind,limit])
    assert.ok(gen.busy)
    assert.ok(ctrl.signal)
    assert(!prefix)
    assert.doesNotMatch(input,/discarded fragment/)
    if(kind==='dialogue'){
      progress('list in progress')
      assert.doesNotMatch(input,/minimal 4 kali/)
      return 'Kapal berlayar di laut.'
    }
    assert.match(input,/Kapal berlayar di laut/)
    assert.match(input,/Pakai huruf “K” minimal 4 kali/)
    progress('Di')
    return 'Di dekat karang ada ikan kecil.'
  }
  await ask('Ceritakan tentang pantai. Pakai huruf “K” minimal 4 kali.')
  assert.deepEqual(calls,[['dialogue',384],['writing',384]])
  assert.equal(events.at(-1).first.text,'Di dekat karang ada ikan kecil.')
  assert.doesNotMatch(JSON.stringify(events),/list in progress|kapal|laut/i)
  assert(!gen.busy)
})

test('a literal minimum for one letter can be counted without marking the content correct',async()=>{
  const {letterGoal,letterUses,repeatsAtEnd}=await import('../public/repetition.mjs')
  for(const [text,letter,n] of [
    ['Please make sure the letter “J” appears at least 20 times.','j',20],
    ['La letra t debe aparecer al menos 4 veces.','t',4],
    ['La lettre É doit apparaître au moins 3 fois.','é',3],
    ['Der Buchstabe F muss mindestens 5 mal vorkommen.','f',5],
    ['A letra d deve aparecer pelo menos 4 vezes.','d',4],
    ['文字「か」を少なくとも3回','か',3],['글자 가를 최소 12번','가',12],
    ['字母「Y」至少出现8次','y',8],['Huruf “X” harus muncul setidaknya 12 kali.','x',12]
  ]){
    const goal=letterGoal(text)
    assert.equal(goal?.minimum,n,text)
    assert.equal(goal.letter,letter,text)
    assert.ok(text.includes(goal.clause))
    assert.equal(letterUses(letter.repeat(2)+' '+letter.toUpperCase(),goal),3)
  }
  assert.equal(letterUses('e\u0301tÉ',{letter:'é'}),2)
  for(const prompt of ['Write a letter to my friend.', 'Use the letter A exactly 3 times',
      'Avoid the letter X at least 5 times','letter Y at least 3 times and letter Z at least 2 times',
      'Use the word workshop at least 3 times','Use the letter x at least 2.5 times',null])
    assert.equal(letterGoal(prompt),null,prompt)
  assert(repeatsAtEnd('"lll llllllllllllllllllll"'))
  assert(repeatsAtEnd('CUCUCUCUCUCUCUCUC CUCUCUC CUCUCUCUCUCU'))
  assert(repeatsAtEnd('u cat u dog u road u bay u day u art u pen u desk u map u top'))
  assert(!repeatsAtEnd('An envoi. Another song. A third copy of the letter l.'))
})

test('a clipped or repeating letter edit cannot replace a complete new answer',async t=>{
  const {compose}=fresh(t)
  const replay=secondRead(compose)
  const good='The evening train passes the quiet station.'
  for(const clipped of [true,false]){
    const shown=[],events=[]
    compose.teach=async(kind,input,file,limit,ctrl,progress,prefix,usage)=>{
      shown.push(input)
      if(kind==='dialogue'){
        Object.assign(usage,{tokens:11,clipped:false})
        return good
      }
      Object.assign(usage,{tokens:clipped?384:110,clipped})
      return clipped?'Jazz and joy began just as the jubilee came to a':'j '.repeat(30)
    }
    await replay.draft({task:'brief',prompt:'Tell me about the train. Use the letter j at least 5 times.',
      restart:true,text:'residue '.repeat(42),limit:384,rules:{letterCase:'lower'}},event=>events.push(event),new AbortController().signal)
    assert.equal(shown.length,2)
    assert.match(shown[0],/lowercase/)
    assert.match(shown[1],/letter j at least 5 times/)
    assert.doesNotMatch(shown.join(' '),/residue/)
    const answer=events.at(-1).first
    assert.equal(answer.text,good)
    assert.equal(answer.tokens,11)
    assert.equal(answer.clipped,false)
    assert.equal(answer.stats.failed,1)
  }
})

test('an explicit wait uses the same draft model, sends nothing while hidden and can be cancelled',async()=>{
  const {draftTarget,waitForDraft}=await import('../public/draft-turn.mjs')
  const lab={teacher:true,model:true,busy:false,tasks:{writing:{pack:true,selected:9,'agent:Pip':7}}}
  const request={mode:'agent:Pip',task:'writing',target:7,repair:true}
  assert.equal(draftTarget(lab,'writing','agent:Pip'),7)
  assert.equal(draftTarget(lab,'writing','selected'),9)
  assert.equal(draftTarget(lab,'writing','trial'),null)
  assert.equal(draftTarget(lab,'reading','base'),null)
  assert.equal(draftTarget(lab,'writing','base'),'base')
  assert.equal(draftTarget(lab,'writing','echo'),'echo')
  const ctrl=new AbortController()
  let turns=0,reads=0
  const opts={visible:()=>turns>0,pause:async()=>{turns++}}
  const ready=await waitForDraft(request,ctrl.signal,async()=>{
    reads++
    return turns===1?{...lab,busy:true}:lab
  },opts)
  assert.equal(ready,lab)
  assert.deepEqual([turns,reads],[2,2])
  await assert.rejects(waitForDraft({...request,target:6},ctrl.signal,async()=>lab,opts),/changedModel/)
  await assert.rejects(waitForDraft(request,ctrl.signal,async()=>({...lab,teacher:false}),opts),/changedModel/)
  let elapsed=0
  await assert.rejects(waitForDraft(request,ctrl.signal,async()=>{elapsed=901000;return lab},
    {...opts,now:()=>elapsed}),/expiredWait/)
  const pending=waitForDraft(request,ctrl.signal,async()=>({...lab,busy:true}),{visible:()=>true})
  await Promise.resolve()
  ctrl.abort()
  await assert.rejects(pending,{name:'AbortError'})
  await assert.rejects(waitForDraft(request,ctrl.signal,async()=>{reads++;return lab},opts),{name:'AbortError'})
  assert.equal(reads,2)
})

test('small models constrain requested JSON names and types without supplying values to the decoder',async t=>{
  const {gen,draft,messages}=fresh(t)
  const prompt='Title: Sea glass\nCount: 708\nWrite an object.'
  const fields={json:true,keys:['art"title','n'],numbers:['n'],from:['Title','Count']}
  const text=JSON.stringify({'art"title':'Sea glass',n:708})
  let masked=true
  gen.run=async args=>{
    assert.equal(args[0],'structure')
    assert(!args.includes('--prose'))
    const row=JSON.parse(readFileSync(args[args.indexOf('--prompts')+1]))
    assert.match(row.prompt,/Sea glass/)
    assert.deepEqual(row.columns,[{key:'art"title',type:'string'},{key:'n',type:'number'}])
    assert.doesNotMatch(JSON.stringify(row.columns),/708|Sea glass/)
    return {predictions:[text],tokens:[15],structured:masked}
  }
  await draft({mode:'base',rules:fields,prompt})
  const first=messages.at(-1).first
  assert.equal(first.structured,true)
  assert.equal(first.stats.failed,0)
  masked=false
  await draft({mode:'base',rules:fields,prompt})
  assert(!messages.at(-1).first.structured)
  assert.equal(messages.at(-1).first.checksOnly,true)
  // Applying only a post-generation check or continuing a draft cannot
  // claim a structured prefix.
  gen.run=async args=>{
    assert.equal(args[0],'predict')
    const row=JSON.parse(readFileSync(args[args.indexOf('--prompts')+1]))
    assert.equal(row.columns,undefined)
    return {predictions:['{}'],tokens:[2]}
  }
  await draft({mode:'base',rules:{json:true},prompt})
  await draft({mode:'base',rules:fields,prompt,prefix:'{'})
  assert(!messages.at(-1).first.structured)
  assert.deepEqual(readdirSync(gen.root),[])
})

test('a copy mismatch shows the supplied field and the actual scalar even when the object parses',()=>{
  const rules=validateRules({json:true,keys:['work','year'],numbers:['year'],from:['Title','Date']})
  const input='Title: <a> 星, M\nDate: 2017\nAcquired: 2019'
  const check=answer=>inspectDraft(answer,rules,false,input).checks.filter(item=>item.id==='copiedField')
  const failures=check('{"work":" <a> 星, M","year":2019}')
  assert.deepEqual(failures.map(item=>item.copy),[
    {source:'<a> 星, M',received:' <a> 星, M'},{source:'2017',received:2019}])
  const corrected=check('{"work":"<a> 星, M","year":2017}')
  assert(corrected.every(item=>item.ok&&item.copy===undefined))
  for(const invalid of ['[]','no','{"work":7,"work":"x","year":2020}'])
    assert(check(invalid).every(item=>!item.ok&&item.copy===undefined))
  assert.equal(check('{"work":{"value":"Dan"}}')[0].copy.received,null)
  assert.equal(check('{"work":"Test"}')[1].copy.received,null)
})

test('a clean object and faithful field copies get independent totals',async()=>{
  const {checkTotals}=await import('../public/draft-view.mjs')
  const rules=validateRules({json:true,keys:['work','year'],numbers:['year'],from:['Title','Date']})
  const input='Title: M.\nDate: 2017'
  const test=text=>checkTotals(inspectDraft(text,rules,false,input).checks)
  assert.equal(test('{"work":"N","year":2017}'),'JSON 3 / 3  ·  copiedField 1 / 2')
  assert.equal(test('{"work":"M.","year":"2017"}'),'JSON 2 / 3  ·  copiedField 2 / 2')
  const trans=key=>key==='copiedField'?'Salinan persis':'tes'
  assert.equal(checkTotals(inspectDraft('{}',rules,false,input).checks,trans),'JSON 1 / 3  ·  Salinan persis 0 / 2')
  assert.equal(checkTotals([{id:'word',ok:true}]),'')
  assert.equal(checkTotals([]),'')
  assert.equal(checkTotals([{id:'json',ok:true}]),'')
  assert.equal(checkTotals([{id:'json',ok:true},{id:'copiedField',ok:true},{id:'avoid',ok:false}]),
    'JSON 1 / 1  ·  copiedField 1 / 1  ·  checks 0 / 1')
})

test('a source record can be downloaded separately from the original failed draft',async()=>{
  const {sourceRecord}=await import('../public/draft-view.mjs')
  const rules=validateRules({json:true,keys:['work','year','code'],numbers:['year'],from:['Title','Built','ID']})
  const source='Title: "Moon" </pre> 🍃\nBuilt: 1984\nID： 0004'
  const typed={work:'"Moon" </pre> 🍃',year:1984,code:'0004'}
  for(const text of ['{"work":"Moon","year":"1984","code":4}','{"year":2017,"code":[]}',
    JSON.stringify({...typed,year:'1984'}),JSON.stringify({code:typed.code,...typed}),
    '{"work":{"nested":7},"year":null,"x":"do not copy this"}']){
    const checks=inspectDraft(text,rules,false,source).checks
    const saved=structuredClone(checks)
    const rebuilt=sourceRecord(rules,text,checks)
    assert.equal(rebuilt,JSON.stringify(typed,null,2))
    assert.deepEqual(JSON.parse(rebuilt),typed)
    assert.deepEqual(checks,saved)
    assert(inspectDraft(rebuilt,rules,false,source).checks.every(c=>c.ok))
    assert.equal(sourceRecord(rules,text,checks.slice(0,-1)),null)
    assert.equal(sourceRecord({...rules,from:['Name','Built','ID']},text,checks),null)
  }
  for(const text of [JSON.stringify(typed),'bad','[]','{"work":"y","work":"x"}']){
    const checks=inspectDraft(text,rules,false,source).checks
    assert.equal(sourceRecord(rules,text,checks),null)
  }
  assert.equal(sourceRecord(null,'',[]),null)
})

test('a source record preserves key order and declines ambiguous number conversions',async()=>{
  const {sourceRecord}=await import('../public/draft-view.mjs')
  const rules=validateRules({json:true,keys:['2','1','__proto__'],from:['Tag','Value','Unit'],numbers:['1']})
  const rebuild=val=>sourceRecord(rules,'{}',inspectDraft('{}',rules,false,'Tag: Z\nValue: '+val+'\nUnit: X').checks)
  assert.equal(rebuild('-54'),'{\n  "2": "Z",\n  "1": -54,\n  "__proto__": "X"\n}')
  assert.equal(Object.hasOwn(JSON.parse(rebuild('0')),'__proto__'),true)
  for(const number of ['-0','0004','+10','1.0','1E3','1+1','9007199254740992','１２'])
    assert.equal(rebuild(number),null)
})
