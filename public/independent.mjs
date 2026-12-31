// SPDX-License-Identifier: MIT
// A fresh solution sees only the original question and options. Keep
// comparison in the tab. No answer is ever picked based on agreement.
export const separate=task=>task==='math'||task==='reading'

export function secondRequest(request,text){
  const {task,prompt,passage,rules,style,outputLanguage,limit}=request
  const fresh=separate(task)
  const body={task,prompt,passage,rules,style,outputLanguage,limit,mode:'echo',repair:false}
  if(!fresh)body.text=text
  return {body,path:fresh?'/api/compose':'/api/compose/review'}
}

// Conservative on purpose. Do not turn a year in the reasoning, a
// denominator, a localized decimal or a superscript into a final result.
export function wholeAnswer(raw){
  const line=raw.trim().split(/\r?\n/).at(-1)
  if(!line||line.length>320||/[-+−﹣－±]\s*\p{Sc}|\p{Sc}\s*[-+−﹣－±]|\(\s*\p{Sc}/u.test(line)||/[\/⁄^%‰≈<>]|\d[.,:'’]\d|\\(?:frac|sqrt|times|div)\b/iu.test(line))return null
  const part=line.split('=').at(-1).replace(/[−﹣－]/gu,'-')
  if(/(?:\d+\s*(?:st|nd|rd|th)\b|[\p{L}]\d|\d+\s*[×÷^]|[±×÷^])/iu.test(part))return null
  const terms=part.match(/\p{Number}+/gu)
  if(terms?.length!==1||!/^\d+$/.test(terms[0]))return null
  const found=part.match(/([+-]?)\s*(\d+)/u)
  const before=part.slice(0,found.index),after=part.slice(found.index+found[0].length)
  if(/[\p{L}\d_.,+\-/]$/u.test(before)&&!/^\s/.test(found[0])||
      /[+\-*/]\s*$/u.test(before)||/^[+\-*/]|^[eE][+\-]/u.test(after))return null
  const number=Number(found[1]+found[2])
  return Number.isSafeInteger(number)?number:null
}

export function compareIndependent(task,a,b){
  if(!separate(task)||!a||!b)return null
  if(a.clipped||b.clipped||a.trimmed||b.trimmed)return {key:'uncompared'}
  if(task==='reading'){
    if(!a.stats?.quote||!b.stats?.quote)return {key:'uncompared'}
    const x=a.text.trim(),y=b.text.trim()
    if(x===y)return {key:'quoteSame'}
    return {key:x.includes(y)||y.includes(x)?'quoteIncludes':'quoteDifferent'}
  }
  const first=wholeAnswer(a.text),second=wholeAnswer(b.text)
  if(first===null||second===null)return {key:'uncompared'}
  return {key:first===second?'numbersSame':'numbersDifferent',first,second}
}

// Compare only equations the local checker could verify. The display uses
// the original lines. Combining neighboring sums is just a way to see the
// same inputs when one answer writes an intermediate total on its own line.
function trail(draft,total){
  const steps=draft.stats?.checks?.filter(c=>c.id==='equation')||[]
  const paths=[]
  let values=[],current=total
  for(let i=steps.length-1;i>=0&&paths.length<4;i--){
    const item=steps[i]
    if(!item.ok||!Number.isSafeInteger(item.start)||item.detail.length>90)break
    const split=item.detail.replace(/\s+/g,'').match(/^([^=]+)=(-?\d+)$/)
    if(!split||Number(split[2])!==current)break
    const lines=[item,...(paths.at(-1)?.lines||[])]
    const sum=/^\d{1,12}(?:[-+]\d{1,12}){1,6}$/.test(split[1])
    if(!sum){
      if(!paths.length)paths.push({lines})
      break
    }
    const parts=split[1].match(/[-+]?\d+/g).map(Number)
    if(parts.reduce((a,b)=>a+b,0)!==current)break
    current=parts[0]
    values=[...parts,...values.slice(1)]
    const key=values.map(Math.abs).sort((a,b)=>a-b).join('/')
    paths.push({lines,key})
  }
  return paths
}

export function compareSteps(first,coach,pair){
  if(pair?.key!=='numbersDifferent')return null
  const a=trail(first,pair.first),b=trail(coach,pair.second)
  if(!a.length||!b.length)return null
  const matched=a.flatMap(x=>b.filter(y=>x.key&&x.key===y.key).map(y=>[x,y]))
    .sort(([a,b],[c,d])=>a.lines.length+b.lines.length-c.lines.length-d.lines.length)[0]
  const [x,y]=matched||[a[0],b[0]]
  return {first:x.lines,coach:y.lines,signs:!!matched}
}
