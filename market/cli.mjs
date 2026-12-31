// SPDX-License-Identifier: MIT
import { closeSync, lstatSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { checkCatalog, checkListing, parseJSON, listingLimit, catalogLimit, fingerprint } from '../public/market-core.mjs'
import { predict } from '../engine/features.mjs'
import { curated } from './curated.mjs'

const standard = resolve(import.meta.dirname, '../public/market.json')
const usage = `node market/cli.mjs check [CATALOG]
node market/cli.mjs seed NEW_CATALOG
node market/cli.mjs inspect LISTING
node market/cli.mjs approve LISTING REVIEW_SHA256 [CATALOG]
node market/cli.mjs remove MODEL_SHA256 [CATALOG]`
function read(path, max) {
  const s = lstatSync(path)
  if (!s.isFile() || s.size > max) throw Error('Expected a regular JSON file within the size limit.')
  return parseJSON(readFileSync(path, 'utf8'), max)
}
export function review(path) {
  return checkListing(read(path, listingLimit))
}
export function readCatalog(path = standard) {
  return checkCatalog(read(path, catalogLimit))
}
export async function update(path, apply) {
  const lock = path + '.lock'
  const tmp = path + '.' + randomUUID() + '.tmp'
  const fd = openSync(lock, 'wx', 0o600)
  try {
    const catalog = await checkCatalog(await apply(await readCatalog(path)))
    writeFileSync(tmp, JSON.stringify(catalog), {flag:'wx', mode:0o644})
    renameSync(tmp, path)
    return catalog.length
  } finally {
    closeSync(fd)
    try { unlinkSync(tmp) } catch (e) { if (e.code !== 'ENOENT') throw e }
    unlinkSync(lock)
  }
}
export async function run(args) {
  const [cmd, input, hash, path = standard] = args
  if (cmd === 'seed' && args.length === 2) {
    const rows = await checkCatalog(await curated())
    writeFileSync(input, JSON.stringify(rows), {flag:'wx'})
    return {listings:rows.length}
  }
  if (cmd === 'check' && args.length <= 2) {
    const rows = await readCatalog(input)
    return {listings:rows.length, models:rows.map(({id,title}) => ({id,title}))}
  }
  if (cmd === 'inspect' && args.length === 2) {
    const row = await review(input)
    const {model,...meta} = row
    return {...meta, labels:model.labels, vocabulary:Object.keys(model.vocab),
      predictions:row.examples.map(text => predict(text, model).route), reviewSHA256:await fingerprint(row)}
  }
  if (cmd === 'approve' && [3,4].includes(args.length)) {
    const row = await review(input)
    if (hash !== await fingerprint(row)) throw Error('Review hash mismatch. Inspect this exact listing before approval.')
    return {added:row.id, listings:await update(path, rows => [...rows,row])}
  }
  if (cmd === 'remove' && [2,3].includes(args.length)) {
    const count = await update(hash ?? standard, rows => {
      if (!rows.some(row => row.id === input)) throw Error('Model ID missing from catalog.')
      return rows.filter(row => row.id !== input)
    })
    return {removed:input, listings:count}
  }
  throw Error(usage)
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { console.log(JSON.stringify(await run(process.argv.slice(2)), null, 2)) }
  catch (e) { console.error(e.message); process.exitCode = 1 }
}
