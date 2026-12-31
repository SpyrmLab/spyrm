// SPDX-License-Identifier: MIT
// An editable copy never becomes the model's reply, an input to continuation,
// a training example or a benchmark answer. Keep changes in this tab only.
export const editLimit=32000

export function editSource(result,view){
  if(!['writing','dialogue','brief','lists'].includes(result?.task)||
     !['first','coach','edit'].includes(view)||!result.brief||result.brief.rules?.json)return null
  const key=result[view]
  if(typeof key?.text!=='string'||!key.text.trim()||key.text.length>editLimit)return null
  return {
    key,task:result.task,view,style:result.style,prompt:result.brief.prompt,
    rules:structuredClone(result.brief.rules||{}),original:key.text.replace(/\r\n?/g,'\n')
  }
}
export function editShelf(){
  const active=new WeakMap(),changed=new Set()
  let serial=0
  const has=entry=>active.get(entry.source.key)===entry
  return {
    open(source){
      if(!active.has(source.key))active.set(source.key,{number:++serial,source,text:source.original})
      return active.get(source.key)
    },
    modified(source){return !!source&&changed.has(active.get(source.key))},
    list(){return [...changed].reverse()},
    write(entry,text){
      if(!has(entry)||typeof text!=='string'||text.length>editLimit)throw Error('Invalid edit.')
      entry.text=text
      changed.delete(entry)
      if(text!==entry.source.original)changed.add(entry)
    },
    remove(entry){
      if(!has(entry))return
      changed.delete(entry)
      active.delete(entry.source.key)
    }
  }
}

// A reading aid only. Look for the *same* name in the greeting and an
// explicit sender position in the request. Do not infer names or genders.
const address=/^(?:dear|hello|hi|hey|hola|querid[oa]|estimad[oa]|ch[eè]re?|bonjour|hallo|liebe[rn]?|olá|car[oa]|halo|hai|yth\.?)\s*[,，:]?\s+([\p{L}\p{M}'’-]{2,30}(?: [\p{L}\p{M}'’-]{1,30}){0,2})\s*[,，!:。！：、.]*$/iu
const cjkGreeting=[/^([\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}ー]{1,12}?)(?:さん|さま|様)?へ[。、]*$/u,
  /^([\p{sc=Hangul}]{1,10}?)\s*(?:님|씨)?(?:께|에게)[.!]*$/u,
  /^(?:亲爱的|尊敬的)([\p{sc=Han}]{1,10})[，,:：！!]*$/u]
const cues=[['from','to'],['de','para'],['de','à'],['de','a'],['von','an'],['dari','untuk'],['dari','kepada']]
export function recipientWarning(source,text){
  if(source?.style!=='letter'||!source.prompt||source.rules?.json||!text)return null
  const lines=text.slice(0,512).normalize('NFKC').split(/[\r\n]+/).map(x=>x.trim().replace(/[*_]/gu,'')).filter(Boolean)
  if(/^(?:subject|asunto|objet|betreff|assunto|subjek|件名|제목|主题)\s*:/iu.test(lines[0]))lines.shift()
  const greeting=lines[0]
  if(!greeting||greeting.length>104)return null
  const name=[address,...cjkGreeting].map(re=>re.exec(greeting)?.[1]).find(Boolean)
  if(!name)return null
  const who=name.toLowerCase()
  const brief=' '+source.prompt.normalize('NFKC').toLowerCase().replace(/[:：]\s*/gu,' ').replace(/\s+/gu,' ').trim()+' '
  const plain=brief.replace(/[,.!？;?!]+/gu,' ')
  for(const [a,b] of cues){
    const phrase=' '+a+' '+who+' '+b+' '
    if(brief.includes(phrase)&&!plain.includes(' '+b+' '+who+' '))return name
  }
  return (brief.includes(who+'から')&&!brief.includes(who+'へ')||
          brief.includes(' '+who+'이 보낸')||brief.includes(' '+who+'가 보낸')||
          brief.includes('由'+who+'写给')&&!brief.includes('写给'+who))?name:null
}
