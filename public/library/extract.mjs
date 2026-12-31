// SPDX-License-Identifier: MIT
import {archive} from './archive.mjs'
import {SaxesParser} from '../vendor/xml.mjs'

export const limits=Object.freeze({files:10,perFile:20*1024**2,bytes:40*1024**2,chars:1200000,allChars:2200000,parts:24000,pages:240})
export const extensions=['pdf','docx','pptx','xlsx','odt','ods','odp','epub','rtf','html','htm','txt','md','markdown','csv','tsv','json','jsonl','xml','srt','vtt','log']
const need=(ok,why='format')=>{if(!ok)throw Error(why)}
const decoder=new TextDecoder('utf-8',{fatal:true})
const textOf=bytes=>{
  if(bytes[0]===255&&bytes[1]===254)return new TextDecoder('utf-16le',{fatal:true}).decode(bytes)
  if(bytes[0]===254&&bytes[1]===255)return new TextDecoder('utf-16be',{fatal:true}).decode(bytes)
  return decoder.decode(bytes)
}
const tidy=s=>s.normalize('NFC').replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu,' ').replace(/\s+/gu,' ').trim()
const localName=name=>name.slice(name.lastIndexOf(':')+1)
function xml(text,{open,close,value}){
  need(!/<!\s*(?:DOCTYPE|ENTITY)/i.test(text),'locked')
  const reader=new SaxesParser()
  let depth=0,nodes=0
  reader.on('opentag',tag=>{
    need(++depth<=96&&++nodes<=420000,'size')
    open?.(localName(tag.name),tag.attributes,tag.name)
  })
  reader.on('closetag',tag=>{depth--;close?.(localName(tag.name),tag.name)})
  reader.on('text',s=>value?.(s))
  reader.on('cdata',s=>value?.(s))
  reader.on('doctype',()=>{throw Error('locked')})
  reader.write(text).close()
}
function reader(emit){
  let line='',depth=0,hidden=0,record=0,page=1,chart='',currentPage=false
  return {
    open(name,attrs,raw){
      depth++
      if(hidden)return
      if(['del','moveFrom','script','style','annotation','annotation-end','tracked-changes','notes','deleted-text','binary-data','change-info','instrText','object'].includes(name)){
        hidden=depth
        return
      }
      if(raw==='draw:page'){chart=attrs['draw:name']||'';currentPage=true}
      if(raw==='table:table')chart=attrs['table:name']||''
      if(name==='tab'||name==='s'||name==='br'||name==='line-break')line+=' '
    },
    value(s){if(!hidden)line+=s},
    close(name,raw){
      if(hidden===depth)hidden=0
      depth--
      if(hidden)return
      if(['p','h','h1','h2','h3','h4','h5','li','tr','body','root'].includes(name)){
        if(tidy(line))emit(tidy(line),++record,chart,currentPage?page:null)
        line=''
      }
      if(name==='tc')line+=' '
      if(raw==='draw:page'){page++;chart='';currentPage=false}
      if(raw==='table:table')chart=''
    }
  }
}
function paragraphs(xmlText,callback){
  xml(xmlText,reader(callback))
}
function htmlLines(input){
  // Treat markup as text only. No DOM, resource loading or script execution.
  const lines=[]
  let block='',hidden='',i=0
  const push=()=>{if(block.trim())lines.push(block);block=''}
  const tags=/<(?:!--[\s\S]*?--|\/?[a-zA-Z!?][^<>]{0,4096})>/g
  const breaks=new Set(['br','tr','div','p','li','h1','h2','h3','h4','h5','h6','hr','nav','section','title','dt','dd','article','pre'])
  let match
  while((match=tags.exec(input))){
    if(!hidden)block+=input.slice(i,match.index)
    i=tags.lastIndex
    const tag=match[0].match(/^<(\/?)([a-zA-Z0-9]+)/)
    if(!tag)continue
    const key=tag[2].toLowerCase()
    if(hidden){if(tag[1]&&key===hidden)hidden='';continue}
    if(!tag[1]&&['script','style','noscript','template','iframe','object','svg','head'].includes(key)){hidden=key;continue}
    if(breaks.has(key))push()
    if(key==='td'||key==='th')block+=' '
  }
  if(!hidden)block+=input.slice(i)
  push()
  return lines.map(line=>line.replace(/&(#(?:x[\da-f]+|\d+)|amp|gt|lt|quot|apos|nbsp);/gi,(_,name)=>{
    if(!name.startsWith('#'))return {amp:'&',gt:'>',lt:'<',quot:'"',apos:"'",nbsp:' '}[name.toLowerCase()]
    const n=name[1]?.toLowerCase()==='x'?parseInt(name.slice(2),16):Number(name.slice(1))
    return n>0&&n<=0x10ffff?String.fromCodePoint(n):''
  }))
}
function rtfText(s){
  need(/^\{\\rtf/i.test(s))
  const stack=[{skip:false,uc:1}],result=[]
  let fallback=0
  const ansi=new TextDecoder('windows-1252')
  const tokens=/\\(?:([a-zA-Z]+)(-?\d{1,10})? ?|'([\da-fA-F]{2})|([\s\S]))|[{}]|[^\\{}]+/g
  let m
  while((m=tokens.exec(s))){
    const p=stack.at(-1),key=m[1],n=Number(m[2])
    if(m[0]==='{'){need(stack.length<128,'size');stack.push({...p});continue}
    if(m[0]==='}'){need(stack.length>1);stack.pop();continue}
    if(key==='bin')throw Error('format')
    if(m[4]==='*'||['fonttbl','colortbl','stylesheet','pict','info','object','header','footer','filetbl','fldinst'].includes(key))p.skip=true
    if(p.skip)continue
    if(key==='uc'&&n>=0&&n<=16)p.uc=n
    if(key==='u'&&Number.isFinite(n)){result.push(String.fromCharCode(n&65535));fallback=p.uc;continue}
    if(['par','line','row'].includes(key)){result.push('\n');continue}
    if(['tab','cell'].includes(key)){result.push(' ');continue}
    if(key)continue
    const text=m[3]?ansi.decode(new Uint8Array([parseInt(m[3],16)])):m[4]||m[0]
    result.push(text.slice(fallback))
    fallback=Math.max(0,fallback-text.length)
  }
  need(stack.length===1)
  return result.join('')
}
function commaRows(text,sep,emit){
  let quoted=false,row=[],cell='',line=1
  const flush=()=>{row.push(cell);cell='';need(row.length<=512,'size')}
  for(let i=0;i<=text.length;i++){
    const s=text[i]
    if(s==='"'){
      if(quoted&&text[i+1]==='"'){cell+='"';i++}
      else if(quoted||!cell)quoted=!quoted
      else cell+=s
    }else if(!quoted&&s===sep)flush()
    else if((!quoted&&s==='\n')||s===undefined){
      need(!quoted);flush()
      if(row.some(x=>x.trim()))emit(row,line)
      row=[];line++
    }else if(s!=='\r')cell+=s
    need(cell.length<=65536,'size')
  }
}
function tabular(push,sheet=''){
  let header,table
  return (cells,n)=>{
    const values=Array.from(cells,c=>tidy(c||''))
    if(!values.some(Boolean))return
    if(!header){
      header=values.map(c=>c.slice(0,96))
      const start=push('row',n,values.join(' · '),sheet)
      if(push.tables){
        table={start,sheet:tidy(sheet).slice(0,72),labels:values.map(c=>c.length>96?'':c),lines:[]}
        push.tables.push(table)
      }
      return
    }
    const text=values.map((s,i)=>s?(header[i]?header[i]+' = ':'')+s:'').filter(Boolean).join(' · ')
    push('row',n,text,sheet)
    // Tidying removes all cell controls, so tabs and newlines stay unambiguous.
    if(table)table.lines.push(values.join('\t'))
  }
}
async function sheets(zip,push){
  const strings=[],names=new Map(),sheetFiles=[]
  if(zip.has('xl/sharedStrings.xml')){
    let str='',inside=false
    xml(await zip.text('xl/sharedStrings.xml'),{
      open(n){if(n==='si')str='';if(n==='t')inside=true},
      close(n){if(n==='t')inside=false;if(n==='si'){strings.push(str);need(strings.length<=100000,'size')}},
      value(s){if(inside)str+=s}
    })
  }
  xml(await zip.text('xl/workbook.xml'),{open(n,a){
    if(n==='sheet'&&a.name&&a['r:id']&&(!a.state||a.state==='visible'))names.set(a['r:id'],a.name)
  }})
  xml(await zip.text('xl/_rels/workbook.xml.rels'),{open(n,a){
    if(n!=='Relationship'||!names.has(a.Id)||a.TargetMode==='External')return
    const path=a.Target?.replace(/^\/?xl\//,'')
    if(/^worksheets\/[^/]+\.xml$/.test(path))sheetFiles.push([names.get(a.Id),'xl/'+path])
  }})
  need(sheetFiles.length<=128,'size')
  for(const [name,path] of sheetFiles){
    const emit=tabular(push,name)
    let cells=[],num=0,position=0,raw='',type='',inside=false,visible=true
    xml(await zip.text(path),{
      open(n,a){
        if(n==='row'){num=Number(a.r)||num+1;cells=[];visible=a.hidden!=='1'&&a.hidden!=='true'}
        if(n==='c'){
          const col=/^([A-Z]{1,3})[1-9]\d*$/.exec(a.r||'')
          position=col?Array.from(col[1]).reduce((v,c)=>v*26+c.charCodeAt(0)-64,0)-1:cells.length
          need(position<512,'size');raw='';type=a.t
        }
        if(n==='t'||n==='v')inside=true
      },
      value(s){if(inside)raw+=s},
      close(n){
        if(n==='t'||n==='v')inside=false
        if(n==='c')cells[position]=type==='s'?(strings[Number(raw)]||''):type==='b'?(raw==='1'?'true':'false'):raw
        if(n==='row'&&cells.length&&visible&&cells.some(c=>c?.trim()))emit(cells,num)
      }
    })
  }
}
async function office(bytes,kind,push){
  const zip=archive(bytes)
  if(kind==='xlsx')return sheets(zip,push)
  if(kind==='docx')return paragraphs(await zip.text('word/document.xml'),(s,n)=>push('paragraph',n,s))
  if(kind==='pptx'){
    const slides=zip.names.filter(n=>/^ppt\/slides\/slide[0-9]+\.xml$/.test(n)).sort((a,b)=>a.localeCompare(b,'en',{numeric:true}))
    need(slides.length<=limits.pages,'size')
    let order=slides
    if(zip.has('ppt/presentation.xml')&&zip.has('ppt/_rels/presentation.xml.rels')){
      const rel=new Map(),ordered=[]
      xml(await zip.text('ppt/_rels/presentation.xml.rels'),{open(n,a){
        if(n==='Relationship'&&a.TargetMode!=='External'){
          const path='ppt/'+a.Target?.replace(/^\/ppt\//,'')
          if(slides.includes(path))rel.set(a.Id,path)
        }
      }})
      xml(await zip.text('ppt/presentation.xml'),{open(n,a){if(n==='sldId'&&rel.has(a['r:id']))ordered.push(rel.get(a['r:id']))}})
      if(ordered.length===slides.length)order=ordered
    }
    for(const [i,path] of order.entries())paragraphs(await zip.text(path),s=>push('slide',i+1,s))
    return
  }
  if(kind==='epub'){
    let pages=zip.names.filter(n=>/\.(?:x?html|htm)$/i.test(n)).sort((a,b)=>a.localeCompare(b,'en',{numeric:true}))
    if(zip.has('META-INF/container.xml')){
      let opf
      xml(await zip.text('META-INF/container.xml'),{open(n,a){if(n==='rootfile')opf??=a['full-path']}})
      if(opf&&zip.has(opf)){
        const items=new Map(),spine=[]
        xml(await zip.text(opf),{open(n,a){
          if(n==='item'&&a.href){
            const path=new URL(a.href,'https://book.invalid/'+opf)
            const key=decodeURIComponent(path.pathname.slice(1))
            if(path.origin==='https://book.invalid'&&pages.includes(key))items.set(a.id,key)
          }
          if(n==='itemref'&&items.has(a.idref))spine.push(items.get(a.idref))
        }})
        if(spine.length)pages=spine
      }
    }
    need(pages.length<=limits.pages,'size')
    for(const [i,name] of pages.entries())for(const line of htmlLines(await zip.text(name)))push('chapter',i+1,line)
    return
  }
  paragraphs(await zip.text('content.xml'),(s,n,title,page)=>push(page?'slide':'paragraph',page||n,s,title))
}
async function pdf(bytes,push,tick){
  if(bytes[0]!==37||bytes[1]!==80||bytes[2]!==68||bytes[3]!==70)throw Error('format')
  const lib=await import('../vendor/pdf.mjs')
  lib.GlobalWorkerOptions.workerSrc=new URL('../vendor/pdfworker.mjs',import.meta.url).href
  const job=lib.getDocument({data:bytes,isEvalSupported:false,useWorkerFetch:false,disableFontFace:true,
    useSystemFonts:false,useWasm:false,enableXfa:false,disableAutoFetch:true,disableStream:true,
    isOffscreenCanvasSupported:false,isImageDecoderSupported:false,verbosity:0,maxImageSize:1,stopAtErrors:true})
  let blank=0
  try{
    const doc=await job.promise
    need(doc.numPages<=limits.pages,'size')
    for(let i=1;i<=doc.numPages;i++){
      const page=await doc.getPage(i)
      const content=await page.getTextContent()
      let line='',y,found=false
      const flush=()=>{if(tidy(line)){push('page',i,line);found=true}line=''}
      for(const item of content.items){
        if(typeof item.str!=='string')continue
        const top=item.transform?.[5]
        if(y!=null&&Math.abs(y-top)>Math.max(2,Math.abs(item.height||0)*.6))flush()
        if(line&&!/\s$/.test(line)&&!/^\s/.test(item.str))line+=' '
        line+=item.str;y=top
        if(item.hasEOL)flush()
      }
      flush()
      if(!found)blank++
      page.cleanup()
      tick(i,doc.numPages)
    }
  }catch(e){if(e.name==='PasswordException')throw Error('locked');throw e}
  finally{await job.destroy()}
  return blank
}
export async function extract(file,tick=()=>{}){
  const name=file.name?.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu,'').slice(-160)
  const kind=name?.split('.').at(-1)?.toLowerCase()
  need(extensions.includes(kind),'fileType')
  need(file.size>0&&file.size<=limits.perFile,'size')
  const bytes=new Uint8Array(await file.arrayBuffer())
  let chars=0,blank=0
  const parts=[]
  const push=(unit,n,value,section='')=>{
    const text=tidy(value)
    if(!text)return
    chars+=text.length
    need(chars<=limits.chars&&Number.isSafeInteger(n)&&n>0&&n<=2000000,'size')
    parts.push({unit,n,text,section:tidy(section).slice(0,72)})
    need(parts.length<=limits.parts,'size')
    return parts.length-1
  }
  push.tables=[]
  if(kind==='pdf')blank=await pdf(bytes,push,tick)
  else if(['xlsx','docx','pptx','odt','odp','ods','epub'].includes(kind))await office(bytes,kind,push)
  else{
    need(file.size<=limits.chars*4,'size')
    const raw=kind==='rtf'?new TextDecoder('windows-1252').decode(bytes):textOf(bytes)
    need(!raw.includes('\x00'))
    if(kind==='csv'||kind==='tsv')commaRows(raw,kind==='tsv'?'\t':',',tabular(push))
    else if(kind==='html'||kind==='htm')htmlLines(raw).forEach((s,i)=>push('paragraph',i+1,s))
    else if(kind==='xml'){
      let n=0
      xml(raw,{value(s){if(tidy(s))push('paragraph',++n,s)}})
    }else if(kind==='json')JSON.stringify(JSON.parse(raw),null,2).split('\n').forEach((s,i)=>push('line',i+1,s,'JSON'))
    else (kind==='rtf'?rtfText(raw):raw).replaceAll('\r\n','\n').split(/[\r\n]/).forEach((s,i)=>push(kind==='rtf'?'paragraph':'line',i+1,s))
  }
  need(parts.length,kind==='pdf'?'scan':'emptyFile')
  if(!push.tables.length)return {name,kind,chars,parts,blank}
  const tables=push.tables.map(({lines,...table})=>({...table,rows:lines.join('\n')}))
  need(tables.reduce((n,t)=>n+t.rows.length,0)<=limits.chars*2,'size')
  return {name,kind,chars,parts,blank,tables}
}
