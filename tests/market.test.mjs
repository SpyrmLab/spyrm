// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { teach } from '../engine/teach.mjs'
import { predict } from '../engine/features.mjs'
import { checkCatalog, checkListing, draft, fingerprint, matches, parseJSON, portableModel } from '../public/market-core.mjs'
import { readCatalog, run } from '../market/cli.mjs'
import { benchmarkRows } from '../market/curated.mjs'
import { marketServer } from '../market/server.mjs'

function scratch(t) {
  const dir = mkdtempSync(join(tmpdir(),'market-test-'))
  t.after(()=>rmSync(dir,{force:true,recursive:true}))
  const catalog = join(dir,'catalog.json')
  writeFileSync(catalog,'[]')
  return {dir,catalog}
}
const {model} = teach(['apple','banana'].flatMap(fruit=>
  Array.from({length:6},(_,index)=>[fruit + ' order ' + index,fruit])))
const meta = {title:'Fruit inbox',author:'Orchard',summary:'Sort fruit orders.',credit:'Original examples',
  license:'MIT',examples:['banana order','apple order']}
const sample = () => draft(model,meta)

test('market verifies the curated artifacts and recomputes every published test result',async()=>{
  const rows = await readCatalog()
  const benchmarks = rows.filter(item=>item.benchmark)
  assert.deepEqual(benchmarks.map(row=>row.benchmark.dataset).sort(),['inbox','inbox','pesan','places','tools','travel'])
  for (const {model,benchmark,examples} of benchmarks) {
    const rows = benchmarkRows(benchmark.dataset)
    assert.equal(rows.length,benchmark.total)
    assert.equal(rows.filter(([text,target])=>predict(text,model).route===target).length,benchmark.correct)
    assert.ok(examples.every(text=>predict(text,model).route !== 'oos'))
  }
  assert.ok(rows.some(item=>matches(item,'carry ON travel')))
  assert.ok(rows.some(item=>matches(item,'materi kelas')))
})
test('market exports only inference fields, preserving predictions and rejecting invalid model data',async()=>{
  const row = await draft({...model,memory:['keep-private'],source:{url:'private-path'}},meta)
  assert.doesNotMatch(JSON.stringify(row),/keep-private|private-path/)
  assert.deepEqual(predict(meta.examples[0],row.model),predict(meta.examples[0],model))
  for (const update of [{weights:[]},{weights:model.weights.map(()=>Infinity)},{scale:[-1]}, {cut:null},
    {vocab:{'__proto__':5}},{vocab:Object.fromEntries(Object.keys(model.vocab).map(k=>[k,0]))},
    {labels:['a','a']},{labels:['oos','b']},{labels:['<a>','b']},{mode:'unsafe'}]) {
    assert.throws(()=>portableModel({...model,...update}))
  }
  assert.throws(()=>parseJSON('{}',1),/size/)
  assert.throws(()=>parseJSON('{'),/valid JSON/)
  await assert.rejects(draft(model,{...meta,title:'title\u202e'}))
  await assert.rejects(draft(model,{...meta,examples:[]}))
  await assert.rejects(draft(model,{...meta,license:'unknown'}))
})
test('market rejects extra metadata, hidden edits, forged results, digest mismatches and duplicate IDs',async()=>{
  const row = await sample()
  assert.deepEqual(await checkListing(row),row)
  for (const update of [{script:'alert()'},{benchmark:{correct:1,total:1,dataset:'tools'}},
    {model:{...row.model,memory:['secret']}},{model:{...row.model,cut:0.1}},{id:'0'.repeat(64)}]) {
    await assert.rejects(checkListing({...row,...update}))
  }
  await assert.rejects(checkCatalog([row,row]),/already/)
})
test('market CLI requires the reviewed contents and leaves the existing catalog intact on failure',async t=>{
  const {dir,catalog} = scratch(t)
  const file = join(dir,'listing.json')
  const row = await sample()
  writeFileSync(file,JSON.stringify(row))
  const review = await run(['inspect',file])
  assert.equal(review.reviewSHA256,await fingerprint(row))
  assert.equal(review.predictions.length,2)
  writeFileSync(file,JSON.stringify({...row,author:'Changed'}))
  await assert.rejects(run(['approve',file,review.reviewSHA256,catalog]),/hash mismatch/)
  assert.deepEqual(await readCatalog(catalog),[])
  writeFileSync(file,JSON.stringify(row))
  await run(['approve',file,review.reviewSHA256,catalog])
  const before = readFileSync(catalog)
  await assert.rejects(run(['approve',file,review.reviewSHA256,catalog]),/already/)
  assert.deepEqual(readFileSync(catalog),before)
  assert.equal((await run(['check',catalog])).listings,1)
  await run(['remove',row.id,catalog])
  assert.deepEqual(await readCatalog(catalog),[])
  await assert.rejects(run(['seed',catalog]),/EEXIST/)
})
test('isolated inbox rejects cross-origin writes, hides pending files and exposes only approved listings',async t=>{
  const {dir,catalog} = scratch(t)
  const server = await marketServer(dir)
  try {
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
  } catch (e) {
    if (e.code === 'EPERM') return t.skip('Loopback unavailable')
    throw e
  }
  t.after(()=>{server.closeAllConnections();server.close()})
  const base = 'http://127.0.0.1:' + server.address().port
  const row = await sample()
  const post = (origin,listing=row) => fetch(base+'/submit',{method:'POST',
    headers:{'Content-Type':'application/json',origin},body:JSON.stringify(listing)})
  const get = path => fetch(base+'/'+path)
  assert.match(await (await get('market.html')).text(),/data-review-inbox/)
  assert.equal((await get('api/state')).status,404)
  assert.equal((await post('https://example.invalid')).status,403)
  assert.equal((await post(base,{...row,note:'extra'})).status,400)
  const pending = await post(base)
  assert.equal(pending.status,201)
  const {receipt} = await pending.json()
  const file = 'inbox/'+receipt+'.json'
  assert.equal((await post(base)).status,409)
  assert.equal((await get(file)).status,404)
  assert.deepEqual(await (await get('market.json')).json(),[])
  assert.deepEqual(readdirSync(join(dir,'inbox')),[receipt+'.json'])
  await run(['approve',join(dir,file),receipt,catalog])
  assert.deepEqual(await (await get('market.json')).json(),[row])
  assert.equal((await post(base,{...row,title:'A revised name'})).status,409)
})
