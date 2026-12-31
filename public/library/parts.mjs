// SPDX-License-Identifier: MIT
// Large line-oriented files used to clone thousands of objects twice on the
// UI thread. Keep one text buffer and a table of UTF-16 offsets instead.
// The source viewer only materializes the few rows currently on screen.
export function packParts(parts){
  if(parts.length<=256)return parts
  const text=parts.map(p=>p.text).join('')
  const table=new Uint32Array(parts.length*4),labels=new Map()
  const label=s=>{
    if(!labels.has(s))labels.set(s,labels.size)
    return labels.get(s)
  }
  let offset=0,i=0
  for(const part of parts){
    table[i++]=offset+=part.text.length
    table[i++]=part.n
    table[i++]=label(part.unit)
    table[i++]=label(part.section)
  }
  return {length:parts.length,text,table,labels:Array.from(labels.keys())}
}
export function partAt(parts,i){
  if(Array.isArray(parts))return parts[i]
  if(!Number.isSafeInteger(i)||i<0||i>=parts.length)return
  const {table,text,labels}=parts,k=i*4
  return {unit:labels[table[k+2]],n:table[k+1],section:labels[table[k+3]],
    text:text.slice(i?table[k-4]:0,table[k])}
}
export function expandParts(parts){
  return Array.isArray(parts)?parts:Array.from({length:parts.length},(_,i)=>partAt(parts,i))
}
