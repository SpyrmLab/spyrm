// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,existsSync,readdirSync,rmSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {tmpdir} from 'node:os'
import {recipes,fitLane,choose,parseLesson,brief,rounds,feedLabel} from '../engine/arena.mjs'
import {correct,assess} from '../engine/training.mjs'
import {predict} from '../engine/features.mjs'
import {portableResult} from '../engine/teach.mjs'
import {portableModel} from '../public/market-core.mjs'
import {normalize} from '../public/compute-job.mjs'
import {pairsFor} from '../public/arena-compute.mjs'
import {comparisons} from '../public/results.mjs'
import {studioSite} from '../scripts/studio-site.mjs'
import {endpoints} from '../broadcast/assets.mjs'
import {manifest} from '../scripts/package.mjs'

const read=file=>readFileSync(join(import.meta.dirname,'..',file),'utf8')
const {train}=JSON.parse(read('datasets/inbox.json'))
const examples=train.map(([t,l])=>l+', '+t).join('\n')
const split=parseLesson(examples)
const privateTest={...split,get test(){throw Error('test accessed before selection')}}
const lanes=recipes.map((_,id)=>fitLane(id,privateTest))

test('six independently fitted checkpoints use only training and validation for selection',()=>{
  assert.deepEqual(Object.values(split).map(rows=>rows.length),[72,24,24])
  assert.equal(new Set(lanes.map(x=>JSON.stringify(x.model.weights))).size,6)
  assert.throws(()=>choose(lanes.slice(1)),/six/)
  assert.equal(choose(lanes),3)
  for(const run of lanes){
    assert.equal(run.curve.length,rounds)
    assert.equal(run.curve[run.best.epoch-1].correct,run.best.correct)
    assert.ok(run.curve.every(x=>x.total===24&&Number.isFinite(x.loss)))
  }
  const repeat=fitLane(3,privateTest)
  assert.deepEqual(repeat,lanes[3])
  assert.throws(()=>fitLane('__proto__',split),/Unknown/)
})
test('edits protect evaluation data and the previous snapshot, portable weights match the Market',()=>{
  const run=lanes[choose(lanes)]
  const text='My package broke'
  assert.equal(predict(text,run.model).route,'delivery')
  for(const [reserved] of [split.val[0],split.test[0]])
    assert.throws(()=>correct(run.model,reserved,'returns',split),/Reserved/)
  const edit=correct(run.model,text,'returns',split)
  assert.ok(edit.accepted)
  assert.equal(predict(text,run.model).route,'delivery')
  const portable=portableModel(portableResult(split,edit).model)
  assert.equal(predict(text,portable).route,'returns')
  for(const key of ['memory','train','details','test','report'])assert.ok(!(key in portable))
  const report=assess(split,run.model)
  assert.equal(report.correct,17)
  const context=brief(3,{...run,report})
  assert.match(context,/17\/24/)
  assert.ok(!Object.values(split).flat().some(([text])=>context.includes(text)))
})
test('lesson input distinguishes the first delimiter and rejects duplicate or invalid rows',()=>{
  const extra=parseLesson(examples+'\noos\tnew, unrelated\n'+'oos, example without a label')
  assert.ok([...extra.test,...extra.val].some(([t,l])=>l==='oos'&&t==='new, unrelated'))
  assert.throws(()=>parseLesson(examples+'\n'+examples.split('\n')[0]),/Duplicate|30/)
  assert.throws(()=>parseLesson('no label'),/label/)
  assert.throws(()=>parseLesson('x'.repeat(128001)),/128/)
})
test('Compute conversion drops reserved rows and passes the worker validation contract',()=>{
  const pairs=pairsFor(privateTest,'qwen')
  const job=normalize({schema:'spyrm-compute-v1',device:'mlx-gpu',model:'qwen',epochs:4,...pairs})
  assert.deepEqual([job.train.length,job.validation.length],[72,24])
  assert.ok(job.train.every(row=>row.prompt.includes('access, billing, delivery, returns')&&row.completion.trim()===row.completion))
  for(const [message] of split.test)assert.ok(![...job.train,...job.validation].some(row=>row.prompt.includes('Message: '+message+'\nLabel:')))
})
test('live status keeps cycle IDs separate from per-agent decisions, even before the first run',()=>{
  const paused={agents:{},enabled:false,cycle:0}
  assert.equal(feedLabel(paused),'Paused · Cycle 0')
  assert.equal(feedLabel({...paused,enabled:true,phase:'running',cycle:51,completed:3}),'running · Cycle 51 · 3/6 decisions')
  assert.equal(feedLabel({...paused,offline:true}),'Feed offline')
})
test('static build contains relative imports, public inputs and notices only',t=>{
  const tmp=mkdtempSync(join(tmpdir(),'studio-'))
  t.after(()=>rmSync(tmp,{recursive:true,force:true}))
  const dir=join(tmp,'site')
  studioSite(dir)
  assert.throws(()=>studioSite(dir),/EEXIST/)
  const files=readdirSync(dir,{recursive:true}).map(f=>f.replaceAll('\\','/'))
  for(const name of ['studio.html','results.html','results.css','results.mjs','training-results.json','compute-example.json','studio-inbox.json','market.html','market.json','engine/arena.mjs','library/model-worker.mjs']){
    assert.ok(files.includes(name),name)
    assert.equal(endpoints.get('/'+name),name)
  }
  assert.ok(readFileSync(join(dir,'index.html'),'utf8').includes('id="lab" href="./studio.html"'))
  assert.match(readFileSync(join(dir,'studio.html'),'utf8'),/data-host="pages"/)
  for(const name of files){
    assert.doesNotMatch(name,/(\.env|\.gguf|\.spyrm|\/runs|feed\/|server\.mjs|\.zip$)/)
    if(!name.endsWith('.mjs'))continue
    if(name.startsWith('vendor/'))continue
    const text=readFileSync(join(dir,name),'utf8')
    for(const [,spec] of text.matchAll(/(?:from\s*|new URL\()['"](\.[^'"]+)['"]/g)){
      assert.ok(existsSync(join(dir,dirname(name),spec)),name+' imports '+spec)
    }
  }
  for(const name of ['public/studio.html','public/results.html','public/results.mjs','public/results.css','public/training-results.json','public/market.json','public/arena-chat.mjs','scripts/studio-site.mjs'])assert.ok(manifest.includes(name))
})
test('the viewer preserves prompt, training seed and output alignment and rejects incomplete studies',()=>{
  const data=JSON.parse(read('public/training-results.json'))
  const rows=comparisons(data)
  assert.equal(rows.length,432)
  for(const split of ['original','transfer']){
    for(const task of ['tickets','travel','notice']){
      const part=rows.filter(r=>r.split===split&&r.task===task)
      assert.equal(part.length,72)
      assert.equal(new Set(part.map(r=>r.prompt)).size,24)
    }
  }
  for(const [i,row] of rows.entries()){
    const item=data.cases[Math.floor(i/3)]
    assert.equal(row.seed,data.seeds[i%3])
    assert.equal(row.prompt,item.prompt)
    assert.equal(row.expected,item.expected.trim())
    for(const key of Object.keys(row.outputs))assert.equal(row.outputs[key],item.predictions[key][i%3].trim())
  }
  assert.throws(()=>comparisons({...data,cases:data.cases.slice(1)}))
  const duplicate=structuredClone(data)
  duplicate.cases[1].prompt=duplicate.cases[0].prompt
  assert.throws(()=>comparisons(duplicate))
  data.cases[0].predictions.langrad.pop()
  assert.throws(()=>comparisons(data))
})
