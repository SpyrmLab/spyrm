// SPDX-License-Identifier: MIT
// This module belongs to the private editing worker. It never scores a model.
import {core} from '../engine/features.mjs'
import {guessLanguage} from '../engine/output-language.mjs'
import {profile} from './language-profile.mjs'

const {peak,labels,pieces,data}=profile
const index=new Map()
for(let i=0;i<pieces.length;i+=3)index.set('c.'+pieces.slice(i,i+3),i/3*labels.length)
const weights=Int8Array.from(atob(data),c=>c.charCodeAt(0))
const allowed=new Set(['de','en','es','fr','id','pt'])
const eastAsian=new Set(['ja','ko','zh'])

export function paragraphLanguage(text){
  const total=(text.match(/\p{L}/gu)||[]).length
  if(total<27)return null
  const latin=text.normalize('NFKC').toLowerCase().replace(/[^\p{Script=Latin}]+/gu,' ').trim()
  const letters=latin.replaceAll(' ','').length
  if(letters<total*.81){
    const guess=guessLanguage(text)
    const relevant=(text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu)||[]).length
    return eastAsian.has(guess)&&relevant>total*.73?guess:null
  }
  if(letters<35||latin.split(' ').length<6)return null
  const scores=new Float64Array(labels.length)
  const features=core.features(latin,'Pieces')
  let hits=0
  for(const feature of features){
    const offset=index.get(feature)
    if(offset===undefined)continue
    for(let j=0;j<scores.length;j++)scores[j]+=weights[offset+j]
    hits++
  }
  if(hits<11||hits/features.length<.20)return null
  const [first,second]=Array.from(scores.keys()).sort((a,b)=>scores[b]-scores[a])
  const margin=(scores[first]-scores[second])*peak/127/Math.sqrt(features.length)
  return margin>=3.25&&allowed.has(labels[first])?labels[first]:null
}

// Preserve textarea UTF-16 offsets. Skip fenced examples and quoted lines.
// Ignore ambiguous paragraphs when looking for a change of language.
export function switches(text){
  const changes=[]
  let previous=null,start=-1,end=0,number=0,fence=''
  function close(){
    if(start<0)return
    number++
    const language=paragraphLanguage(text.slice(start,end))
    if(language&&previous&&language!==previous){
      changes.push({from:previous,to:language,number,start,end})
    }
    if(language)previous=language
    start=-1
  }
  let cursor=0
  for(const line of text.split('\n')){
    const pos=cursor
    cursor+=line.length+1
    const body=line.trim()
    if(fence){
      if(body.startsWith(fence)&&/^(?:\x60+|~+)$/.test(body))fence=''
      continue
    }
    const marker=body.match(/^(?:\x60{3,}|~{3,})/)
    if(!body||marker||body.startsWith('>')){
      close()
      if(marker)fence=marker[0]
      continue
    }
    if(start<0)start=pos+line.length-line.trimStart().length
    end=pos+line.trimEnd().length
  }
  close()
  return changes
}
