// SPDX-License-Identifier: MIT. Adapted from Local training lab, see ./LICENSE.
// This closure also ships in standalone HTML exports. Keep it self-contained.
export function inference() {
  function words(text) {
    return text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []
  }

  function features(text, mode) {
    const tokens = words(text)
    const result = new Set()
    if (mode !== 'Pieces') {
      for (const t of tokens) result.add('w.' + t)
    }
    if (mode !== 'Words') {
      for (const t of tokens) {
        const s = ['^', ...t, '$']
        for (let i = 2; i < s.length; i++) result.add('c.' + s[i - 2] + s[i - 1] + s[i])
      }
    }
    if (mode === 'Mixed') {
      for (let i = 1; i < tokens.length; i++) result.add('b.' + tokens[i - 1] + ' ' + tokens[i])
    }
    return [...result]
  }

  function vector(text, model) {
    const pairs = []
    let norm = 0
    for (const f of features(text, model.mode)) {
      const i = model.vocab[f]
      if (i === undefined) {
        const w = model.novelty * (f.startsWith('w.') && model.mode === 'Mixed' ? 2 : 1)
        norm += w * w
        continue
      }
      const weight = model.scale[i]
      pairs.push([i, weight])
      norm += weight * weight
    }
    const length = Math.sqrt(norm) || 1
    for (const pair of pairs) pair[1] /= length
    return pairs
  }

  function scores(v, model) {
    const k = model.labels.length
    const z = new Array(k).fill(0)
    for (const [i, x] of v) {
      for (let j = 0; j < k; j++) z[j] += x * model.weights[i * k + j]
    }
    const max = Math.max(...z)
    let sum = 0
    for (let j = 0; j < k; j++) sum += z[j] = Math.exp(z[j] - max)
    return z.map(x => x / sum)
  }

  function classify(v, m) {
    const probabilities = scores(v, m)
    const score = v.length ? Math.max(...probabilities) : 0
    const best = v.length ? m.labels[probabilities.indexOf(score)] : 'oos'
    return { best, score, route: score >= m.cut && v.length ? best : 'oos', probabilities }
  }

  function predict(text, model) {
    if (typeof text !== 'string' || text.length > 512 || !text.trim())
      throw new Error('Enter a message between 1 and 512 characters.')
    const v = vector(text, model)
    const { best, score, route, probabilities } = classify(v, model)
    const byLabel = Object.fromEntries(model.labels.map((label, i) => [label, probabilities[i]]))
    return { best, score, route, scores: byLabel, features: v.length }
  }

  return { words, features, vector, scores, classify, predict }
}

export const core = inference()
export const predict = core.predict
