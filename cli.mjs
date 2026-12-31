#!/usr/bin/env node
// SPDX-License-Identifier: MIT
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { correct, datasets, load, parse, portable, predict, train } from './engine/index.mjs'

const help = `Spyrm · local CPU routing lab

  node cli.mjs datasets
  node cli.mjs train <dataset|file|-> [--out DIR] [--epochs 8] [--seed 42] [--mode Auto] [--progress]
  node cli.mjs predict <DIR> <message|-> [--version N]
  node cli.mjs report <DIR> [--version N] [--details]
  node cli.mjs correct <DIR> <message|-> <label> [--details]
  node cli.mjs export <DIR> --out FILE [--format html|json] [--version N]

Use - to read sensitive input from stdin. Training without --out writes no files.
A saved run contains private example text and model weights. Use a new private directory.
Use --details only when it is safe to print individual cases. Read docs/cli.md for examples.`

const commands = {
  datasets: [0],
  train: [1, 'out', 'epochs', 'seed', 'mode', 'progress'],
  predict: [2, 'version'],
  report: [1, 'version', 'details'],
  correct: [3, 'details'],
  export: [1, 'out', 'format', 'version']
}
const print = value => console.log(JSON.stringify(value, null, 2))
const input = s => s === '-' ? readFileSync(0, 'utf8').trim() : s
const save = (file, body) => writeFileSync(file, body, { flag: 'wx', mode: 0o600 })
const versionFile = n => 'version-' + String(n).padStart(4, '0') + '.json'

function summarize(report, details) {
  const { details: rows, ...summary } = report
  return details ? { ...summary, details: rows } : summary
}

function saveVersion(dir, n, model, report) {
  save(join(dir, versionFile(n)), JSON.stringify({model, report}))
}

function openRun(dir, version) {
  const entries = readdirSync(dir).filter(p => /^version-\d{4}\.json$/.test(p)).sort()
  if (!entries.length) throw Error('No model versions in this directory.')
  const file = version === undefined ? entries.at(-1) : versionFile(version)
  if (!entries.includes(file)) throw Error('No such version.')
  const n = Number(file.slice(8, 12))
  return { n, ...JSON.parse(readFileSync(join(dir, file), 'utf8')) }
}

function run() {
  const [command, ...args] = process.argv.slice(2)
  if (!command || ['-h', '--help', 'help'].includes(command)) return console.log(help)
  if (!Object.hasOwn(commands, command)) throw Error('Unknown command. Use node cli.mjs help.')
  const [argc, ...flags] = commands[command]
  const options = Object.fromEntries(flags.map(key => [key, {
    type: ['progress', 'details'].includes(key) ? 'boolean' : 'string'
  }]))
  const { positionals, values: opts } = parseArgs({ args, options, allowPositionals: true })
  if (positionals.length !== argc) throw Error('Wrong number of arguments. Use node cli.mjs help.')
  for (const opt of ['version', 'seed', 'epochs']) {
    if (opts[opt] !== undefined) {
      if (!/^\d{1,10}$/.test(opts[opt])) throw Error('Expected a nonnegative integer for --' + opt + '.')
      opts[opt] = Number(opts[opt])
    }
  }
  if (opts.out !== undefined && !opts.out.trim()) throw Error('Choose a file or directory for --out.')
  if (command === 'datasets') return print(datasets())
  const [target, message, label] = positionals
  if (command === 'train') {
    const source = datasets().find(o => o.id === target)?.id ?? 'custom'
    const data = source === 'custom' ? parse(target === '-' ? input('-') : readFileSync(target, 'utf8')) : load(source)
    const {epochs, seed, mode} = opts
    const { model, report } = train(data, { epochs, seed, mode }, event => {
      if (opts.progress) console.error(JSON.stringify(event))
    })
    if (opts.out) {
      mkdirSync(dirname(resolve(opts.out)), { recursive: true, mode: 0o700 })
      mkdirSync(opts.out, { mode: 0o700 })
      save(join(opts.out, 'source.json'), JSON.stringify({source, data}))
      saveVersion(opts.out, 0, model, report)
    }
    return print({ source, saved: Boolean(opts.out), version: 0, report: summarize(report, false) })
  }

  const { n, model, report } = openRun(target, opts.version)
  if (command === 'predict') return print({ version: n, ...predict(input(message), model) })
  if (command === 'report') return print({ version: n, report: summarize(report, opts.details) })

  const {source, data} = JSON.parse(readFileSync(join(target, 'source.json'), 'utf8'))
  if (command === 'correct') {
    const result = correct(model, input(message), label, data)
    const { accepted, gained, lost } = result
    if (accepted) saveVersion(target, n + 1, result.model, result.report)
    return print({
      version: accepted ? n + 1 : n, accepted, gained, lost, message: result.message,
      ...(opts.details ? { regressions: result.regressions, improvements: result.improvements } : {})
    })
  }
  if (!opts.out) throw Error('Choose a new file with --out.')
  const format = opts.format ?? (opts.out.endsWith('.json') ? 'json' : 'html')
  if (!['html', 'json'].includes(format)) throw Error('Choose html or json.')
  save(opts.out, format === 'json' ? JSON.stringify(model) : portable(model, source))
  print({ saved: true, format, version: n })
}

try {
  run()
} catch (err) {
  process.exitCode = 1
  const reason = err.code === 'EEXIST' ? 'Output already exists. Choose a new path.'
    : err.code?.startsWith('ERR_PARSE_ARGS') ? 'Invalid arguments. Use node cli.mjs help.'
    : err instanceof SyntaxError ? 'Could not read a saved run.' : err.message
  console.error('Spyrm: ' + reason)
}
