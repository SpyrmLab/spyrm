// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdtempSync,readFileSync,rmSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Lab} from '../lab.mjs'
import {Autonomy} from '../autonomy.mjs'
import {load} from '../engine/data.mjs'
import {verify} from '../scripts/verify.mjs'
import {checkValidation} from '../engine/training.mjs'
import {research} from '../engine/research.mjs'
import {buildPlayground} from '../scripts/playground.mjs'
import {intake} from '../intake.mjs'

const hash=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex')
function fixture(t){
  const home=mkdtempSync(join(tmpdir(),'spyrm-research-'))
  const lab=new Lab(home,false)
  t.after(()=>rmSync(home,{recursive:true,force:true}))
  const data=load('tools')
  const source={key:'testset',digest:hash(data),name:'Test corpus',license:'CC-BY-4.0',url:'https://huggingface.co/datasets/fixture/test',description:'Test fixture',fetchedAt:Date.now(),revision:'1'.repeat(40)}
  return {home,lab,data,source}
}
test('the intake boundary rejects arbitrary URLs, malformed keys, swapped bytes and repeat imports',t=>{
  const {lab,source,data}=fixture(t)
  assert.equal(intake({}),null)
  const client=intake({SPYRM_DISCOVERY:'online'})
  for(const key of ['..','https://example.org','other/label','<br>','a'.repeat(90)]){
    assert.throws(()=>client('collect',[key],new AbortController().signal))
  }
  assert.throws(()=>lab.register({data,source:{...source,digest:'xx'}},source.key))
  assert.throws(()=>lab.register({data,source:{...source,license:'unknown'}},source.key))
  const info=lab.register({data,source},source.key)
  assert.throws(()=>lab.register({data,source},source.key))
  assert.throws(()=>lab.removeDataset(info.id))
})
test('an entire research cycle archives its evidence, publishes the audited comparison and isolates imports',async t=>{
  const {home,lab,data,source}=fixture(t)
  // Stub a recognized catalog record locally. Never fetch a dataset in this test.
  Object.assign(source,{repo:'PolyAI/banking77',url:'https://huggingface.co/datasets/PolyAI/banking77',
    attribution:'Test fixture',queries:['INTAKE_ONLY'],outside:['INTAKE_ONLY']})
  const privateInfo=lab.import('NEVER_EXPORT',JSON.stringify(data.train.map(([text,label])=>({text:'NEVER_EXPORT '+text,label}))))
  const calls=[]
  const scout=async(op,keys)=>{
    calls.push([op,keys])
    return op==='search'?[source]:{data,source}
  }
  const team=new Autonomy(lab,{enabled:true,ready:true,scout,infer:async q=>q.options[0]})
  t.after(()=>team.close())
  await team.run()
  assert.equal(team.state.phase,'scheduled')
  assert.equal(team.state.completed,6)
  assert.deepEqual(calls,[['search',[]],['collect',[source.key]]])
  const {sources,cycles,reports}=team.observatory()
  assert.equal(sources[0].digest,source.digest)
  assert.equal(reports[0].discovered,1)
  assert.equal(reports[0].decisions,6)
  const h=cycles[0]
  assert.equal(h.dataset,sources[0].id)
  assert.equal(h.test.correct,verify(h.id,home).correct)
  assert.ok(h.events.every((e,i)=>e.cycle===h.cycle&&(!i||h.events[i-1].seq<e.seq)))
  assert.equal(h.events.filter(e=>e.task==='chose').length,6)
  assert.ok(h.events.findIndex(e=>e.task==='discovered')<h.events.findIndex(e=>e.task==='fit'))
  assert.ok(!JSON.stringify(team.observatory()).includes('NEVER_EXPORT'))
  const gallery=team.gallery
  assert.throws(()=>gallery.publish(privateInfo,data,[]))
  assert.throws(()=>gallery.get(h.id,'weights'))
  assert.throws(()=>gallery.get('../agents','app'))
  const card=gallery.datasets[0]
  assert.ok(card.models.length>=3)
  assert.equal(card.models.filter(m=>m.champion).length,1)
  for(const item of card.models){
    const m=JSON.parse(gallery.get(item.id,'weights')[2])
    assert.equal(m.memory,undefined)
    assert.equal(m.source.url,source.url)
    assert.equal(item.correct,checkValidation(data.val,m).metrics.correct)
    assert.match(gallery.get(item.id,'app')[2],/CC-BY-4.0/)
  }
  const out=join(home,'public-release')
  const result=buildPlayground(home,out)
  assert.equal(result.models,card.models.length)
  const page=readFileSync(join(out,'index.html'),'utf8')
  assert.ok(page.includes('data-static="true"'))
  for(const file of readdirSync(join(out,'data'))){
    const raw=readFileSync(join(out,'data',file),'utf8')
    assert.ok(!raw.includes('NEVER_EXPORT')&&!raw.includes(privateInfo.id))
    assert.ok(!raw.includes('INTAKE_ONLY'))
    if(file.endsWith('.json')&&file!=='index.json'){
      assert.equal(file,createHash('sha256').update(raw).digest('hex')+'.json')
      assert.equal(JSON.parse(raw).source.attribution,'Test fixture')
    }
  }
  team.control(false)
  const next=new Autonomy(new Lab(home,false),{ready:true,scout:null})
  t.after(()=>next.close())
  assert.equal(next.journal.cycles[0].cycle,h.cycle)
  assert.equal(next.journal.report(reports[0].date).cycles,1)
  assert.throws(()=>next.journal.report('../agents'))
  assert.equal(next.state.enabled,false)
})
test('collection failure records the failed attempt without generating any scores or candidate',async t=>{
  const {lab,source}=fixture(t)
  const team=new Autonomy(lab,{enabled:true,ready:true,infer:async q=>q.options[0],scout:async op=>{
    if(op==='search')return [source]
    throw Error('unavailable')
  }})
  t.after(()=>team.close())
  await team.run()
  assert.equal(team.state.problem,'source')
  assert.equal(team.observatory().cycles[0].outcome,'error')
  assert.equal(team.observatory().reports[0].failed,1)
  assert.equal(team.state.history.length,0)
  assert.equal(lab.runs.length,0)
  assert.equal(team.gallery.datasets.length,0)
})
test('targeted rebalancing uses only training rows and preserves the held-out split',()=>{
  const {train,val,test:holdout}=load('tools')
  const before=hash([train,val,holdout])
  const config={train,val,mode:'Words',strategy:'rebalance',weak:0}
  const result=research(config)
  assert.ok(result.model.recipe.repeated>0)
  assert.ok(result.model.recipe.repeated<=Math.ceil(train.length/4))
  assert.equal(hash([train,val,holdout]),before)
  assert.throws(()=>research({...config,weak:-1}))
})
