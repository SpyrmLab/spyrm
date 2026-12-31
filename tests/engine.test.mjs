// SPDX-License-Identifier: MIT
import test from 'node:test'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { datasets, load, parse, train, predict, correct, portable } from '../engine/index.mjs'

import { readRows } from '../engine/data.mjs'

const options = datasets()
const tools = load('tools')
const config = { epochs: 8, mode: 'Auto', seed: 42 }
const passes = []
const { model, report } = train(tools, config, p => passes.push(p))
const custom = ['refund', 'delivery'].flatMap(label =>
  Array.from({length: 10}, (_, i) => ({ label, text: label + ' inquiry ' + i })))

test('catalog IDs are whitelisted and cached data is isolated', () => {
  assert.deepEqual(options.map(o => o.id), ['tools', 'inbox', 'travel'])
  assert.throws(() => load('../secrets'), /dataset/)
  const local = load('tools')
  local.train.pop()
  assert.deepEqual(load('tools'), tools)
})

test('one real optimizer event per pass with adaptive rehearsal and a selection trace', () => {
  assert.equal(passes.length, 24)
  for (const [i, pass] of passes.entries()) {
    assert.equal(pass.step, i + 1)
    assert.equal(pass.total, 24)
    assert.equal(pass.epoch, i % 8 + 1)
    assert.equal(pass.validationRows, tools.val.length)
    assert.ok(pass.loss > 0 && Number.isFinite(pass.loss))
    assert.ok(pass.accuracy >= 0 && pass.accuracy <= 1)
    assert.ok(pass.rehearsed <= Math.ceil(tools.train.length * 0.15))
    assert.equal(!!pass.rehearsal,pass.rehearsed>0)
    if(pass.rehearsal){
      const {row,before,after}=pass.rehearsal
      assert.ok(Number.isInteger(row)&&tools.train[row])
      assert.ok(before>=0&&before<.7&&after>=0&&after<=1)
    }
    assert.ok(pass.bestScore >= pass.score - 1e-12)
  }
  assert.ok(passes.some(p => p.rehearsed > 0))
  assert.equal(model.mode, passes.at(-1).bestMode)
  assert.deepEqual(report.attempts.map(a => a.mode), ['Words', 'Pieces', 'Mixed'])
  assert.equal(train(tools, { mode: 'Mixed', epochs: 1 }).report.attempts.length, 1)
})

test('test-set substitutions never modify learned parameters or model choice', () => {
  const data = structuredClone(tools)
  for (const [i, row] of data.test.entries()) row[0] = 'unseenholdoutmessage ' + i
  const out = train(data, config)
  assert.deepEqual(out.model, model)
  assert.notEqual(out.report.accuracy, report.accuracy)
  assert.equal(Object.hasOwn(out.model.vocab, 'w.unseenholdoutmessage'), false)
})

test('held-out decisions and confidence survive a JSON round trip on every dataset', () => {
  for (const ds of options) {
    const data = load(ds.id)
    const {model, report: r} = train(data)
    const clone = JSON.parse(JSON.stringify(model))
    assert.equal(r.total, ds.counts.test)
    assert.equal(r.total, r.known + r.unknown)
    assert.equal(r.correct, r.knownCorrect + r.unknown - r.unknownSent)
    assert.equal(r.total, r.knownCorrect + r.wrong + r.unknownSent + r.review)
    assert.equal(r.accuracy, r.correct / r.total)
    assert.equal(r.coverage, (r.total - r.review) / r.total)
    assert.equal(r.baseline, r.baselineMetrics.correct / r.total)
    assert.equal(r.perLabel.reduce((a, b) => a + b.correct, 0), r.correct)
    assert.equal(r.correct, r.details.filter(x => x.label === x.route).length)
    assert.equal(r.details.length, data.test.length)
    for (const item of r.details) {
      const p = predict(item.text, clone)
      assert.equal(p.route, item.route)
      assert.equal(p.score, item.score)
      assert.ok(Math.abs(Object.values(p.scores).reduce((a, b) => a + b) - 1) < 1e-10)
    }
  }
})

test('review unknown features and reject invalid settings and inputs', () => {
  assert.equal(predict('🪸', model).route, 'oos')
  assert.equal(predict('🪸', model).score, 0)
  for (const text of ['', 'x'.repeat(513), true, null]) assert.throws(() => predict(text, model))
  for (const opts of [{epochs:0}, {epochs:1.5}, {seed:-1}, {mode:'fake'}]) assert.throws(() => train(tools, opts))
  assert.throws(() => train({...tools, test: tools.val}), /Duplicate/)
  assert.throws(() => correct(model, 'A message', 'invalid', tools), /trained labels/)
})

test('guard accepts safe changes, keeps previous corrections and never mutates weights', () => {
  assert.throws(() => correct(model, tools.test[0][0], 'human', tools), /Reserved/)
  assert.throws(() => correct(model, tools.val[0][0], 'human', tools), /Reserved/)
  const before = JSON.stringify(model)
  const text = options[0].correctionSample
  const good = correct(model, text, 'status', tools)
  assert.equal(good.accepted, true)
  assert.equal(good.lost, 0)
  assert.ok(good.gained > 0)
  assert.equal(good.report.replay, true)
  assert.equal(predict(text, good.model).route, 'status')
  assert.equal(predict(text, model).route, 'oos')
  const bad = correct(good.model, text, 'docs', tools)
  assert.equal(bad.accepted, false)
  assert.ok(bad.regressions.some(row => row.text === 'Correction 1'))
  assert.equal(bad.model, good.model)
  assert.equal(JSON.stringify(model), before)
  const travel = load('travel')
  const conflict = correct(train(travel).model, 'is my flight delayed', 'car_rental', travel)
  assert.equal(conflict.accepted, false)
  assert.ok(conflict.lost > 0)
  assert.equal(conflict.lost, conflict.regressions.length)
  assert.ok(conflict.regressions.every(r => r.before === r.label && r.after !== r.label))
})

test('CSV, TSV, JSON, JSONL imports share one repeatable split and reject leakage', () => {
  const csv = 'text,label\r\n' + custom.map(r => '"' + r.text + '",' + r.label).join('\r\n')
  const tsv = custom.map(r => r.label + '\t' + r.text).join('\n')
  const rows = parse(JSON.stringify(custom))
  assert.equal(rows.train.length, 12)
  assert.equal(rows.val.length, 4)
  assert.equal(rows.test.length, 4)
  for (const raw of [csv, tsv, custom.map(r => JSON.stringify(r)).join('\n')]) assert.deepEqual(parse(raw), rows)
  const mixed = parse(tsv + '\noos\tHello\noos\tBye')
  assert.equal(mixed.val.length, 5)
  assert.equal(mixed.test.length, 5)
  assert.ok(mixed.train.every(row => row[1] !== 'oos'))
  const quoted = parse(csv.replace('delivery inquiry 0', 'Delivery, ""late""\nplease help.'))
  assert.ok(Object.values(quoted).flat().some(([text]) => text === 'Delivery, "late"\nplease help.'))
  assert.throws(() => parse(tsv + '\nother\tREFUND inquiry 0!'), /Duplicate/)
  assert.throws(() => parse(tsv + '\nother\tｒｅｆｕｎｄ inquiry 0'), /Duplicate/)
  assert.throws(() => parse(tsv + '\noos\tOnly one'), /at least 2/)
  assert.throws(() => parse(tsv + '\nconstructor\tInvalid key'), /label/)
  assert.throws(() => parse(csv + '\nmissing,label,extra'), /columns/)
  assert.throws(() => parse(csv + '\n"open,label'), /Unclosed/)
  assert.throws(() => parse('['), /JSON/)
  assert.throws(() => parse(''), /at least one message/)
})

test('offline exports are self-contained, escaped and omit report and correction history', () => {
  const lesson = correct(model, options[0].correctionSample, 'status', tools).model
  const html = portable({ ...lesson, vocab: { ...lesson.vocab, '</script><img src=evil>': 0 } }, 'tools')
  const license = readFileSync(new URL('../LICENSE', import.meta.url), 'utf8')
  assert.ok(html.includes(license))
  assert.match(html, /2026 Spyrm contributors/)
  assert.match(html, /2026 Local training lab contributors/)
  assert.ok(html.includes("default-src 'none'"))
  assert.ok(!html.includes('<img src=evil>'))
  assert.ok(!html.includes('script src='))
  assert.ok(!html.includes('fetch('))
  const weights = JSON.parse(html.match(/<script id="weights"[^>]*>([^<]*)<\/script>/)[1])
  assert.ok(!('memory' in weights || 'attempts' in weights))
  assert.equal(predict(options[0].correctionSample, weights).route, 'status')
  assert.ok(portable(model, 'travel').includes('CC BY 3.0'))
})

test('subword models can train when the word baseline sees only unique product IDs', () => {
  const rows = Array.from({length: 320}, (_, i) => (i % 2 ? 'red' : 'blue') + '\t' + String(i) + (i % 2 ? 'red' : 'blue'))
  const { report } = train(parse(rows.join('\n')), { mode: 'Pieces', epochs: 2 })
  assert.equal(report.baseline, 0)
  assert.ok(report.accuracy > 0.9)
})

function conversation({text, label}, id) {
  return {approved: true, conversation_id: id, messages: [
    {role: 'system', content: 'Private instruction'},
    {role: 'user', content: text},
    {role: 'assistant', content: 'Private note', tool_calls: [
      {id: 'call', type: 'function', function: {name: label, arguments: 'Private unparsed data'}}
    ]},
    {role: 'tool', tool_call_id: 'call', content: 'Private result'},
  ]}
}

test('approved transcripts become only user text and tool name before splitting', () => {
  const records = custom.map(conversation)
  const outside = [{text: 'Try a song', label: 'oos'}, {text: 'Do a dance', label: 'oos'}]
  const plain = parse(JSON.stringify([...custom, ...outside]))
  assert.deepEqual(parse(JSON.stringify([...records, ...outside])), plain)
  assert.deepEqual(parse([...records, ...outside].map(r => JSON.stringify(r)).join('\n')), plain)
  const sample = conversation(custom[0])
  sample.messages = sample.messages.slice(1, 3)
  assert.deepEqual(readRows(JSON.stringify(sample)), [[custom[0].text, custom[0].label]])
  assert.deepEqual(readRows('label,text\noos,Unknown'), [['Unknown', 'oos']])
  assert.throws(() => readRows('oos,Hi\noos,HI!'), /Duplicate/)
  assert.throws(() => readRows('label,text'), /at least one/)
})

test('conversation import rejects ambiguous, repeated and unapproved decisions', () => {
  const record = conversation(custom[0], 1)
  const [, user, assistant, result] = record.messages
  const [call] = assistant.tool_calls
  for (const approved of [undefined, false, 'true', 1])
    assert.throws(() => readRows(JSON.stringify({...record, approved})), /approved/)
  for (const messages of [
    null, [user], [assistant, user], [user, user, assistant], [user, assistant, result, assistant],
    [user, assistant, {...result, tool_call_id: 'unrelated'}], [user, {...assistant, tool_calls: []}],
    [user, {...assistant, tool_calls: [call, call]}], [user, {...assistant, function_call: {}}],
    [user, {role: 'assistant', tool_calls: [{function: {name: 'oos'}}]}],
  ]) assert.throws(() => readRows(JSON.stringify({...record, messages})), /function call|extra turn/)
  assert.throws(() => readRows(JSON.stringify({...record, label: 'refund'})), /mixes/)
  assert.throws(() => readRows(JSON.stringify([record, conversation(custom[1], ' 1 ')])), /Duplicate conversation_id/)
})
