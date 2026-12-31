// SPDX-License-Identifier: MIT
// Static hosting never receives a private lab, feed location, weights or credentials.
import {mkdirSync,readFileSync,writeFileSync,lstatSync,realpathSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {browserEngine,studioData,studioAssets} from '../broadcast/assets.mjs'
import {offline} from './offline.mjs'

const root=realpathSync(resolve(import.meta.dirname,'..'))
const publicFiles=[...studioAssets,'appearance.js','art/icon.svg','art/spyrm.svg','art/spyrm-ink.svg',
  'art/echo-start.webp','art/lagoon-night.png','art/lagoon.png',
  'fonts/commit-mono-400.woff2','fonts/tasa-orbiter-var.woff2','fonts/OFL-Commit-Mono.txt','fonts/OFL-TASA-Orbiter.txt',
  'library/catalog.mjs','library/model-worker.mjs','library/download-worker.mjs','library/reply.mjs',
  'vendor/wllama.mjs','vendor/wllama.wasm','vendor/hash.mjs','vendor/NOBLE-LICENSE.txt',
  'vendor/WLLAMA-LICENSE.txt','vendor/LLAMA-LICENSE.txt']
export function studioSite(out){
  mkdirSync(dirname(out),{recursive:true})
  mkdirSync(out)
  const files=new Map([...publicFiles.map(f=>[f,'public/'+f]),...browserEngine.map(f=>[f,f]),
    ...Object.entries(studioData),['predictor.mjs','engine/features.mjs'],['engine/LICENSE','engine/LICENSE'],
    ['datasets/CLINC-LICENSE.txt','datasets/CLINC-LICENSE.txt'],['LICENSE','LICENSE'],['THIRD_PARTY.md','THIRD_PARTY.md']])
  for(const [name,source] of files){
    const original=join(root,source)
    if(!lstatSync(original).isFile()||realpathSync(original)!==original)throw Error('Expected a regular source file.')
    const target=join(out,name)
    mkdirSync(dirname(target),{recursive:true})
    let bytes=readFileSync(original)
    if(name==='studio.html')bytes=bytes.toString().replace('data-host="lab"','data-host="pages"')
    writeFileSync(target,bytes,{flag:'wx'})
  }
  // Only the hosted trainer links out. The downloadable HTML stays self-contained.
  const entry=offline().toString().replace('<a id="lab" href="#main-content"><i data-ic="arrow"></i><span data-text="teach"></span></a>',
    '<a id="lab" href="./studio.html">Studio ↗</a>')
    .replace('</style>', 'header nav #lab{display:flex;min-height:40px;color:var(--b);white-space:nowrap}@media(max-width:600px){header nav .local{display:none}}</style>')
  writeFileSync(join(out,'index.html'),entry,{flag:'wx'})
  writeFileSync(join(out,'.nojekyll'),'',{flag:'wx'})
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))
  studioSite(resolve(process.argv[2]||'out/studio'))
