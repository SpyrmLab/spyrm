// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Worker} from 'node:worker_threads'
import {runInNewContext} from 'node:vm'
import {languages,translate} from '../public/play-text.mjs'
import {parse,train,predict} from '../engine/index.mjs'
import {teach,teachSplit} from '../engine/teach.mjs'
import {packTraining} from '../engine/gpu-teach.mjs'

const group=(name,n)=>Array.from({length:n},(_,i)=>[name+' request '+i,name])
const rows=[...group('order',10),...group('refund',10),...group('oos',4)]
const data=parse(JSON.stringify(rows.map(([text,label])=>({text,label}))))

test('GPU training plans contain only the sparse indices, weights and targets of this split',()=>{
  const samples=[{v:[[0,.25],[1,.75]],target:0},{v:[[1,.5]],target:1}]
  const {data,schedule}=packTraining(samples,2,4)
  assert.equal(data.byteLength,24)
  const plan=new DataView(schedule([samples[1]],1.25).buffer)
  assert.equal(plan.getUint32(0,true),2)
  assert.equal(plan.getUint32(4,true),1)
  assert.equal(plan.getUint32(8,true),1)
  assert.equal(plan.getFloat32(12,true),1.25)
  assert.throws(()=>schedule([structuredClone(samples[1])],1.25),/training split/)
  assert.throws(()=>packTraining([{v:[[1,.8],[1,.8]],target:0}],2,4),/feature/)
  assert.throws(()=>packTraining([{v:[[0,.2]],target:3}],2,4),/class/)
})
test('browser and lab fit exactly the same portable classifier on the same split',()=>{
  const {model,report}=teach(rows)
  const {model:expected,report:metrics}=train(data)
  assert.deepEqual(report,{...metrics,counts:{train:12,val:6,test:6}})
  assert.equal(report.unknown,2)
  assert.deepEqual(Object.keys(model).sort(),['cut','format','labels','mode','novelty','scale','vocab','weights'])
  for(const key of Object.keys(model))assert.deepEqual(model[key],expected[key])
  const saved=JSON.parse(JSON.stringify(model))
  for(const {text,route,score} of report.details){
    const predicted=predict(text,saved)
    assert.equal(predicted.route,route)
    assert.equal(predicted.score,score)
  }
  const held=new Set(data.test.map(([text])=>text))
  const alternate=rows.map(([text,label],i)=>[held.has(text)?'unseenholdoutmessage '+i:text,label])
  assert.deepEqual(teach(alternate).model,model)
})

test('browser fitting accepts both size limits and rejects duplicates, unsafe and malformed rows before training',()=>{
  const tiny=[...group('A',5),...group('B',5)]
  assert.deepEqual(teach(tiny).report.counts,{train:6,val:2,test:2})
  const max=['A','B','C','D','E','F','oos'].flatMap(k=>group(k,30))
  assert.deepEqual(teach(max).report.counts,{train:108,val:51,test:51})
  for(const bad of [null,{},tiny.slice(1),group('A',10),[...max,...group('G',1)],
    [...tiny,...group('C',4)],[...tiny,...group('C',31)],[...tiny,...group('oos',1)],
    [...tiny,...group('OOS',5)],['A','B','C','D','E','F','G'].flatMap(k=>group(k,5)),
    ...[null,[],[1,'B'],['hi','B','hidden'],['none','constructor'],['   ','A'],['x'.repeat(513),'A'],
       ['A  REQUEST 0!','B'],['a\nb','A'],['a\rb','A'],['a\u2028b','A'],['a\0b','B']].map(r=>[...tiny,r])]){
    assert.throws(()=>teach(bad,()=>assert.fail('unexpected progress')),err=>err instanceof Error&&err.code!=='ERR_ASSERTION')
  }
})

test('worker reports actual optimizer steps only when requested and recovers after rejected input',async t=>{
  // Resolve the site's root-relative module URL on disk. The worker runs
  // entirely in a separate thread, with no HTTP fixture or network access.
  const src=readFileSync(new URL('../public/teach-worker.mjs',import.meta.url),'utf8')
    .replace('/engine/gpu-teach.mjs',new URL('../engine/gpu-teach.mjs',import.meta.url).href)
    .replace('/engine/teach.mjs',new URL('../engine/teach.mjs',import.meta.url).href)
  const shim=`import {parentPort} from 'node:worker_threads'
    globalThis.self={postMessage:m=>parentPort.postMessage(m)}
    parentPort.on('message',data=>self.onmessage({data}))
    `
  const w=new Worker(new URL('data:text/javascript,'+encodeURIComponent(shim+src)))
  t.after(()=>w.terminate())
  const exchange=input=>new Promise((resolve,reject)=>{
    const steps=[]
    const receive=reply=>{
      if(reply.progress){steps.push(reply.progress);return}
      w.off('message',receive)
      w.off('error',reject)
      resolve({reply,steps})
    }
    w.once('error',reject)
    w.on('message',receive)
    w.postMessage(input)
  })
  const bad=await exchange({rows:[]})
  assert.ok(bad.reply.error)
  const fit=await exchange({rows,progress:true})
  assert.equal(fit.steps.length,24)
  assert.ok(fit.steps.every((p,i)=>p.step===i+1&&p.total===24&&p.accuracy>=0&&p.accuracy<=1))
  for(const point of fit.steps){
    assert.equal(point.validationRows,fit.reply.report.counts.val)
    assert.equal(point.correct/point.validationRows,point.accuracy)
  }
  assert.equal(fit.reply.report.total,6)
  const quiet=await exchange({rows})
  assert.deepEqual(quiet.steps,[])
  assert.deepEqual(quiet.reply,fit.reply)
})

// Read the page's actual authored strings and starter sets. No duplicate
// fixtures, browser requests or generated completions are needed.
function table(name){
  const source=readFileSync(new URL('../public/teach.mjs',import.meta.url),'utf8')
  const start=source.indexOf('const '+name+'={')
  assert.notEqual(start,-1)
  const end=source.indexOf('\n}',start)
  return runInNewContext(source.slice(start,end+2)+'\n'+name)
}

test('training guidance is translated across the language picker and preserves model mode names internally',()=>{
  const words=table('words')
  for(const [key,value] of Object.entries(words)){
    const copy=value.split('|')
    assert.equal(copy.length,languages.length,key)
    assert(copy.every(text=>text.trim()),key)
  }
  for(const mode of ['Words','Pieces','Mixed'])assert.notEqual(translate('id',mode),mode)
  const id=key=>words[key].split('|')[languages.indexOf('id')]
  assert.match(id('privacy'),/JSON.*kosakata/)
  assert.match(id('scope'),/tes kecil/)
  assert.match(id('next'),/oos/)
})

test('the English and Indonesian starters use separate, reproducible examples and honest holdouts',()=>{
  const examples=table('examples')
  for(const [lang,expected] of [['en','Returns'],['id','Pengembalian']]){
    const {groups,probe,outside}=examples[lang]
    const rows=Object.entries(groups).flatMap(([label,texts])=>texts.map(text=>[text,label]))
    const withOutside=[...rows,...outside.map(text=>[text,'oos'])]
    assert(!withOutside.some(([text])=>text===probe))
    const {model,report}=teach(rows)
    const saved=JSON.parse(JSON.stringify(model))
    assert.equal(predict(probe,saved).route,expected)
    assert.equal(predict('???',saved).route,'oos')
    assert.deepEqual(report.counts,{train:16,val:4,test:4})
    assert.equal(report.unknown,0)
    const {train,val,test}=teachSplit(withOutside)
    assert.deepEqual(train,teachSplit(rows).train)
    for(const set of [val,test])assert.equal(set.filter(([,label])=>label==='oos').length,4)
    const expanded=teach(withOutside)
    assert.equal(expanded.report.total,8)
    assert.equal(expanded.report.unknown,4)
    const {details,knownCorrect,unknown,unknownSent,correct}=expanded.report
    assert.equal(correct,knownCorrect+unknown-unknownSent)
    for(const item of details)assert.equal(item.route,predict(item.text,expanded.model).route)
  }
})
