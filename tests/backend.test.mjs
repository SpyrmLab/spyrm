// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import { once } from 'node:events'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Lab } from '../lab.mjs'

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'spyrm-lab-'))
  const lab = new Lab(dir, false)
  t.after(async () => {
    if (lab.busy) lab.stop(lab.busy.id)
    await lab.finished
    rmSync(dir, { recursive: true, force: true })
  })
  return { lab, dir }
}

test('worker trains, classifies, guards user edits, saves a revision and undoes it on restart', async t => {
  const { lab, dir } = fixture(t)
  const ticks = []
  lab.on('tick', e => ticks.push(e))
  const {id} = lab.start({dataset: 'tools'})
  await lab.finished
  const run = lab.ready(id)
  assert.equal(run.steps.length, 24)
  assert.equal(ticks[0].kind, 'start')
  assert.equal(ticks.filter(tick => tick.kind === 'progress').length, 24)
  const firstReplay = ticks[1].step.rehearsal
  assert.deepEqual(Object.keys(firstReplay).sort(), ['after','before','row'])
  assert.ok(firstReplay.before < .7 && firstReplay.after > firstReplay.before)
  assert.ok(firstReplay.row >= 0 && firstReplay.row < run.counts.train)
  assert.deepEqual(lab.run(run.id).steps[0].rehearsal, firstReplay)
  assert.equal(ticks.at(-1).status, 'ready')
  assert.equal(lab.busy, null)
  assert.equal(run.report.total, run.counts.test)
  assert.equal(run.revision, 0)
  const original = lab.export(id, 'weights')[2]
  const [mime, , app] = lab.export(id, 'app')
  assert.equal(mime, 'text/html')
  assert.ok(app.includes("default-src 'none'"))
  const {correctionSample: text, correctionLabel: label} = lab.catalog().find(d => d.id === 'tools')
  const classify = async instance => (await instance.classify(id, [text])).predictions[0].route
  assert.equal(await classify(lab), 'oos')
  assert.throws(() => lab.teach(id, {revision:0, text:lab.data('tools').test[0][0].toUpperCase(), label}), /Reserved/)
  const result = lab.teach(id, {revision:0, text, label})
  assert.equal(result.accepted, true)
  assert.equal(result.lost, 0)
  assert.equal(run.revision, 1)
  const summary = lab.status().runs[0]
  assert.ok(!('edits' in summary || 'lesson' in summary || 'report' in summary))
  assert.ok(run.report.replay)
  assert.equal(await classify(lab), label)
  assert.throws(() => lab.teach(id, {revision:0, text, label}), /changed/)
  assert.throws(() => lab.undo(id, 0), /revision/)
  const conflict = lab.teach(id, {revision:1, text, label:'docs'})
  assert.equal(conflict.accepted, false)
  assert.equal(run.revision, 1)
  assert.equal(await classify(lab), label)
  const restored = new Lab(dir)
  assert.equal(restored.runs.length, 1)
  assert.equal(await classify(restored), label)
  restored.undo(id, 1)
  assert.equal(await classify(restored), 'oos')
  assert.equal(restored.ready(id).revision, 0)
  assert.equal(restored.export(id, 'weights')[2], original)
  assert.ok(!existsSync(join(dir, id, '1.json')))
  const afterUndo = new Lab(dir)
  assert.equal(await classify(afterUndo), 'oos')
  assert.equal(afterUndo.run(id).report.replay, false)
  assert.equal(JSON.parse(afterUndo.export(id, 'report')[2]).edits.length, 0)
  assert.throws(() => afterUndo.export(id, 'unknown'), /export/)
  await assert.rejects(afterUndo.classify(id, ['']), /messages/)
  await assert.rejects(afterUndo.classify(id, Array(101).fill('x')), /messages/)
})

test('observation mode stops a live worker and reopens its slot', {timeout:12000}, async t => {
  const {lab, dir} = fixture(t)
  const tick = once(lab, 'tick')
  const {id} = lab.start({dataset:'inbox', observe:true, epochs:10})
  const [first] = await tick
  assert.equal(first.status, 'training')
  assert.equal(first.kind, 'start')
  const [progress] = await once(lab, 'tick')
  assert.equal(progress.step.step, 1)
  assert.equal(lab.status().busy, id)
  assert.throws(() => lab.start({dataset:'inbox'}), /occupied/)
  assert.throws(() => lab.remove(id), /Wait/)
  assert.throws(() => lab.stop('unknown'), /no longer/)
  lab.stop(id)
  await lab.finished
  assert.equal(lab.run(id).status, 'stopped')
  assert.equal(lab.status().busy, null)
  assert.throws(() => lab.ready(id), /completed/)
  assert.ok(!existsSync(join(dir, id, '0.json')))
  const {id: next} = lab.start({dataset:'inbox', mode:'Words', epochs:1})
  await lab.finished
  assert.equal(lab.ready(next).steps.length, 1)
  assert.equal(new Lab(dir).run(id).status, 'stopped')
})

test('private imports stay out of events and run summaries and are deleted with dependencies', async t => {
  const {lab, dir} = fixture(t)
  const raw = ['returns', 'billing'].flatMap(label =>
    Array.from({length: 10}, (_, i) => JSON.stringify({text:'Sample private phrase ' + label + ' ' + i, label}))).join('\n')
  assert.throws(() => lab.import('empty', 'bad data'))
  assert.throws(() => lab.import(' ', raw))
  assert.throws(() => lab.removeDataset('tools'))
  assert.throws(() => lab.start({dataset:'../other'}))
  assert.throws(() => lab.start({dataset:'tools', mode:'invalid'}))
  assert.throws(() => lab.start({dataset:'tools', epochs:0}))
  const info = lab.import('Private demo', raw)
  assert.equal(info.rows, 20)
  const events = []
  lab.on('tick', msg => events.push(msg))
  const {id} = lab.start({dataset:info.id, mode:'Mixed', epochs:2})
  await lab.finished
  const run = lab.ready(id)
  assert.equal(run.report.total, 4)
  assert.doesNotMatch(JSON.stringify(events), /Sample private phrase/)
  assert.doesNotMatch(JSON.stringify(lab.status()), /Sample private phrase/)
  const imported = join(dir, 'examples', info.id + '.json')
  if (process.platform !== 'win32') {
    for (const path of [imported, join(dir, 'runs', id + '.json'), join(dir, id, '0.json')]) {
      assert.equal(statSync(path).mode & 0o077, 0)
    }
  }
  assert.match(lab.export(id, 'report')[2], /Sample private phrase/)
  assert.doesNotMatch(lab.export(id, 'app')[2], /Sample private phrase/)
  const restart = new Lab(dir, false)
  assert.deepEqual(restart.data(info.id), lab.data(info.id))
  assert.throws(() => restart.removeDataset(info.id), /Remove/)
  restart.remove(id)
  restart.removeDataset(info.id)
  assert.equal(existsSync(join(dir, id)), false)
  assert.ok(!existsSync(imported))
  assert.deepEqual(readdirSync(join(dir, 'runs')), [])
  assert.throws(() => new Lab(dir, false).data(info.id))
})

test('fresh evaluation compares routes without training, recording or reusing known messages', async t => {
  const {lab}=fixture(t)
  const a=lab.start({dataset:'tools'}).id
  await lab.finished
  const b=lab.start({dataset:'tools',mode:'Words'}).id
  await lab.finished
  const before=JSON.stringify(lab.runs)
  const raw='label,text\ndocs,How can I integrate your custom SDK?\noos,Is this a recipe for pizza?'
  const {results}=await lab.challenge([a,b],raw)
  assert.equal(results.length,2)
  assert.equal(results[0].unknown,1)
  assert.equal(results[0].total,2)
  for(const r of results){
    assert.equal(r.correct,r.details.filter(d=>d.label===d.route).length)
    assert.equal(r.unknownSent,Number(r.details[1].route!=='oos'))
    assert.equal(r.details[0].route,(await lab.classify(r.id,[r.details[0].text])).predictions[0].route)
  }
  for(const split of ['train','val','test']){
    const [text,label]=lab.data('tools')[split][0]
    await assert.rejects(lab.challenge([a,b],JSON.stringify({label,text:text.toUpperCase()+'?!'})),/already/)
  }
  await assert.rejects(lab.challenge([a,a],raw),/different/)
  await assert.rejects(lab.challenge([a],'label,text\nbogus,Unknown category'),/Unknown label/)
  assert.equal(JSON.stringify(lab.runs),before)
  const c=lab.start({dataset:'inbox'}).id
  await lab.finished
  await assert.rejects(lab.challenge([a,c],raw),/same labels/)
})
