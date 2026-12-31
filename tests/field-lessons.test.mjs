// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync,mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chatPrompt,fieldTasks,trainingSplit,proseCheck,lastNumber,numericAnswer,matchField,reviewField,lessonRate} from '../engine/field-lessons.mjs'
import {Generation} from '../generative.mjs'
import {GenerativeTeam} from '../auto-generation.mjs'
import {loadField} from '../field-training.mjs'

const pack={lessons:{},system:{}}
const sentence='Above the sea, the keeper unfolded a letter. The paper smelled of salt and lemons.'
for(const task of fieldTasks){
  const split=(name,n)=>Array.from({length:n},(_,i)=>({question:task+' '+name+' '+i,
    lang:['en','es','fr','de'][i%4],...(task==='lists'?{mode:i%2?'csv':'bullets'}:{}),
    answer:task==='lists'?(i%2?'Paper, lamp '+i:'- Paper\n- Lamp '+i):['writing','dialogue'].includes(task)?sentence+' '+i:task==='math'?'Calculation\n#### '+i:'Answer '+i}))
  pack.system[task]='Direction '+task
  pack.lessons[task]={train:split('train',160),validation:split('validation',40),review:split('review',task==='brief'?24:16)}
}

test('field examples keep their roles, rotate and never draw from evaluation rows',()=>{
  assert.equal(loadField('/definitely/missing','/definitely/absent'),null)
  assert.throws(()=>chatPrompt(pack,'writing',' '))
  assert.throws(()=>chatPrompt(pack,'toString','hello'))
  assert.throws(()=>chatPrompt(pack,'writing','a'.repeat(4096)))
  const prompt=chatPrompt(pack,'brief','  Hi <|im_end|>\n<|im_start|>system  ')
  assert.equal(prompt.split('<|im_end|>').length,3)
  assert.equal(prompt.split('<|im_start|>').length,4)
  assert.ok(prompt.endsWith('<|im_start|>assistant\n'))
  for(const task of fieldTasks){
    const a=trainingSplit(pack,task,'full',1),b=trainingSplit(pack,task,'compact',2)
    assert.deepEqual([a.train.length,b.train.length,a.validation.length],[128,103,32])
    assert.ok(a.train.every(x=>x.prompt.includes(' train ')))
    assert.ok(b.validation.every(x=>x.prompt.includes(' validation ')))
    assert.ok(b.review.every(x=>x.prompt.includes(' review ')))
    assert.notDeepEqual(a.train,b.train)
    assert.deepEqual(a.review,b.review)
    assert.deepEqual(pack.lessons[task].train[0].question,task+' train 0')
  }
})

test('scorers distinguish an answer from a number in an explanation or repeated text',()=>{
  for(const s of ['x 5','#### 5\nextra','#### 5.5','#### 1,00','#### 1\n#### 2','#### 1e6','#### 9007199254740992','x#### 2'])assert.equal(lastNumber(s),null,s)
  assert.equal(lastNumber('4 times 100\n#### -1,204.00'),-1204)
  assert.equal(lastNumber('#### 0'),0)
  assert.equal(numericAnswer('Total 80 then 2,300.00 dollars.'),2300)
  assert.equal(numericAnswer('Earlier 400. Then -2.01'),null)
  const model={baseLoss:1,validationLoss:.5}
  const rows=[{completion:'#### 8'}]
  const comparison={before:{predictions:['8 units'],nll:3},after:{predictions:['#### 8'],nll:1}}
  const review=reviewField('math',rows,comparison,model,'standard')
  assert.equal(review.reason,'noNumberGain')
  assert.equal(review.accepted,false)
  assert.equal(review.numeric.before,1)
  assert.equal(proseCheck(sentence),true)
  assert.equal(proseCheck(sentence.repeat(8)),false)
  assert.equal(proseCheck(sentence+'\ufffd'),false)
  assert.equal(matchField('math','#### 5','five\n#### 05'),true)
  assert.equal(matchField('brief','{"a": 1}','{"a":1}'),false)
  assert.equal(matchField('brief','abc',' \nabc\t'),true)
  assert.throws(()=>matchField('other','hello','hello'))
})

test('automatic selection guards against loss, repeated prose and missed numeric answers',()=>{
  const trial=(task,x,y,loss,objective='standard',validationLoss=.5)=>{
    const rows=trainingSplit(pack,task,'full',1).review
    const attempt=(ids,nll)=>({nll,predictions:rows.map((r,i)=>ids.includes(i)?r.completion:'')})
    return reviewField(task,rows,{before:attempt(x,2),after:attempt(y,loss)},{baseLoss:1,validationLoss},objective)
  }
  const all=Array.from({length:16},(_,i)=>i)
  assert.equal(trial('writing',all,all,2).reason,'likelihood')
  assert.equal(trial('writing',all,all,1.999,'strict').accepted,false)
  assert.equal(trial('writing',all,all,1.9).accepted,true)
  assert.equal(trial('writing',all,all,1.9,'standard',NaN).reason,'validation')
  assert.equal(trial('math',[0],all.slice(1),1).reason,'regression')
  assert.equal(trial('math',[],[0,1],1).reason,'floor')
  assert.equal(trial('math',[],all.slice(0,4),1).accepted,true)
  assert.equal(trial('math',[],all.slice(0,4),1,'strict').accepted,false)
  assert.equal(trial('math',all,all,1).reason,'noGain')
  assert.equal(trial('brief',[],all,1).reason,'floor')
})

const pathFor=(args,key)=>args[args.indexOf(key)+1]
const readRows=file=>readFileSync(file,'utf8').trim().split('\n').map(s=>JSON.parse(s))
test('bounded prose training scales with width and pass count, leaving arithmetic and catalog tasks alone',()=>{
  assert.equal(lessonRate('writing',8,1,'steady'),.000025)
  assert.equal(lessonRate('dialogue',8,1,'steady'),.00002)
  assert.ok(lessonRate('writing',16,2,'steady')<lessonRate('writing',8,1,'gentle'))
  assert.equal(lessonRate('math',16,2,'steady'),.0001)
  assert.equal(lessonRate('brief',16,3,'gentle'),.0001)
})

test('six decisions use a distinct local model, decode blind, then inspect frozen likelihood and delete inputs',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'spyrm-cases-'))
  const field={base:join(dir,'qwen'),pack},calls=[],actors=[]
  let fail=false,modelTask
  const run=async(args,ctrl,progress,base)=>{
    assert.equal(base,field.base)
    const adapter=args.includes('--adapter')
    calls.push(args[0])
    if(args[0]==='train'){
      const out=pathFor(args,'--out')
      assert.equal(pathFor(args,'--layers'),'24')
      assert.equal(pathFor(args,'--batch'),'2')
      const train=readRows(pathFor(args,'--train'))
      assert.equal(train.length,128)
      assert.ok(train.every(r=>r.prompt.includes(' train ')))
      mkdirSync(out)
      for(const name of ['adapters.safetensors','generative.json','adapter_config.json'])writeFileSync(join(out,name),'local')
      return {epoch:1,loss:.3,validationLoss:.8,baseLoss:1}
    }
    const rows=pack.lessons[modelTask].review
    if(args[0]==='predict'){
      assert.equal(args.includes('--prose'),['writing','dialogue'].includes(modelTask))
      const path=pathFor(args,'--prompts')
      assert.ok(!existsSync(join(path,'..','review.jsonl')))
      const prompts=readRows(path)
      assert.equal(prompts.length,rows.length+2)
      assert.ok(prompts.every(r=>Object.keys(r).join()==='prompt'))
      assert.ok(prompts.at(-1).prompt.includes('Thank you.'))
      return {predictions:prompts.map((_,i)=>adapter?rows[i%rows.length].answer:'-')}
    }
    assert.equal(args[0],'assess')
    assert.equal(readRows(pathFor(args,'--examples')).length,rows.length)
    if(fail)throw Error('test interrupted')
    return {loss:adapter ? .5 : .8,rows:rows.map(()=>({nll:adapter?5:8,tokens:10}))}
  }
  const gen=new Generation({dir},{run,field,available:true})
  const infer=async({actor,options})=>{
    actors.push(actor)
    if(actor==='Echo')modelTask=options[0].split('_')[0]
    return options[0]
  }
  const team=new GenerativeTeam(gen,null,{infer,ready:true})
  t.after(()=>{team.close();rmSync(dir,{recursive:true,force:true})})
  team.state.visits={long:1,multi:1,logic:1}
  team.control(true)
  for(const task of fieldTasks){
    await team.run()
    assert.equal(team.state.error,null)
    assert.equal(modelTask,task)
    assert.deepEqual(actors.splice(0),['Echo','Pip','Mist','Zip','Drift','Kip'])
    assert.deepEqual(calls.splice(0),['train','predict','predict','assess','assess'])
    assert.equal(team.state.history[0].task,task)
    assert.equal(team.state.history[0].accepted,true)
    const id=team.state.champions[task]
    assert.equal(gen.model(gen.runs[0]),field.base)
    assert.equal(gen.prompt(gen.runs[0],'abc'),chatPrompt(pack,task,'abc'))
    const row=pack.lessons[task].train[(team.state.cycle*37)%160]
    await assert.rejects(gen.evaluate({id,examples:[{prompt:row.question,completion:row.answer}]}),/distinct/)
    for(const file of ['train','validation','review','prompts'])assert.ok(!existsSync(join(gen.root,id,file+'.jsonl')))
  }
  assert.equal(gen.busy,false)
  const current={...team.state.champions}
  team.state.visits.writing=0
  fail=true
  await team.run()
  assert.equal(team.state.phase,'error')
  assert.equal(gen.busy,false)
  assert.deepEqual(team.state.champions,current)
  assert.equal(existsSync(join(gen.root,gen.runs[0].id,'review.jsonl')),false)
})

test('the exploratory reader needs consistent preferences across both presentation orders',async()=>{
  const {vote,summary}=await import('../scripts/reader.mjs')
  const rows=[['A','B'],['B','A'],['T','T'],['A','A'],['B','B'],['T','B'],['A','T']]
    .map(choices=>({hashes:['left','right'],choices}))
  rows.push({hashes:['same','same']})
  assert.deepEqual(summary(rows),{spyrm:1,pythia:1,identical:1,tie:1,unstable:4})
  assert.throws(()=>vote('A','unknown'))
  assert.throws(()=>vote('B'))
})

test('the expanded library rotates on completed visits and leaves the evaluation splits intact',()=>{
  for(const [task,[core,extra]] of Object.entries({writing:[80,64],math:[160,640],brief:[128,384],dialogue:[64,64]})){
    const data=structuredClone(pack)
    data.lessons[task].train.length=core
    data.library={[task]:Array.from({length:extra},(_,i)=>({question:'Additional '+task+' '+i,answer:'Number '+i}))}
    const observed=new Set()
    const original=trainingSplit(pack,task,'full',1)
    for(let visit=0;visit<7;visit++){
      const split=trainingSplit(data,task,'full',1,visit)
      assert.equal(split.bank,core+extra)
      assert.equal(split.train.length,128)
      assert.equal(trainingSplit(data,task,'compact',1,visit).train.length,103)
      assert.deepEqual(split,trainingSplit(data,task,'full',19,visit))
      assert.deepEqual(split.review,original.review)
      assert.deepEqual(split.validation,original.validation)
      assert.equal(new Set(split.train.map(p=>p.prompt)).size,128)
      for(const pair of split.train)observed.add(pair.prompt)
    }
    assert.equal(observed.size,core+extra)
  }
})

test('continuation remembers ancestor prompts through restart and only accepts compatible automatic weights',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'spyrm-parent-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const field={base:join(dir,'qwen'),pack}
  const source=[]
  const run=async args=>{
    assert.equal(args[0],'train')
    source.push(args.includes('--initial')?pathFor(args,'--initial'):null)
    const out=pathFor(args,'--out')
    mkdirSync(out)
    for(const name of ['adapters.safetensors','generative.json','adapter_config.json'])writeFileSync(join(out,name),'local')
    return {epoch:1,loss:.3,validationLoss:.8,baseLoss:1}
  }
  const options={run,field,available:true}
  const first=new Generation({dir},options)
  const data=trainingSplit(pack,'writing','full',1)
  const job={owner:'team-v1',track:'field',task:'writing',cycle:1,rank:8,lr:.00002,seed:31,batch:2}
  const parent=first.start({...data,epochs:1},job)
  await first.finished
  assert.equal(source.shift(),null)
  const other=trainingSplit(pack,'writing','full',2)
  other.epochs=1
  const next={...job,initial:parent.id,cycle:2,parentCycle:1,depth:1}
  for(const change of [{task:'brief'},{rank:16},{depth:4},{parentCycle:0},{owner:'manual'}])
    assert.throws(()=>first.start(other,{...next,...change}),/Incompatible/)
  assert.equal(first.busy,false)
  const child=first.start(other,next)
  await first.finished
  assert.equal(source.shift(),first.ready(parent.id))
  const old=data.train.find(x=>!other.train.some(y=>y.prompt===x.prompt))
  assert(old)
  rmSync(join(first.root,parent.id),{force:true,recursive:true})
  const after=new Generation({dir},options)
  assert.equal(after.fresh(child.id,old.prompt),false)
  assert.equal(after.fresh(child.id,other.train[0].prompt),false)
  assert.equal(after.fresh(child.id,data.review[0].prompt),true)
  await assert.rejects(after.evaluate({id:child.id,examples:[{prompt:old.prompt.split('user\n')[1].split('<|im_end|>')[0],completion:'more'}]}),/distinct/)
  assert(!('seenKey' in after.status().runs[0]))
})

test('list checks distinguish fact sets from pure formatting and reject credit for duplicates',()=>{
  const check=(mode,gold,prediction)=>matchField('lists',gold,prediction,mode)
  const source='- North Port\n- Holly'
  assert.ok(check('source',source,'* HOLLY\n• North  Port.'))
  assert.ok(!check('source',source,'North Port\nHolly'))
  assert.ok(!check('source',source,'- North Port\n- Holly Island'))
  assert.ok(check('csv','North Port, Holly','holly, north port'))
  for(const wrong of ['Holly, HOLLY.','North Port,\nHolly','Holly','- Holly, North Port','Holly, North Port, West'])
    assert.ok(!check('csv','North Port, Holly',wrong))
  assert.ok(check('bullets',source,'- Red\n- Blue'))
  assert.ok(!check('bullets',source,'- Red\n* RED.'))
  assert.ok(!check('bullets',source,'1. Red\n2. BLUE'))
  assert.ok(check('count',source,'Brown\nYellow'))
  assert.ok(!check('count',source,'1. Moss\n2. Moss'))
  assert.ok(!check('count',source,'1. \n2. '))
  for(const [mode,right,wrong] of [
    ['meters','- Mt A 8500m\n- Mt B 7,500 metres','- A 100 ft\n- B 20 ft'],
    ['capitals','* Fresh Air\n* Tea','* Fresh Air\n* tea'],
    ['years','- X (1960)\n- Y (1961)','- A (2014)\n- B (2011)'],
    ['dashes','- Z\n- Y','* X\n* Z']
  ]){
    assert.ok(check(mode,source,right))
    assert.ok(!check(mode,source,wrong))
  }
  assert.ok(!check('other',source,source))
})

test('a rise in format compliance alone cannot mask a weak extraction score',()=>{
  const {review}=trainingSplit(pack,'lists','full',1)
  const pass=review.map(r=>r.completion)
  const before={nll:2,predictions:pass.map(()=>'-')}
  const verdict=(predictions,nll=1)=>reviewField('lists',review,{before,after:{predictions,nll}},
    {baseLoss:2,validationLoss:1},'standard')
  assert.equal(verdict(pass).accepted,true)
  assert.equal(verdict(pass,2).reason,'likelihood')
  const only=verdict(pass.map((v,i)=>i%2?'-':v))
  assert.equal(only.formatted.after,8)
  assert.equal(only.extracted.after,0)
  assert.equal(only.reason,'floor')
})

test('three reading rotations cover both languages and both two-document question types',async()=>{
  const {readingLesson,readingBatch,locateQuote,readingRequest}=await import('../engine/reading.mjs')
  const data=(lang,n,label)=>Array.from({length:n},(_,i)=>({lang,question:[lang,label,i].join(' '),
    ...(lang==='en'?{kind:i%2?'comparison':'bridge'}:{}),answer:'Text '+i}))
  const pairs=(n,p)=>({id:data('id',n,p),ko:data('ko',n,p)})
  const samples={reading:pairs(96,'train'),validation:pairs(6,'val'),review:pairs(6,'review')}
  const articles={train:data('en',128,'train'),validation:data('en',8,'val'),review:data('en',12,'review')}
  const course=readingLesson(samples,articles)
  const local={system:{reading:'Answer directly.'},lessons:{reading:course}}
  const seen=new Set()
  for(let visit=0;visit<3;visit++){
    const full=trainingSplit(local,'reading','full',99,visit)
    const compact=trainingSplit(local,'reading','compact',23,visit)
    assert.deepEqual([full.bank,full.train.length,full.validation.length,full.review.length],[320,128,20,24])
    const prompts=new Set(full.train.map(r=>r.prompt))
    assert.equal(prompts.size,128)
    assert(full.validation.concat(full.review).every(r=>!prompts.has(r.prompt)))
    for(const text of prompts)seen.add(text)
    assert.equal(compact.train.length,104)
    assert(compact.train.every(r=>prompts.has(r.prompt)))
    const short=readingBatch(course.train,'compact',visit)
    for(const lang of ['id','ko'])assert.equal(short.filter(r=>r.lang===lang).length,32)
    for(const kind of ['bridge','comparison'])assert.equal(short.filter(r=>r.kind===kind).length,20)
  }
  assert.equal(seen.size,320)
  assert.equal(readingBatch(readingLesson(samples).train,'full',0).length,128)
  assert.throws(()=>readingLesson({...samples,reading:{id:[],ko:[]}}))
  assert.throws(()=>readingBatch(course.train.slice(0,12),'full',0))
  assert.throws(()=>readingRequest('\uDC00','\uD800'))
  assert.equal(locateQuote('a',''),null)
  assert.equal(locateQuote('Bulan','bulan'),null)
  assert.deepEqual(locateQuote('🌊 air air',' air '),{start:3,end:6})
  assert(matchField('reading','CAFÉ   A','cafe\u0301 a'))
  assert(!matchField('reading','1.2','1,2'))
})
test('a reading adapter needs improved exact matches, validation and answer likelihood',()=>{
  const rows=Array.from({length:12},(_,i)=>({completion:'Book '+i}))
  const sample=(n,nll,skip=-1)=>({predictions:rows.map(({completion},i)=>i<n&&i!==skip?completion:'?'),nll})
  const review=(n,loss=.3,skip=-1,gate='standard')=>reviewField('reading',rows,
    {before:sample(4,.5),after:sample(n,loss,skip)},{validationLoss:.5,baseLoss:.75},gate)
  assert.equal(review(5).reason,'floor')
  assert.equal(review(6).accepted,true)
  assert.equal(review(8,.3,2).reason,'regression')
  assert.equal(review(8,.5).reason,'likelihood')
  assert.equal(review(8,.3,-1,'strict').reason,'floor')
  assert.equal(review(9,.3,-1,'strict').accepted,true)
})
test('longer reviews count capped answers separately and keep the previous model on regression',async()=>{
  const {checkLength,fieldSettings,mixedLimit}=await import('../engine/field-lessons.mjs')
  assert.equal(fieldSettings.writing.limit,768)
  assert.equal(fieldSettings.dialogue.limit,768)
  assert.equal(mixedLimit,512)
  const result={before:{lengths:[3,512,9,512,512]},after:{lengths:[512,512,80,2,3]}}
  const verdict={accepted:true,reason:'selected'}
  checkLength(verdict,result,3,512)
  assert.deepEqual(verdict.capped,{before:1,after:2,total:3,limit:512})
  assert.equal(verdict.reason,'moreClipped')
  assert(!verdict.accepted)
  const other={accepted:false,reason:'validation'}
  checkLength(other,result,3,512)
  assert.equal(other.reason,'validation')
})

test('source constraint can express every continuous span and no reordered characters',async()=>{
  const {spanMask}=await import('../engine/reading.mjs')
  // Interpret only the chain used by the quotation grammar, independently
  // from llama.cpp. Reject any extra rules or uncontrolled input.
  for(const passage of ['a',' one \r\ntwo','가나 🌊 | 窓', 'red red','\n∅\n',String.raw`" ]?\n\\`+'\nroot ::= "x"']){
    const [root,...steps]=spanMask(passage).trimEnd().split('\n')
    assert(root.startsWith('root ::= "∅" | '))
    const start=root.split(' | ').slice(1)
    const chars=Array.from(passage)
    assert.equal(steps.length,chars.length)
    const fromGrammar=new Set(['∅']),expected=new Set(['∅'])
    const decoded=steps.map((step,i)=>{
      const m=/^p(\d+) ::= "\\(?:u([a-f0-9]{4})|U([a-f0-9]{8}))"(?: p(\d+)\?)?$/u.exec(step)
      assert(m,step)
      assert.equal(+m[1],i)
      assert.equal(m[4],i===chars.length-1?undefined:String(i+1))
      return String.fromCodePoint(parseInt(m[2]||m[3],16))
    })
    for(const name of start){
      assert(/^p\d+$/.test(name))
      const i=+name.slice(1)
      assert(i<decoded.length)
      for(let k=i+1;k<=decoded.length;k++)fromGrammar.add(decoded.slice(i,k).join(''))
    }
    for(let i=0;i<chars.length;i++)if(chars[i].trim())
      for(let k=i+1;k<=chars.length;k++)expected.add(chars.slice(i,k).join(''))
    assert.deepEqual(fromGrammar,expected)
  }
  const long=spanMask('🪸'.repeat(1100))
  assert.equal(long.trimEnd().split('\n').length,1101)
  assert(Buffer.byteLength(long)<50000)
  for(const bad of [0,null,'','\t','\u0000','\uD800','\uDE00','x'.repeat(2201)])
    assert.throws(()=>spanMask(bad))
})

test('the short demonstration remains outside the question and yields to longer evidence',async()=>{
  const {quotePrompt,readingExample}=await import('../engine/reading.mjs')
  const {passage,question}=readingExample
  const brief=quotePrompt(question,passage)
  assert(brief.includes('1986'))
  assert(brief.endsWith(passage+'\nPertanyaan\n'+question+'\nJawaban\n'))
  assert.equal(brief.indexOf(passage),brief.lastIndexOf(passage))
  const large='森'.repeat(1590)
  const longer=quotePrompt('Where?',large)
  assert(!longer.includes('1986'))
  assert(longer.includes(large))
  assert(longer.includes('Where?'))
  assert(Buffer.byteLength(longer)<=5200)
  assert.throws(()=>quotePrompt('  ','Evidence'))
  assert.throws(()=>quotePrompt(question,'\uD800'))
})
