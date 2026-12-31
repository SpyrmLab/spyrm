// SPDX-License-Identifier: MIT
// Produce the same classifier and test report as /teach, with no file server,
// dependency install, CDN, cookies or model fetch. Only fixed project inputs.
import {readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {posix} from 'node:path'
import {createHash} from 'node:crypto'

const root=new URL('../',import.meta.url)
const read=name=>readFileSync(new URL(name,root))
const text=name=>read(name).toString()
const uri=(type,value)=>'data:'+type+';base64,'+Buffer.from(value).toString('base64')
const mime={png:'image/png',webp:'image/webp',svg:'image/svg+xml',woff2:'font/woff2'}
function asset(path){
  if(!/^\/(fonts|art)\/[\w.-]+\.(?:png|svg|webp|woff2)$/.test(path))throw Error('Unexpected trainer asset')
  return uri(mime[posix.extname(path).slice(1)],read('public'+path))
}
function replace(s,needle,sub){
  if(!s.includes(needle))throw Error('Trainer changed. Review '+needle.slice(0,42))
  return s.replace(needle,()=>sub)
}
const moduleFiles=new Set(['engine/features.mjs','engine/teach.mjs','engine/examples.mjs','engine/training.mjs',
  'public/play-text.mjs','public/lang/catalog.mjs','public/icons.mjs','engine/portable.mjs'])
function bundled(source,name){
  return source.replace(/^(import\s*\{[^}\n]+\}\s*from\s*)'([^']+)'/gm,(_,prefix,spec)=>{
    const requested=spec.startsWith('/')?spec.slice(1):posix.join(posix.dirname(name),spec)
    const path=requested==='public/predictor.mjs'?'engine/features.mjs':requested
    if(!moduleFiles.has(path))throw Error('Unexpected trainer module '+path)
    let file=text(path)
    if(path==='engine/portable.mjs'){
      file=replace(file,"import { readFileSync } from 'node:fs'",'')
      file=replace(file,"readFileSync(new URL('../LICENSE', import.meta.url), 'utf8')",JSON.stringify(text('LICENSE')))
    }
    return prefix+"'"+uri('text/javascript',bundled(file,path))+"'"
  })
}
export const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
// Large embedded images may exceed Chromium's limit for a single custom
// property. Keep the responsive gradient, and paint the original PNGs as
// ordinary background images underneath it. Each image is embedded once.
export function standaloneStyle(css){
  for(const name of ['pond-day','pond'])css=replace(css,'--pond:url(/art/'+name+'.png);','--pond:none;')
  css+='\nhtml:before{position:fixed;content:"";inset:0;z-index:-2;pointer-events:none;background:url(/art/pond-day.png) center/100% 100% no-repeat}'+
    'html[data-theme=dark]:before{background-image:url(/art/pond.png)}'+
    '@media(max-aspect-ratio:3/2){html:before{background-size:cover;background-position:44% center}}'
  return css.replace(/url\((\/[^)]+)\)/g,(_,path)=>'url('+asset(path)+')')
}
export function offline(){
  // A classic blob worker works from file: even where module workers
  // refuse cross-origin imports from a local or opaque origin.
  const worker=['"use strict";',...[
    ['features','core'],['examples','shuffle,validate,checkRows,splitRows'],
    ['training','train,encodeSplit,calibrate,hardCases,better,assess'],['teach','teach,teachSplit,portableResult'],['gpu-teach','teachGpu']
  ].map(([name,exports])=>{
    const body=text('engine/'+name+'.mjs')
      .replace(/^import .+$/gm,'').replace(/^export \{better\}$/gm,'').replace(/^export /gm,'')
    return 'const {'+exports+'}=(()=>{\n'+body+'\nreturn {'+exports+'}})();'
  }),text('public/teach-worker.mjs').replace(/^import .+$/gm,'')].join('\n')
  let main=text('public/teach.mjs')
  main=replace(main,"new Worker('/teach-worker.mjs',{type:'module'})",
    "(()=>{const url=URL.createObjectURL(new Blob(["+JSON.stringify(worker)+"],{type:'text/javascript'}));try{return new Worker(url)}finally{URL.revokeObjectURL(url)}})()")
  main=replace(main,"import('./play-echo.mjs').then(m=>m.mount($('echo'))).catch(()=>{})",
    "document.getElementById('echo').classList.add('float')")
  main=replace(main,"'/art/spyrm.svg'","'"+asset('/art/spyrm.svg')+"'")
  main=replace(main,"'/art/spyrm-ink.svg'","'"+asset('/art/spyrm-ink.svg')+"'")
  main+="\nimport {portable} from '../engine/portable.mjs'\n"
  main+="\n"+text('public/teach-save.mjs')
  const css=standaloneStyle(['playground','regional','teach'].map(name=>text('public/'+name+'.css')).join('\n'))
  let html=text('public/teach.html')
  const policy="default-src 'none'; base-uri 'none'; form-action 'none'; connect-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; script-src data:; worker-src blob:"
  html=replace(html,'<meta charset="utf-8">','<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="'+policy+'">')
  html=html.replace(/<link rel="(?:preload|stylesheet)"[^>]*>\n/g,'')
    .replace(/(href|src)="(\/art\/[^"]+)"/g,(_,key,path)=>key+'="'+asset(path)+'"')
  html=replace(html,'src="/appearance.js"','src="'+uri('text/javascript',read('public/appearance.js'))+'"')
  html=replace(html,'src="/teach.mjs"','src="'+uri('text/javascript',bundled(main,'public/teach.mjs'))+'"')
  html=replace(html,'</head>','<style>'+css+'\n@keyframes drift{to{transform:translateY(-7px) rotate(-3deg)}}@media(prefers-reduced-motion:no-preference){.float img{animation:drift 3.5s ease-in-out infinite alternate}} .credits{margin:24px auto;color:var(--muted);max-width:78ch;font-size:14px}.credits pre{white-space:pre-wrap;overflow-wrap:anywhere}</style></head>')
  html=replace(html,'<a href="/library" class="book-entry" aria-label="Echo Library" title="Echo Library"><i data-ic="book"></i><span>Library</span></a>','')
  html=html.replaceAll('href="/"','href="#main-content"')
  html=replace(html,'<a href="/playground.html" data-text="title">Playground</a>','<span class="local"><span data-text="offline">Offline</span> · v'+JSON.parse(text('package.json')).version+'</span>')
  html=replace(html,'<span data-text="lab"></span>','<span data-text="teach"></span>')
  html=replace(html,'<div id="echo"', '<button id="pause-school" type="button" aria-pressed="false" hidden></button><div id="echo"')
  html=replace(html,'<button id="save">','<button id="save-tool" class="train"><span data-text="download"></span> HTML</button>\n    <button id="save">')
  const notices=['LICENSE','engine/LICENSE',...['TASA-Orbiter','Commit-Mono','Noto-Sans-CJK'].map(font=>'public/fonts/OFL-'+font+'.txt')]
  const credit=notices.map(file=>text(file)).join('\n').replaceAll('&','&amp;').replaceAll('<','&lt;')
  html=replace(html,'</main>','<details class="credits"><summary>Spyrm · MIT / SIL OFL</summary><pre>'+credit+'</pre></details></main>')
  if(/(?:src|href)="(?!data:|#)/i.test(html))throw Error('External resource in offline trainer')
  return Buffer.from(html)
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const bytes=offline()
  writeFileSync(process.argv[2]||'spyrm-offline.html',bytes)
  console.log(bytes.length+' bytes · '+digest(bytes))
}
