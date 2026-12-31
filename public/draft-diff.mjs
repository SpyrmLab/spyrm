// SPDX-License-Identifier: MIT
// Client-only. A pair describes what the user can read, never a model score.
export function pairsFor(record,view){
  const pairs=[['first','edit'],['first','coach'],['edit','coach']]
  if(view==='coach')pairs.unshift(pairs.splice(1,1)[0])
  return pairs.filter(pair=>pair.every(key=>record?.[key]?.text?.trim()))
}

// A common subsequence of whole segments. Cap preprocessing, table allocation
// and DOM work independently. Do not turn a fresh rewrite into a wall of ink.
export function markChanges(a,b){
  const single=text=>text?[[text,false]]:[]
  const plain=(mode='plain')=>({mode,left:single(a),right:single(b)})
  if(a===b)return plain('identical')
  if(!a||!b||a.length+b.length>24000)return plain()
  const space=text=>text.trim().replace(/\s+/gu,' ')
  if(space(a)===space(b))return plain('spacing')
  if(typeof globalThis.Intl?.Segmenter!=='function')return plain()
  const split=new Intl.Segmenter('en',{granularity:'word'})
  const tokens=text=>Array.from(split.segment(text),part=>part.segment)
  const x=tokens(a),y=tokens(b)
  let start=0,i=x.length,j=y.length
  while(start<i&&start<j&&x[start]===y[start])start++
  while(i>start&&j>start&&x[i-1]===y[j-1]){i--;j--}
  const width=j-start+1,cells=width*(i-start+1)
  if(cells>320000)return plain()
  const lengths=new Uint16Array(cells)
  const at=(p,q)=>(p-start)*width+q-start
  for(let p=i-1;p>=start;p--)for(let q=j-1;q>=start;q--){
    const t=at(p,q)
    lengths[t]=x[p]===y[q]?1+lengths[t+width+1]:Math.max(lengths[t+width],lengths[t+1])
  }
  const left=[],right=[]
  let shared=0,changes=0
  function add(parts,text,marked){
    if(!text)return
    const last=parts.at(-1)
    if(last?.[1]===marked)last[0]+=text
    else{
      if(marked)changes++
      parts.push([text,marked])
    }
  }
  function keep(text){
    // Pair each deletion or insertion with a zero-width stop on the other side.
    if(left.at(-1)?.[1]&&!right.at(-1)?.[1])right.push(['',true])
    if(right.at(-1)?.[1]&&!left.at(-1)?.[1])left.push(['',true])
    shared+=text.replace(/\s/gu,'').length
    add(left,text,false)
    add(right,text,false)
  }
  keep(x.slice(0,start).join(''))
  let p=start,q=start
  while(p<i||q<j){
    if(p<i&&q<j&&x[p]===y[q]){keep(x[p++]);q++}
    else if(q===j||(p<i&&lengths[at(p+1,q)]>=lengths[at(p,q+1)]))add(left,x[p++],true)
    else add(right,y[q++],true)
    if(changes>144)return plain()
  }
  keep(x.slice(i).join(''))
  if(shared*4<Math.max(a.replace(/\s/gu,'').length,b.replace(/\s/gu,'').length))return plain()
  return {mode:'changed',left,right}
}

// For two field values, keep the common prefix and suffix. A single
// leading space is significant here even when a word diff ignores it.
export function markLiteral(source,received){
  const pair=[source,received].map(v=>JSON.stringify(v))
  if(typeof received!=='string'||typeof globalThis.Intl?.Segmenter!=='function')return pair.map(s=>['',s,''])
  const split=new Intl.Segmenter('en',{granularity:'grapheme'})
  const [a,b]=pair.map(text=>Array.from(split.segment(text),g=>g.segment))
  let i=0,endA=a.length,endB=b.length
  while(i<endA&&i<endB&&a[i]===b[i])i++
  while(i<endA&&i<endB&&a[endA-1]===b[endB-1]){endA--;endB--}
  const cut=(items,end)=>[items.slice(0,i),items.slice(i,end),items.slice(end)].map(xs=>xs.join(''))
  return [cut(a,endA),cut(b,endB)]
}

// Prefer reading the whole answer when underlining would cover at least
// half of either side. Count visible code points, not spaces or UTF-16 units.
export function sparseChanges(delta){
  return delta.mode==='changed'&&[delta.left,delta.right].every(parts=>{
    let balance=0
    for(const [chunk,changed] of parts){
      const size=Array.from(chunk.replace(/\s/gu,'')).length
      balance+=changed?-size:size
    }
    return balance>0
  })
}
