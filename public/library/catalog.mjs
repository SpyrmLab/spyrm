// SPDX-License-Identifier: MIT
// Immutable revisions. The downloader accepts a catalog key, never a URL.
export const catalog=Object.freeze([
 ['smol135','SmolLM2 135M','Q4_K_M','bartowski/SmolLM2-135M-Instruct-GGUF','09816acd5d99df7be770d85ea30822623dab342c','SmolLM2-135M-Instruct-Q4_K_M.gguf',105454432,'2e8040ceae7815abe0dcb3540b9995eaa1fa0d2ca9e797d0a635ae4433c68c2d'],
 ['smol360','SmolLM2 360M','Q8_0','HuggingFaceTB/SmolLM2-360M-Instruct-GGUF','593b5a2e04c8f3e4ee880263f93e0bd2901ad47f','smollm2-360m-instruct-q8_0.gguf',386404992,'48ab3034d0dd401fbc721eb1df3217902fee7dab9078992d66431f09b7750201'],
 ['qwen05','Qwen2.5 0.5B','Q4_K_M','Qwen/Qwen2.5-0.5B-Instruct-GGUF','9217f5db79a29953eb74d5343926648285ec7e67','qwen2.5-0.5b-instruct-q4_k_m.gguf',491400032,'74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db'],
 ['qwen06','Qwen3 0.6B','Q8_0','Qwen/Qwen3-0.6B-GGUF','23749fefcc72300e3a2ad315e1317431b06b590a','Qwen3-0.6B-Q8_0.gguf',639446688,'9465e63a22add5354d9bb4b99e90117043c7124007664907259bd16d043bb031'],
 ['qwen15','Qwen2.5 1.5B','Q4_K_M','Qwen/Qwen2.5-1.5B-Instruct-GGUF','91cad51170dc346986eccefdc2dd33a9da36ead9','qwen2.5-1.5b-instruct-q4_k_m.gguf',1117320736,'6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e'],
 ['qwen17','Qwen3 1.7B','Q8_0','Qwen/Qwen3-1.7B-GGUF','90862c4b9d2787eaed51d12237eafdfe7c5f6077','Qwen3-1.7B-Q8_0.gguf',1834426016,'061b54daade076b5d3362dac252678d17da8c68f07560be70818cace6590cb1a']
].map(([id,name,quant,repo,revision,file,size,sha])=>Object.freeze({
  id,name,quant,repo,revision,file,size,sha,license:'Apache-2.0',
  url:'https://huggingface.co/'+repo+'/resolve/'+revision+'/'+file
})))
export const maxWeights=3*1024**3
export const cachedName=m=>'spyrm-'+m.sha+'.gguf'
export async function storage(create=false){
  const root=await navigator.storage.getDirectory()
  return root.getDirectoryHandle('spyrm-models-v1',{create})
}
export function rangePolicy(status,offset,total,headers){
  const count=Number(headers.get('content-length')||0)
  const range=headers.get('content-range')
  if(status===200&&(!count||count===total))return offset?'restart':'first'
  if(status===206&&offset>0&&(!count||count===total-offset)&&
    (!range||range==='bytes '+offset+'-'+(total-1)+'/'+total))return 'append'
  throw Error('fetch')
}
export async function partials(){
  const partial=new Map()
  let dir
  try{dir=await storage()}catch{return partial}
  for(const m of catalog)try{
    const f=await (await dir.getFileHandle(cachedName(m))).getFile()
    if(f.size>0&&f.size<m.size)partial.set(m.id,f.size)
  }catch{}
  return partial
}
export async function savedModels(){
  const valid=new Map()
  let dir
  try{dir=await storage()}catch{return valid}
  for(const m of catalog){
    try{
      const f=await (await dir.getFileHandle(cachedName(m))).getFile()
      if(f.size===m.size)valid.set(m.id,f)
    }catch{}
  }
  return valid
}
export function checkHeader(bytes,size){
  if(!Number.isSafeInteger(size)||size<1024||size>maxWeights||bytes.byteLength<24)throw Error('size')
  const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const tensors=Number(d.getBigUint64(8,true)),fields=Number(d.getBigUint64(16,true))
  if(d.getUint32(0)!==0x47475546||![2,3].includes(d.getUint32(4,true))||
     tensors<1||tensors>200000||fields<1||fields>50000||(fields+tensors)*13>size)throw Error('format')
}
export const hex=bytes=>Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('')
