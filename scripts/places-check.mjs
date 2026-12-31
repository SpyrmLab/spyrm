// SPDX-License-Identifier: MIT
import {readFileSync, statSync} from 'node:fs'
import {checkRows} from '../engine/examples.mjs'
import {portableModel} from '../public/market-core.mjs'
import {predict} from '../engine/features.mjs'
import {examinePlaces, summarizeLocalPlaces} from '../public/places-check.mjs'

function read(path) {
  const file = statSync(path)
  if (!file.isFile() || file.size > 16 * 1024 * 1024) throw Error('Expected a JSON file up to 16 MiB')
  return JSON.parse(readFileSync(path, 'utf8'))
}

const [option, ...paths] = process.argv.slice(2)
const casesFile = option === 'local' ? paths.shift() : null
if (!['id', 'en', 'local'].includes(option) || !paths.length || paths.length > 2) {
  console.error('Usage: node scripts/places-check.mjs <id|en|local cases.json> model-a.json [model-b.json]')
  process.exitCode = 1
} else {
  // JSON parse errors can quote input. Keep both error streams free of messages.
  try {
    const models = paths.map(read)
    for (const model of models) portableModel(model) // Validate without changing the exported digest.
    const report = option === 'local'
      ? await summarizeLocalPlaces(checkRows(read(casesFile)), models, predict)
      : await examinePlaces(option, models, predict)
    console.log(JSON.stringify(report, null, 2))
  } catch {
    console.error('Check the JSON files, Places labels, duplicate messages and size limits in docs/places-check.md.')
    process.exitCode = 1
  }
}
