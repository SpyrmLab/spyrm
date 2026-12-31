// SPDX-License-Identifier: MIT
// Only the application shell and authored UI strings are localized.
// Model inputs, user-provided names, predictions and labels are data.
const $=id=>document.getElementById(id)
import {liveText} from './lang/live.mjs'
const languages={
  en:async()=>({default:{}}),es:()=>import('./lang/es.mjs'),fr:()=>import('./lang/fr.mjs'),
  de:()=>import('./lang/de.mjs'),pt:()=>import('./lang/pt.mjs'),ko:()=>import('./lang/ko.mjs'),
  id:()=>import('./lang/id.mjs'),ja:()=>import('./lang/ja.mjs'),zh:()=>import('./lang/zh.mjs')}
const pref=typeof document==='undefined'?'en':globalThis.spyrmPrefs?.read('language')
let current=Object.hasOwn(languages,pref)?pref:'en'
let dict=(await languages[current]()).default
const locales={en:'en-US',es:'es-ES',fr:'fr-FR',de:'de-DE',pt:'pt-BR',ko:'ko-KR',id:'id-ID',ja:'ja-JP',zh:'zh-CN'}
export function locale(){return locales[current]}
export function t(key,...values){
  if(key==='Replayed {0} hard examples'&&Number(values[0])===1)return t('Replayed one hard example')
  const value=Object.hasOwn(dict,key)?dict[key]:liveText(current,key)
  return values.length?value.replace(/\{(\d+)\}/g,(_,i)=>String(values[i])):value
}
export function number(n){return n.toLocaleString(locale())}
const formats=[
 [/^Epoch (\d+) · batch (\d+) of (\d+)$/,'Epoch {0} · batch {1} of {2}'],
 [/^(.+) checkpoint saved locally$/,'{0} checkpoint saved locally'],
 [/^(\d+) of (\d+) correct · (\d+) held for review$/,'{0} of {1} correct · {2} held for review'],
 [/^Selected (\w+) · epoch (\d+)$/,'Selected {0} · epoch {1}'],
 [/^Replayed (\d+) hard examples$/,'Replayed {0} hard examples'],
 [/^(\w+) · epoch (\d+) · (.+) validation$/,'{0} · epoch {1} · {2} validation'],
 [/^Reserved (\d+) examples for testing$/,'Reserved {0} examples for testing'],
 [/^(\d+) examples · (\d+) labels checked$/,'{0} examples · {1} labels checked'],
 [/^Kept (\d+) of (\d+) new examples after validation$/,'Kept {0} of {1} new examples after validation']
]
export function eventText(text){
  if(/^Starting (Words|Pieces|Mixed)$/.test(text))return t('Starting')+' · '+t(text.slice(9))
  for(const [pattern,key] of formats){
    const match=pattern.exec(text)
    if(match)return t(key,...match.slice(1).map(v=>t(v)))
  }
  return t(text)
}

// Register the fixed shell once. Dialogs get their own short-lived bindings.
function bindings(root){
  const out=[]
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT)
  for(let n=walker.nextNode();n;n=walker.nextNode()){
    const raw=n.data,key=raw.trim()
    if(!key||n.parentElement.closest('pre,textarea,script,svg,[translate=no],td,#truth,#question,#run-description,#topic,#observation,#ds,#chatlog,.rec b'))continue
    out.push(()=>{n.data=raw.replace(key,()=>t(key))})
  }
  for(const el of root.querySelectorAll('[aria-label],[title],[placeholder]')){
    for(const attr of ['aria-label','title','placeholder']){
      const key=el.getAttribute(attr)
      if(key&&!['question','name'].includes(el.id))out.push(()=>el.setAttribute(attr,t(key)))
    }
  }
  return ()=>out.forEach(fn=>fn())
}
export function translateDialog(el){bindings(el)()}
export function preferences(rerender){
  const html=document.documentElement
  const shell=bindings(document.body)
  const dark=matchMedia('(prefers-color-scheme: dark)')
  const language=$('language'),theme=$('theme')
  theme.value=globalThis.spyrmPrefs?.read('theme')||'dark'
  const updateTheme=()=>{
    const on=theme.value==='dark'||theme.value==='system'&&dark.matches
    html.dataset.theme=on?'dark':'light'
    document.querySelector('[name="theme-color"]').content=on?'#060d18':'#f4fafb'
    for(const img of document.querySelectorAll('.logo img,.word img'))img.src=on?'/art/spyrm.svg':'/art/spyrm-ink.svg'
    document.dispatchEvent(new Event('palettechange'))
  }
  function updateLanguage(){
    html.lang=locale()
    language.value=current
    $('locale-short').textContent=current==='zh'?'简中':current.toUpperCase()
    shell()
    document.title='Spyrm · '+t('Lab')
    document.dispatchEvent(new Event('languagechange'))
  }
  theme.onchange=()=>{
    globalThis.spyrmPrefs?.write('theme',theme.value)
    updateTheme()
  }
  dark.addEventListener('change',updateTheme)
  language.onchange=async()=>{
    const value=language.value
    const pack=await languages[value]()
    if(language.value!==value)return
    current=value;dict=pack.default
    globalThis.spyrmPrefs?.write('language',current)
    updateLanguage()
    rerender()
  }
  updateTheme()
  updateLanguage()
}
