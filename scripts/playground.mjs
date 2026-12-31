// SPDX-License-Identifier: MIT
// Generate a static site from the isolated gallery. No private API, raw
// dataset, source ZIP, training controls, or user-supplied runs are copied.
import {resolve,join,dirname} from 'node:path'
import {readFileSync,writeFileSync,mkdirSync,copyFileSync,existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {Gallery} from '../gallery.mjs'
import {projectArchive,projectGallery,projectCheckpoint} from '../broadcast/projection.mjs'
import {portable} from '../engine/portable.mjs'
const root=resolve(import.meta.dirname,'..')
const assets=[
  'field-test.mjs','field-pack.mjs','places-check.mjs','places.json','play-labels.mjs','play-guide.mjs','playground.css','playground.mjs','play-models.mjs','play-text.mjs','lang/catalog.mjs','play-echo.mjs',
  'current-path.mjs','shoal.mjs','shoal-render.mjs','school-view.mjs','relay.mjs','regional.css','fonts/spyrm-ui-jp.woff2','fonts/spyrm-ui-kr.woff2','fonts/spyrm-ui-sc.woff2','fonts/OFL-Noto-Sans-CJK.txt',
  'icons.mjs','appearance.js','water-light.mjs','echo-shape.mjs','echo-motion.mjs','echo-glass.mjs',
  'art/pond.png','art/pond-day.png','art/icon.svg','art/spyrm-ink.svg','art/spyrm.svg','art/echo-start.webp',
  'fonts/tasa-orbiter-var.woff2','fonts/commit-mono-400.woff2','fonts/OFL-TASA-Orbiter.txt',
  'fonts/OFL-Commit-Mono.txt','vendor/three.js','vendor/three-core.js','vendor/THREE-LICENSE.txt'
]
export function buildPlayground(home,output){
  if(!existsSync(join(home,'gallery/index.json')))throw Error('Complete an autonomous run first.')
  const gallery=new Gallery(home)
  // Apply the visitor publisher's allowlist to the static site as well.
  const sources=gallery.datasets.map(d=>({...d.source,id:d.id}))
  const archive=projectArchive({sources,cycles:[],reports:[]})
  const datasets=projectGallery(gallery,archive).datasets.filter(d=>d.models.length)
  if(!datasets.length)throw Error('No public models.')
  mkdirSync(output,{mode:0o700})
  mkdirSync(join(output,'data'))
  for(const path of assets){
    const target=join(output,path)
    mkdirSync(dirname(target),{recursive:true})
    copyFileSync(join(root,'public',path),target)
  }
  const html=readFileSync(join(root,'public/playground.html'),'utf8')
  if(!html.includes('<html lang="en">'))throw Error('Unexpected HTML')
  writeFileSync(join(output,'index.html'),html.replace('<html lang="en">','<html lang="en" data-static="true">'))
  copyFileSync(join(root,'engine/features.mjs'),join(output,'predictor.mjs'))
  copyFileSync(join(root,'engine/LICENSE'),join(output,'ENGINE-LICENSE.txt'))
  copyFileSync(join(root,'LICENSE'),join(output,'LICENSE.txt'))
  copyFileSync(join(root,'datasets/CLINC-LICENSE.txt'),join(output,'CLINC-LICENSE.txt'))
  for(const d of datasets)for(const item of d.models){
    const raw=gallery.get(item.id,'weights')[2]
    const {safe,body,id}=projectCheckpoint(raw,item.id,d)
    item.id=id
    writeFileSync(join(output,'data',id+'.json'),body)
    writeFileSync(join(output,'data',id+'.html'),portable(safe,d.id,d.source))
  }
  writeFileSync(join(output,'data/index.json'),JSON.stringify({lab:false,datasets}))
  return {datasets:datasets.length,models:datasets.reduce((n,d)=>n+d.models.length,0)}
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  if(!process.argv[2])throw Error('Pass a new output directory.')
  console.log(buildPlayground(process.env.SPYRM_HOME||join(root,'.spyrm'),resolve(process.argv[2])))
}
