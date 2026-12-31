// SPDX-License-Identifier: MIT
// Optional presentation checks for things like letters and templates.
// These are observations about a string. They cannot evaluate its meaning.
export const formats=['heading','blanks','highlights','postscript','quoted','termMode']

export function validateFormat(input,rules){
  const {heading='',blanks=0,highlights=0,postscript='',quoted=false,termMode=''}=input
  if(!['','angle','markdown'].includes(heading)||!['','P.S.','P.P.S.'].includes(postscript)||
     ![blanks,highlights].every(n=>Number.isInteger(n)&&n>=0&&n<=32)||
     typeof quoted!=='boolean'||!['','min','max'].includes(termMode)||termMode&&!rules.uses)
    throw Error('Invalid presentation or term count.')
  if(rules.json&&(blanks||highlights||postscript||heading||quoted)||
    quoted&&(rules.start&&!rules.start.startsWith('"')||rules.end&&!rules.end.endsWith('"'))||
    heading&&rules.paragraphs)throw Error('Choose compatible presentation checks.')
  // Omit unused fields for stored drafts from earlier versions.
  return Object.fromEntries(Object.entries({heading,blanks,highlights,postscript,quoted,termMode}).filter(([,v])=>v))
}

export function presentation(r){
  const parts=[]
  if(r.heading)parts.push(r.heading==='angle'?'Include a short title on its own line enclosed in << and >>.':'Put a Markdown heading on its own line. Start it with # and a space.')
  if(r.blanks)parts.push('Include at least '+r.blanks+' fill-in fields in square brackets, each with its own descriptive name.')
  if(r.highlights)parts.push('Emphasize at least '+r.highlights+' separate phrases with matching pairs of Markdown asterisks. Put each phrase between ** and ** on one line.')
  if(r.postscript)parts.push('Add a postscript on a fresh line, starting with '+(r.letterCase==='lower'?r.postscript.toLowerCase():r.postscript)+' followed by a message.')
  if(r.quoted)parts.push('The first and last characters of the whole response must both be the straight double quote (").')
  return parts
}

export function inspectPresentation(text,r,push){
  if(r.heading){
    const title=r.heading==='angle'?/^[ \t]*<<[ \t]*[^\s<>\r\n][^<>\r\n]*>>[ \t]*$/mu:/^#{1,6}[ \t]+\S/mu
    push('heading',title.test(text),r.heading==='angle'?'<< … >>':'# …')
  }
  if(r.blanks){
    const fields=Array.from(text.matchAll(/\[([^\[\]\n\r]{1,96})\](?!\()/gu),m=>m[1].trim())
      .filter(s=>/\p{L}/u.test(s))
    push('blanks',fields.length>=r.blanks,fields.length+' / '+r.blanks)
  }
  if(r.highlights){
    const hits=text.match(/(?<![\\*])(\*{1,2})[^\s*](?:[^\r\n*]*[^\s*])?\1(?!\*)/gu)||[]
    push('highlights',hits.length>=r.highlights,hits.length+' / '+r.highlights)
  }
  if(r.postscript){
    const marker=r.postscript==='P.S.'?/^[ \t]*p\.[ \t]*s\.?[ \t]+\S/imu:/^[ \t]*p\.[ \t]*p\.[ \t]*s\.?[ \t]+\S/imu
    push('postscript',marker.test(text),r.postscript)
  }
  if(r.quoted){
    const s=text.trim()
    push('quoted',s.length>2&&s[0]==='"'&&s.at(-1)==='"','"…"')
  }
}

// Propose only requirements with literal support. The writer sees the
// original fragment and can turn checks off or correct them before use.
const negate=/(?:\b(?:do not|don['’]t|never|without|avoid|no need|jangan|tanpa|ne pas|sans|ohne|sin|sem)\b|不要|禁止|なし|없이)/iu
const denied=/(?:\b(?:do not|don['’]t|must not|should not|never|avoid|jangan|tidak boleh|ne pas|nicht|no (?:uses|usar|incluyas)|n[ãa]o use)\b|不要|禁止)[^,;.!?，。！？]{0,48}$/iu
export function declinedCount(line){
  return /(?:\b(?:times?|occurrences?|kali|veces|fois|mal|vezes)\b|回|번|次)/iu.test(line)&&
    (denied.test(line.split(/["“‘«「『]/u,1)[0])||/\b(?:must|should|shall) not (?:appear|be|occur)/iu.test(line))
}
const least=/(?:at least|no fewer than|a minimum of|minimum of|al menos|au moins|mindestens|pelo menos|no mínimo|setidaknya|minimal|paling sedikit|至少|이상|以上)/iu
const quantities=/\b(\d{1,2})\b/gu
const occurrence=/["“‘'«「『]([^"“”‘’'«»「」『』\r\n]{1,64})["”’'»」』]\s*(?:を|을|를|the word|should|must|shall|not|has to|needs to|is|appear|appears|occur|occurs|be|used|repeated|mentioned|muncul|digunakan|disebut|ditulis|\s){0,14}(at least|at most|no fewer than|no more than|fewer than|less than|more than|minimal|setidaknya|paling banyak|maksimal|kurang dari|lebih dari|al menos|como máximo|au moins|au plus|mindestens|höchstens|pelo menos|no máximo|至少|最多)?\s*(\d{1,2})\s*(?:times?\b|occurrences?\b|veces\b|fois\b|mal\b|vezes\b|kali\b|次|번|回)\s*(以下|以上|이상|이하)?/iu

function repetition(line){
  const m=line.match(occurrence)
  if(!m||!m[1].trim()||m[1].includes('|'))return
  const relation=m[2]||m[4]
  if(!relation)return
  const strictMin=/^(?:more than|lebih dari)$/iu.test(relation)
  const strictMax=/^(?:less than|fewer than|kurang dari)$/iu.test(relation)
  const negative=denied.test(line.slice(0,m.index))||/\bnot\b/iu.test(m[0].slice(m[1].length+2))
  if(negative&&!strictMin&&!strictMax)return
  const min=negative?strictMax:least.test(relation)||strictMin
  let uses=Number(m[3])
  if(!negative&&strictMin)uses++
  if(!negative&&strictMax)uses--
  if(uses===0&&!min)return {avoid:[m[1].trim()]}
  if(uses>0&&uses<=32)return {term:m[1].trim(),termMode:min?'min':'max',uses}
}

export function formatOffers(lines){
  const results=[]
  for(const line of lines){
    if(!line||line.length>160)continue
    const add=(kind,change)=>results.push({kind,change,quote:line})
    const term=repetition(line)
    if(term)add(term.avoid?'avoid':'frequency',term)
    // A prohibition should never be treated as a request for a feature.
    if(negate.test(line))continue
    if(/(?:title|heading|judul|título|titre|überschrift|titel|タイトル|見出し|标题|제목)/iu.test(line)){
      if(/<<|double angle brackets|kurung sudut ganda/i.test(line))add('heading',{heading:'angle'})
      else if(/markdown|(?:^|\s)#\s/.test(line.toLowerCase()))add('heading',{heading:'markdown'})
    }
    if(/(?:wrap|surround|enclose|put|entire|whole|between|around|apit|bungkus|seluruh|lengkap|encierra|entoure|mettre|envolva|setze|全文|전체|整个)/iu.test(line)&&
       /(?:double quo(?:te|tation)|quotation marks|tanda (?:kutip|petik)(?: ganda)?|comillas dobles|guillemets doubles|doppelte[nr]? anführungszeichen|aspas duplas|二重引用符|큰따옴표|双引号)/iu.test(line)&&
       /(?:answer|response|reply|text|output|essay|paragraph|jawaban|respons|teks|respuesta|réponse|antwort|resposta|全文|전체|整个)/iu.test(line))
      add('quoted',{quoted:true})
    const ps=line.match(/\bp\.\s*(p\.\s*)?s\.?(?=\s|$|["'“”‘’:,!])/iu)
    if(ps&&/(?:postscript|add|start|end|include|append|catatan tambahan|tambahkan|akhiri|posdata|postface|nachschrift|pós-escrito|追伸|추신|附言)/iu.test(line))
      add('postscript',{postscript:ps[1]?'P.P.S.':'P.S.'})
    const counts=Array.from(line.matchAll(quantities))
    if(counts.length!==1||!least.test(line)||Number(counts[0][1])<1)continue
    const n=Number(counts[0][1])
    if(/(?:placeholders?|fill-in (?:fields|blanks)|isian|kolom kosong|marcadores de posición|champs à remplir|platzhalter|campos em branco|プレースホルダー|자리표시자|占位符)/iu.test(line)&&
       /(?:\[|bracket|kurung siku|corchetes|crochets|klammer|colchetes|角括弧|대괄호|方括号)/iu.test(line))add('blanks',{blanks:n})
    if(/(?:highlight|emphasi[sz]|bold|italic|tebalkan|sorot|cetak tebal|destaque|resalta|en gras|hervorheben|太字|강조|突出|加粗)/iu.test(line)&&
       /(?:\*|asterisk|markdown|bintang|astérisque|asterisco|sternchen|星号|アスタリスク|별표)/iu.test(line))add('highlights',{highlights:n})
  }
  return results
}
