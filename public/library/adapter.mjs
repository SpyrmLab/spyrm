// SPDX-License-Identifier: MIT
// A small GGUF v3 writer specifically for Spyrm F32 attention adapters.
// Convert in a worker. Require a published base fingerprint and exact tensor
// shapes. No extraction to disk, Python, dynamic code or external services.
import {catalog} from './catalog.mjs'
import {archive} from './archive.mjs'
import {digest} from './card.mjs'

const bases={
  smol135:{arch:'llama',layers:30,width:576,kv:192,
    cfg:'8eb740e8bbe4cff95ea7b4588d17a2432deb16e8075bc5828ff7ba9be94d982a',
    tokCfg:'4ec77d44f62efeb38d7e044a1db318f6a939438425312dfa333b8382dbad98df',
    hash:'5af571cbf074e6d21a03528d2330792e532ca608f24ac70a143f6b369968ab8c',
    tok:'9ca9acddb6525a194ec8ac7a87f24fbba7232a9a15ffa1af0c1224fcd888e47c'},
  qwen05:{arch:'qwen2',layers:24,width:896,kv:128,
    cfg:'18e18afcaccafade98daf13a54092927904649e1dd4eba8299ab717d5d94ff45',
    tokCfg:'5b5d4f65d0acd3b2d56a35b56d374a36cbc1c8fa5cf3b3febbbfabf22f359583',
    hash:'fdf756fa7fcbe7404d5c60e26bff1a0c8b8aa1f72ced49e7dd0210fe288fb7fe',
    tok:'c0382117ea329cdf097041132f6d735924b697924d6f6fc3945713e96ce87539'}
}
const need=ok=>{if(!ok)throw Error('badAdapter')}
const enc=new TextEncoder()
const json=bytes=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
function writer(){
  const buf=new Uint8Array(256*1024)
  const view=new DataView(buf.buffer)
  let i=0
  const n=v=>{view.setUint32(i,v,true);i+=4}
  const long=v=>{view.setBigUint64(i,BigInt(v),true);i+=8}
  const real=v=>{view.setFloat32(i,v,true);i+=4}
  const str=s=>{const b=enc.encode(s);long(b.length);buf.set(b,i);i+=b.length}
  return {n,long,str,real,finish:()=>buf.slice(0,Math.ceil(i/32)*32)}
}
function header(arch,tensors,alpha){
  const {n,long,str,real,finish}=writer()
  n(0x46554747);n(3);long(tensors.length);long(5)
  str('general.type');n(8);str('adapter')
  str('general.architecture');n(8);str(arch)
  str('general.name');n(8);str('Spyrm LoRA')
  str('adapter.type');n(8);str('lora')
  str('adapter.lora.alpha');n(6);real(alpha)
  let offset=0
  for(const entry of tensors){
    str(entry.name);n(2);long(entry.rows);long(entry.cols);n(0);long(offset)
    offset+=entry.data.byteLength
    need(offset%32===0)
  }
  return finish()
}
// Spyrm stores A as in×r and B as r×out. GGUF uses a contiguous row
// for each rank / output. llama's rotary pairs also interleave across
// half-heads in the exported Q and K projections. Qwen2 leaves them alone.
export function convertMatrix(view,at,rows,cols,permute){
  const data=new Uint8Array(rows*cols*4),result=new DataView(data.buffer)
  for(let j=0;j<cols;j++){
    const src=permute?Math.floor(j/64)*64+(j%2)*32+Math.floor((j%64)/2):j
    for(let i=0;i<rows;i++){
      const v=view.getFloat32(at+4*(i*cols+src),true)
      need(Number.isFinite(v)&&Math.abs(v)<10000)
      result.setFloat32(4*(j*rows+i),v,true)
    }
  }
  return data
}
export async function convertAdapter(file,baseSha){
  try{
    need(file.size>0&&file.size<=32*1024**2)
    const zip=archive(new Uint8Array(await file.arrayBuffer()),{memberBytes:31*1024**2})
    need(zip.names.length===3)
    const meta=json(await zip.read('generative.json'))
    const cfg=await zip.read('adapter_config.json')
    const bytes=await zip.read('adapters.safetensors')
    need(meta.format==='spyrm-generative-1'&&meta.weights===await digest(bytes)&&meta.config===await digest(cfg))
    const id=Object.keys(bases).find(k=>meta.base?.['model.safetensors']===bases[k].hash&&meta.base?.['tokenizer.json']===bases[k].tok&&
      meta.base?.['config.json']===bases[k].cfg&&meta.base?.['tokenizer_config.json']===bases[k].tokCfg)
    if(!id||baseSha&&catalog.find(m=>m.id===id).sha!==baseSha)throw Error('wrongBase')
    const {arch,layers,width,kv}=bases[id]
    const config=json(cfg),{rank,scale,keys,dropout}=config.lora_parameters
    const count=config.num_layers
    need(config.fine_tune_type==='lora'&&Number.isInteger(count)&&count>=1&&count<=layers&&dropout===0&&
      Number.isInteger(rank)&&rank>0&&rank<=64&&Number.isFinite(scale)&&scale>0&&scale<=128)
    need([['q','v'],['q','k','v','o']].some(list=>JSON.stringify(keys)===JSON.stringify(list.map(k=>'self_attn.'+k+'_proj'))))
    const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
    const start=8+Number(v.getBigUint64(0,true))
    need(start<=1024*1024&&start<bytes.length)
    const tensors=json(bytes.subarray(8,start))
    delete tensors.__metadata__
    const output=[],spans=[]
    for(let layer=layers-count;layer<layers;layer++)for(const key of keys)for(const side of ['a','b']){
      const path='model.layers.'+layer+'.'+key+'.lora_'+side
      const info=tensors[path],k=key.split('.')[1][0]
      const rows=side==='a'?width:rank,cols=side==='a'?rank:k==='k'||k==='v'?kv:width
      need(info?.dtype==='F32'&&info.shape?.length===2&&info.shape[0]===rows&&info.shape[1]===cols)
      const [from,to]=info.data_offsets
      need(Number.isInteger(from)&&from>=0&&to===from+4*rows*cols&&start+to<=bytes.length)
      spans.push([from,to])
      const name='blk.'+layer+'.attn_'+(k==='o'?'output':k)+'.weight.lora_'+side
      const data=convertMatrix(v,start+from,rows,cols,arch==='llama'&&side==='b'&&['q','k'].includes(k))
      output.push({name,rows,cols,data})
      delete tensors[path]
    }
    need(!Object.keys(tensors).length)
    let end=0
    for(const [a,b] of spans.sort((a,b)=>a[0]-b[0])){need(a===end);end=b}
    need(start+end===bytes.length)
    const head=header(arch,output,scale*rank)
    const gguf=new File([head,...output.map(t=>t.data)],'spyrm-'+id+'-lora.gguf',{type:'application/octet-stream'})
    return {id,gguf}
  }catch(e){throw Error(e.message==='wrongBase'?e.message:'badAdapter')}
}
