// SPDX-License-Identifier: MIT
// Read a bounded set of members in memory. No filesystem extraction or links.
const requireOK=(ok,why='format')=>{if(!ok)throw Error(why)}
const crcTable=Uint32Array.from({length:256},(_,value)=>{
  for(let i=0;i<8;i++)value=(value>>>1)^((value&1)?0xedb88320:0)
  return value>>>0
})
export function crc32(bytes){
  let crc=0xffffffff
  for(const b of bytes)crc=(crc>>>8)^crcTable[(crc^b)&255]
  return (crc^0xffffffff)>>>0
}
export function archive(bytes,{memberBytes=12*1024**2}={}){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const u16=i=>view.getUint16(i,true),u32=i=>view.getUint32(i,true)
  const decoder=new TextDecoder('utf-8',{fatal:true})
  const nameAt=(pos,len)=>decoder.decode(bytes.subarray(pos,pos+len))
  const parts=new Map(),seen=new Set()
  let end=bytes.length-22
  const stop=Math.max(0,end-65535)
  while(end>=stop&&(u32(end)!==0x06054b50||end+22+u16(end+20)!==bytes.length))end--
  requireOK(end>=stop&&u32(end+4)===0&&u16(end+8)===u16(end+10))
  const entries=u16(end+10),first=u32(end+16)
  requireOK(entries>0&&entries<=4096&&first+u32(end+12)===end,'size')
  let pos=first
  for(let i=0;i<entries;i++){
    requireOK(pos+46<=end&&u32(pos)===0x02014b50)
    const flags=u16(pos+8),method=u16(pos+10),crc=u32(pos+16),len=u32(pos+20),out=u32(pos+24)
    const n=u16(pos+28),off=u32(pos+42),attrs=u32(pos+38)>>>16
    const name=nameAt(pos+46,n)
    requireOK(!(flags&1),'locked')
    requireOK(n>0&&n<=1024&&off+30<=first&&u16(pos+34)===0&&[0,8].includes(method)&&(attrs&0xf000)!==0xa000)
    requireOK(!/[\x00-\x1f\\:]|^\/|(^|\/)\.{1,2}(\/|$)|\/\//.test(name)&&!seen.has(name.toLowerCase()))
    seen.add(name.toLowerCase())
    requireOK(u32(off)===0x04034b50&&u16(off+6)===flags&&u16(off+8)===method&&u16(off+26)===n&&nameAt(off+30,n)===name)
    const start=off+30+n+u16(off+28)
    requireOK(start+len<=first)
    if(!name.endsWith('/'))parts.set(name,{start,len,out,method,crc})
    pos+=46+n+u16(pos+30)+u16(pos+32)
  }
  requireOK(pos===end)
  let budget=32*1024**2
  async function read(name){
    const part=parts.get(name)
    requireOK(part)
    const {out,len,start,method,crc}=part
    requireOK(out<=memberBytes&&out<=budget&&out<=512*len+65536,'size')
    budget-=out
    let data=bytes.subarray(start,start+len)
    if(method===8){
      const reader=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
      const result=new Uint8Array(out)
      let n=0
      try{
        for(;;){
          const {value,done}=await reader.read()
          if(done)break
          requireOK(n+value.byteLength<=out,'size')
          result.set(value,n);n+=value.byteLength
        }
        requireOK(n===out)
      }finally{await reader.cancel().catch(()=>{})}
      data=result
    }
    requireOK(data.byteLength===out&&crc32(data)===crc)
    return data
  }
  return {names:[...parts.keys()],has:name=>parts.has(name),read,text:async name=>decoder.decode(await read(name))}
}
