// SPDX-License-Identifier: MIT
// Build-time, public values only. Never derive links from the Host header.
export const pages=Object.freeze({
  'studio.html':'/studio.html','results.html':'/results.html','market.html':'/market.html',
  'library.html':'/library','live.html':'/','pass.html':'/pass.html','research.html':'/research.html','playground.html':'/playground.html',
  'read.html':'/read.html','teach.html':'/teach.html','source.html':'/source/'
})

export function identity({origin='',x=''}={}){
  if(typeof origin!=='string'||typeof x!=='string')throw Error('Expected plain text identity fields.')
  const host=origin.replace(/\/$/,'').toLowerCase()
  if(origin&&(!/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/u.test(host)||
    host.length>261||new URL(host).origin!==host))throw Error('Use the HTTPS origin without a path, query or port.')
  const handle=x.replace(/^(?:@|https:\/\/x\.com\/)/,'')
  if(x&&!/^[a-zA-Z0-9_]{1,15}$/u.test(handle))throw Error('Use a single X handle or profile URL.')
  return {origin:host,x:handle}
}

export function decorate(text,file,config){
  const {origin,x}=identity(config)
  if(!Object.hasOwn(pages,file))throw Error('Unexpected page.')
  const title=/<title>([^<>]+)<\/title>/.exec(text)?.[1]
  const description=/<meta name="description" content="([^"]+)">/.exec(text)?.[1]
  if(!title||!description)throw Error('Missing page metadata for '+file)
  if(x)text=text.replace('<!-- profile -->','<a class="profile" href="https://x.com/'+x+'" rel="noopener noreferrer">X · @'+x+'</a>')
  else text=text.replace('<!-- profile -->','')
  if(!origin)return text
  const page=origin+pages[file],image=origin+'/art/share.png'
  const tags=[
    ['link','canonical',page],['property','og:url',page],['property','og:type','website'],
    ['property','og:site_name','Spyrm'],['property','og:title',title],['property','og:description',description],
    ['property','og:image',image],['property','og:image:width','1200'],['property','og:image:height','630'],
    ['property','og:image:alt','Echo, the blue Spyrm swimmer with green eyes. Watch six agents train and test language models.'],
    ['name','twitter:card','summary_large_image'],['name','twitter:image',image],
    ['name','twitter:title',title],['name','twitter:description',description]
  ]
  if(x)tags.push(['name','twitter:site','@'+x])
  const insert=tags.map(([type,key,value])=>type==='link'?'<link rel="'+key+'" href="'+value+'">':
    '<meta '+type+'="'+key+'" content="'+value+'">').join('\n')
  return text.replace(/^<meta property="og:(?:title|description)"[^\n]*\n/gm,'').replace('</head>',insert+'\n</head>')
}

export function indexes(origin){
  const base=identity({origin}).origin
  if(!base)return {robots:'User-agent: *\nDisallow: /\n',map:null}
  const urls=Object.values(pages).map(path=>'  <url><loc>'+base+path+'</loc></url>')
  return {
    robots:'User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: '+base+'/sitemap.xml\n',
    map:'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+urls.join('\n')+'\n</urlset>\n'
  }
}
