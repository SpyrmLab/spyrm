// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {load} from '../engine/data.mjs'
import {core, predict} from '../engine/features.mjs'
import {packs} from '../public/field-pack.mjs'
import {examinePlaces} from '../public/places-check.mjs'

// A small fixed router for checking report accounting with the real inference
// code. Scores for actual gallery checkpoints are recorded in the guide.
const labels = ['BookRestaurant', 'GetDirections', 'GetPlaceDetails', 'GetWeather', 'SearchPlace']
const model = {
  format: 'spyrm-router-v1', mode: 'Words', labels, novelty: 1, cut: 0.25,
  vocab: {'w.table': 0, 'w.bus': 1, 'w.at': 2, 'w.tomorrow': 3, 'w.nearest': 4},
  scale: labels.map(() => 1),
  weights: labels.flatMap((_, i) => labels.map((_, j) => i === j ? 3 : 0))
}
const models = [model, {...model, cut: 1}]
const hash = object => createHash('sha256').update(JSON.stringify(object)).digest('hex')

test('Places 01 has frozen, matched prompts, distinct from Field 01 and bundled splits', async () => {
  const seen = new Set()
  const normalize = text => core.words(text).join(' ')
  for (const task of ['tools', 'inbox', 'travel']) {
    const {train, val, test} = load(task)
    for (const [text] of [...train, ...val, ...test]) seen.add(normalize(text))
  }
  for (const rows of Object.values(packs)) for (const [text] of rows) seen.add(normalize(text))
  const hashes = {
    id: '50c91d60a1902403ffab4795c1e65f4bfba2f4c01137e9bffe107d0863b2ed7b',
    en: '344564e18c63f039651fcf08bb20cac94126d5f7f30131ecc29bc1518519bc89'
  }
  const pairs = []
  for (const language of ['id', 'en']) {
    const report = await examinePlaces(language, [model], predict)
    assert.equal(report.edition, 'places-01')
    assert.equal(report.language, language)
    assert.equal(report.key, 'places-' + language)
    assert.equal(report.packSha256, hashes[language])
    assert.equal(report.packSha256, hash(report.cases.map(({routes, ...row}) => row)))
    assert.equal(report.cases.length, 80)
    assert.equal(report.total, report.inScope + report.outside + report.ambiguous)
    assert.deepEqual([report.total, report.inScope, report.directions, report.ambiguous, report.outside], [80, 50, 10, 15, 15])
    assert.equal(new Set(report.cases.map(row => row.id)).size, 80)
    for (const label of labels) assert.equal(report.cases.filter(c => c.expected === label).length, 10)
    for (const kind of ['ambiguous', 'outside']) assert.equal(report.cases.filter(c => c.kind === kind && c.expected === 'oos').length, 15)
    for (const row of report.cases) {
      const message = normalize(row.text)
      assert(!seen.has(message), row.text)
      seen.add(message)
    }
    assert.equal(report.cases[0].text, language === 'id' ? 'Di mana restoran terdekat?' : 'Where is the nearest restaurant?')
    assert.equal(report.cases[0].expected, 'SearchPlace')
    pairs.push(report.cases.map(({id, kind, expected}) => ({id, kind, expected})))
  }
  assert.deepEqual(pairs[0], pairs[1])
})

test('Places 01 reports exact routes and distinguishes wrong destinations, held requests and false forwards', async () => {
  const report = await examinePlaces('en', models, predict)
  assert.deepEqual(await examinePlaces('en', models, predict), report)
  for (const [i, c] of report.checkpoints.entries()) {
    assert.equal(c.sha256, hash(models[i]))
    for (const row of report.cases) assert.equal(row.routes[i], predict(row.text, models[i]).route)
    const count = fn => report.cases.filter(row => fn(row, row.routes[i])).length
    assert.equal(c.correct, count((row, route) => row.expected === route))
    assert.equal(c.routed, count((row, route) => row.kind === 'inScope' && row.expected === route))
    assert.equal(c.directionsCorrect, count((row, route) => row.expected === 'GetDirections' && route === row.expected))
    assert.equal(c.held, count((row, route) => row.kind === 'inScope' && route === 'oos'))
    assert.equal(c.ambiguousHeld, count((row, route) => row.kind === 'ambiguous' && route === 'oos'))
    assert.equal(c.falseForwards, count((row, route) => row.kind === 'outside' && route !== 'oos'))
    assert.equal(c.correct, c.routed + c.ambiguousHeld + report.outside - c.falseForwards)
    assert.equal(c.routed + c.wrong + c.held, report.inScope)
  }
  const [a, b] = report.checkpoints
  assert(a.wrong && a.directionsCorrect && a.falseForwards && a.ambiguousHeld < report.ambiguous)
  assert.deepEqual([b.correct, b.routed, b.held, b.ambiguousHeld, b.falseForwards], [30, 0, 50, 15, 0])
})

test('Places 01 rejects unsupported languages, incompatible models and invalid thresholds', async () => {
  await assert.rejects(examinePlaces('fr', models, predict))
  for (const invalid of [[], [...models, model], [{...model, cut: NaN}], [{...model, format: 'other'}],
    [{...model, labels: [...labels.slice(1), 'SearchPlace']}], [{...model, labels: labels.slice(1)}]]) {
    await assert.rejects(examinePlaces('en', invalid, predict))
  }
})

test('offline CLI reproduces public checks and keeps local messages out of both output streams', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'spyrm-places-'))
  t.after(() => rmSync(dir, {recursive: true, force: true}))
  const files = models.map((m, i) => {
    const path = join(dir, i + '.json')
    writeFileSync(path, JSON.stringify(m))
    return path
  })
  const run = (...args) => spawnSync(process.execPath, ['scripts/places-check.mjs', ...args],
    {cwd: new URL('../', import.meta.url), encoding: 'utf8'})
  for (const language of ['id', 'en']) {
    const {status, stdout, stderr} = run(language, ...files)
    assert.equal(status, 0, stderr)
    assert.deepEqual(JSON.parse(stdout), await examinePlaces(language, models, predict))
  }
  const path = join(dir, 'local-check-001.json')
  const examples = [
    ['bus local-check-001', 'GetDirections'],
    ['local-check-002', 'ambiguous'],
    ['table local-check-003', 'outside']
  ]
  writeFileSync(path, JSON.stringify(examples))
  const {status, stdout, stderr} = run('local', path, ...files)
  assert.equal(status, 0, stderr)
  assert.doesNotMatch(stdout + stderr, /local-check/)
  const result = JSON.parse(stdout)
  assert.equal(result.key, 'places-local')
  assert.equal(Object.hasOwn(result, 'cases'), false)
  assert.equal(Object.hasOwn(result, 'packSha256'), false)
  assert.deepEqual([result.total, result.inScope, result.directions, result.ambiguous, result.outside], [3,1,1,1,1])
  assert.deepEqual(result.checkpoints.map(c => [c.routed, c.directionsCorrect, c.ambiguousHeld, c.falseForwards]),
    [[1,1,1,1],[0,0,1,0]])
  for (const invalid of [
    'local-check malformed JSON', [], [['local-check', 'oos']], [['local-check', 'typo']],
    [...examples, ['TABLE LOCAL CHECK 003!', 'outside']], [['local-check'.repeat(60), 'ambiguous']]
  ]) {
    writeFileSync(path, typeof invalid === 'string' ? invalid : JSON.stringify(invalid))
    const failure = run('local', path, ...files)
    assert.equal(failure.status, 1)
    assert.equal(failure.stdout, '')
    assert.doesNotMatch(failure.stderr, /local-check/)
  }
})
