// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { inventory, notices } from '../scripts/notices.mjs'
import { manifest } from '../scripts/package.mjs'

const text = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('every packaged license has one entry, the original text and an accurate digest', () => {
  const entries = inventory()
  const expected = manifest.filter(path => /(?:LICENSE(?:\.txt)?|OFL-[^/]+\.txt)$/.test(path))
  assert.deepEqual(entries.map(entry => entry.file).sort(), expected.sort())
  const output = notices()
  assert.ok(output.startsWith(text('THIRD_PARTY.md')))
  const markers = {
    MIT: /Permission is hereby granted, free of charge/i,
    ISC: /Permission to use, copy, modify, and\/or distribute/i,
    'Apache-2.0': /Apache License\s+Version 2\.0/,
    'CC-BY-3.0': /Attribution 3\.0 Unported/,
    'OFL-1.1': /SIL Open Font License,? Version 1\.1/i
  }
  for (const {file, spdx, sha256} of entries) {
    const license = text(file)
    assert.match(license, markers[spdx], file)
    assert.ok(output.includes(license), file)
    assert.equal(sha256, createHash('sha256').update(license).digest('hex'))
    assert.ok(text('THIRD_PARTY.md').includes('(' + file + ')'), file)
  }
})
