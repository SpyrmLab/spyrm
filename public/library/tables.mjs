// SPDX-License-Identifier: MIT
// Calculations on visible, extracted cell values. No formulas, tools or model
// prompts are executed. All numbers remain exact scaled integers until display.
export const operations=['sum','average','minimum','maximum','count']
const verbs=[
  'sum|total|suma|somme|gesamt|summe|soma|jumlah|jumlahkan|totalkan|合計|总计|總計|合计|总和|총합|합계',
  'average|mean|promedio|media|moyenne|durchschnitt|rata-rata|rata rata|rerata|平均値|平均|平均值|평균',
  'minimum|min|minimo|kleinster|terendah|terkecil|最小値|最小|최소',
  'maximum|maksimum|max|maximo|grosster|tertinggi|terbesar|最大値|最大|최대',
  'count|count of|conteo|nombre|anzahl|contagem|hitung|件数|计数|개수'
]
const key=s=>s.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu,' ')
const lower=s=>key(s).normalize('NFD').replace(/[\u0300-\u036f]/gu,'').normalize('NFC')
const lookup=new Map(verbs.flatMap((v,i)=>v.split('|').map(w=>[w,operations[i]])))
const op=[...lookup.keys()].sort((a,b)=>b.length-a.length).join('|')
const lead=new RegExp('^(?:'+op+')(?:\\s|[:：]|$)','u')
const tail=new RegExp('^(.*?)(?:\\s|の|의\\s*|的)?('+op+')$','u')
const totals=/^(?:sub[- ]?)?(?:grand )?(?:total(?:s)?|sum|somme|summe|subtotal|gesamt|insgesamt|jumlah|合計|小計|總計|总计|合计|합계|소계)\s*[:.]?$/iu

export function recipe(question){
  let text=key(question).replace(/[?？.。!]+$/u,'').trim()
  if(!text||text.length>400)return
  let filter
  const condition=/\s+(?:where|donde|où|wo|onde|jika|dengan|ketika|条件|조건)\s+([^=]{1,96})\s*=\s*(.{1,128})$/u.exec(text)
  if(condition){
    filter={field:key(condition[1]),value:key(condition[2])}
    text=text.slice(0,condition.index).trim()
  }
  text=text.replace(/^(?:what(?: is|'s)|calculate|show|give me|find|cuál es|calcula|quel est|quelle est|was ist|qual é|berapa(?:kah)?|hitunglah|cari)\s+/u,'')
    .replace(/^(?:the|el|la|le|die|der|den|a|o)\s+/u,'')
  const folded=lower(text)
  let label='',operation
  const first=lead.exec(folded)
  if(first){
    operation=lookup.get(first[0].replace(/[:：]/u,'').trim())
    label=text.slice(first[0].length).replace(/^(?:of|for|de|des|du|der|von|da|do|kolom|untuk)\s+/u,'').trim()
      .replace(/^(?:the|column|columna|colonne|kolom)\s+/u,'')
  }else{
    const last=tail.exec(folded)
    if(!last||(!/^[\p{sc=Han}\p{sc=Hangul}]/u.test(last[2])&&!folded.endsWith(' '+last[2])))return
    operation=lookup.get(last[2])
    label=text.slice(0,last[1].length).trim()
  }
  label=label.replace(/^["“「](.+)["”」]$/u,'$1')
  if(operation&&label&&label.length<=96)return {operation,label,filter}
}

const precision=1_000_000_000n
function scalar(text){
  // Reject ambiguous separators, formulas, percentages and compound units.
  // Excel cached numerics and plain CSV decimal points use the same convention.
  if(!text||text.length>52)return
  const m=/^([$£€¥₹]|USD|EUR|GBP|IDR|CAD|AUD|Rp)?\s*([+-]?)(\d{1,24})(?:\.(\d{1,9}))?\s*([a-zA-Zµ°]{1,12})?$/u.exec(text)
  if(!m||m[1]&&m[5]||m[5]&&!/^[+-]?\d+(?:\.\d+)?\s/u.test(text))return
  const n=BigInt(m[3])*precision+BigInt((m[4]||'').padEnd(9,'0'))
  return {n:m[2]==='-'?-n:n,unit:m[1]||m[5]||'',prefix:!!m[1]}
}
function display(value,signed=false){
  const {n,d,unit,prefix}=value
  const negative=n<0n, abs=negative?-n:n
  const exact=abs%d===0n
  const rounded=(abs+d/2n)/d
  const tail=String(rounded%precision).padStart(9,'0').replace(/0+$/u,'')
  const number=(negative&&rounded?'-':signed&&rounded?'+':'')+String(rounded/precision)+(tail?'.'+tail:'')
  return (exact?'':'≈ ')+(prefix?unit+' ':'')+number+(unit&&!prefix?' '+unit:'')
}
const locate=(table,label)=>{
  const matching=table.labels.flatMap((l,i)=>key(l)===label?[i]:[])
  return matching.length===1?matching[0]:-1
}
const error=(result,reason)=>({...result,error:reason})
function calculate(doc,table,spec){
  const result={id:doc.id,name:doc.name,sheet:table.sheet,start:table.start}
  const {operation,filter}=spec
  const col=locate(table,spec.label)
  if(col<0)return error(result,'columnMissing')
  const select=filter?locate(table,filter.field):-1
  if(filter&&select<0)return error(result,'columnMissing')
  result.label=table.labels[col]
  const lines=table.rows?table.rows.split('\n'):[]
  const indices=[]
  // Align on an explicit, unique first column. Never match by visual position.
  let keyed=col>0&&operation!=='count'&&table.labels[0]&&locate(table,key(table.labels[0]))===0?new Map():null
  let number,value=0n
  for(let i=0;i<lines.length;i++){
    const row=lines[i].split('\t')
    if(filter&&key(row[select]||'')!==filter.value)continue
    if(row.some((s,j)=>j!==col&&totals.test(s)))return error(result,'subtotal')
    const cell=row[col]
    if(operation==='count'){
      if(!cell)continue
      value++
    }else{
      const v=scalar(cell)
      if(!v)return error(result,'invalidCell')
      number??=v
      if(v.unit!==number.unit||v.prefix!==number.prefix)return error(result,'mixedUnits')
      if(keyed){
        if(!row[0]||row[0].length>120||keyed.has(row[0]))keyed=null
        else keyed.set(row[0],{i:table.start+1+i,n:v.n})
      }
      if(operation==='minimum')value=indices.length&&value<v.n?value:v.n
      else if(operation==='maximum')value=indices.length&&value>v.n?value:v.n
      else value+=v.n
    }
    indices.push(table.start+1+i)
  }
  if(!indices.length)return error(result,'noRows')
  const n=operation==='count'?value*precision:value
  const amount={n,d:operation==='average'?BigInt(indices.length):1n,unit:number?.unit||'',prefix:number?.prefix||false}
  return {...result,indices:Uint32Array.from(indices),amount,value:display(amount),keyed,keyLabel:table.labels[0]}
}
function compareRows(before,after){
  const list=[]
  let total=0
  const rows=new Set([...before.keyed.keys(),...after.keyed.keys()])
  for(const name of rows){
    const a=before.keyed.get(name),b=after.keyed.get(name)
    if(a?.n===b?.n)continue
    total++
    if(list.length>=32)continue
    const value=n=>display({...before.amount,n,d:1n})
    list.push({name,before:a?{index:a.i,value:value(a.n)}:null,after:b?{index:b.i,value:value(b.n)}:null})
  }
  return {list,total}
}

// Scope is a hard boundary. Compare each revision against the first visible
// source in file order. Deltas use raw values, never rounded display strings.
export function checkTables(docs,request){
  const spec=typeof request==='string'?recipe(request):request
  if(!spec||!operations.includes(spec.operation)||typeof spec.label!=='string')return null
  const grids=docs.flatMap(doc=>(doc.tables||[]).map(table=>({doc,table})))
  if(!grids.length)return null
  const items=grids.map(({doc,table})=>calculate(doc,table,spec))
  const first=items[0].amount
  for(const [i,row] of items.entries()){
    const a=row.amount
    if(i&&a&&first&&a.unit===first.unit&&a.prefix===first.prefix){
      const delta={...a,n:a.n*first.d-first.n*a.d,d:a.d*first.d}
      row.delta=display(delta,true)
      row.changed=delta.n!==0n
      if(row.keyed&&items[0].keyed&&key(row.keyLabel)===key(items[0].keyLabel))row.changes=compareRows(items[0],row)
    }
  }
  for(const row of items){delete row.amount;delete row.keyed}
  return {operation:spec.operation,label:items.find(i=>i.label)?.label||spec.label,items,
    skipped:docs.filter(d=>!d.tables?.length).length}
}
