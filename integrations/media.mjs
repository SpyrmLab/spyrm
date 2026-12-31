// SPDX-License-Identifier: MIT
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {mkdtemp,rm,writeFile,readFile,stat} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,isAbsolute,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
const exec=promisify(execFile)
const max=2200000
export function mediaTypes(){
  return {image:process.platform==='darwin'||process.env.SPYRM_OCR==='tesseract',
    audio:isAbsolute(process.env.SPYRM_WHISPER||'')}
}
// Bound decoded pixels before either native reader starts. JPEG stores its
// dimensions after metadata. Reject missing, truncated or unsupported headers.
function imageSize(bytes,png){
  if(png&&bytes.readUInt32BE(8)===13&&bytes.toString('ascii',12,16)==='IHDR')
    return [bytes.readUInt32BE(16),bytes.readUInt32BE(20)]
  if(!png){
    let pos=2
    while(pos+4<=bytes.length&&bytes[pos]===255){
      while(bytes[pos]===255)pos++
      if(pos+3>bytes.length)break
      const tag=bytes[pos++],length=bytes.readUInt16BE(pos)
      if(length<2||pos+length>bytes.length||tag===0xda||tag===0xd9)break
      if([0xc0,0xc1,0xc2].includes(tag)&&length>=8)
        return [bytes.readUInt16BE(pos+5),bytes.readUInt16BE(pos+3)]
      pos+=length
    }
  }
  throw Error('Unsupported image header.')
}
export function kindOf(bytes){
  if(!Buffer.isBuffer(bytes)||bytes.length<44||bytes.length>max)throw Error('Use a file under 2.2 MB.')
  const png=bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a'
  if(png||bytes.subarray(0,3).toString('hex')==='ffd8ff'){
    const [w,h]=imageSize(bytes,png)
    if(!w||!h||w>16000||h>16000||w*h>40e6)throw Error('Choose an image up to 40 megapixels with sides up to 16,000 pixels.')
    return 'image'
  }
  if(bytes.toString('latin1',0,4)==='RIFF'&&bytes.toString('latin1',8,16)==='WAVEfmt '&&
    bytes.readUInt16LE(20)===1&&bytes.readUInt16LE(22)===1&&bytes.readUInt32LE(24)===16000&&bytes.readUInt16LE(34)===16)return 'audio'
  throw Error('Choose PNG, JPEG or a 16 kHz mono 16-bit PCM WAV.')
}
export async function inspect(bytes,signal){
  const kind=kindOf(bytes)
  if(!mediaTypes()[kind])throw Error('This local reader is not configured.')
  const dir=await mkdtemp(join(tmpdir(),'spyrm-read-'))
  const input=join(dir,kind==='audio'?'clip.wav':'image')
  const opts={timeout:90000,signal,maxBuffer:1024*1024,windowsHide:true,killSignal:'SIGKILL'}
  try{
    await writeFile(input,bytes,{flag:'wx',mode:0o600})
    if(kind==='audio'){
      const {stdout}=await exec('whisper-cli',['-m',process.env.SPYRM_WHISPER,'-f',input,'-l','auto','-nt','-np','-ng','-t','2'],opts)
      return {kind,text:stdout.trim().slice(0,12000)}
    }
    if(process.env.SPYRM_OCR==='tesseract'){
      const {stdout}=await exec('tesseract',[input,'stdout'],{...opts,env:{...process.env,OMP_THREAD_LIMIT:'2'}})
      return {kind,text:stdout.trim().slice(0,12000),labels:[]}
    }
    const helper=process.env.SPYRM_VISION
    const {stdout}=helper&&isAbsolute(helper)?await exec(helper,[input],opts):
      await exec('/usr/bin/swift',[join(import.meta.dirname,'Inspect.swift'),input],opts)
    return {kind,...JSON.parse(stdout)}
  }catch{
    throw Error('Local analysis failed. Check file format, installed tools and model paths.')
  }finally{await rm(dir,{force:true,recursive:true})}
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  try{
    const path=resolve(process.argv[2])
    const st=await stat(path)
    if(!st.isFile()||st.size>max)throw Error('Expected a file up to 2.2 MB.')
    console.log(JSON.stringify(await inspect(await readFile(path)),null,2))
  }catch(e){console.error(e.message);process.exitCode=1}
}
