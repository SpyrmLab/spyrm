// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {search,collect} from '../discovery.mjs'
import {load,validate} from '../engine/data.mjs'
import {core} from '../engine/features.mjs'

const revision='a'.repeat(40)
const repo='clinc/clinc_oos'
const labels=['recipe','cook_time','ingredients_list','ingredient_substitution','roll_dice',
  'music_service','service_update','calendar_service','support_service','repeat','reset_password']
const travel=load('travel').test[0][0]
const expected={id:repo,sha:revision,private:false,disabled:false,gated:false,tags:['license:cc-by-3.0']}

function stub(t,opts={}){
  const calls=[]
  t.mock.method(globalThis,'fetch',async (url,config)=>{
    calls.push(url)
    assert.equal(config.redirect,'error')
    assert.equal(config.credentials,'omit')
    assert.ok(config.signal instanceof AbortSignal)
    const u=new URL(url)
    if(u.origin==='https://huggingface.co'){
      assert.equal(u.pathname,'/api/datasets')
      if(u.searchParams.get('search')!=='clinc_oos')return Response.json([])
      if(opts.big)return new Response(' '.repeat(800000),{headers:{'Content-Type':'application/json'}})
      return Response.json([{...expected,...opts.listing}])
    }
    assert.equal(u.origin,'https://datasets-server.huggingface.co')
    assert.equal(u.searchParams.get('dataset'),repo)
    assert.equal(u.searchParams.get('split'),'train')
    const names=opts.labels??labels
    let id=0
    if(u.pathname==='/filter'){
      const expression=u.searchParams.get('where')
      assert.match(expression,/^"intent"=\d+$/)
      id=Number(expression.split('=')[1])
      assert.ok(id>=0&&id<names.length)
    }else assert.equal(u.pathname,'/rows')
    const texts=Array.from({length:18},(_,n)=>'A public '+names[id]+' question '+n)
    texts.push(texts[0].toUpperCase(),'ambiguous sample','test@example.com','Call 555 123 4567',
      '<script>test</script>',travel.toUpperCase())
    if(opts.reverse)texts.reverse()
    return Response.json({
      features:[{name:'intent',type:{names}}],num_rows_total:texts.length,
      rows:texts.map(text=>({row:{text,intent:opts.mismatch?99:id},truncated_cells:[]}))
    },{headers:{'x-revision':opts.revision??revision}})
  })
  return calls
}

test('catalog offers only available classes and derives new tasks from unseen label combinations',async t=>{
  const calls=stub(t)
  assert.deepEqual((await search()).map(x=>x.key),['kitchen','desk_service'])
  assert.deepEqual((await search({exclude:['kitchen']})).map(x=>x.key),['desk_service'])
  const {source}=await collect('desk_service')
  assert.deepEqual(source.labels,['calendar_service','music_service','service_update','support_service'])
  assert.equal(source.outside,'repeat')
  assert.equal(source.repo,repo)
  assert.ok(calls.every(url=>!url.includes('password')))
})
test('collection is deterministic, bounded and traceable without retaining duplicate or sensitive rows',async t=>{
  const opts={},calls=stub(t,opts),events=[]
  const {source,data}=await collect('kitchen',{onProgress:event=>events.push(event)})
  assert.deepEqual(source.queries,calls)
  assert.deepEqual(events.map(e=>e.done),[1,2,3,4,5])
  assert.equal(source.digest,createHash('sha256').update(JSON.stringify(data)).digest('hex'))
  assert.equal(source.revision,revision)
  assert.equal(source.license,'CC-BY-3.0')
  validate(data)
  const rows=Object.values(data).flat()
  assert.equal(rows.length,5*18)
  assert.ok(!rows.some(([s])=>/ambiguous|script|@|555/i.test(s)||core.words(s).join(' ')===core.words(travel).join(' ')))
  assert.ok(!data.train.some(([,label])=>label==='oos'))
  for(const split of [data.val,data.test])assert.ok(split.some(([s,y])=>s.includes('roll_dice')&&y==='oos'))
  opts.reverse=true
  assert.deepEqual((await collect('kitchen')).data,data)
})
test('no request is made with an arbitrary location or an already aborted signal',async t=>{
  const calls=stub(t)
  for(const key of ['https://example.com','desk_../etc','constructor','desk__','../../private',null]){
    await assert.rejects(collect(key),/Unknown public task/)
  }
  const signal=AbortSignal.abort()
  await assert.rejects(search({signal}),{name:'AbortError'})
  await assert.rejects(collect('kitchen',{signal}),{name:'AbortError'})
  assert.equal(calls.length,0)
})
test('an uncertain license, stale revision, oversized response or misassigned row never yields data',async t=>{
  const opts={},calls=stub(t,opts)
  for(const listing of [{private:true},{disabled:true},{gated:'auto'},{tags:['license:unknown']},
    {tags:['license:cc-by-3.0','license:other']},{sha:'untrusted'},{id:'rogue/clinc_oos'}]){
    opts.listing=listing
    await assert.rejects(collect('kitchen'),/approved public revision/)
  }
  assert.equal(calls.length,7)
  opts.listing={}
  opts.big=true
  await assert.rejects(collect('kitchen'),/too large/)
  opts.big=false
  opts.revision='b'.repeat(40)
  await assert.rejects(collect('kitchen'),/changed/)
  opts.revision=revision
  opts.mismatch=true
  await assert.rejects(collect('kitchen'),/Unexpected source label/)
})
test('one timeout retry is bounded and a failed search never invents fallback candidates',async t=>{
  let attempts=0
  t.mock.method(globalThis,'fetch',async()=>{
    attempts++
    throw new DOMException('Timeout','TimeoutError')
  })
  await assert.rejects(collect('kitchen'),{name:'TimeoutError'})
  assert.equal(attempts,2)
  await assert.rejects(search(),/unavailable/)
  assert.equal(attempts,8)
})
