// SPDX-License-Identifier: MIT
// Match extracted facts against the supplied human list. For brainstorming,
// check only the explicit, mechanically testable parts of the request.
const bullet=/^[-*•●]\s*/u
const marker=/^(?:[-*•●]|\(?\d+[.):])\s*/u
const normalize=s=>s.normalize('NFC').toLowerCase().trim().replace(/\s+/gu,' ').replace(/[.。]$/u,'')
export const grounded=mode=>mode==='csv'||mode==='source'

function items(mode,source){
  const text=source.trim()
  if(!text||/\uFFFD|<\|(?:im_|end)/u.test(text))return []
  if(mode==='csv')return /[\r\n]/.test(text)?[]:text.split(',').map(x=>x.trim())
  const lines=text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)
  if(mode!=='count'&&lines.some(x=>!bullet.test(x)))return []
  if(mode==='dashes'&&lines.some(x=>!x.startsWith('-')))return []
  return lines.map(x=>x.replace(marker,'').trim())
}

export function listCheck(mode,target,text){
  const response=items(mode,text)
  const expected=items(mode,target).map(normalize)
  if(expected.length<2||response.length!==expected.length)return false
  const actual=response.map(normalize)
  if(new Set(actual).size!==actual.length||actual.some(x=>!/[\p{L}\p{N}]/u.test(x)))return false
  if(grounded(mode))return expected.every(x=>actual.includes(x))
  if(mode==='meters')return actual.every(x=>/\d[\d,.]*\s*(?:m|met(?:er|re)s?)\b/.test(x))
  if(mode==='capitals')return response.every(x=>x.split(/\s+/).every(w=>/^\p{Lu}/u.test(w)))
  if(mode==='years'){
    const years=response.map(s=>Number(/\((\d{4})\)\.?$/.exec(s)?.[1]))
    return years.every((y,i)=>Number.isInteger(y)&&(i===0||years[i-1]<=y))
  }
  return ['bullets','dashes','count'].includes(mode)
}

export function listScores(rows,before,after){
  const group=want=>{
    const hits=pred=>rows.map((r,i)=>grounded(r.mode)===want&&listCheck(r.mode,r.completion,pred[i]))
    const a=hits(before),b=hits(after)
    return {total:rows.filter(r=>grounded(r.mode)===want).length,before:a.filter(Boolean).length,after:b.filter(Boolean).length,
      lost:a.filter((v,i)=>v&&!b[i]).length,gained:b.filter((v,i)=>v&&!a[i]).length}
  }
  return {extracted:group(true),formatted:group(false)}
}
