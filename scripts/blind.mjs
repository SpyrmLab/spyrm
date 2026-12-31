// SPDX-License-Identifier: MIT
// Private offline review. The generated file includes dataset prompts and
// model answers and does not belong in a public site or source archive.
import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {strict as assert} from 'node:assert'
import {crew,readStudy} from '../public/study.mjs'

const hash=b=>createHash('sha256').update(b).digest('hex')
const read=p=>JSON.parse(readFileSync(p,'utf8'))
const file=p=>new URL(p,import.meta.url)
const asset=p=>readFileSync(file('../public/'+p)).toString('base64')
const order=(a,b)=>a.key<b.key?-1:a.key>b.key?1:0

function study(input,work,report){
  const data=read(report),extended=!!data.transfer
  const edition=extended?'transfer':'field'
  readStudy(data,edition)
  const groups=[]
  for(const task of ['writing','dialogue']){
    const corpus=readFileSync(join(input,extended?'transfer.json':task==='dialogue'?'dialogue-tests.json':'lessons.json'))
    assert.equal(hash(corpus),extended?data.transfer:task==='dialogue'?data.dialogue:data.lessons)
    const pack=JSON.parse(corpus)
    const questions=extended?pack.test[task]:pack.lessons[task].test
    for(const seed of [42,91]){
      const sides=['spyrm','pythia'].map(engine=>{
        const {meta,keys,answers}=read(join(work,task,[task,engine,seed,'answers.json'].join('-')))
        const row=data.results.find(s=>s.engine===engine&&s.task===task&&s.seed===seed)
        assert.equal(meta.checkpoint,row.checkpoint)
        assert.deepEqual([meta.task,meta.seed,meta.engine,meta.limit],[task,seed,engine,256])
        assert.deepEqual(keys,questions.map(q=>q.key))
        assert.equal(answers.length,keys.length)
        return answers.map((answer,i)=>{
          assert.equal(keys[i],row.cases[i].id)
          const value=answer.trim()
          assert.equal(hash(value),row.cases[i].hash)
          return value
        })
      })
      groups.push(questions.map((q,i)=>({
        id:q.key,source:task==='writing'?'Dolly 15k':'OpenAssistant',task,seed,edition,
        prompt:q.question,outputs:sides.map(v=>v[i])
      })))
    }
  }
  return groups
}

export function deck(groups){
  // Balance positions separately in every task and seed. Do not count
  // identical outputs as human votes or ask twice about the same pair.
  const rows=[],seen=new Set()
  let identical=0,duplicates=0
  for(const group of groups){
    const items=[]
    for(const row of group){
      const [a,b]=row.outputs
      if(a===b){identical++;continue}
      const pair=hash(JSON.stringify([row.prompt,[a,b].sort()]))
      if(seen.has(pair)){duplicates++;continue}
      seen.add(pair)
      items.push({...row,key:hash(pair+'|positions')})
    }
    for(const [i,item] of items.sort(order).entries()){
      const left=(i+(items[0].key.charCodeAt(0)%2))%2
      const {outputs,key,...rest}=item
      rows.push({...rest,key:hash(key+'|display'),left,a:outputs[left],b:outputs[1-left]})
    }
  }
  rows.sort(order)
  assert(rows.length>0)
  return {format:1,fingerprint:hash(JSON.stringify(rows)),identical,duplicates,rows}
}

export function makeReview(input,out,...pairs){
  assert([2,4].includes(pairs.length),'Supply one or two pairs of WORK SCORES.json.')
  const groups=[]
  for(let i=0;i<pairs.length;i+=2)groups.push(...study(input,pairs[i],pairs[i+1]))
  writeDeck(out,deck(groups))
}

export function agentDeck({round,exam,groups}){
  assert(Number.isInteger(round)&&round>=0&&round<crew.length)
  assert(typeof exam==='string'&&/^[a-f0-9]{64}$/.test(exam))
  assert(Array.isArray(groups)&&groups.length===2*crew.length)
  const ids=new Set()
  for(const [i,block] of groups.entries()){
    const task=i<crew.length?'writing':'dialogue'
    assert(Array.isArray(block)&&(task==='writing'?block.length===8:[5,6].includes(block.length)))
    for(const row of block){
      assert(row.agent===crew[i%crew.length]&&row.task===task&&row.edition==='crew')
      assert(typeof row.id==='string'&&!ids.has(row.id))
      assert(typeof row.prompt==='string'&&row.prompt.trim()&&row.outputs.length===2&&
        row.outputs.every(s=>typeof s==='string'))
      ids.add(row.id)
    }
  }
  assert.equal(ids.size,80)
  const data=deck(groups)
  const fingerprint=hash(JSON.stringify([exam,round,data.fingerprint]))
  return {...data,round,exam,fingerprint}
}

export function writingDeck({round,writing,groups}){
  assert(typeof writing==='string'&&/^[a-f0-9]{64}$/.test(writing))
  const practice=round!==undefined
  if(practice)assert(Number.isInteger(round)&&round>=0&&round<crew.length)
  assert(Array.isArray(groups)&&groups.length===(practice?crew.length:2))
  const ids=new Map()
  for(const [i,group] of groups.entries()){
    assert(Array.isArray(group)&&group.length===(practice?4:24))
    const distinct=new Set()
    for(const r of group){
      assert(r.task==='writing'&&r.edition==='notes'&&r.seed===(practice?42:[42,91][i]))
      assert(r.agent===(practice?crew[i]:undefined))
      assert(typeof r.id==='string'&&r.id&&!distinct.has(r.id))
      assert(['en','es','fr','de','pt','ja','ko','zh','id'].includes(r.lang))
      assert(typeof r.prompt==='string'&&r.prompt.trim()&&typeof r.source==='string')
      assert(Array.isArray(r.outputs)&&r.outputs.length===2&&r.outputs.every(x=>typeof x==='string'))
      distinct.add(r.id)
      const item=[r.lang,r.prompt,r.source]
      if(practice||i===0){
        assert(!ids.has(r.id))
        ids.set(r.id,item)
      }else assert.deepEqual(ids.get(r.id),item)
    }
  }
  assert.equal(ids.size,24)
  const data=deck(groups)
  const fingerprint=hash(JSON.stringify([writing,round,data.fingerprint]))
  return {...data,round,writing,practice,fingerprint}
}

function writeDeck(out,data){
  const text=JSON.stringify(data).replaceAll('<','\\u003c').replaceAll('>','\\u003e')
  const doc=readFileSync(file('blind.html'),'utf8')
    .replace('@@LOGO@@',asset('art/spyrm.svg'))
    .replace('@@FONT@@',asset('fonts/tasa-orbiter-var.woff2'))
    .replace('@@FONT_LICENSE@@',()=>readFileSync(file('../public/fonts/OFL-TASA-Orbiter.txt'),'utf8')
      .replaceAll('&','&amp;').replaceAll('<','&lt;'))
    .replace('@@DATA@@',()=>text)
  writeFileSync(out,doc,{flag:'wx',mode:0o600})
  console.log(data.rows.length,'distinct pairs,',data.identical,'identical,',data.duplicates,'repeats')
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  if(process.argv[2]==='--crew')writeDeck(process.argv[3],agentDeck(JSON.parse(readFileSync(0,'utf8'))))
  else if(process.argv[2]==='--writing')writeDeck(process.argv[3],writingDeck(JSON.parse(readFileSync(0,'utf8'))))
  else makeReview(...process.argv.slice(2))
}
