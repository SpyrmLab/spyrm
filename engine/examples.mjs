// SPDX-License-Identifier: MIT
// The CPU lab and browser worker share validation and split rules.
import { core } from './features.mjs'

export function shuffle(list, seed) {
  const result = list.slice()
  for (let i = result.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const j = Math.floor((i + 1) * seed / 4294967296)
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

function inspect(row, seen, location) {
  if (!Array.isArray(row) || row.length !== 2 || typeof row[0] !== 'string' || typeof row[1] !== 'string')
    throw Error(location + ' requires one text and one label, both strings.')
  const [text, label] = row
  if (label !== label.trim() || !/^[\p{L}\p{N}][\p{L}\p{N}_ -]{0,39}$/u.test(label) ||
      ['constructor', 'prototype'].includes(label))
    throw Error(location + ' needs a 1–40 character label starting with a letter or number. Spaces, hyphens and underscores are allowed.')
  if (!text.trim() || text.length > 512)
    throw Error(location + ' needs a message between 1 and 512 characters.')
  const key = core.words(text).join(' ')
  if (!key) throw Error(location + ' needs at least one word or number.')
  if (seen.has(key)) throw Error('Duplicate message at ' + location + '. It already appears at ' + seen.get(key) + '.')
  seen.set(key, location)
  if (seen.size > 5000) throw Error('Use at most 5,000 rows.')
}

function checkLabels(labels) {
  if (labels.size < 2 || labels.size > 24 || labels.has('oos'))
    throw Error('Use 2 to 24 training labels. Reserve oos for messages outside those labels.')
}

export function validate(data) {
  const seen = new Map()
  const trainLabels = new Set()
  for (const part of ['train', 'val', 'test']) {
    const rows = data?.[part]
    if (!Array.isArray(rows) || !rows.length) throw Error('Missing ' + part + ' examples.')
    const labels = new Set()
    for (const [i, row] of rows.entries()) {
      inspect(row, seen, part + ' row ' + (i + 1))
      const label = row[1]
      labels.add(label)
      if (part === 'train') trainLabels.add(label)
      else if (label !== 'oos' && !trainLabels.has(label)) throw Error('Missing training label for ' + part + ' row ' + (i + 1) + '.')
    }
    if (part === 'train') checkLabels(trainLabels)
    if ([...trainLabels].some(label => !labels.has(label))) throw Error('Add each training label to the ' + part + ' set.')
  }
  return data
}

export function checkRows(rows) {
  if (!rows.length) throw Error('Provide at least one message.')
  const seen = new Map()
  for (const [i, row] of rows.entries()) inspect(row, seen, 'record ' + (i + 1))
  return rows
}

export function splitRows(rows) {
  const groups = new Map()
  for (const row of rows) {
    const label = row[1]
    if (!groups.has(label)) groups.set(label, [])
    groups.get(label).push(row)
  }
  const labels = new Set(groups.keys())
  labels.delete('oos')
  checkLabels(labels)
  const data = { train: [], val: [], test: [] }
  for (const [label, group] of groups) {
    const outside = label === 'oos'
    const min = outside ? 2 : 5
    if (group.length < min) throw Error('Give “' + label + '” at least ' + min + ' distinct examples.')
    const samples = shuffle(group, 401)
    const n = Math.floor(samples.length / (outside ? 2 : 5))
    data.test.push(...samples.slice(0, n))
    data.val.push(...samples.slice(n, outside ? undefined : 2 * n))
    if (!outside) data.train.push(...samples.slice(2 * n))
  }
  return data
}
