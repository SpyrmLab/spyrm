// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chmodSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { source, releaseInfo } from '../scripts/package.mjs'
import { predict } from '../engine/index.mjs'

const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url))

function lab(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'spyrm-cli-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  function execute(args, input, status = 0) {
    const child = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8', input })
    assert.equal(child.status, status, child.stderr)
    return { result: child.stdout ? JSON.parse(child.stdout) : undefined, log: child.stderr }
  }
  return { cwd, execute }
}

test('CLI stores immutable private versions and supports offline export and replay', t => {
  const { cwd, execute } = lab(t)
  const {result, log} = execute(['train', 'tools', '--out', 'lab', '--progress'])
  assert.equal(result.saved, true)
  assert.equal(result.version, 0)
  assert.ok(!('details' in result.report))
  assert.equal(log.trim().split('\n').length, 24)
  const state = join(cwd, 'lab', 'version-0000.json')
  const initial = readFileSync(state, 'utf8')
  if (process.platform !== 'win32') {
    assert.equal(statSync(join(cwd, 'lab')).mode & 0o077, 0)
    assert.equal(statSync(state).mode & 0o077, 0)
  }
  const message = 'What is the current uptime?'
  assert.equal(execute(['predict', 'lab', '-'], message).result.route, 'oos')
  const {result: edit} = execute(['correct', 'lab', '-', 'status'], message)
  assert.equal(edit.accepted, true)
  assert.equal(edit.version, 1)
  assert.equal(execute(['predict', 'lab', message]).result.route, 'status')
  assert.equal(execute(['predict', 'lab', message, '--version', '0']).result.route, 'oos')
  const {result: conflict} = execute(['correct', 'lab', message, 'docs'])
  assert.equal(conflict.accepted, false)
  assert.equal(conflict.version, 1)
  assert.ok(!('regressions' in conflict))
  assert.ok(execute(['report', 'lab', '--details']).result.report.details.length)
  assert.ok(!execute(['report', 'lab']).result.report.details)
  execute(['export', 'lab', '--out', 'local.html'])
  execute(['export', 'lab', '--out', 'model.json'])
  assert.match(readFileSync(join(cwd, 'local.html'), 'utf8'), /Spyrm/)
  const weights = JSON.parse(readFileSync(join(cwd, 'model.json'), 'utf8'))
  assert.equal(predict(message, weights).route, 'status')
  assert.match(execute(['export', 'lab', '--out', 'model.json'], undefined, 1).log, /already exists/)
  assert.match(execute(['train', 'tools', '--out', 'lab'], undefined, 1).log, /already exists/)
  assert.equal(readFileSync(state, 'utf8'), initial)
})

test('custom CLI training from stdin writes nothing by default', t => {
  const {cwd, execute} = lab(t)
  const data = ['delivery', 'refund'].map(label =>
    Array.from({length: 6}, (_, i) => label + ',private example ' + label + i).join('\n')).join('\n')
  const {result} = execute(['train', '-', '--mode', 'Words', '--epochs', '2'], data)
  assert.equal(result.saved, false)
  assert.equal(result.source, 'custom')
  assert.doesNotMatch(JSON.stringify(result), /private example/)
  assert.deepEqual(readdirSync(cwd), [])
  assert.equal(execute(['datasets']).result.length, 3)
  assert.match(execute(['train', 'tools', '--bad'], undefined, 1).log, /Invalid arguments/)
})

test('source archive help and argument errors never write to the current directory', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'spyrm-pack-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const pack = fileURLToPath(new URL('../scripts/package.mjs', import.meta.url))
  for(const [args, code] of [[['--help'],0],[['-h'],0],[['--version'],2],[['a.zip','b.zip'],2]]){
    const result = spawnSync(process.execPath, [pack, ...args], {cwd, encoding:'utf8'})
    assert.equal(result.status, code)
    assert.deepEqual(readdirSync(cwd), [])
    assert.match(code ? result.stderr : result.stdout,/scripts\/package\.mjs/)
  }
})

test('private and visitor ZIPs agree after a fresh checkout without changing its files', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'spyrm-package-copy-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const frozen = source()
  const copy = join(dir, 'clone')
  const input = join(dir, 'source.zip')
  writeFileSync(input, frozen)
  execFileSync('unzip', ['-q', input, '-d', copy])
  const readme = join(copy, 'README.md')
  chmodSync(readme, 0o600)
  utimesSync(readme, 1680000000, 1680000000)
  const pack = await import(pathToFileURL(join(copy, 'scripts/package.mjs')).href)
  const identity = releaseInfo(frozen).sha256
  assert.equal(releaseInfo(await pack.sourceAsync()).sha256, identity)
  assert.equal(statSync(readme).mode & 0o777, 0o600)
  assert.equal(statSync(readme).mtimeMs, 1680000000000)
  writeFileSync(readme, 'changed')
  assert.notEqual(releaseInfo(pack.source()).sha256, identity)
  rmSync(readme)
  symlinkSync(input, readme)
  assert.throws(() => pack.source(), /regular release file/)
  await assert.rejects(pack.sourceAsync(), /regular release file/)
})
