// SPDX-License-Identifier: MIT
import { readFileSync } from 'node:fs'
import { validate, checkRows, splitRows } from './examples.mjs'
export { shuffle, validate } from './examples.mjs'

const catalog = [
  { id: 'tools', name: 'Tool router', description: 'Pick a tool for community questions or send uncertain messages for review.',
    sample: 'Is the service down for everyone?', sampleLabel: 'status',
    correctionSample: 'What is the current uptime?', correctionLabel: 'status' },
  { id: 'inbox', name: 'Support inbox', description: 'Sort customer tickets about deliveries, billing, returns and access.',
    sample: 'My package has not arrived yet', sampleLabel: 'delivery',
    correctionSample: 'How can I pay my balance?', correctionLabel: 'billing' },
  { id: 'travel', name: 'Travel desk', description: 'Route eight travel intents from CLINC150 and flag unrelated requests.',
    sample: 'My suitcase never arrived at the airport', sampleLabel: 'lost_luggage',
    correctionSample: 'My suitcase never arrived at the airport', correctionLabel: 'lost_luggage' },
]

const cache = new Map()
export function load(id) {
  if (!catalog.some(item => item.id === id)) throw Error('Choose an available dataset.')
  if (!cache.has(id)) {
    const raw = readFileSync(new URL('../datasets/' + id + '.json', import.meta.url), 'utf8')
    cache.set(id, validate(JSON.parse(raw)))
  }
  return structuredClone(cache.get(id))
}

export function datasets() {
  return catalog.map(item => {
    const { train, val, test } = load(item.id)
    return {
      ...item, rows: train.length + val.length + test.length,
      labels: [...new Set(train.map(row => row[1]))].sort(),
      counts: { train: train.length, val: val.length, test: test.length }
    }
  })
}

// Parse a strict two-field CSV or TSV, preserving quoted separators and newlines.
function table(input) {
  const rows = []
  let row = []
  let cell = ''
  let inQuotes = false
  let closed = false
  let delimiter = ''
  for (let i = 0; i <= input.length; i++) {
    const ch = i === input.length ? '\n' : input[i]
    if (inQuotes) {
      if (ch === '"' && input[i + 1] === '"') { cell += ch; i++ }
      else if (ch === '"') { inQuotes = false; closed = true }
      else cell += ch
      continue
    }
    if (!delimiter && (ch === ',' || ch === '\t')) delimiter = ch
    if (ch === delimiter || ch === '\n') {
      row.push(cell.trim())
      cell = ''
      closed = false
      if (ch === '\n') {
        if (row.length !== 1 || row[0]) {
          if (row.length !== 2) throw Error('Expected two columns on row ' + (rows.length + 1) + '. Quote fields containing the separator.')
          rows.push(row)
        }
        row = []
      }
    } else if (ch === '"' && !cell && !closed) inQuotes = true
    else if (closed || (ch === '"' && delimiter !== '\t'))
      throw Error('Invalid quotation on row ' + (rows.length + 1) + '.')
    else cell += ch
  }
  if (inQuotes) throw Error('Unclosed quoted field.')
  const head = rows[0]?.map(s => s.toLowerCase()).join(',')
  if (head === 'text,label' || head === 'label,text') rows.shift()
  return head === 'text,label' ? rows : rows.map(([label, text]) => [text, label])
}

// Reduce an approved single decision to the only two fields the router learns.
// Never parse arguments, invoke a tool, or retain prompts, IDs or results.
function decision(row, location) {
  if (row.approved !== true) throw Error(location + ' requires approved: true after human review.')
  if (Object.hasOwn(row, 'text') || Object.hasOwn(row, 'label'))
    throw Error(location + ' mixes a conversation with a labeled message.')
  const messages = Array.isArray(row.messages) ? row.messages.filter(m => m?.role !== 'system') : []
  const [user, assistant, result] = messages
  const calls = assistant?.tool_calls
  const call = calls?.[0]
  const name = call?.function?.name
  if (messages.length < 2 || messages.length > 3 ||
      user?.role !== 'user' || typeof user.content !== 'string' || user.tool_calls != null || user.function_call != null ||
      assistant?.role !== 'assistant' || assistant.function_call != null ||
      !Array.isArray(calls) || calls.length !== 1 || (call?.type !== undefined && call.type !== 'function') ||
      typeof name !== 'string' || name === 'oos')
    throw Error(location + ' needs one user message followed by one assistant function call. Reserve oos for labeled rows.')
  if (messages.length === 3 && (result?.role !== 'tool' || typeof call.id !== 'string' ||
      !call.id.trim() || result.tool_call_id !== call.id))
    throw Error(location + ' has an extra turn or unmatched tool result.')
  return [user.content.trim(), name]
}

function records(input) {
  let rows
  try {
    rows = input[0] === '[' ? JSON.parse(input) : input.split('\n').filter(s => s.trim()).map(s => JSON.parse(s))
  } catch { throw Error('Provide a JSON array or one JSON object per line.') }
  if (!Array.isArray(rows)) throw Error('Expected an array of messages.')
  const ids = new Set()
  return rows.map((row, i) => {
    const location = 'Record ' + (i + 1)
    if (row && Object.hasOwn(row, 'conversation_id')) {
      const raw = row.conversation_id
      if (!(typeof raw === 'string' && raw.trim()) && !Number.isSafeInteger(raw))
        throw Error(location + ' needs a nonempty conversation_id string or integer.')
      const id = String(raw).trim()
      if (ids.has(id)) throw Error('Duplicate conversation_id at ' + location + '.')
      ids.add(id)
    }
    if (row && Object.hasOwn(row, 'messages')) return decision(row, location)
    return [row?.text, row?.label].map(v => typeof v === 'string' ? v.trim() : v)
  })
}

export function readRows(raw) {
  if (typeof raw !== 'string' || raw.length > 750_000) throw Error('Upload at most 750,000 characters of text.')
  const input = raw.replace(/\r\n?/gu, '\n').trim()
  const rows = /^[\[{]/.test(input) ? records(input) : table(input)
  return checkRows(rows)
}

export function parse(raw) {
  return splitRows(readRows(raw))
}
