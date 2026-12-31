// SPDX-License-Identifier: MIT
// A local verification step. No network access or GitHub credentials.
import {readFileSync,existsSync,realpathSync,lstatSync,readdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {dirname,resolve,relative,join} from 'node:path'
import {deepStrictEqual} from 'node:assert'
import {manifest,releaseInfo,source} from './package.mjs'
import {verifyArchive} from './preflight.mjs'
import {offline,digest} from './offline.mjs'
import {downloads} from '../broadcast/downloads.mjs'

const root=realpathSync(resolve(import.meta.dirname,'..'))
const included=new Set(manifest)
const read=path=>readFileSync(join(root,path),'utf8')
const requireCheck=(valid,message)=>{if(!valid)throw Error(message)}
const required=['CITATION.cff','LICENSE','engine/LICENSE','THIRD_PARTY.md','SECURITY.md','CODE_OF_CONDUCT.md',
 'SUPPORT.md','README.md','CONTRIBUTING.md','CHANGELOG.md','datasets/CLINC-LICENSE.txt',
 'datasets/AYA-LICENSE.txt','public/vendor/THREE-LICENSE.txt',
 ...['WLLAMA','LLAMA','NOBLE','SAXES','XMLCHARS','PDFJS'].map(name=>'public/vendor/'+name+'-LICENSE.txt'),
 ...['Noto-Sans-CJK','TASA-Orbiter','Commit-Mono'].map(x=>'public/fonts/OFL-'+x+'.txt')]
export function checkSource(){
  requireCheck(included.size===manifest.length,'Duplicate source path')
  for(const path of required)requireCheck(included.has(path)&&read(path).length>150,'Missing notice or policy '+path)
  const bundled=JSON.parse(read('scripts/library-assets.json'))
  requireCheck(Object.keys(bundled.files).length===12&&bundled.packages.length===6,'Incomplete browser notices')
  for(const [name,hash] of Object.entries(bundled.files)){
    const file='public/vendor/'+name
    requireCheck(included.has(file)&&digest(readFileSync(join(root,file)))===hash,'Review bundled asset '+name)
  }
  const links=[]
  for(const path of manifest){
    const file=join(root,path)
    requireCheck(realpathSync(file)===file&&lstatSync(file).isFile(),'Not a regular file '+path)
    requireCheck(!/(^|\/)(\.git|node_modules|__pycache__|runtime|feed|\.spyrm|\.env[^/]*|\.ssh|runs|out)(\/|$)|\.(?:pem|key|p12|safetensors|gguf|sqlite|log|zip|tgz|bak)$/i.test(path),'Private or generated file '+path)
    if(!path.endsWith('.md'))continue
    const text=read(path).replace(/~~~[\s\S]*?~~~/g,'').replace(/\x60{3}[\s\S]*?\x60{3}/g,'')
    for(const [,url] of text.matchAll(/(?:\]\(|<img [^>]*src=")([^)\s"]+)/g)){
      if(/^(?:https?:\/\/|#)/.test(url))continue
      const location=relative(root,resolve(dirname(file),decodeURIComponent(url.split('#')[0]))).replaceAll('\\','/')
      if(!included.has(location)&&!(location&&manifest.some(entry=>entry.startsWith(location+'/'))))links.push(path+' → '+url)
    }
  }
  requireCheck(links.length===0,'Missing local links\n'+links.join('\n'))
  const version=JSON.parse(read('package.json')).version
  requireCheck(read('public/index.html').includes('MIT · v'+version+'</button>'),'Stale lab footer version')
  requireCheck(read('public/main.mjs').includes('Version '+version+' · MIT.'),'Stale source dialog version')
  for(const path of ['pass/package.json','pass/package-lock.json']){
    requireCheck(JSON.parse(read(path)).version===version,'Stale package '+path)
  }
  for(const path of manifest.filter(p=>p.startsWith('.github/workflows/'))){
    const workflow=read(path)
    requireCheck(workflow.includes('contents: read')&&!/pull_request_target|write-all|:\s*write\b|secrets\.|git push|gh release/i.test(workflow),'Review workflow permissions '+path)
    const artifactPins=new Set([
      'actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9',
      'actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333'
    ])
    for(const [,action] of workflow.matchAll(/uses:\s*(\S+)/g)){
      const transfer=path==='.github/workflows/desktop.yml' && artifactPins.has(action)
      requireCheck(transfer||/^actions\/(checkout|setup-node)@[a-f0-9]{40}$/.test(action),'Unpinned or new action '+path)
    }
  }
  return version
}
export function checkRelease(folder){
  const version=checkSource()
  const dir=realpathSync(folder)
  const zip=readFileSync(join(dir,'spyrm-source.zip'))
  const info=releaseInfo(zip)
  verifyArchive(dir,info)
  requireCheck(zip.equals(source()),'Source ZIP differs from a clean local rebuild')
  const trainer=readFileSync(join(dir,'spyrm-offline.html'))
  requireCheck(trainer.equals(offline()),'Offline trainer differs from a local rebuild')
  const packaged=existsSync(join(dir,'downloads.json'))
  const shelf=downloads(info,trainer,packaged?dir:undefined)
  if(packaged){
    const index=[{id:'source',name:'spyrm-source.zip',bytes:info.bytes,sha256:info.sha256},...shelf.items]
    deepStrictEqual(JSON.parse(readFileSync(join(dir,'downloads.json'),'utf8')),{version,items:index})
    deepStrictEqual(readFileSync(join(dir,'SHA256SUMS'),'utf8'),shelf.hashes)
    deepStrictEqual(readdirSync(dir).sort(),['SHA256SUMS','downloads.json',...index.map(x=>x.name)].sort())
    for(const file of readdirSync(dir))requireCheck(lstatSync(join(dir,file)).isFile(),'Unexpected link in release')
  }
  return {version,files:info.files,source:info.sha256,offline:digest(trainer),desktop:shelf.items.length-1}
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  console.log(JSON.stringify(checkRelease(process.argv[2]||root),null,2))
}
