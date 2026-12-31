// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'

const demo = fileURLToPath(new URL('../examples/decision.mjs', import.meta.url))
const run = (...args) => execFileSync(process.execPath, [demo, ...args], {encoding:'utf8'})

test('the README example explains the rejected candidate on the original messages', () => {
  const {report, changes, checks} = JSON.parse(run('--json'))
  assert.deepEqual(report.test.checkpoints.map(c => [c.correct,c.routed,c.falseForwards]), [[50,35,5],[51,34,3]])
  assert.equal(report.pass, false)
  assert.equal(report.actor, 'Zip')
  assert.deepEqual(checks.map(([, ok]) => ok), [true,false,true,true])
  assert.equal(changes.length, 3)
  assert.equal(changes.filter(c => c.after === c.expected).length, 2)
  assert.deepEqual(changes.filter(c => c.before === c.expected), [
    {text:'Could you explain the file size limit?',expected:'docs',before:'docs',after:'oos'}
  ])
  const text = run()
  for (const c of changes) assert.ok(text.includes(c.text))
  assert.match(text, /Keep the reference model/)
})
