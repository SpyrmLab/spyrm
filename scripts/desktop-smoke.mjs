// SPDX-License-Identifier: MIT
// Usage: node scripts/desktop-smoke.mjs RELEASE TARGET TRUSTED_DOWNLOADS_JSON_SHA256
// Run after verify-desktop.py. The digest must come from the trusted build job.
import assert from 'node:assert/strict'
import {execFileSync, spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import {once} from 'node:events'
import {createReadStream, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join, resolve} from 'node:path'
import {createInterface} from 'node:readline'
import {setTimeout as delay} from 'node:timers/promises'

const [folder, target, expected] = process.argv.slice(2)
assert(folder && target && /^[a-f0-9]{64}$/.test(expected), 'Supply a release folder, target and trusted index SHA-256')
const platform = {darwin:'mac', win32:'win', linux:'linux'}[process.platform]
assert(platform && ['arm64','x64'].includes(process.arch))
assert.equal(target, platform + '-' + process.arch, 'Wrong host or architecture')
const root = resolve(folder)
const read = file => readFileSync(file, 'utf8')
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const version = JSON.parse(read(new URL('../package.json', import.meta.url))).version
const runtime = JSON.parse(read(new URL('../desktop/runtime.json', import.meta.url))).version
const index = readFileSync(join(root, 'downloads.json'))
assert.equal(sha(index), expected, 'Release index digest mismatch')
const {version:published, items} = JSON.parse(index)
assert.equal(published, version)
assert.equal(items.length, 8)
assert.equal(read(join(root, 'SHA256SUMS')), items.map(i => i.sha256 + '  ' + i.name + '\n').join(''))
const archive = items.find(i => i.id === target)
const source = items.find(i => i.id === 'source')
assert.equal(archive.name, 'spyrm-' + version + '-' + target + (platform === 'linux' ? '.tar.gz' : '.zip'))
assert.equal(source.name, 'spyrm-source.zip')
async function verify(file, record) {
  const stat = lstatSync(file)
  assert(stat.isFile() && stat.size === record.bytes, 'Invalid file size or type')
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  assert.equal(hash.digest('hex'), record.sha256, 'Checksum mismatch for ' + record.name)
}
const artifact = join(root, archive.name)
await verify(artifact, archive)
await verify(join(root, source.name), source)
console.log('Verified', archive.name, archive.sha256)

const dir = realpathSync(mkdtempSync(join(tmpdir(), 'spyrm check ')))
const mac = platform === 'mac', win = platform === 'win'
const app = join(dir, mac ? 'Spyrm.app' : 'Spyrm')
const resources = mac ? join(app, 'Contents', 'Resources') : app
const lab = join(resources, 'lab')
const node = join(mac ? join(app, 'Contents', 'MacOS') : app, win ? 'node.exe' : 'node')
const ignored = join(dir, 'unused')
function isolated(home) {
  mkdirSync(home, {recursive:true})
  // Never inherit a configured model, service endpoint, access token or user profile.
  const env = {HOME:home, USERPROFILE:home, LOCALAPPDATA:home, XDG_DATA_HOME:home,
    TMPDIR:dir, TEMP:dir, TMP:dir, SPYRM_HOME:ignored, SPYRM_AUTONOMY:'0'}
  if (win) env.SystemRoot = process.env.SystemRoot
  return {cwd:home, env, windowsHide:true}
}

// Use the desktop controller's private stdin/stdout protocol. Never print the ticket.
async function session(name, test) {
  const home = join(dir, name)
  const profile = mac ? join(home, 'Library', 'Application Support', 'Spyrm Desktop', 'Lab')
    : join(home, win ? 'Spyrm' : 'spyrm', win ? 'Lab' : 'lab')
  const child = spawn(node, [join(lab, 'desktop', 'start.mjs'), '--app'],
    {...isolated(home), stdio:['pipe','pipe','inherit'], timeout:90000, killSignal:'SIGKILL'})
  const closed = once(child, 'close')
  try {
    const lines = createInterface({input:child.stdout})
    const line = await Promise.race([once(lines, 'line').then(([value]) => value), closed.then(() => '')])
    assert(/^http:\/\/127\.0\.0\.1:\d+\/launch\/[a-f0-9]{64}$/.test(line), 'Desktop session did not start')
    assert(existsSync(join(profile, '.studio-lock')), 'Desktop profile was not isolated')
    const {origin, pathname} = new URL(line)
    const request = (path, opts={}) => fetch(origin + path, {redirect:'manual',signal:AbortSignal.timeout(15000),...opts})
    for (const path of ['/api/state', '/api/desktop/weights']) {
      assert.equal((await request(path)).status, 403)
    }
    const login = await request(pathname)
    assert.equal(login.status, 303)
    assert.equal((await request(pathname)).status, 403)
    const sessionCookie = login.headers.get('set-cookie')
    assert(sessionCookie?.includes('HttpOnly') && sessionCookie.includes('SameSite=Strict'))
    const cookie = sessionCookie.split(';')[0]
    const denied = await request('/api/predict', {method:'POST',headers:{cookie,'content-type':'application/json'},body:'{}'})
    assert.equal(denied.status, 403, 'A cookie alone must not authorize a POST')
    async function get(path, body, expectedStatus=200) {
      const options = body === undefined ? {headers:{cookie}} : {
        method:'POST', headers:{cookie, origin, 'content-type':'application/json'}, body:JSON.stringify(body)}
      const response = await request(path, options)
      assert.equal(response.status, expectedStatus, path + ' returned ' + response.status)
      return response
    }
    const json = async (...args) => (await get(...args)).json()
    async function ready() {
      for (let i=0; i<300; i++) {
        const state = await json('/api/state')
        if (!state.busy) return state
        await delay(100)
      }
      throw Error('Desktop training timeout')
    }
    assert((await (await get('/')).text()).includes('Spyrm'))
    assert((await (await get('/library')).text()).includes('data-desktop'))
    assert.deepEqual((await json('/api/desktop/weights')).saved, [])
    return await test({get, json, ready}, await ready())
  } finally {
    const timer = setTimeout(() => child.kill('SIGKILL'), 10000)
    child.stdin.end()
    const [code] = await closed.finally(() => clearTimeout(timer))
    assert.equal(code, 0, 'Desktop failed to shut down cleanly')
    assert(!existsSync(join(profile, '.studio-lock')), 'Workspace lock was not released')
  }
}

async function exercise() {
  const rows = JSON.parse(read(join(lab,'datasets','tools.json'))).train.map(([text,label]) => ({text,label}))
  const texts = ['What is new in the most recent release?']
  const inspect = async ({get,json}, id) => {
    const {predictions} = await json('/api/predict', {id, texts})
    assert.equal(predictions[0].route, 'releases')
    const url = '/api/export?id=' + id + '&type='
    const weights = await (await get(url + 'weights')).text()
    assert.equal(JSON.parse(weights).format, 'spyrm-router-v1')
    const html = await (await get(url + 'app')).text()
    assert(html.includes('Spyrm') && html.includes("default-src 'none'"))
    return {predictions, weights:sha(weights), html:sha(html)}
  }
  const saved = await session('First profile', async (api, state) => {
    assert.equal(state.runs.length, 1)
    assert.equal(state.runs[0].status, 'ready')
    assert.equal((await api.json('/release.json')).sha256, source.sha256)
    assert.equal(sha(new Uint8Array(await (await api.get('/spyrm-source.zip')).arrayBuffer())), source.sha256)
    const dataset = await api.json('/api/import', {name:'Imported messages', raw:JSON.stringify(rows)}, 201)
    assert.equal(dataset.rows, rows.length)
    const {id} = await api.json('/api/train', {dataset:dataset.id, seed:42}, 202)
    assert.equal((await api.ready()).runs.find(run => run.id === id)?.status, 'ready')
    return {id, dataset:dataset.id, output:await inspect(api, id)}
  })
  await session('Second profile', async (api, state) => {
    assert(!state.datasets.some(d => d.id === saved.dataset))
    assert(!state.runs.some(run => run.id === saved.id))
    await api.get('/api/run?id=' + saved.id, undefined, 400)
  })
  await session('First profile', async (api, state) => {
    assert(state.datasets.some(d => d.id === saved.dataset))
    assert.equal(state.runs.find(run => run.id === saved.id)?.status, 'ready')
    assert.deepEqual(await inspect(api,saved.id), saved.output)
  })
  assert(!existsSync(ignored), 'Desktop touched the source workspace')
  console.log('Passed private startup, two profiles, import, CPU training, restart, prediction, export and shutdown')
}

try {
  if (mac) {
    execFileSync('/usr/bin/unzip', ['-q',artifact,'-d',dir])
    execFileSync('/usr/bin/codesign', ['--verify','--deep','--strict',app])
  } else {
    const tar = win ? join(process.env.SystemRoot,'System32','tar.exe') : 'tar'
    execFileSync(tar, ['-xf',artifact,'-C',dir])
  }
  await verify(join(resources,source.name), source)
  const opts = isolated(join(dir,'Runtime'))
  const identity = execFileSync(node, ['-p','JSON.stringify([process.version,process.platform,process.arch])'], opts)
  assert.deepEqual(JSON.parse(identity), ['v' + runtime, process.platform, process.arch])
  await exercise()
} finally {
  rmSync(dir, {recursive:true, force:true, maxRetries:5})
}
