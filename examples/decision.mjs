// SPDX-License-Identifier: MIT
// Run the comparison in memory. No saved checkpoints or external services.
import {load} from '../engine/data.mjs'
import {predict} from '../engine/features.mjs'
import {runTrial} from '../pass/trial.mjs'

const flags = process.argv.slice(2)
if (flags.length > 1 || (flags.length && flags[0] !== '--json')) {
  console.error('Usage: node examples/decision.mjs [--json]')
  process.exit(2)
}

const {baseline, challenger, report} = await runTrial({seed: 42})
const changes = []
for (const [text, expected] of load('tools').test) {
  const before = predict(text, baseline).route
  const after = predict(text, challenger).route
  if (before !== after) changes.push({text, expected, before, after})
}
const {test, actor, candidates, trainCount, validationCount, folds, fits, pass} = report
const [a, b] = test.checkpoints
const checks = [
  ['Fewer unrelated messages forwarded', b.falseForwards < a.falseForwards],
  ['At least as many valid requests routed correctly', b.routed >= a.routed],
  ['No increase in wrong destinations', b.wrong <= a.wrong],
  ['At least as many correct decisions', b.correct >= a.correct]
]
if (checks.every(([, ok]) => ok) !== pass) throw Error('Update the example to match the trial policy.')

if (flags.includes('--json')) {
  console.log(JSON.stringify({report, changes, checks}, null, 2))
} else {
  const name = route => route === 'oos' ? 'hold for review' : route
  console.log('Spyrm  /  Tool router  /  seed ' + report.seed)
  console.log('Pip    ' + trainCount + ' examples, ' + folds + ' folds, ' + fits + ' specialist fits')
  for (const c of candidates) {
    console.log(c.actor.padEnd(7) + c.mode.padEnd(8) + c.validationCorrect + '/' + validationCount + ' correct · validation score ' + c.validationScore.toFixed(3))
  }
  console.log('Echo   Selected ' + actor + ' on validation before opening the test set.')
  console.log('Kip    Tested both models on ' + test.total + ' held-out messages.\n')
  console.log('Correct decisions          ' + a.correct + ' → ' + b.correct + '  of ' + test.total)
  console.log('Correct routes             ' + a.routed + ' → ' + b.routed + '  of ' + test.inScope)
  console.log('False forwards              ' + a.falseForwards + ' → ' + b.falseForwards + '  of ' + test.outside)
  console.log('\nChanged decisions')
  for (const {text, expected, before, after} of changes) {
    console.log('  ' + text)
    console.log('    ' + name(before) + ' → ' + name(after) + '   (expected ' + name(expected) + ')')
  }
  console.log('\n' + (pass ? 'Candidate passed.' : 'Keep the reference model.'))
  for (const [rule, ok] of checks) console.log((ok ? '  PASS  ' : '  FAIL  ') + rule)
}
