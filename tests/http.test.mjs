// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import {createHash} from 'node:crypto'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { createLab } from '../server.mjs'
import { predict } from '../engine/index.mjs'

test('loopback HTTP service', { timeout: 20000 }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'spyrm-http-'))
  const {server, lab} = createLab(dir, false)
  t.after(async () => {
    if (server.listening) {
      const closed = once(server, 'close')
      server.close()
      server.closeAllConnections()
      await closed
    }
    if (lab.busy) lab.stop(lab.busy.id)
    await lab.finished
    rmSync(dir, {recursive: true, force: true})
  })

  try {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
  } catch (error) {
    if (error.code === 'EPERM') return t.skip('Loopback binding is restricted.')
    throw error
  }
  const origin = 'http://127.0.0.1:' + server.address().port
  const [meta,zip,alias]=await Promise.all(['/release.json','/spyrm-source.zip','/source/'].map(path=>fetch(origin+path)))
  assert.equal(alias.status,200)
  assert.match(await alias.text(),/spyrm-source.zip/)
  for(const name of ['pair-view','lang/pair','edit-check','edit-session','edit-view','rule-feedback','engine/draft','engine/calculation','engine/format-checks']){
    const route=await fetch(origin+'/'+name+'.mjs')
    assert.equal(route.status,200,name)
    assert.match(route.headers.get('Content-Type'),/^text\/javascript/)
    assert((await route.text()).includes('SPDX-License-Identifier'))
  }
  for(const name of ['engine/second-read','engine/field-lessons','engine/source-check','paired','scripts/pair','compose-server']){
    assert.equal((await fetch(origin+'/'+name+'.mjs')).status,404,name)
  }
  const roster=await fetch(origin+'/api/pairs')
  assert.equal(roster.status,200)
  assert.ok(Array.isArray((await roster.json()).pairs))
  assert.equal((await fetch(origin+'/compare.html')).status,200)
  assert.equal((await fetch(origin+'/api/pairs',{method:'POST',headers:{'content-type':'application/json'},body:'{}'})).status,400)
  assert.equal((await fetch(origin+'/api/pairs',{headers:{Origin:'https://example.org'}})).status,403)
  const info=await meta.json()
  const bytes=Buffer.from(await zip.arrayBuffer())
  assert.equal(info.bytes,bytes.length)
  assert(info.files>100)
  assert.equal(createHash('sha256').update(bytes).digest('hex'),info.sha256)
  assert.equal(info.repository,null)
  // node:http allows explicit Host and Fetch Metadata headers for guard tests.
  function open(path, {body, headers} = {}) {
    return new Promise((resolve, reject) => {
      const options = {agent: false, signal: AbortSignal.timeout(10000), headers}
      if (body !== undefined) {
        options.method = 'POST'
        options.headers = {'Content-Type': 'application/json', Origin: origin, ...headers}
      }
      const req = request(origin + path, options, resolve)
      req.on('error', reject)
      req.end(typeof body === 'string' ? body : JSON.stringify(body))
    })
  }

  async function read(path, status = 200, options) {
    const response = await open(path, options)
    const chunks = []
    for await (const chunk of response) chunks.push(chunk)
    const text = Buffer.concat(chunks).toString()
    assert.equal(response.statusCode, status, path + ' ' + text.slice(0, 120))
    assert.equal(response.headers['x-content-type-options'], 'nosniff')
    assert.equal(response.headers['cache-control'], 'no-store')
    const data = response.headers['content-type'].startsWith('application/json') ? JSON.parse(text) : text
    if (status >= 400) assert.ok(data.error)
    return {data, headers: response.headers}
  }

  await t.test('serves the UI and an empty run history with local datasets', async () => {
    const home = await read('/')
    assert.match(home.headers['content-type'], /^text\/html/)
    assert.match(home.headers['content-security-policy'], /frame-ancestors 'none'/)
    assert.match(home.data, /<title>Spyrm · Training Lab<\/title>/)
    assert.equal(home.data.match(/aria-label="Spyrm lab"/g).length, 2)
    assert.match(home.data, /Ask Echo/)
    const {data} = await read('/api/state')
    assert.deepEqual(data.runs, [])
    assert.ok(data.datasets.some(d => d.id === 'tools'))
    assert.ok((await read('/api/data?id=tools')).data.train.length)
    await read('/server.mjs', 404)
    await read('/.spyrm/runs/example.json', 404)
  })

  await t.test('agent state is paused for test workspaces and streams immediately without starting a run', async () => {
    const {data}=await read('/api/agents')
    assert.equal(data.phase,'paused')
    assert.equal(data.history.length,0)
    const feed=await fetch(origin+'/api/agents/events')
    const reader=feed.body.getReader()
    try{
      let event=''
      while(!event.includes('\n\n')){
        const {value,done}=await reader.read()
        assert.equal(done,false)
        event+=new TextDecoder().decode(value)
      }
      const snapshot=JSON.parse(event.slice(6).split('\n\n')[0])
      assert.deepEqual(snapshot,data)
      assert.equal(Object.keys(snapshot.agents).length,6)
    }finally{await reader.cancel()}
    assert.equal(lab.runs.length,0)
  })

  await t.test('rejects foreign callers and invalid input before starting a worker', async () => {
    const body = {dataset: 'tools'}
    for (const headers of [
      {Host: 'example.invalid'}, {Origin: 'https://example.invalid'}, {'Sec-Fetch-Site': 'cross-site'},
    ]) await read('/api/train', 403, {body, headers})
    await read('/api/state', 403, {headers: {'Sec-Fetch-Site': 'cross-site'}})
    await read('/api/train', 400, {body, headers: {'Content-Type': 'text/plain'}})
    for (const invalid of ['{', [], null, {...body, epochs: -1}])
      await read('/api/train', 400, {body: invalid})
    assert.deepEqual((await read('/api/state')).data.runs, [])
  })

  await t.test('streams live training, classifies a batch and exports matching private artifacts', async t => {
    const events = await open('/api/events')
    t.after(() => events.destroy())
    assert.equal(events.statusCode, 200)
    assert.match(events.headers['content-type'], /^text\/event-stream/)
    const lines = createInterface({input: events})
    const {data: {id}} = await read('/api/train', 202, {body: {dataset: 'tools'}})
    assert.ok(id)
    const ticks = []
    for await (const line of lines) {
      if (!line.startsWith('data: ')) continue
      const tick = JSON.parse(line.slice(6))
      assert.equal(tick.id, id)
      ticks.push(tick)
      if (tick.status !== 'training') break
    }
    assert.equal(ticks[0].status, 'training')
    assert.equal(ticks.at(-1).status, 'ready')
    const {data: run} = await read('/api/run?id=' + id)
    assert.equal(ticks[0].kind, 'start')
    assert.equal(ticks.at(-1).kind, 'end')
    assert.deepEqual(run.steps, ticks.filter(t => t.kind === 'progress').map(t => t.step))
    assert.equal(run.report.total, run.counts.test)
    const {data: state} = await read('/api/state')
    assert.equal(state.busy, null)
    assert.equal(state.runs[0].id, id)
    assert.ok(!('report' in state.runs[0]))
    const tools = state.datasets.find(d => d.id === 'tools')
    const texts = [tools.sample, tools.correctionSample]
    const {data: {predictions}} = await read('/api/predict', 200, {body: {id, texts}})
    assert.equal(predictions[0].route, tools.sampleLabel)
    await read('/api/predict', 400, {body: {id, texts: ['']}})
    const url = '/api/export?id=' + id + '&type='
    const weights = await read(url + 'weights')
    assert.match(weights.headers['content-disposition'], /attachment;.*spyrm-weights\.json/)
    assert.equal(weights.data.format, 'spyrm-router-v1')
    assert.deepEqual(predictions, texts.map(text => predict(text, weights.data)))
    const app = await read(url + 'app')
    assert.match(app.headers['content-disposition'], /attachment;.*spyrm-offline\.html/)
    assert.match(app.data, /default-src 'none'/)
    assert.deepEqual((await read(url + 'report')).data.report, run.report)
    await read(url + 'unknown', 400)
    await read('/api/delete', 200, {body: {id}})
    await read(url + 'weights', 400)
    assert.deepEqual((await read('/api/state')).data.runs, [])
  })
})
