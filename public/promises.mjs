// SPDX-License-Identifier: MIT
// A reading aid for practical drafts. These expressions spot commitments
// worth a second look. No text leaves the tab and no grade depends on it.
const letters=/(?:e-?mail|announc(?:e|ement)|invitation|invite|message|letter|press release|notice|statement|memo|reply|customer|proposal|undangan|pengumuman|surat|balasan|pesan|pelanggan|invitaci[oó]n|anuncio|carta|correo|mensaje|lettre|annonce|invitation|courriel|communiqué|einladung|mitteilung|ankündigung|brief|nachricht|convite|comunicado|aviso|convocatoria|mensagem|招待|案内|手紙|メール|お知らせ|초대|이메일|편지|안내|공지|公告|邀请|邮件|通知|来信)/iu
const imagined=/(?:\b(?:fictional|fiction|fairy tale|screenplay|poem|song|story|novel|role.?play|cerita|fiksi|puisi|cuento|poema|historia|histoire|gedicht|geschichte|ficç[ãa]o)\b|物語|小説|童話|소설|동화|小说|故事)/iu
const commitments=[
  /\b(?:(?:we|i)(?:['’]ll| (?:will|shall|guarantee|promise|commit|pledge|are going to|am going to))|you(?:['’]ll| will) (?:receive|get|be refunded)|(?:will|shall) be (?:provided|supplied|reimbursed|refunded|offered|available|rescheduled)|free (?:admission|entry|parking|delivery|shipping)|money.back guarantee)\b/iu,
  /\b(?:(?:kami|kita|saya|aku) (?:akan|bakal|menjamin|berjanji|menanggung|menyediakan|mengganti)|(?:anda|kamu) akan (?:mendapat|menerima)|(?:parkir|pengiriman|ongkir|tiket|masuk) gratis|gratis ongkir)\b/iu,
  /\b(?:garantizamos|nos comprometemos|prometemos|reembolsaremos|ofreceremos|le enviaremos|vamos a (?:ofrecer|enviar|reembolsar)|entrada gratuita|envío gratis)\b/iu,
  /\b(?:nous (?:allons|garantissons|promettons|offrirons|fournirons|rembourserons)|vous recevrez|entrée gratuite|livraison gratuite)\b/iu,
  /\b(?:(?:wir|ich) (?:werden|werde|garantieren|garantiere|versprechen|verspreche|erstatten|übernehmen)|sie erhalten|kostenloser (?:versand|eintritt))\b/iu,
  /\b(?:garantimos|prometemos|vamos (?:oferecer|enviar|reembolsar)|forneceremos|enviaremos|receberá|frete grátis|entrada gratuita)(?!\p{L})/iu,
  /(?:保証します|約束します|提供します|ご用意します|返金します|負担します|無料で|入場無料|延期します|お送りします)/u,
  /(?:약속드립니다|보장합니다|제공합니다|제공하겠습니다|해 드리겠습니다|환불해|무료로|무료 입장)/u,
  /(?:我(?:们)?(?:将|保证|承诺|会为)|您将收到|免费入场|免费提供|免费配送|全额退款|将会重新安排)/u
]
const clean=s=>s.normalize('NFKC').toLowerCase().replace(/[‘’]/gu,"'").replace(/\s+/gu,' ').trim()
const sentences=typeof Intl.Segmenter==='function'?new Intl.Segmenter('en',{granularity:'sentence'}):null
function* segments(text){
  if(sentences)yield* sentences.segment(text)
  else for(const match of text.matchAll(/[^.。!?！？\r\n]+[.。!?！？]*/gu))yield {segment:match[0],index:match.index}
}

export function reviewPromises({task,style,brief},text){
  if(!['writing','brief','dialogue'].includes(task)||!brief?.prompt||!text||brief.rules?.json||
     style==='fiction'||imagined.test(brief.prompt)||
     !(['letter','notes'].includes(style)||letters.test(brief.prompt)))return []
  const source=clean(brief.prompt)
  const ranges=[]
  for(const {segment,index} of segments(text)){
    const line=segment.trim()
    if(!line||/[?？]$/u.test(line)||source.includes(clean(line).replace(/[.。!！]+$/u,'')))continue
    const matches=commitments.map(pattern=>pattern.exec(line)).filter(Boolean)
    if(!matches.length)continue
    const start=index+segment.indexOf(line)+Math.min(...matches.map(match=>match.index))
    let end=Math.min(index+segment.trimEnd().length,start+190)
    if(/[\uD800-\uDBFF]/u.test(text[end-1]))end--
    ranges.push({start,end})
    if(ranges.length>=8)break
  }
  return ranges
}
