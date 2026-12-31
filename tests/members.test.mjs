// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {members,focus,memberSplit,memberVerdict,hasMembers} from '../engine/members.mjs'
import {memberRates,nextMember} from '../member-training.mjs'
import {fieldTasks} from '../engine/field-lessons.mjs'
import {GenerativeTeam} from '../auto-generation.mjs'
import {Generation} from '../generative.mjs'
import {Composer} from '../compose.mjs'
import {researchFrame,projection} from '../broadcast/research.mjs'
const pack={format:1,lessons:{},system:{}}
for(const task of fieldTasks){
  const split=(name,count)=>Array.from({length:count},(_,i)=>({
    key:task+'-'+name+'-'+i,lang:['en','fr','de','es'][i%4],question:name+' private question '+task+' '+i,
    answer:task==='math'?'#### '+i:task==='brief'?String(i):task==='lists'?'ink, lake '+i:'I wrote a note to the crew as the ship left the harbor.',
    ...(task==='lists'?{mode:'csv'}:{})
  }))
  pack.system[task]=task
  pack.lessons[task]={train:split('train',128),validation:split('validation',16),review:split('review',16)}
}
const prediction=(rows,pass,nll)=>({nll,predictions:rows.map(r=>pass?r.completion:'—'),losses:rows.slice(0,-2).map(()=>({tokens:1,nll}))})

test('each member trains on five subjects without sharing examples with peers in the same round',()=>{
  assert(!hasMembers(null))
  assert(!hasMembers({...pack,format:2}))
  assert(hasMembers(pack))
  const all=new Set(),visits={}
  for(const [i,name] of members.entries()){
    const d=memberSplit(pack,name,0)
    assert.equal(d.train.length,100)
    assert.equal(d.validation.length,20)
    assert.equal(d.review.length,20)
    assert.equal(d.probes.length,2)
    assert.equal(Object.keys(d.counts).length,5)
    for(const {prompt} of d.train){
      assert.match(prompt,/train private question/)
      assert(!all.has(prompt))
      all.add(prompt)
    }
    const next=memberSplit(pack,name,1)
    assert.notDeepEqual(next.train,d.train)
    assert.deepEqual(next.review,d.review)
    assert.deepEqual(next.validation,d.validation)
    visits[name]=1
    assert.equal(nextMember(fieldTasks,members,visits),null)
    const complete={...visits,...Object.fromEntries(fieldTasks.map(t=>[t,1]))}
    assert.equal(nextMember(fieldTasks,members,complete),members[i+1]??null)
  }
  assert.equal(all.size,600)
  assert.throws(()=>memberSplit(pack,'unknown',1))
  assert.throws(()=>memberSplit(pack,'Echo',-1))
})

test('a member is held if a different subject backslides even when the focus task improves',()=>{
  const s=memberSplit(pack,'Drift',0),rows=[...s.review,...s.probes]
  const model={baseLoss:2,validationLoss:1}
  const a=prediction(rows,false,2),b=prediction(rows,true,1)
  const grade=()=>memberVerdict('Drift',s,{before:a,after:b},model)
  assert.equal(grade().accepted,true)
  b.losses[7].nll=6
  assert.equal(grade().reason,'likelihood')
  b.losses[7].nll=1
  a.predictions[8]='0'
  b.predictions[8]='1'
  assert.equal(grade().parts.math.lost,1)
  assert.equal(grade().reason,'regression')
  b.predictions[8]='answer 0'
  a.predictions[21]=rows[21].completion
  b.predictions[21]='cut'
  assert.equal(grade().reason,'probe')
})

test('personal training and the feed retain only the appropriate role and aggregate metrics',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'spyrm-mix-'))
  const get=(args,k)=>args[args.indexOf(k)+1]
  const read=f=>readFileSync(f,'utf8').trim().split('\n').map(s=>JSON.parse(s))
  let split
  const run=async(args,ctrl,progress,base)=>{
    assert.equal(base,'private-model')
    if(args[0]==='train'){
      assert.equal(get(args,'--layers'),'24')
      assert.equal(read(get(args,'--train')).length,100)
      const out=get(args,'--out')
      mkdirSync(out)
      for(const n of ['adapters.safetensors','adapter_config.json','generative.json'])writeFileSync(join(out,n),'model')
      return {epoch:1,steps:50,baseLoss:2,validationLoss:1,loss:1}
    }
    const rows=[...split.review,...split.probes],pass=args.includes('--adapter')
    const result=prediction(rows,pass,pass?1:2)
    if(args[0]==='predict'){
      const blind=read(get(args,'--prompts'))
      assert(blind.every(x=>Object.keys(x).join()==='prompt'))
      assert.equal(blind.length,22)
      const written=rows.flatMap((r,i)=>['writing','dialogue'].includes(r.task)?[String(i)]:[])
      assert.deepEqual(args.flatMap((arg,i)=>arg==='--prose-row'?[args[i+1]]:[]),written)
      return {predictions:result.predictions,tokens:rows.map(()=>9)}
    }
    assert.equal(read(get(args,'--examples')).length,20)
    return {rows:result.losses,loss:result.nll}
  }
  const gen=new Generation({dir},{available:true,field:{base:'private-model',pack},run})
  const team=new GenerativeTeam(gen,null,{ready:true,infer:async({actor,options})=>{
    assert.equal(actor,team.state.task)
    assert.deepEqual(options,['gentle','steady'])
    return 'gentle'
  }})
  t.after(()=>{team.close();rmSync(dir,{recursive:true,force:true})})
  team.state.visits=Object.fromEntries(team.tasks.map(k=>[k,1]))
  team.control(true)
  for(const name of members){
    split=memberSplit(pack,name,0)
    await team.run()
    assert.equal(team.state.error,null)
    const h=team.state.history[0]
    assert.equal(h.accepted,true)
    assert.equal(h.focus,focus[name])
    assert.equal(h.task,name)
    assert.equal(h.total,4)
    assert.equal(Object.keys(h.parts).length,5)
    assert.equal(gen.busy,false)
    assert.equal(team.state.champions[name],h.id)
    h.parts.writing.secret='sensitive'
    h.choices.other='sensitive'
    const frame=projection(team.state,gen.runs)
    const obj=researchFrame(Buffer.from(JSON.stringify({frame,updated:Date.now()})))
    assert.equal(obj.frame.history[0].choices[name],'gentle')
    assert.equal(obj.frame.history[0].parts.lists.total,4)
    assert(!/sensitive|private-model|private question/.test(JSON.stringify(obj)))
  }
  team.close()
  const again=new GenerativeTeam(new Generation({dir},{available:true,field:{base:'private-model',pack},run}),null,{ready:true})
  const studio=new Composer(again)
  assert.equal(Object.keys(studio.status().agents).length,6)
  for(const name of members)assert.equal(studio.status().agents['agent:'+name].selected,true)
  again.close()
})

function extendedPack(){
  const set=(lang,n,part)=>Array.from({length:n},(_,i)=>({
    lang,question:[part,lang,i].join(' '),answer:lang+' '+i
  }))
  const read=(n,part)=>({id:set('id',n,part),ko:set('ko',n,part)})
  const supplement={
    writing:set('en',48,'long'),languages:{ja:set('ja',6,'prompt'),zh:set('zh',12,'prompt'),'pt-BR':set('pt-BR',12,'prompt')},
    reading:read(96,'read'),validation:read(6,'confirm'),review:read(6,'answer')
  }
  return {...pack,supplement}
}

test('larger personal rotation fits 100 steps of data and excludes articles reserved for review',()=>{
  const extra=extendedPack()
  const passages=new Set(),essays=new Set()
  for(let visit=0;visit<8;visit++){
    const sources=new Set()
    for(const name of members){
      const s=memberSplit(extra,name,visit)
      assert(s.expanded)
      assert.deepEqual([s.train.length,s.validation.length,s.review.length,s.probes.length],[100,22,22,2])
      assert.equal(s.train.filter(r=>r.prompt.includes('\nlong en ')).length,4)
      assert.equal(new Set([...s.train,...s.validation,...s.review,...s.probes].map(x=>x.prompt)).size,146)
      for(const lang of ['id','ko','pt-BR','zh','ja'])assert(s.train.some(x=>x.prompt.includes(' '+lang+' ')))
      for(const {prompt} of s.train){
        assert.doesNotMatch(prompt,/\n(confirm|answer) /u)
        if(prompt.includes('\nlong '))essays.add(prompt)
        if(prompt.includes('\nread '))passages.add(prompt)
        sources.add(prompt)
      }
    }
    assert.equal(sources.size,600)
  }
  assert.equal(essays.size,48)
  assert.equal(passages.size,192)
})

test('preserve exact native answers across updates even if overall loss improves',()=>{
  const s=memberSplit(extendedPack(),'Kip',0),rows=[...s.review,...s.probes]
  const model={baseLoss:2,validationLoss:1}
  const before=prediction(rows,true,2),after=prediction(rows,true,1)
  const compare=()=>memberVerdict('Kip',s,{before,after},model)
  assert(compare().accepted)
  after.predictions[20]='\n ID   5  '
  assert.equal(compare().reading.after,2)
  after.predictions[21]+=' extra'
  const rejected=compare()
  assert.equal(rejected.reason,'probe')
  assert.equal(rejected.reading.lost,1)
  assert.equal(rejected.parts.dialogue.total,4)
  after.predictions.pop()
  assert.throws(compare,/Incomplete/)
})

test('continuation cannot swap agents, datasets or focus skills',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'spyrm-member-lineage-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const extended=extendedPack()
  const sources=[]
  const gen=new Generation({dir},{available:true,field:{base:join(dir,'qwen'),pack:extended},
    run:async args=>{
      const option=k=>args[args.indexOf(k)+1]
      sources.push(args.includes('--initial')?option('--initial'):null)
      mkdirSync(option('--out'))
      for(const k of ['adapters.safetensors','generative.json','adapter_config.json'])
        writeFileSync(join(option('--out'),k),'test')
      return {epoch:1,loss:.3,validationLoss:.8,baseLoss:1}
    }})
  const job={owner:'team-v1',track:'member',task:'Drift',focus:'writing',expanded:true,cycle:1,rank:8,lr:.00002,seed:31,batch:2}
  const data=memberSplit(extended,'Drift',0)
  const first=gen.start({...data,epochs:1},job)
  await gen.finished
  const other={...memberSplit(extended,'Drift',1),epochs:1}
  const next={...job,initial:first.id,cycle:2,parentCycle:1,depth:1}
  for(const change of [{task:'Echo'},{focus:'lists'},{expanded:false},{track:'field'},{depth:4},{rank:16}]){
    assert.throws(()=>gen.start(other,{...next,...change}),/Incompatible/)
    assert.equal(gen.busy,false)
  }
  const child=gen.start(other,next)
  await gen.finished
  assert.deepEqual(sources,[null,gen.ready(first.id)])
  assert(!gen.fresh(child.id,data.train[0].prompt))
  assert(gen.fresh(child.id,other.review[20].prompt))
})

test('a loss of correct answers makes the next candidate more conservative',()=>{
  assert.deepEqual(memberRates(null,false),[.00002,.00004])
  for(const reason of ['regression','probe','moreClipped']){
    assert.deepEqual(memberRates({reason},false),[.00001,.000015])
    assert.deepEqual(memberRates({reason},true),[.000005,.0000075])
  }
  assert.deepEqual(memberRates({reason:'selected'},true),[.00001,.00002])
  assert.deepEqual(memberRates({reason:'likelihood'},false),memberRates(null,false))
})

test('two English article checks per agent are stable, disjoint and protected',()=>{
  const base=extendedPack()
  const data=(n,role)=>Array.from({length:n},(_,i)=>({lang:'en',kind:i%2?'comparison':'bridge',
    question:role+' article '+i,answer:'span '+i}))
  const articles={train:data(128,'new'),review:data(12,'test')}
  const input={...base,articles},checks=new Set()
  for(const name of members){
    const first=memberSplit(input,name,0),s=memberSplit(input,name,1)
    assert.deepEqual(first.train,memberSplit(base,name,0).train)
    assert.deepEqual(first.review,s.review)
    assert.equal(first.articleCount,0)
    assert.equal(s.articleCount,2)
    assert.equal(s.train.filter(r=>r.prompt.includes('new article')).length,2)
    assert(s.train.every(r=>!r.prompt.includes('test article')))
    assert.deepEqual(s.review.slice(-2).map(r=>r.kind),['bridge','comparison'])
    for(const pair of s.review.slice(-2))checks.add(pair.prompt)
    const rows=[...s.review,...s.probes]
    assert.equal(rows.length,26)
    const before=prediction(rows,true,2),after=prediction(rows,true,1)
    after.predictions[23]='missing'
    const result=memberVerdict(name,s,{before,after},{validationLoss:1,baseLoss:2})
    assert.equal(result.reading.total,4)
    assert.equal(result.byLanguage.en.lost,1)
    assert.equal(result.byLanguage.id.after,1)
    assert.equal(result.reason,'probe')
    assert.equal(result.accepted,false)
  }
  assert.equal(checks.size,12)
})

test('the recurrent workshop reaches every member without changing first visits or adding optimizer steps',()=>{
  const base=extendedPack()
  const rows=(group,n,lang='en')=>Array.from({length:n},(_,i)=>({
    lang,question:'extra '+group+' '+lang+' '+i,answer:'human '+i
  }))
  const workshop={
    writing:rows('writing',24),instructions:rows('instructions',24),
    languages:[...rows('reply',12,'es'),...rows('reply',6,'fr'),...rows('reply',6,'pt-BR')],
    math:rows('math',144)
  }
  const pack={...base,workshop}
  const all=new Set(),seen={}
  for(const name of members){
    assert.deepEqual(memberSplit(base,name,0),memberSplit(pack,name,0))
    seen[name]=new Set()
  }
  for(let i=1;i<=36;i++){
    const current=new Set()
    for(const name of members){
      const d=memberSplit(pack,name,i),reference=memberSplit(base,name,i)
      assert.equal(d.train.length,100)
      assert.equal(d.workshopCount,10)
      for(const k of ['validation','review','probes','counts'])assert.deepEqual(d[k],reference[k])
      const extra=d.train.filter(r=>r.prompt.includes('\nextra '))
      assert.equal(extra.length,10)
      assert.equal(extra.filter(r=>r.prompt.includes('extra math')).length,4)
      for(const {prompt} of d.train)current.add(prompt)
      for(const {prompt} of extra){
        seen[name].add(prompt)
        all.add(prompt)
      }
    }
    assert.equal(current.size,600)
    if(i===6)assert.equal(all.size,216)
  }
  for(const name of members)assert.equal(seen[name].size,216)
})

test('an individual learner rotates even through the smallest first-turn language bank',()=>{
  const pack=extendedPack()
  for(const name of members){
    const lessons=new Set()
    for(let i=0;i<6;i++){
      const d=memberSplit(pack,name,i)
      const ja=d.train.find(r=>r.prompt.includes('prompt ja '))
      assert(ja)
      lessons.add(ja.prompt)
    }
    assert.equal(lessons.size,6)
  }
})

test('visitor feed exposes a rigid workshop count only for agents with matching evidence',()=>{
  const row={task:'Zip',cycle:2,time:123,total:4,before:3,after:4,workshopCount:10}
  const run={auto:{owner:'team-v1',task:'Zip',cycle:2,workshopCount:10}}
  const s={phase:'training',cycle:2,task:'Zip',history:[row,{...row,workshopCount:'ten private notes'},{...row,task:'math'}]}
  const clean=projection(s,[run])
  assert.equal(clean.progress.workshopCount,10)
  assert.deepEqual(clean.history.map(r=>r.workshopCount),[10,null,null])
  assert(!JSON.stringify(clean).includes('private'))
  assert.equal(projection(clean,[],false).progress.workshopCount,10)
})

test('each learner cycles through all 72 additional writing briefs without a longer batch',()=>{
  const base=extendedPack()
  const lessons=Array.from({length:72},(_,i)=>({
    question:'new original brief '+i,answer:'human response '+i,lang:'en'
  }))
  const pack={...base,notebooks:lessons}
  const full=new Set()
  for(const name of members){
    for(let i=0;i<7;i++)assert.deepEqual(memberSplit(base,name,i),memberSplit(pack,name,i))
    const seen=new Set()
    for(let n=7;n<25;n++){
      const actual=memberSplit(pack,name,n),prior=memberSplit(base,name,n)
      assert.equal(actual.train.length,100)
      assert.equal(actual.notebookCount,4)
      for(const key of ['validation','review','probes','counts','workshopCount','articleCount'])
        assert.deepEqual(actual[key],prior[key])
      const extra=actual.train.filter(r=>r.prompt.includes('new original brief '))
      assert.equal(extra.length,4)
      for(const {prompt} of extra){
        assert(!seen.has(prompt))
        seen.add(prompt)
        if(n<10){
          assert(!full.has(prompt))
          full.add(prompt)
        }
      }
    }
    assert.equal(seen.size,72)
  }
  assert.equal(full.size,72)
  assert.throws(()=>memberSplit({...base,notebooks:lessons.slice(1)},'Mist',7))
})

test('writing feedback has a fixed four-record count and does not leak assignment text',()=>{
  const row={task:'Drift',cycle:88,time:142,total:4,before:3,after:4,notebookCount:4}
  const run={auto:{owner:'team-v1',task:'Drift',cycle:88,notebookCount:4,notebooks:'private notes'}}
  const s={phase:'training',cycle:88,task:'Drift',history:[row,{...row,notebookCount:'private'},{...row,task:'writing'}]}
  const clean=projection(s,[run])
  assert.equal(clean.progress.notebookCount,4)
  assert.deepEqual(clean.history.map(r=>r.notebookCount),[4,null,null])
  assert(!JSON.stringify(clean).includes('private'))
  assert.equal(projection(clean,[],false).progress.notebookCount,4)
  run.auto.notebookCount=6
  assert.equal(projection(s,[run]).progress.notebookCount,null)
})
