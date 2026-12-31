// SPDX-License-Identifier: MIT
// Read the same annotation-free request as the Rust adapter in langrad-search.py.
import {readFileSync} from 'node:fs'
import {EvidenceIndex} from '../public/library/evidence.mjs'

const [passages, questions] = JSON.parse(readFileSync(0, 'utf8'))
const parts = passages.map((text, index) => {
  if (text.length > 520) throw Error('A shared passage would be split again')
  return {text, unit:'line', n:index + 1}
})
const db = new EvidenceIndex()
db.add({id:'corpus', parts})
const ranks = questions.map(q => db.lookup(q, {limit:4}).map(ref => {
  if (ref.quote !== passages[ref.index]) throw Error('Returned excerpt differs from input')
  return ref.index
}))
process.stdout.write(JSON.stringify(ranks))
