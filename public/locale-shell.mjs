// SPDX-License-Identifier: MIT
import {icons} from './icons.mjs'
import {languages,translate} from './play-text.mjs'

export function shell(copy,{initialLanguage}={}){
  const $=id=>document.getElementById(id)
  const lang=$('language'),theme=$('theme'),pref=globalThis.spyrmPrefs
  const t=key=>copy[key]?.split('|')[languages.indexOf(lang.value)]||translate(lang.value,key)
  const media=matchMedia('(prefers-color-scheme: dark)')
  function appearance(){
    const night=theme.value==='dark'||theme.value==='system'&&media.matches
    document.documentElement.dataset.theme=night?'dark':'light'
    document.querySelector('meta[name="theme-color"]').content=night?'#060d18':'#f4fafb'
    $('home').querySelector('img').src=night?'/art/spyrm.svg':'/art/spyrm-ink.svg'
  }
  function localize(){
    const code=lang.value
    document.documentElement.lang=code==='zh'?'zh-CN':code==='pt'?'pt-BR':code
    $('short').textContent=code==='zh'?'简中':code.toUpperCase()
    for(const el of document.querySelectorAll('[data-text]'))el.textContent=t(el.dataset.text)
    for(const el of document.querySelectorAll('[data-label]'))el.setAttribute('aria-label',t(el.dataset.label))
    for(const el of document.querySelectorAll('[data-hint]'))el.placeholder=t(el.dataset.hint)
    for(const id of ['language','theme'])$(id).setAttribute('aria-label',t(id))
    window.dispatchEvent(new Event('spyrm-language'))
  }
  lang.value=languages.includes(initialLanguage)?initialLanguage:pref?.read('language')||'en'
  theme.value=pref?.read('theme')||'dark'
  if(!lang.value)lang.value='en'
  if(!theme.value)theme.value='dark'
  lang.onchange=()=>{pref?.write('language',lang.value);localize()}
  theme.onchange=()=>{pref?.write('theme',theme.value);appearance()}
  media.addEventListener('change',appearance)
  icons()
  appearance()
  localize()
  const calm=pref?.read('calm')==='1'
  document.body.classList.toggle('calm',calm)
  if($('echo')&&!calm)
    import('./play-echo.mjs').then(m=>m.mount($('echo'))).catch(()=>{})
  document.dispatchEvent(new CustomEvent('spyrm-ready'))
  return {t,lang,$}
}
