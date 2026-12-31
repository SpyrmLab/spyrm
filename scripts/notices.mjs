// SPDX-License-Identifier: MIT
// Source notices only. Desktop runtimes carry a separate NODE-LICENSE.txt.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const files = [
  ['Spyrm', 'MIT', 'LICENSE'],
  ['Local training lab', 'MIT', 'engine/LICENSE'],
  ['Three.js', 'MIT', 'public/vendor/THREE-LICENSE.txt'],
  ['wllama', 'MIT', 'public/vendor/WLLAMA-LICENSE.txt'],
  ['llama.cpp', 'MIT', 'public/vendor/LLAMA-LICENSE.txt'],
  ['PDF.js', 'Apache-2.0', 'public/vendor/PDFJS-LICENSE.txt'],
  ['@noble/hashes', 'MIT', 'public/vendor/NOBLE-LICENSE.txt'],
  ['saxes', 'ISC', 'public/vendor/SAXES-LICENSE.txt'],
  ['xmlchars', 'MIT', 'public/vendor/XMLCHARS-LICENSE.txt'],
  ['TASA Orbiter', 'OFL-1.1', 'public/fonts/OFL-TASA-Orbiter.txt'],
  ['Commit Mono', 'OFL-1.1', 'public/fonts/OFL-Commit-Mono.txt'],
  ['Noto Sans CJK subsets', 'OFL-1.1', 'public/fonts/OFL-Noto-Sans-CJK.txt'],
  ['CLINC150 travel subset', 'CC-BY-3.0', 'datasets/CLINC-LICENSE.txt'],
  ['Aya language profile', 'Apache-2.0', 'datasets/AYA-LICENSE.txt']
]

function read(file) {
  return readFileSync(new URL('../' + file, import.meta.url))
}

export function inventory() {
  return files.map(([component, spdx, file]) => ({
    component, spdx, file, sha256: createHash('sha256').update(read(file)).digest('hex')
  }))
}

export function notices() {
  const pieces = [read('THIRD_PARTY.md').toString()]
  for (const [component, spdx, file] of files) {
    pieces.push('=== ' + component + ' · ' + spdx + ' · ' + file + ' ===\n\n' + read(file))
  }
  return pieces.join('\n\n')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  if (args.length === 0) process.stdout.write(notices())
  else if (args.length === 1 && args[0] === '--json') console.log(JSON.stringify(inventory(), null, 2))
  else {
    console.error('Usage: node scripts/notices.mjs [--json]')
    process.exitCode = 1
  }
}
