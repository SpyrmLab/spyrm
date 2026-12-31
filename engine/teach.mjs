// SPDX-License-Identifier: MIT
import { checkRows, splitRows } from './examples.mjs'
import { train } from './training.mjs'

// The browser accepts a small table only. The same split and optimizer
// used in the CPU lab keep held-out rows out of every training pass.
export function teachSplit(rows) {
  if (!Array.isArray(rows) || rows.length < 10 || rows.length > 210)
    throw Error('Use 2–6 labels with 5–30 examples per label.')
  checkRows(rows)
  const counts = new Map()
  const names = new Map([['oos', 'oos']])
  for (const [text, label] of rows) {
    if (/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(text))
      throw Error('Use one line of plain text per example.')
    const key = label.normalize('NFKC').toLowerCase()
    if (names.has(key) && names.get(key) !== label)
      throw Error('Choose distinct labels. Reserve lowercase oos for unrelated messages.')
    names.set(key, label)
    const size = (counts.get(label) || 0) + 1
    if (size > 30) throw Error('Use at most 30 examples per label.')
    counts.set(label, size)
  }
  if (names.size < 3 || names.size > 7) throw Error('Use 2–6 labels plus optional oos.')
  return splitRows(rows)
}

export function teach(rows, onProgress) {
  const data=teachSplit(rows)
  return portableResult(data,train(data,{},onProgress))
}

export function portableResult(data,{model,report}) {
  report.counts = { train:data.train.length, val:data.val.length, test:data.test.length }
  // Only portable inference fields belong in a download. The vocabulary
  // contains learned words, so a model built from private text is private.
  const { format, mode, labels, vocab, scale, novelty, weights, cut } = model
  return { model: { format, mode, labels, vocab, scale, novelty, weights, cut }, report }
}
