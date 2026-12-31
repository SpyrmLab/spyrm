// Preference storage can be unavailable or read-only in privacy modes.
// Keep those changes for the current page even when persistence fails.
{
  const temporary=new Map()
  globalThis.spyrmPrefs={
    read(key){
      if(temporary.has(key))return temporary.get(key)
      try{return localStorage.getItem(key)}catch{return null}
    },
    write(key,value){
      try{localStorage.setItem(key,value);temporary.delete(key)}
      catch{temporary.set(key,value)}
    }
  }
}

// Resolve the saved appearance before the first paint.
{
  const mode=globalThis.spyrmPrefs?.read('theme')||'dark'
  const dark=mode==='dark'||mode!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches
  document.documentElement.dataset.theme=dark?'dark':'light'
  document.querySelector('[name="theme-color"]').content=dark?'#060d18':'#f4fafb'
}

// The UI must remain reachable even if a module never loads.
{
  const root=document.documentElement
  root.dataset.opening='in'
  root.toggleAttribute('data-quiet',globalThis.spyrmPrefs?.read('calm')==='1'||matchMedia('(prefers-reduced-motion: reduce)').matches)
  const remove=()=>{
    clearTimeout(deadline)
    delete root.dataset.opening
    delete root.dataset.departure
    delete root.dataset.quiet
    document.getElementById('arrival')?.remove()
    document.removeEventListener('keydown',skip,true)
  }
  const skip=e=>{
    if(e.key==='Tab'||e.key==='Escape')remove()
  }
  const reveal=()=>{
    if(root.dataset.opening!=='in')return
    clearTimeout(deadline)
    root.dataset.opening='out'
    setTimeout(remove,root.dataset.departure?2100:450)
  }
  // A late data response should not cut straight from the ring to the
  // far side of the pool. Release pointer input as soon as the fade starts.
  const deadline=setTimeout(()=>root.dataset.departure?reveal():remove(),5000)
  document.addEventListener('keydown',skip,true)
  document.addEventListener('spyrm-ready',e=>{
    if(!root.dataset.opening)return
    if(e.detail?.failed||root.hasAttribute('data-quiet')||document.hidden){remove();return}
    // Allow one blink on a warm start. Slow starts have no extra hold.
    const wait=Math.max(0,(root.dataset.departure?1120:840)-performance.now())
    setTimeout(reveal,wait)
  },{once:true})
}

// Keep keyboard entry independent of the data connection and the route hash.
document.addEventListener('DOMContentLoaded',()=>{
  const jump=document.querySelector('.jump-main'),main=document.getElementById('main-content')
  if(!jump||!main)return
  const labels={
    en:'Skip to main content',es:'Ir al contenido principal',fr:'Aller au contenu principal',
    de:'Zum Hauptinhalt',pt:'Ir para o conteúdo principal',ja:'メインコンテンツに移動',
    ko:'본문 바로가기',zh:'跳到主要内容',id:'Langsung ke konten utama'
  }
  const translate=()=>{jump.textContent=labels[document.documentElement.lang.split('-')[0]]||labels.en}
  translate()
  new MutationObserver(translate).observe(document.documentElement,{attributes:true,attributeFilter:['lang']})
  jump.addEventListener('click',e=>{
    e.preventDefault()
    main.focus({preventScroll:true})
    main.scrollIntoView({block:'start',behavior:'instant'})
  })
},{once:true})

// Most visitors never open this picker. Warm the small regional subsets
// only when the control is reached, before layout needs a new script.
// On a metered connection the browser loads just the selected face.
if(document.fonts?.load){
  let prepared=false
  const prepare=event=>{
    if(prepared||event.target?.id!=='language')return
    const link=globalThis.navigator?.connection
    if(link?.saveData||['2g','slow-2g'].includes(link?.effectiveType))return
    prepared=true
    for(const [key,text] of [['JP','学習'],['KR','학습'],['SC','训练']])
      document.fonts.load('500 14px "Spyrm UI '+key+'"',text).catch(()=>{})
  }
  document.addEventListener('pointerdown',prepare,{capture:true,passive:true})
  document.addEventListener('focusin',prepare)
}
