// SPDX-License-Identifier: MIT
// Independent test of the actual editor model. Produces aggregate counts only.
import {guessLanguage} from '../engine/output-language.mjs'
import {paragraphLanguage} from '../public/text-language.mjs'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

const [path,control]=process.argv.slice(2)
if(!path)throw Error('Supply examples.json and optionally outside.json.')
function read(file,sha){
  const bytes=readFileSync(file)
  assert.equal(createHash('sha256').update(bytes).digest('hex'),sha)
  return JSON.parse(bytes)
}
const split=read(path,'2761ef639b3d1bc86555ec9a14a23f6716c99387c5c27159a4f7046c574cdf25')
const languages=new Set(['en','es','fr','de','pt','ja','ko','zh','id'])
function counts(rows,key){
  const r={right:0,wrong:0,no:0,outsiders:0,falseAlarms:0}
  for(const row of rows){
    const name=row[key]
    if(languages.has(row.code))r[!name?'no':row.code===name?'right':'wrong']++
    else {r.outsiders++;if(name)r.falseAlarms++}
  }
  return r
}
function compare(rows){
  const cases=rows.map(([,code,t])=>({code,a:guessLanguage(t),b:paragraphLanguage(t)}))
  const passed=(code,name)=>languages.has(code)?code===name:!name
  const group=arr=>({
    count:arr.length,before:counts(arr,'a'),after:counts(arr,'b'),
    gains:arr.filter(({code,a,b})=>!passed(code,a)&&passed(code,b)).length,
    losses:arr.filter(({code,a,b})=>passed(code,a)&&!passed(code,b)).length
  })
  return {...group(cases),byLanguage:Object.fromEntries([...new Set(cases.map(r=>r.code))]
    .map(code=>[code,group(cases.filter(r=>r.code===code))]))}
}
const report={validation:compare(split.validation),test:compare(split.test)}
const {before,after}=report.test
assert.deepEqual(report.validation.after,{right:207,wrong:1,no:8,outsiders:288,falseAlarms:0})
report.accepted=after.right>=before.right+12&&after.wrong<=3&&after.falseAlarms<=4
if(control){
  const rows=read(control,'381e1773f4fbc4c2c0a65425bfbdad10c57f3bccfe6fbe01f78eefc787d3845d')
  // Keep the original OASST tags for audit. The editor reports language without a region.
  report.literalTags=compare(rows)
  report.outside=compare(rows.map(([i,tag,t])=>[i,tag.split('-')[0],t]))
}
console.log(JSON.stringify(report,null,2))
if(!report.accepted)process.exitCode=1
