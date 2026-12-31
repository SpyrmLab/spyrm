// SPDX-License-Identifier: MIT
// An optional steering instruction for Studio. No text is sent to a
// detection service. Abstain on ambiguous, translational and mixed input.
const hints={
  en:'Write the entire answer in English.',
  es:'Escribe toda la respuesta en español.',
  fr:'Rédige toute la réponse en français.',
  de:'Schreibe die gesamte Antwort auf Deutsch.',
  pt:'Escreva toda a resposta em português do Brasil.',
  ja:'回答はすべて日本語で書いてください。',
  ko:'답변 전체를 한국어로 작성하세요.',
  zh:'请全程使用简体中文作答。',
  id:'Tulis seluruh jawaban dalam bahasa Indonesia.'
}
const markers={
  en:'write tell draft explain how what why which story letter from about through this the with and they you your that have for please one two thanks our like would dear thank where first it into',
  es:'escribe redacta explica quiero cómo sobre cuento tres frases una para los las que una por del qué con gracias mi eres en sin también como hola qué por favor carta ciudad la',
  fr:'écris rédige explique une quels comment récit avec histoire bonjour mon dans pour les des nous vous avec deux cette est sur merci ce du qu’elle pourquoi cher lettre à en la',
  de:'schreibe schreib erkläre erzähle einen eine der die das mein ist wie mit für aus zu von und auch bitte habe ich nicht warum ein deine oder über geschichte brief mir sie',
  pt:'escreva redija explique uma sobre por história duas gostaria você são para que como com os as na no muito da obrigado obrigada em por favor olá este esta minha nosso não do carta',
  id:'buat buatkan bikin tulis tuliskan ceritakan jelaskan apa mengapa bagaimana tentang surat sebuah cerita tiga dalam dengan untuk yang dan dari ini ke kita saya itu kamu dua paragraf mereka agar bisa tolong pada tanpa terima kasih akan karena di belum ketika'
}
const vocab=Object.entries(markers).map(([id,text])=>[id,new Set(text.split(' '))])

export function guessLanguage(text){
  const s=text.normalize('NFKC').toLowerCase().slice(0,1400)
  const ja=(s.match(/[\p{Script=Hiragana}\p{Script=Katakana}]/gu)||[]).length
  const ko=(s.match(/\p{Script=Hangul}/gu)||[]).length
  const han=(s.match(/\p{Script=Han}/gu)||[]).length
  const latin=(s.match(/\p{Script=Latin}/gu)||[]).length
  if(ko>=3&&ko>ja*2&&ko>=latin*.4)return 'ko'
  if(ja>=3&&ja>ko*2&&ja+han>=latin*.4)return 'ja'
  if(!ja&&!ko&&han>=5&&han>=latin*.5)return 'zh'
  const words=new Set(s.match(/\p{Script=Latin}+/gu))
  const [a,b]=vocab.map(([lang,tokens])=>[lang,[...words].filter(x=>tokens.has(x)).length]).sort((x,y)=>y[1]-x[1])
  return a[1]>=3&&a[1]>=b[1]+2?a[0]:null
}

const specific=/translat|tradu|übersetz|terjemah|翻訳|訳し|翻译|译成|번역|biling|multiling|mehrsprach|bilingu|dwibahasa|bahasa |english|inglés|inglese?|anglais|englisch|inggris|spanish|espa[nñ]ol|espagnol|spanisch|espanhol|spanyol|french|fran[cç]ais|französisch|franc[eê]s|prancis|german|deutsch|allemand|alem[aã]o|alemán|jerman|portugu[eê]s|portugais|portugis|japanese|japanisch|japon|jepang|korean|coréen|coreano|korea|chinese|chinois|chinesisch|chin[oa]|mandarin|indonesi|indonési|(?<!物)[語语]|한국어|中文|영어|简体|繁體|语言|言語|언어|language|lingua|sprache|langue|idioma|língua|(?:in|en|auf|em) \p{Lu}\p{Ll}+(?:ish|ese|que)\b/iu

export function outputGuide(task,prompt,choice){
  if(choice==null||choice==='prompt')return null
  if(typeof choice!=='string'||!(choice==='auto'||Object.hasOwn(hints,choice)))throw Error('Choose a supported output language.')
  if(choice!=='auto')return {language:choice,hint:hints[choice]}
  if(!['writing','dialogue'].includes(task)||specific.test(prompt)||
     /(?:\bin|\ben|\bem|\bauf|\bdalam)\s+(?:[A-ZÀ-Þ]\p{L}{2,}|arabic|russian|hindi|italian|dutch|thai|greek|urdu|turkish|swedish|norwegian|polish|vietnamese|ukrainian)\b/u.test(prompt))return null
  const language=guessLanguage(prompt.trim().split('\n\n')[0])
  return language?{language,hint:hints[language]}:null
}
