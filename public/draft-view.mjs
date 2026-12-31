// SPDX-License-Identifier: MIT
// A small presentation layer, not an HTML renderer. Every character remains
// in the DOM in its original order, including the concealed delimiters.
// Only recognized, complete pairs receive styling. Leave code blocks alone.
const inline=/(?<![\\`])`[^`\r\n]{1,320}`(?!`)|(?<![\\*])\*\*[^\s*](?:[^\r\n*]{0,318}[^\s*])?\*\*(?!\*)|(?<![\p{L}\p{N}*\\])\*[^\s*](?:[^\r\n*]{0,158}[^\s*])?\*(?![\p{L}\p{N}*])|\\boxed\{[-+−]?[\d.,]{1,32}\}|\\(?:text|mathrm)\{[^{}\r\n\\]{1,96}\}|\\frac\{[-+−]?[\d.,]{1,20}\}\{[-+−]?[\d.,]{1,20}\}|\\(?:%|\$)|\\(?:times|div|cdot)(?![a-z])/gu
const mathOperators={'\\times':'×','\\div':'÷','\\cdot':'·'}
export function draftTokens(text,math=false){
  if(text.length>32000||/^[ \t]*```/mu.test(text))return []
  const tokens=[]
  const add=(begin,end,kind)=>{if(end>begin)tokens.push({begin,end,kind})}
  const mathLines=new Set()
  const lines=text.split('\n')
  if(math){
    for(let i=0;i+2<lines.length;i++){
      if(lines[i].trim()==='\\['&&lines[i+2].trim()==='\\]'&&lines[i+1].trim()){
        mathLines.add(i)
        mathLines.add(i+2)
      }
    }
  }
  let from=0
  for(const [i,line] of lines.entries()){
    if(tokens.length>900)return []
    const end=from+line.length
    if(mathLines.has(i)){
      add(from,Math.min(end+1,text.length),'syntax')
    }else{
      let pos=from
      const title=line.match(/^#{1,4}[ \t]+(?=\S)/u)
      if(title){
        add(pos,pos+title[0].length,'syntax')
        pos+=title[0].length
      }
      const normal=title?'heading':''
      for(const match of line.matchAll(inline)){
        const s=match[0],start=from+match.index,stop=start+s.length
        if(start<pos||s.startsWith('\\')&&!math)continue
        if(normal)add(pos,start,normal)
        const operator=mathOperators[s]
        if(operator)add(start,stop,'operator')
        else if(s==='\\%'||s==='\\$')add(start,start+1,'syntax')
        else if(s.startsWith('\\text{')||s.startsWith('\\mathrm{')){
          add(start,start+s.indexOf('{')+1,'syntax')
          add(stop-1,stop,'syntax')
        }else if(s.startsWith('\\frac{')){
          const divider=start+s.indexOf('}{')
          add(start,start+6,'syntax')
          add(start+6,divider,'numerator')
          add(divider,divider+2,'syntax')
          add(divider+2,stop-1,'denominator')
          add(stop-1,stop,'syntax')
        }
        else{
          const boxed=s.startsWith('\\'),code=s[0]==='`',strong=s.startsWith('**')
          const a=start+(boxed?7:strong?2:1),b=stop-(strong?2:1)
          add(start,a,'syntax')
          add(a,b,boxed?'value':code?'code':normal||(strong?'strong':'em'))
          add(b,stop,'syntax')
        }
        pos=stop
      }
      if(normal)add(pos,end,normal)
    }
    from=end+1
  }
  if(math){
    // Hide paired inline delimiters only when they do not intersect a
    // code span or a title. Mismatched markers stay visible.
    for(const m of text.matchAll(/\\\([^\n]{1,240}?\\\)/gu)){
      if(tokens.length>900)return []
      const start=m.index,end=start+m[0].length
      if(tokens.some(r=>r.begin<end&&r.end>end-2||r.end>start&&r.begin<start+2))continue
      add(start,start+2,'syntax')
      add(end-2,end,'syntax')
    }
    tokens.sort((a,b)=>a.begin-b.begin)
  }
  return tokens.length>900?[]:tokens
}

export function paintDraft(box,text,marks=[],tokens=[]){
  if(!marks.length&&!tokens.length){
    if(box.childElementCount||box.textContent!==text)box.textContent=text
    return
  }
  const doc=box.ownerDocument,fragment=doc.createDocumentFragment()
  let cursor=0,t=0
  function fill(target,end){
    while(cursor<end){
      const part=tokens[t]
      if(!part||end<=part.begin){target.append(text.slice(cursor,end));cursor=end;return}
      if(cursor<part.begin){target.append(text.slice(cursor,part.begin));cursor=part.begin}
      const stop=Math.min(end,part.end)
      const node=doc.createElement(part.kind==='code'?'code':part.kind==='strong'?'strong':part.kind==='em'?'em':'span')
      node.textContent=text.slice(cursor,stop)
      node.className='ink-'+part.kind
      if(part.kind==='syntax')node.hidden=true
      if(part.kind==='operator'&&mathOperators[node.textContent]){
        const symbol=mathOperators[node.textContent]
        node.dataset.symbol=symbol
        node.setAttribute('aria-label',symbol)
        node.setAttribute('role','math')
      }
      target.append(node)
      cursor=stop
      if(stop===part.end)t++
    }
  }
  for(const {start,end} of marks){
    if(!Number.isInteger(start)||!Number.isInteger(end)||start<cursor||end<=start||end>text.length)continue
    fill(fragment,start)
    const mark=doc.createElement('mark')
    fill(mark,end)
    fragment.append(mark)
  }
  fill(fragment,text.length)
  box.replaceChildren(fragment)
}

// Keep a syntactically correct record distinct from accurate transcription.
// Return an empty string when the ordinary one-line count is sufficient.
export function checkTotals(checks,t=key=>key){
  if(!checks.some(c=>c.id==='copiedField'))return ''
  const groups=new Map([['JSON',[]],['copiedField',[]],['checks',[]]])
  for(const c of checks){
    const kind=['keys','numberField','json'].includes(c.id)?'JSON':c.id==='copiedField'?c.id:'checks'
    groups.get(kind).push(c.ok)
  }
  return [...groups].filter(([,g])=>g.length).map(([name,flags])=>
    (name==='JSON'?name:t(name))+' '+flags.filter(Boolean).length+' / '+flags.length
  ).join('  ·  ')
}

// A separate, user-requested export. Never replace the model's output,
// rerun grading or read form fields that may have changed after generation.
export function sourceRecord(rules,text,checks){
  if(!rules?.json||!Array.isArray(checks)||!Array.isArray(rules.from)||!rules.from.length)return null
  const {keys,from,numbers=[]}=rules
  if(!Array.isArray(keys)||keys.length!==from.length||keys.length>6||new Set(keys).size!==keys.length||
    !Array.isArray(numbers)||numbers.some(k=>!keys.includes(k)))return null
  if(!checks.some(c=>c.id==='json'&&c.ok===true)||
    !checks.some(c=>['copiedField','numberField','keys'].includes(c.id)&&c.ok===false))return null
  const copies=checks.filter(c=>c.id==='copiedField')
  if(copies.length!==keys.length)return null
  let record
  try{record=JSON.parse(text)}catch{return null}
  if(!record||typeof record!=='object'||Array.isArray(record))return null
  const fields=[]
  for(const [i,key] of keys.entries()){
    const check=copies[i]
    if(typeof key!=='string'||!key||check.detail!==from[i]+' → '+key)return null
    // The lab supplies the source for a mismatch. For a pass it has
    // already verified a literal copy or an equivalent safe integer.
    let value=check.copy?.source
    if(check.ok===true&&Object.hasOwn(record,key)){
      const item=record[key]
      if(typeof item!=='string'&&!Number.isSafeInteger(item))return null
      value=String(item)
    }
    if(typeof value!=='string'||!value.length||value.length>4096)return null
    if(numbers.includes(key)){
      const n=Number(value)
      if(!Number.isSafeInteger(n)||String(n)!==value)return null
      value=n
    }
    // Stringifying the object as a whole would reorder integer-like keys.
    fields.push('  '+JSON.stringify(key)+': '+JSON.stringify(value))
  }
  return '{\n'+fields.join(',\n')+'\n}'
}
