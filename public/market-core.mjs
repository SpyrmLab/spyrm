// SPDX-License-Identifier: MIT
// The review tool and browser accept the same bounded, data-only format.
export const listingLimit = 1_500_000
export const catalogLimit = 12_000_000
export const licenses = ['MIT', 'CC0-1.0', 'CC-BY-4.0', 'CC-BY-3.0']
const bytes = text => new TextEncoder().encode(text)
const record = v => !!v && typeof v === 'object' && !Array.isArray(v)
const need = (ok, message) => { if (!ok) throw Error(message) }
const fields = (value, keys) => record(value) && Object.keys(value).length === keys.length &&
  keys.every(k => Object.hasOwn(value, k))
function plain(value, max, name) {
  need(typeof value === 'string' && value.trim() && value.length <= max &&
    !/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(value), 'Use 1–' + max + ' plain characters for ' + name + '.')
  return value.trim()
}
export function parseJSON(text, limit = listingLimit) {
  need(typeof text === 'string' && text.length <= limit && bytes(text).length <= limit, 'File exceeds the size limit.')
  try { return JSON.parse(text) } catch { throw Error('Choose a valid JSON file.') }
}

// This is a projection, never a deep merge. In particular a run's correction
// memory, arbitrary source URLs, and training metadata stay out of listings.
export function portableModel(value) {
  need(record(value) && value.format === 'spyrm-router-v1', 'Choose a Spyrm classifier JSON export.')
  const {format, mode, labels, vocab, scale, novelty, weights, cut} = value
  need(['Words', 'Pieces', 'Mixed'].includes(mode), 'Unknown feature mode.')
  need(Array.isArray(labels) && labels.length >= 2 && labels.length <= 24 &&
    labels.every(l => typeof l === 'string' && /^[\p{L}\p{N}][\p{L}\p{N}_ -]{0,39}$/u.test(l) &&
      l.trim() === l && !['oos','constructor','prototype'].includes(l)) &&
    new Set(labels).size === labels.length, 'Invalid or duplicate labels.')
  need(Array.isArray(scale) && scale.length > 0 && scale.length <= 90_000 &&
    scale.every(v => Number.isFinite(v) && v > 0 && v <= 100), 'Invalid feature scales.')
  need(Array.isArray(weights) && weights.length === scale.length * labels.length &&
    weights.every(v => Number.isFinite(v) && Math.abs(v) <= 10000), 'Invalid classifier weights.')
  need(Number.isFinite(cut) && cut > 0 && cut <= 1 && Number.isFinite(novelty) &&
    novelty > 0 && novelty <= 100, 'Invalid classifier thresholds.')
  need(record(vocab) && Object.keys(vocab).length === scale.length, 'Invalid vocabulary.')
  const byIndex = new Array(scale.length)
  for (const [key, i] of Object.entries(vocab)) {
    need(Number.isSafeInteger(i) && i >= 0 && i < scale.length && byIndex[i] === undefined &&
      key.length <= 2051 && /^(?:w\.[\p{L}\p{N}]+|b\.[\p{L}\p{N}]+ [\p{L}\p{N}]+|c\.[\p{L}\p{N}^$]{3})$/u.test(key) &&
      (mode === 'Mixed' || key.startsWith(mode === 'Words' ? 'w.' : 'c.')), 'Invalid vocabulary feature or index.')
    byIndex[i] = key
  }
  return {format, mode, labels, vocab: Object.fromEntries(byIndex.map((k,i) => [k,i])), scale, novelty, weights, cut}
}
export async function fingerprint(data) {
  need(globalThis.crypto?.subtle, 'Open the market over HTTPS or localhost for integrity checks.')
  const hash = await crypto.subtle.digest('SHA-256', bytes(JSON.stringify(data)))
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('')
}
const schema = 'spyrm-listing-v1'
export async function draft(input, meta) {
  const model = portableModel(input)
  const title = plain(meta?.title, 48, 'the title')
  const author = plain(meta?.author, 40, 'the creator')
  const summary = plain(meta?.summary, 220, 'the description')
  const credit = plain(meta?.credit, 320, 'the training source and attribution')
  const {license, examples} = meta
  need(licenses.includes(license), 'Choose a supported license.')
  need(Array.isArray(examples) && examples.length >= 1 && examples.length <= 5, 'Add 1–5 example messages.')
  const samples = examples.map(e => plain(e, 200, 'each example'))
  const id = await fingerprint(model)
  const item = {schema, id, title, author, summary, license, credit, examples:samples, model}
  need(bytes(JSON.stringify(item)).length <= listingLimit, 'Listing exceeds 1.5 MB.')
  return item
}
export async function checkListing(raw, catalogEntry = false) {
  need(raw?.schema === schema, 'Expected a Spyrm market listing.')
  const clean = await draft(raw.model, raw)
  need(clean.id === raw.id, 'Model fingerprint mismatch.')
  const measured = catalogEntry && Object.hasOwn(raw, 'benchmark')
  if (measured) {
    const b = raw.benchmark
    need(fields(b, ['correct','total','dataset']) && Number.isSafeInteger(b.total) && b.total > 0 &&
      Number.isSafeInteger(b.correct) && b.correct >= 0 && b.correct <= b.total &&
      ['tools','inbox','travel','pesan','places'].includes(b.dataset), 'Invalid test results.')
    clean.benchmark = {correct:b.correct, total:b.total, dataset:b.dataset}
  }
  need(fields(raw, Object.keys(clean)) && fields(raw.model, Object.keys(clean.model)),
    'Unexpected data in listing. Import a classifier export to create a clean listing.')
  return clean
}
export async function checkCatalog(list) {
  need(Array.isArray(list) && list.length <= 64, 'Invalid market catalog or too many listings.')
  const seen = new Set()
  const clean = []
  for (const raw of list) {
    const item = await checkListing(raw, true)
    need(!seen.has(item.id), 'This model is already listed.')
    seen.add(item.id)
    clean.push(item)
  }
  need(bytes(JSON.stringify(clean)).length <= catalogLimit, 'Catalog exceeds 12 MB.')
  return clean
}
export function matches(item, query) {
  const normalize = s => s.normalize('NFKC').toLowerCase().replaceAll('_',' ')
  const text = normalize([item.title,item.author,item.summary,item.license,item.model.mode,...item.model.labels].join(' '))
  return normalize(query).trim().split(/\s+/).every(word => text.includes(word))
}
