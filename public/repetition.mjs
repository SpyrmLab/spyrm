// SPDX-License-Identifier: MIT
// A long exact cycle at the very end of a draft can survive another
// generation call. Offer a new answer. Never delete deliberate repetitions.
export function repeatsAtEnd(text){
  if(typeof text!=='string'||text.length<15)return false
  // Bound both the scan and its temporary allocations for streamed text.
  const tail=text.slice(-1600).normalize('NFKC').toLowerCase()
  const words=tail.match(/\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}|[\p{L}\p{M}\p{Nd}]+/gu)??[]
  // Watch for a single stuck letter, including inside a short answer.
  // Sliding by one token also catches a repeated phrase whose leading
  // number changes. Require non-overlapping copies in a short window.
  if(words.length){
    const marks=words.slice(-80).join('').replace(/[^\p{L}]/gu,'')
    if(marks.length>=14&&/(\p{L})\1{13,}$/u.test(marks))return true
    if(marks.length>=32&&new Set(Array.from(marks).slice(-32)).size<=2)return true
  }
  if(words.length>=8){
    const end=words.slice(-96), seen=new Map()
    let run=0
    const singles=new Map()
    for(let i=0;i<end.length;i++){
      const w=end[i]
      run=w===end[i-1]?run+1:1
      if(/^\p{Script=Latin}$/u.test(w)){
        const n=(singles.get(w)||0)+1
        singles.set(w,n)
        if(run>=4&&end.length>=12||run>=8||n>=10&&n>end.length*.17)return true
      }else if(run>=8&&/^\p{L}$/u.test(w))return true
      if(i<3)continue
      const key=end[i-3]+' '+end[i-2]+' '+end[i-1]+' '+w
      const entry=seen.get(key)
      if(!entry)seen.set(key,{last:i,count:1})
      else if(i-entry.last>=4){
        entry.last=i
        if(++entry.count>=6)return true
      }
    }
  }
  if(words.length>=24){
    // Allow a final partial word, e.g. when the token budget cut a word in two.
    for(let period=1;period<=32;period++){
      const limit=Math.max(24,period*4)
      if(words.length<limit)break
      for(let extra=0;extra<=1;extra++){
        const end=words.length-extra
        if(end<limit)continue
        let i=end-1
        for(;i>=end-limit+period&&words[i]===words[i-period];i--){}
        if(i<end-limit+period)return true
      }
    }
  }
  // A loop can resume with a few new words before the token limit.
  if(words.length>=96){
    const end=words.slice(-192)
    const phrases=new Set()
    for(let i=0;i+3<end.length;i++)
      phrases.add(end[i]+' '+end[i+1]+' '+end[i+2]+' '+end[i+3])
    if(phrases.size<(end.length-3)*.45)return true
  }
  // Also recognize a run without spaces, including CJK or stuck punctuation.
  const symbols=Array.from(tail.slice(-280).trimEnd())
  for(let period=1;period<=24;period++){
    const limit=Math.max(48,period*6)
    if(symbols.length<limit)break
    const start=symbols.length-limit+period
    let i=symbols.length-1
    for(;i>=start&&symbols[i]===symbols[i-period];i--){}
    if(i<start)return true
  }
  return false
}

export const canRestart=(task,rules,text)=>
  ['brief','writing','dialogue'].includes(task)&&!rules?.json&&repeatsAtEnd(text)

// A narrow, optional live counter. Recognize a single unambiguous minimum
// frequency for one letter. Exact, forbidden and multiple quotas stay manual.
const quota=[
  /(?:(?:make sure (?:that )?|be sure (?:that )?|(?:please )?(?:include|use) |(?:make sure to |be sure to )(?:include|use) )?(?:the )?letter\s+["“'‘]?(\p{L})["”'’]?\s+(?:(?:(?:should|must|has to|needs to) )?(?:appear|occur|be used|be included)s? )?at least\s+([1-9]\d{0,2})\s+times\b)/giu,
  /(?:la )?letra\s+["“'‘]?(\p{L})["”'’]?\s+(?:(?:debe |deve )?(?:aparecer|apareça|aparezca|aparece|ocurrir) )?(?:al menos|pelo menos|no mínimo)\s+([1-9]\d{0,2})\s+(?:veces|vezes)\b/giu,
  /(?:la )?lettre\s+["“'‘«]?(\p{L})["”'’»]?\s+(?:(?:doit )?(?:apparaître|apparaisse) )?au moins\s+([1-9]\d{0,2})\s+fois\b/giu,
  /(?:der )?buchstabe\s+["“'‘„]?(\p{L})["”'’“]?\s+(?:soll |muss )?mindestens\s+([1-9]\d{0,2})\s*mal(?: vorkommen| erscheinen)?\b/giu,
  /huruf\s+["“'‘]?(\p{L})["”'’]?\s+(?:(?:harus )?(?:muncul|digunakan) )?(?:minimal|setidaknya|paling sedikit)\s+([1-9]\d{0,2})\s+kali\b/giu,
  /(?:文字|字母)\s*["“'‘「]?(\p{L})["”'’」]?\s*(?:は|が|を|应|要|需|必须)?(?:出现|使用)?(?:至少|最低|少なくとも)(?:出现|使用)?\s*([1-9]\d{0,2})\s*(?:次|回)(?:出现|使用)?/gu,
  /(?:글자|문자)\s*["“'‘]?(\p{L})["”'’]?(?:를|을|가|이)?\s*최소\s*([1-9]\d{0,2})\s*번/gu
]
export function letterGoal(prompt){
  if(typeof prompt!=='string'||prompt.length>8000)return null
  const found=quota.flatMap(p=>[...prompt.matchAll(p)])
  if(found.length!==1)return null
  const [m]=found
  const before=prompt.slice(0,m.index)
  if(/\b(?:not|never|avoid|no|jangan|nicht|pas|não|forbid)\s*$/iu.test(before)||/[\p{L}\p{M}]$/u.test(before)&&/^\p{Script=Latin}/u.test(m[0]))return null
  return {letter:m[1].toLowerCase(),minimum:Number(m[2]),clause:m[0]}
}
export function letterUses(text,goal){
  let n=0
  for(const c of text.normalize('NFC'))if(c.toLowerCase()===goal.letter)n++
  return n
}
