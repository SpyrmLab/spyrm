// SPDX-License-Identifier: MIT
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {convertMatrix,convertAdapter} from '../public/library/adapter.mjs'
import {catalog,checkHeader} from '../public/library/catalog.mjs'
import {archive} from '../public/library/archive.mjs'
import {adapterZip,members} from '../adapter-zip.mjs'

const sha=x=>createHash('sha256').update(x).digest('hex')
function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'spyrm-adapter-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const keys=['self_attn.q_proj','self_attn.v_proj']
  const cfg=JSON.stringify({fine_tune_type:'lora',num_layers:1,lora_parameters:{keys,rank:1,scale:16,dropout:0}})
  let offset=0
  const table={}
  for(const key of keys)for(const side of ['a','b']){
    const shape=side==='a'?[576,1]:[1,key===keys[0]?576:192]
    const end=offset+shape[0]*shape[1]*4
    table['model.layers.29.'+key+'.lora_'+side]={dtype:'F32',shape,data_offsets:[offset,end]}
    offset=end
  }
  const header=Buffer.from(JSON.stringify(table))
  const raw=Buffer.alloc(8+header.length+offset)
  raw.writeBigUInt64LE(BigInt(header.length),0)
  header.copy(raw,8)
  const base={
    'config.json':'8eb740e8bbe4cff95ea7b4588d17a2432deb16e8075bc5828ff7ba9be94d982a',
    'model.safetensors':'5af571cbf074e6d21a03528d2330792e532ca608f24ac70a143f6b369968ab8c',
    'tokenizer.json':'9ca9acddb6525a194ec8ac7a87f24fbba7232a9a15ffa1af0c1224fcd888e47c',
    'tokenizer_config.json':'4ec77d44f62efeb38d7e044a1db318f6a939438425312dfa333b8382dbad98df'
  }
  const meta={format:'spyrm-generative-1',base,config:sha(cfg),weights:sha(raw)}
  const write=(name,bytes)=>writeFileSync(join(dir,name),bytes)
  write('notes.txt','private transcript')
  write(members[0],raw)
  write(members[1],cfg)
  const pack=async edits=>{
    write(members[2],JSON.stringify({...meta,...edits}))
    return adapterZip(dir)
  }
  return {raw,base,write,pack}
}
test('fixed adapter export is repeatable, has no prompts and converts to a GGUF',async t=>{
  const {pack}=fixture(t)
  const bytes=await pack()
  assert.deepEqual(bytes,await pack())
  assert.deepEqual(archive(bytes).names,[...members])
  const {id,gguf}=await convertAdapter(new Blob([bytes]),catalog[0].sha)
  assert.equal(id,'smol135')
  checkHeader(new Uint8Array(await gguf.slice(0,24).arrayBuffer()),gguf.size)
  assert.equal(new DataView(await gguf.arrayBuffer()).getBigUint64(8,true),4n)
})
test('incompatible base, metadata edits and invalid tensors fail before inference',async t=>{
  const {raw,base,pack,write}=fixture(t)
  await assert.rejects(convertAdapter(new Blob([await pack()]),catalog[2].sha),/wrongBase/)
  for(const key of Object.keys(base)){
    const bytes=await pack({base:{...base,[key]:'a'.repeat(64)}})
    await assert.rejects(convertAdapter(new Blob([bytes])),/wrongBase/)
  }
  raw.writeFloatLE(NaN,raw.length-4)
  write(members[0],raw)
  await assert.rejects(convertAdapter(new Blob([await pack()])),/badAdapter/)
  await assert.rejects(convertAdapter(new Blob([await pack({weights:sha(raw)})])),/badAdapter/)
})
test('rotary reordering is applied only to the Llama Q and K output dimensions',()=>{
  const v=new DataView(new ArrayBuffer(512))
  for(let i=0;i<128;i++)v.setFloat32(4*i,i,true)
  const row=on=>Array.from(new Float32Array(convertMatrix(v,0,2,64,on).buffer).slice(0,8))
  assert.deepEqual(row(false),[0,64,1,65,2,66,3,67])
  assert.deepEqual(row(true),[0,64,32,96,1,65,33,97])
})
