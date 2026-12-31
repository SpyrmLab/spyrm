// SPDX-License-Identifier: MIT
// Use the same brief renderer as Echo Studio. The decoder gets only the
// rendered user request, the ordered keys and the types of their values.
import {readFileSync} from 'node:fs'
import {validateRules,sourceValues,objectColumns} from '../engine/draft.mjs'
import {chatPrompt} from '../engine/field-lessons.mjs'
import {draftRequest} from '../compose.mjs'

const {system,inputs}=JSON.parse(readFileSync(0,'utf8'))
const results=inputs.map(({text,keys,from})=>{
  const numbers=[keys[from.indexOf('Date')]]
  const r=validateRules({json:true,from,keys,numbers})
  const columns=objectColumns(r,sourceValues(text,r))
  const prompt=chatPrompt({system:{brief:system}},'brief',draftRequest('brief',text,r))
  return {prompt,columns}
})
process.stdout.write(JSON.stringify(results))
