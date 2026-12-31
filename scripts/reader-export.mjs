// SPDX-License-Identifier: MIT
// Export one complete run, never the trial folder or any training examples.
import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {join} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {fileURLToPath} from 'node:url'
import {room} from '../public/reader-data.mjs'

const input=new URL('./reader_cards.json',import.meta.url)
const digest=v=>createHash('sha256').update(v).digest('hex')
const read=path=>JSON.parse(readFileSync(path,'utf8'))
export function checkSelection(school,exam){
  if(!exam?.runs||exam.runs.length!==7||exam.runs[0].weights!==school.weights||
     !isDeepStrictEqual(school.models,exam.runs.slice(1).map(({name,cycle,weights,config,selected})=>
       ({name,cycle,weights,config,selected}))))throw Error('Use the same six checkpoints as the independent exam')
}

export function checkExercise(data,study,exam){
  const deck=room(data)
  if(!isDeepStrictEqual(deck.cards,read(input))||deck.questions!==digest(readFileSync(input))||
     deck.pythia!==study.pythia||deck.model!==study.model||deck.train!==study.train||
     study.task!=='members'||study.training.length!==24)throw Error('Wrong source material for blind reading')
  let answers=0
  for(const r of deck.runs){
    for(const engine of ['spyrm','pythia']){
      const trial=study.training.find(v=>v.member===r.member&&v.seed===r.seed&&v.engine===engine)
      if(trial?.checkpoint!==r[engine].checkpoint)throw Error('The checkpoint differs from the Members benchmark')
      for(const sample of r[engine].answers){
        if(digest(sample.text)!==sample.hash)throw Error('Edited answer')
        answers++
      }
    }
  }
  for(const row of deck.studio?.rows??[]){
    if(digest(row.text)!==row.hash)throw Error('Edited instructor answer')
  }
  if(deck.school){
    checkSelection(deck.school,exam)
    for(const row of deck.school.rows)
      if(digest(row.text)!==row.hash)throw Error('Edited agent answer')
  }
  return answers
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const [cache,dest,study,instructor,school,exam]=process.argv.slice(2)
  if(!cache||!dest)throw Error('Specify a private cache directory and a new JSON file outside the site.')
  const raw=read(join(cache,'reading.json'))
  if(['cards','studio','school'].some(k=>Object.hasOwn(raw,k)))throw Error('Use the original cache.')
  const deck={...raw,cards:read(input)}
  if(instructor)deck.studio=read(instructor)
  if(school)deck.school=read(school)
  const count=checkExercise(deck,read(study||new URL('../public/members-benchmark.json',import.meta.url)),
    school?exam?read(exam):read(new URL('../public/samples.json',import.meta.url)).exam:undefined)
  writeFileSync(dest,JSON.stringify(deck)+'\n',{flag:'wx',mode:0o600})
  console.log('Verified',count,'benchmark answers,',deck.studio?.rows.length||0,'instructor answers and',deck.school?.rows.length||0,'student answers. Review them before publishing.')
}
