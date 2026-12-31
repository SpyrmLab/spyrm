// SPDX-License-Identifier: MIT
// The operator supplies a read-only release directory, never a request path.
// Only verified artifacts from this exact source build can be advertised.
import {closeSync,constants,createReadStream,fstatSync,lstatSync,openSync,readFileSync,readSync,realpathSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {pipeline} from 'node:stream'
const targets=new Set(['mac-arm64','mac-x64','win-arm64','win-x64','linux-arm64','linux-x64'])
const invalid=()=>{throw Error('Check the Spyrm release directory and rebuild from the same source.')}
const regular=(base,name,max)=>{
  const path=join(base,name)
  const s=lstatSync(path)
  if(!s.isFile()||s.size<=0||s.size>max||realpathSync(path)!==path)invalid()
  return path
}
function checked(base,item){
  const path=regular(base,item.name,256*1024*1024)
  const fd=openSync(path,constants.O_RDONLY|(constants.O_NOFOLLOW||0))
  try{
    const {size,dev,ino,mtimeMs,ctimeMs}=fstatSync(fd)
    if(size!==item.bytes)invalid()
    const hash=createHash('sha256'),part=Buffer.allocUnsafe(256*1024)
    let n
    while((n=readSync(fd,part,0,part.length,null)))hash.update(part.subarray(0,n))
    if(hash.digest('hex')!==item.sha256)invalid()
    return {open(){
      const fd=openSync(path,constants.O_RDONLY|(constants.O_NOFOLLOW||0))
      const now=fstatSync(fd)
      if(now.size!==size||now.dev!==dev||now.ino!==ino||now.mtimeMs!==mtimeMs||now.ctimeMs!==ctimeMs){
        closeSync(fd)
        invalid()
      }
      return fd
    }}
  }finally{closeSync(fd)}
}
export function byteRange(header,size){
  if(!header)return [0,size-1]
  const match=/^bytes=(\d{0,12})-(\d{0,12})$/.exec(header)
  if(!match||(!match[1]&&!match[2]))return null
  const start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2]))
  const end=match[1]&&match[2]?Math.min(size-1,Number(match[2])):size-1
  return start<=end&&start<size?[start,end]:null
}
export function downloads(release,trainer,folder){
  const pocket={id:'offline',name:'spyrm-offline.html',bytes:trainer.length,sha256:createHash('sha256').update(trainer).digest('hex')}
  const files=new Map(),items=[pocket]
  if(folder){
    const dir=realpathSync(folder)
    const manifest=JSON.parse(readFileSync(regular(dir,'downloads.json',16384),'utf8'))
    const version=release.version
    if(!/^\d+\.\d+\.\d+$/.test(version)||manifest.version!==version||!Array.isArray(manifest.items)||manifest.items.length>8)invalid()
    const ids=new Set()
    for(const {id,name,bytes,sha256} of manifest.items){
      if(ids.has(id)||!Number.isSafeInteger(bytes)||typeof sha256!=='string'||!/^[0-9a-f]{64}$/.test(sha256))invalid()
      ids.add(id)
      if(id==='source'||id==='offline'){
        const original=id==='source'?{...release,name:'spyrm-source.zip'}:pocket
        if(original.sha256!==sha256||original.bytes!==bytes||original.name!==name)invalid()
        checked(dir,{name,bytes,sha256})
        continue
      }
      if(!targets.has(id)||name!=='spyrm-'+version+'-'+id+(id.startsWith('linux-')?'.tar.gz':'.zip'))invalid()
      const clean={id,name,bytes,sha256}
      files.set('/downloads/'+name,{...clean,...checked(dir,clean)})
      items.push(clean)
    }
    if(!ids.has('source')||!ids.has('offline'))invalid()
  }
  const hashes=[release.sha256+'  spyrm-source.zip',...items.map(item=>item.sha256+'  '+item.name)].join('\n')+'\n'
  return {items,hashes,respond(req,res,path){
    const file=files.get(path)
    if(!file)return false
    const etag='"'+file.sha256+'"'
    res.setHeader('ETag',etag)
    res.setHeader('Accept-Ranges','bytes')
    res.setHeader('Cache-Control','public, max-age=0, must-revalidate')
    const partial=req.headers.range&&(!req.headers['if-range']||req.headers['if-range']===etag)
    const range=byteRange(partial?req.headers.range:null,file.bytes)
    if(!range){res.writeHead(416,{'Content-Range':'bytes */'+file.bytes});res.end();return true}
    const [start,end]=range
    let fd
    try{fd=file.open()}catch{res.writeHead(503);res.end();return true}
    if(partial)res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+file.bytes)
    res.writeHead(partial?206:200,{
      'Content-Type':file.name.endsWith('.zip')?'application/zip':'application/gzip',
      'Content-Length':end-start+1,
      'Content-Disposition':'attachment; filename="'+file.name+'"'
    })
    if(req.method==='HEAD'){closeSync(fd);res.end();return true}
    pipeline(createReadStream(null,{fd,start,end}),res,()=>{})
    return true
  }}
}
