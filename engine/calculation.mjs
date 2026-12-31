// SPDX-License-Identifier: MIT
// Small recursive-descent parser with exact rational arithmetic. Limit
// expression size and magnitude before doing any conversions.
function fraction(input){
  const tokens=input.match(/(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|[()+*/-]/g)
  if(!tokens||tokens.length>64||tokens.join('')!==input.replace(/\s+/g,''))throw Error()
  let at=0
  const factor=()=>{
    const token=tokens[at++]
    if(token==='-'){
      const [a,b]=factor()
      return [-a,b]
    }
    if(token==='('){
      const value=expression()
      if(tokens[at++]!==')')throw Error()
      return value
    }
    if(!token||!/^\d/.test(token)||token.length>20)throw Error()
    const [whole,decimal='']=token.replaceAll(',','').split('.')
    return [BigInt(whole+decimal),10n**BigInt(decimal.length)]
  }
  const product=()=>{
    let [a,b]=factor()
    while(['*','/'].includes(tokens[at])){
      const op=tokens[at++]
      const [x,y]=factor()
      if(op==='*'){a*=x;b*=y}
      else{if(!x)throw Error();a*=y;b*=x}
    }
    return [a,b]
  }
  const expression=()=>{
    let [a,b]=product()
    while(['+','-'].includes(tokens[at])){
      const op=tokens[at++]
      const [x,y]=product()
      a=a*y+(op==='+'?x:-x)*b
      b*=y
    }
    return [a,b]
  }
  const result=expression()
  if(at!==tokens.length)throw Error()
  return result
}

export function arithmetic(text){
  const checked=[]
  for(const raw of text.split('\n')){
    if(raw.length>180||!raw.includes('=')||checked.length>=32)continue
    const line=raw.trim().replace(/^[*•]\s+/,'')
      .replace(/^(?:- )?[\p{L}'’ ]{2,48}\s*:\s*/u,'')
      .replace(/^(?:- )?[\p{L}'’ ]{2,48}\s*=\s*(?=[^=]+=)/u,'')
      .replace(/[×·]/g,'*').replace(/÷/g,'/').replace(/−/g,'-').replace(/\.$/,'')
    // Strip one consistent currency sign only on numeric quantities. Do
    // not infer exchange rates, units or the meaning of algebraic labels.
    const signs=line.match(/[$€£¥₹]/gu)||[]
    if(new Set(signs).size>1)continue
    const s=line.replace(/^\$(.+)\$$/,'$1').replace(/[$€£¥₹](?=\s*\d)/gu,'')
    const item=compare(s)
    if(item)checked.push({line:s,ok:item.ok})
  }
  return checked
}


// A calculation can be embedded in a sentence. Accept only complete
// numeric equalities. Never validate a suffix of an equation containing
// units, a variable, another operator or an incomplete chain.
const money=/[$€£¥₹]/gu
const numeric=/[\s\d.,()+*/$€£¥₹×÷·−-]/u
function inline(raw){
  // Preserve offsets when recognizing an ASCII multiplication sign.
  raw=raw.replace(/(?<=[0-9)])([ \t]*)[xX](?=[ \t]*[$€£¥₹(\d])/gu,'$1×')
  const at=raw.indexOf('=')
  if(at<1||raw.lastIndexOf('=')!==at||/[\uFFFD\u202A-\u202E\u2066-\u2069]/u.test(raw))return
  let l=at,r=at+1
  while(l&&numeric.test(raw[l-1]))l--
  while(r<raw.length&&numeric.test(raw[r]))r++
  while(l<at&&/\s/u.test(raw[l]))l++
  // A comma after a word can precede the calculation. A comma after
  // a digit can belong to a number and cannot be trimmed on the left.
  if(l&&/^[,.]\s+/u.test(raw.slice(l))&&/\p{L}/u.test(raw[l-1])){
    l+=1
    while(l<at&&/\s/u.test(raw[l]))l++
  }
  while(r>at&&/\s/u.test(raw[r-1]))r--
  if(/[.,]/u.test(raw[r-1])&&(r===raw.length||/\s/u.test(raw[r])))r--
  const pre=raw.slice(0,l),post=raw.slice(r)
  if(pre&&!/(?:^|[\p{L}.,:;!?])\s+$/u.test(pre))return
  if(pre&&(/[+\-/−·×*÷]/u.test(raw[l])||
      /(?:\b(?:x|times|plus|minus|by|over|per|mod|negative|positive|square root of)|\d\s*%?\s+of|\b[a-z])\s+$/iu.test(pre)))return
  if(post&&!/^(?:[.,!?])?(?:\s+[\p{L}][\p{L}\p{M}’' ,]*)?[.!?]?\s*$/u.test(post))return
  if(post&&/^(?:[.,]\s*\d|\s*(?:x|percent|per cent|pct|squared|cubed|times|plus|minus|divided|multiplied)\b)/iu.test(post))return
  const span=raw.slice(l,r)
  if(!span||span.length>160||new Set(span.match(money)||[]).size>1||!/[\d)]\s*[+*/×·÷−-]/u.test(span))return
  const line=span.replace(/[×·]/gu,'*').replace(/÷/gu,'/').replace(/−/gu,'-').replace(/[$€£¥₹](?=\d)/gu,'')
  const result=compare(line)
  if(result)return {...result,start:l,end:r}
}
function simplified(a,b){
  if(b<0n){a=-a;b=-b}
  let x=a<0n?-a:a,y=b
  while(y)[x,y]=[y,x%y]
  a/=x
  b/=x
  if(b===1n)return String(a)
  // Keep familiar decimal notation when it terminates exactly.
  let scaled=1n
  for(let places=1;places<=8;places++){
    scaled*=10n
    if(scaled%b)continue
    const digits=String((a<0n?-a:a)*scaled/b).padStart(places+1,'0')
    return (a<0n?'-':'')+digits.slice(0,-places)+'.'+digits.slice(-places)
  }
  return String(a)+'/'+String(b)
}
function compare(line){
  const parts=line.split('=')
  if(parts.length<2||parts.length>5)return
  try{
    const [[a,b],...values]=parts.map(fraction)
    const wrong=values.find(([c,d])=>a*d!==b*c)
    const pair=wrong?[simplified(a,b),simplified(...wrong)]:null
    const mismatch=pair&&pair.every(v=>v.length<=38)?pair.join(' ≠ '):null
    const decimal=parts.length===2&&parts[1].trim().match(/^-?[\d,]+\.(\d+)$/u)
    let rounded=false
    if(wrong&&decimal){
      const [c,d]=wrong
      const abs=x=>x<0n?-x:x
      rounded=2n*abs(a*d-b*c)*10n**BigInt(decimal[1].length)<=abs(b*d)
    }
    return {line,ok:!wrong,mismatch,rounded}
  }catch{return}
}

export function calculations(text){
  const records=[]
  let seen=0,offset=0,row=0
  for(const raw of text.split('\n')){
    const from=offset
    offset+=raw.length+1
    row++
    if(!raw.includes('='))continue
    seen++
    if(records.length>=32||raw.length>480)continue
    const whole=arithmetic(raw)[0]
    const item=whole?{...compare(whole.line),start:raw.length-raw.trimStart().length,end:raw.trimEnd().length}:inline(raw)
    if(!item?.line)continue
    records.push({...item,row,start:from+item.start,end:from+item.end})
  }
  return {records,skipped:seen-records.length}
}

// Use the same exact implementation for both the proposed expression and
// the independent display check. Never send the proposal to a JS interpreter.
export function exactValue(expression){
  if(typeof expression!=='string'||expression.length>120||!/^[\d()+*/. -]+$/.test(expression))return null
  try{
    const value=simplified(...fraction(expression))
    return value.length<=38?value:null
  }catch{return null}
}
