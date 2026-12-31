// SPDX-License-Identifier: MIT. Adapted from Local training lab, see ./LICENSE.
import { core } from './features.mjs'
import { shuffle, validate } from './examples.mjs'

const modes = ['Words', 'Pieces', 'Mixed']

function prepare(rows, mode) {
  const labels = [...new Set(rows.map(row => row[1]))].sort()
  const counts = new Map()
  for (const [text] of rows) {
    for (const f of core.features(text, mode)) counts.set(f, 1 + (counts.get(f) || 0))
    if (counts.size > 90_000) throw Error('Too many distinct features. Try a smaller file or shorter messages.')
  }
  const vocab = Object.create(null)
  const scale = []
  // Keep a valid reference model even when every entire word is unique
  // (for example, a dataset of product IDs with informative prefixes).
  const prune = rows.length > 180 && [...counts.values()].some(n => n > 1)
  for (const [f, n] of counts) {
    if (prune && n < 2) continue
    vocab[f] = scale.length
    const boost = f.startsWith('w.') && mode === 'Mixed' ? 2 : 1
    scale.push(boost * (1 + Math.log((rows.length + 1) / (n + 1))))
  }
  if (!scale.length) throw Error('No shared features. Include examples with repeated words.')
  const params = scale.length * labels.length
  if (params > 750_000) throw Error('The vocabulary is too large for this many labels. Reduce the number of examples.')
  return { format: 'spyrm-router-v1', mode, labels, vocab, scale, novelty: 1 + Math.log(rows.length + 1), weights: new Array(params).fill(0), cut: 1 }
}

function encode(rows, m) {
  return rows.map(([text, label]) => ({ v: core.vector(text, m), label, target: m.labels.indexOf(label) }))
}

function step(m, v, target, rate) {
  const p = core.scores(v, m)
  const k = p.length
  for (const [i, x] of v) {
    for (let j = 0; j < k; j++) m.weights[i * k + j] += rate * x * (Number(j === target) - p[j])
  }
}

// The learner decides which examples deserve a second look using current train-set errors.
// No validation or evaluation examples enter this schedule.
export function hardCases(m, samples, fraction) {
  const difficult = []
  for (const sample of samples) {
    const p = core.scores(sample.v, m)[sample.target]
    if (p < 0.70 && sample.v.length) difficult.push({ p, sample })
  }
  difficult.sort((a, b) => a.p - b.p)
  return difficult.slice(0,Math.min(Math.ceil(samples.length*fraction),difficult.length))
}

function rehearse(m, samples, rate, fraction = 0.15) {
  const difficult=hardCases(m,samples,fraction)
  const budget=difficult.length
  for (let i = 0; i < budget; i++) {
    const { sample } = difficult[i]
    step(m, sample.v, sample.target, rate * 0.45)
  }
  // Measure the same target before and after this replay pass. The stream
  // contains only a train-split index and scores, never a sentence or label.
  let rehearsal = null
  if (budget) {
    const { sample, p } = difficult[0]
    rehearsal = { row: samples.indexOf(sample), before: p, after: core.scores(sample.v, m)[sample.target] }
  }
  return { rehearsed: budget, rehearsal }
}

function inferBatch(encoded, model) {
  let loss = 0
  let known = 0
  const predictions = encoded.map(({ v, label, target }) => {
    const { best, score, probabilities } = core.classify(v, model)
    if (target >= 0) {
      known++
      loss -= Math.log(Math.max(probabilities[target], 1e-15))
    }
    return { label, best, score }
  })
  return { predictions, loss: loss / known }
}

function metrics(predictions, cut) {
  let unknown = 0, knownCorrect = 0, wrong = 0, unknownSent = 0, top = 0
  for (const { label, score, best } of predictions) {
    if (label === 'oos') unknown++
    else if (label === best) top++
    if (score < cut || best === 'oos') continue
    if (label === 'oos') unknownSent++
    else if (best === label) knownCorrect++
    else wrong++
  }
  const total = predictions.length
  const known = total - unknown
  const correct = knownCorrect + unknown - unknownSent
  const sent = knownCorrect + wrong + unknownSent
  // Giving a false answer is costlier than asking a person to review it.
  const score = (knownCorrect - 2 * wrong) / known - 2 * unknownSent / Math.max(1, unknown)
  return {
    total, known, unknown, knownCorrect, correct, wrong, unknownSent, review: total - sent,
    accuracy: correct / total, coverage: sent / total, topAccuracy: top / known,
    acceptedAccuracy: sent ? knownCorrect / sent : null, score
  }
}

function better(a, b) {
  if (!b || Math.abs(a.score - b.score) > 1e-12) return !b || a.score > b.score
  if (a.accuracy !== b.accuracy) return a.accuracy > b.accuracy
  if (a.coverage !== b.coverage) return a.coverage > b.coverage
  return a.loss < b.loss
}

export function calibrate(encoded, model) {
  const { predictions, loss } = inferBatch(encoded, model)
  let best = null
  for (let i = Math.floor(100 / model.labels.length) + 1; i <= 100; i++) {
    const cut = i / 100
    const point = { ...metrics(predictions, cut), cut, loss }
    if (better(point, best)) best = point
  }
  return best
}

// A non-iterative reference: mean direction of the TF-IDF examples per label.
// Use the same softmax, same validation grid and same abstention costs as the learner.
function reference(data) {
  const m = prepare(data.train, 'Words')
  const k = m.labels.length
  for (const {v, target} of encode(data.train, m)) {
    for (const [i, x] of v) m.weights[i * k + target] += x
  }
  const norms = new Array(k).fill(0)
  for (const [i, x] of m.weights.entries()) norms[i % k] += x * x
  for (const [i, x] of m.weights.entries()) m.weights[i] = 10 * x / (Math.sqrt(norms[i % k]) || 1)
  m.cut = calibrate(encode(data.val, m), m).cut
  const { predictions } = inferBatch(encode(data.test, m), m)
  return { ...metrics(predictions, m.cut), cut: m.cut }
}

export function assess(data, m) {
  const comparison = reference(data)
  const { predictions, loss } = inferBatch(encode(data.test, m), m)
  const summary = metrics(predictions, m.cut)
  const details = predictions.map((pred, i) => ({
    text: data.test[i][0], ...pred, route: pred.score >= m.cut ? pred.best : 'oos'
  }))
  const perLabel = [...m.labels, 'oos'].map(label => {
    const group = details.filter(d => d.label === label)
    const correct = group.filter(d => d.route === label).length
    const review = group.filter(d => d.route === 'oos').length
    return { label, correct, review, total: group.length, accuracy: group.length ? correct / group.length : null }
  }).filter(row => row.total)
  return {
    ...summary, loss, perLabel, details, baseline: comparison.accuracy, baselineMetrics: comparison,
    attempts: m.attempts, epoch: m.epoch, mode: m.mode, cut: m.cut, replay: m.memory.length > 0,
    parameters: m.weights.length, corrections: m.memory.length
  }
}

// Training and tuning both use the same optimizer. A fold only has
// access to its own rows. It never calibrates on the outer validation set.
export function encodeSplit(train,val,mode) {
  const m=prepare(train,mode)
  return {m,samples:encode(train,m),validation:encode(val,m)}
}
export function fitCandidate(train, val, mode, config, onEpoch) {
  return fitSplit(encodeSplit(train,val,mode),config,onEpoch)
}
export function fitSplit({m,samples,validation},{epochs,seed,rate=1.3,replay=.15,initial},onEpoch) {
  const {mode}=m
  if(initial){
    if(initial.length!==m.weights.length||!initial.every(Number.isFinite))throw Error('Invalid warm start.')
    m.weights=initial.slice()
  }else m.weights.fill(0)
  let model, best
  for (let epoch = 1; epoch <= epochs; epoch++) {
    const lr = rate / Math.sqrt(epoch)
    for (const {v, target} of shuffle(samples, seed + epoch)) step(m, v, target, lr)
    const { rehearsed, rehearsal } = rehearse(m, samples, lr, replay)
    if (!onEpoch) continue
    const trial = {mode,epoch,...calibrate(validation,m),rehearsed}
    if (better(trial,best)) {
      best = trial
      model = { ...m, weights:m.weights.slice(),cut:best.cut,epoch }
    }
    // The checkpoint is immutable. The current epoch weights are only valid during this call.
    onEpoch(trial,rehearsal,model,m)
  }
  if (!onEpoch) {
    const {predictions, loss} = inferBatch(validation,m)
    return {predictions,loss,model:m}
  }
  return {model,best}
}

export function checkValidation(rows, model) {
  const {predictions,loss}=inferBatch(encode(rows,model),model)
  const correct=predictions.map(p=>(p.score>=model.cut?p.best:'oos')===p.label)
  return {metrics:{...metrics(predictions,model.cut),loss,mode:model.mode,epoch:model.epoch,cut:model.cut},correct}
}

export {better}

export function train(data, { epochs = 8, seed = 42, mode = 'Auto' } = {}, onProgress = () => {}) {
  validate(data)
  if (!Number.isInteger(epochs) || epochs < 1 || epochs > 40) throw Error('Choose 1–40 epochs.')
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) throw Error('Choose an integer seed from 0 to 4294967295.')
  if (!['Auto', ...modes].includes(mode)) throw Error('Choose Auto, Words, Pieces or Mixed.')
  const candidates = mode === 'Auto' ? modes : [mode]
  let champion, best, done = 0
  const attempts = []
  for (const name of candidates) {
    const result=fitCandidate(data.train,data.val,name,{epochs,seed},(trial,rehearsal,model)=>{
      if (better(trial, best)) {
        best = trial
        champion = model
      }
      onProgress({
        ...trial, rehearsal, total: candidates.length * epochs, step: ++done, validationRows: data.val.length,
        bestMode: best.mode, bestScore: best.score, bestEpoch: best.epoch, bestAccuracy: best.accuracy
      })
    })
    attempts.push(result.best)
  }
  const model = { ...champion, seed, epochs, attempts, memory: [] }
  return { model, report: assess(data, model) }
}

function regressions(before, after, data) {
  const regressions = [], improvements = []
  function check(text, label, v) {
    const old = core.classify(v, before).route
    const next = core.classify(v, after).route
    const row = { text, label, before: old, after: next }
    if (old === label && next !== label) regressions.push(row)
    if (old !== label && next === label) improvements.push(row)
  }
  for (const [text, label] of data.val) check(text, label, core.vector(text, before))
  for (const [idx, {v, label}] of before.memory.entries()) check('Correction ' + (idx + 1), label, v)
  return { regressions, improvements, lost: regressions.length, gained: improvements.length }
}

export function correct(model, text, label, data) {
  validate(data)
  const previous = core.predict(text, model)
  const inputKey = core.words(text).join(' ')
  if ([...data.val, ...data.test].some(([message]) => core.words(message).join(' ') === inputKey))
    throw Error('Reserved for evaluation. Teach a fresh example.')
  const expected = model.labels.indexOf(label)
  if (expected < 0) throw Error('Choose one of the trained labels.')
  const v = core.vector(text, model)
  const reject = (message, changes = {}) => ({
    accepted: false, message, model, report: assess(data, model), lost: 0, gained: 0,
    regressions: [], improvements: [], ...changes
  })
  if (previous.route === label) return reject('Already routed to this label. No update needed.')
  if (!v.length) return reject('No familiar features. Add similar examples and retrain.')
  if (model.memory.length >= 100) return reject('Retrain with your corrections before adding more than 100 edits.')
  const candidate = { ...model, weights: model.weights.slice() }
  for (let tries = 1; tries <= 30; tries++) {
    step(candidate, v, expected, 0.65)
    if (core.classify(v, candidate).route !== label) continue
    const changes = regressions(model, candidate, data)
    if (changes.lost) return reject('Kept the previous model to protect ' + changes.lost +
      ' previously correct case' + (changes.lost === 1 ? '.' : 's.'), changes)
    candidate.memory = [...model.memory, { v, label }]
    return {
      accepted: true, message: 'Correction learned. All previously correct validation cases and edits retained.',
      ...changes, model: candidate, report: assess(data, candidate)
    }
  }
  return reject('The new label did not reach the review threshold. Add examples and retrain.')
}
