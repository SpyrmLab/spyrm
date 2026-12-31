// SPDX-License-Identifier: MIT
// The collection is a field guide. Plates share the same inks but have different
// washes, contours and stippling. Everything here is drawn from local constants.
const ink='#061831', blue='#134bef', sea='#009bbd', teal='#00ced0'
const foam='#ecfffc', lime='#b5fa29'
const repeat=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('')
const rounded=x=>Math.round(x*10)/10
const point=(x,y)=>rounded(x)+' '+rounded(y)
const shape=(d,fill,stroke='none',width=1,opacity=1)=>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" opacity="${opacity}"/>`
const pen=(d,color,width=1,opacity=1)=>shape(d,'none',color,width,opacity)
const dot=(x,y,r,c,a=1)=>`<circle cx="${rounded(x)}" cy="${rounded(y)}" r="${rounded(r)}" fill="${c}" opacity="${a}"/>`
const group=(transform,content)=>`<g transform="${transform}">${content}</g>`
const clip=(id,d,content)=>`<clipPath id="${id}"><path d="${d}"/></clipPath><g clip-path="url(#${id})">${content}</g>`
const wash=(id,colors,x=.4)=>`<linearGradient id="${id}" x2="${x}" y2="1">${colors.map((c,i)=>
  `<stop offset="${i/(colors.length-1)}" stop-color="${c}"/>`).join('')}</linearGradient>`
const spot=(x,y,r)=>dot(x,y,r,ink)+dot(x+.2*r,y-.18*r,.55*r,lime)+dot(x+.32*r,y-.25*r,.32*r,ink)+dot(x+.4*r,y-.45*r,r*.15,'white')

// The return arm of each tapered stroke follows the central curve to a fine tip.
function thread(x,y,p,q,u,v,endX,endY,w,color) {
  return shape(`M${point(x,y)}C${point(p,q)} ${point(u,v)} ${point(endX,endY)}C${point(u,v-.35*w)} ${point(p,q-w)} ${point(x,y-w)}Z`,color)
}

// The logarithmic whorl determines both the shell outline and each growth line.
function nautilus() {
  function coil(t,scale=1) {
    const r=122*scale*Math.exp(-.158*t)
    return point(157+Math.cos(t+.57)*r,91+Math.sin(t+.57)*r)
  }
  const turn=(t,len,count)=>repeat(count,i=>'L'+coil(t+len*(i+1)/count))
  const shell='M'+coil(0)+turn(0,5.7,104)+'Q206 134 245 144Z'
  const mantle='M190 78C212 51 252 44 276 80C263 80 264 93 278 108C259 107 256 134 230 150L203 120Z'
  const ribs=repeat(74,i=>{
    const t=.042+i*.231
    const line=`M${coil(t)}Q${coil(t+.2,.85)} ${coil(t-.045,.53)}`
    return shape(line+`Q${coil(t+.24,.74)} ${coil(t+.14,.98)}L${coil(t+.13)}Z`,i%6===4?teal:blue)+
      pen(`M${coil(t+.04)}Q${coil(t+.27,.85)} ${coil(t+.03,.43)}`,ink,i<24 ? .84 : .45,.83)+
      pen(`M${coil(t+.18)}Q${coil(t+.26,.89)} ${coil(t+.14,.76)}`,ink,.52,.71)
  })
  const arms=repeat(13,i=>{
    const t=i/12,x=223+17*Math.sin(t*3),y=86+53*t
    return thread(x,y,283+t*29,28+t*143,287+20*t,157*t+110,354-53*t,43+140*t+11*Math.sin(2.4*i),2+i*.31,[sea,ink,blue,teal][i%4])
  })
  return arms+
    shape('M175 77Q229 35 259 78C268 118 253 152 257 157Q249 169 201 168L164 128Z',ink)+
    shape(mantle,'url(#skin)',ink,1.65)+clip('hood',mantle,
      repeat(19,i=>pen(`M${200+4*i} 43q-23 37 15 76`,foam,1,.63))+
      repeat(38,i=>dot(209+i*27%67,53+i*19%41,1+i%3*.53,ink,.77)))+
    shape('M192 103Q222 76 246 89L268 115Q258 116 248 137Q202 136 192 103Z',sea,ink,1.2)+
    shape('M219 106Q243 76 253 99L254 113Q243 124 219 106Z',foam,ink,1.4)+
    spot(241,104,9.7)+
    shape('M211 125C249 145 265 99 295 118C315 133 321 116 336 112C323 119 315 138 295 124C274 109 239 166 211 136Z',teal,ink,.8)+
    shape('M256 108C268 86 298 94 313 80Q326 63 340 77Q327 66 316 84C296 101 272 93 254 115Z',blue)+
    shape('M224 136Q280 129 285 151C304 189 324 156 347 169C326 160 306 194 282 154Q270 136 221 143Z',ink)+
    shape(shell,'url(#shell)',ink,2)+
    clip('whorl',shell,ribs+pen('M'+coil(.02)+turn(.02,17.7,275),ink,1.2)+
      repeat(8,i=>pen('M'+coil(.2,.96-i*.013)+repeat(64,k=>'L'+coil(.2+k*.036,.96-i*.013)),ink,.55,.5)))+
    pen('M'+coil(0)+turn(0,6.1,101),ink,1.8)+
    shape('M205 90Q220 145 257 157Q227 163 208 143Q187 120 205 90Z','url(#skin)',ink,1.6)+
    repeat(8,i=>pen(`M${203+i*1.8} ${111+i*4}Q${198+i*2} 138 ${225+i*2} 155`,foam,.85,.72))+
    dot(157,91,5.2,ink)+dot(156,90,2.2,teal)
}

// Jellyfish with fine marginal tentacles behind a pleated set of oral arms.
function jelly() {
  const bell='M-86 0C-83 -56 -49 -91 0 -91C48 -91 84 -57 86 0Q64 -18 0 -16Q-53 -20 -86 0Z'
  const rim='M-86 0C-62 -30 61 -31 86 0C64 22 -56 27 -86 0Z'
  const tendrils=repeat(25,i=>{
    const x=i*6.7-81
    return pen(`M${rounded(x)} 0C${rounded(x+35*Math.sin(i))} ${55+i%7} ${rounded(x*.7-69)} ${45+(i*41)%68} ${rounded(-132+x*.6)} ${98+i*37%68}`,[blue,ink,sea,teal][i%4],.6+i%4*.28,.85)
  })
  const arms=repeat(5,i=>{
    const at=(t,side)=>{
      const fold=.78+.26*Math.cos(29*t+i)+.26*Math.sin(77*t)
      const w=(10+i%3*2)*(1-t)*fold
      const x=(i-2)*27*(1-.5*t)-t*t*(98+i*15)+Math.sin(15*t+i*2)*8
      return point(x+side*w,(111+i*10)*t+side*w*t*1.5+7*Math.sin(t*6.28+i))
    }
    const edge=s=>repeat(56,j=>'L'+at((s>0?j+1:55-j)/56,s))
    return shape('M'+at(0,1)+edge(1)+edge(-1)+'Z',[teal,blue,sea,ink,teal][i],ink,.7)+
      pen('M'+at(0,.27)+repeat(55,j=>'L'+at((j+1)/56,.27)),foam,1.3,.83)+
      repeat(11,k=>pen('M'+at(k/12,-.85)+'Q'+at((k+.4)/12,.05)+' '+at(k/12,.87),foam,.8,.7))
  })
  const canals=repeat(15,i=>{
    const t=i/14*2-1,x=84*t
    return shape(`M${rounded(t*22)} -91Q${rounded(81*t)} -83 ${rounded(x)} 0Q${rounded(90*t+12)} -83 ${rounded(t*22)} -91`,i%4===3?foam:blue,ink,.4,.71)
  })
  return group('translate(245 111) rotate(28)',
    tendrils+shape(rim,ink)+arms+
    shape(bell,'url(#medusa)',ink,1.8)+
    clip('dome',bell,canals+
      repeat(8,i=>pen(`M-90 ${-i*3}C-52 ${-27-i*4} 54 ${-26-i*4} 90 ${-i*3}`,ink,.73,.76))+
      repeat(85,i=>dot((i*43)%169-84,-89+i*37%78,.6+i%4*.54,foam,.87))+
      repeat(4,i=>shape(`M${i*18-38} -43q-6 -25 9 -26q10 1 3 14q1 -13 -6 -9q-7 2 -6 21`,lime)))+
    shape('M-85 0Q0 -43 85 0Q0 -27 -85 0Z',ink)+
    repeat(15,i=>{
      const x=i*11.25-84,y=-19+18*(x*x/7056)
      return shape(`M${point(x,y)}l5 -6 7 ${rounded(6+.055*x)}q-2 13 -12 0`,i%7===2?lime:teal,ink,1)
    })+
    pen('M-57 -61Q-33 -94 12 -87',foam,2,.8)+
    repeat(9,i=>dot(-55+i*13,6+8*Math.sin(i*.43),1.3,i%3?foam:lime)))
}

// A shoal of spots follows the sweep of the ray's wings. The far fin folds over.
function ray() {
  const back='M-24 -37C-68 -27 -107 -18 -157 -40C-118 -5 -131 27 -39 29Q-15 31 -4 47L6 47Q21 32 37 29C110 18 122 -17 151 -32C96 -15 69 -35 24 -37Q0 -48 -24 -37Z'
  const tail='M-2 34Q1 100 47 100C77 101 115 90 149 112Q122 86 55 96C22 100 7 78 5 34Z'
  const wing=sign=>group('scale('+sign+' 1)',
    shape('M16 -35C43 -8 60 -7 125 -29C77 -17 69 -34 16 -35Z',teal)+
    shape('M20 -34Q53 -20 92 -23C60 -27 34 -44 20 -34',foam)+
    shape('M14 37C51 15 50 21 133 -14L108 23L41 32Z',teal)+
    repeat(13,i=>pen(`M${33+i*5} -5q7 ${31-i} ${26+i*3} ${34-i*3}`,ink,.65,.63))+
    repeat(68,i=>{
      const x=17+(i*47)%111
      const y=17*Math.cos(i*5.32)*(1-x/194)-x*.097
      return dot(x,y,1.15+Math.sin(i*.4)*.79,i%34?foam:lime,.93)
    }))
  const horn=sign=>group('scale('+sign+' 1)',
    shape('M8 -38C21 -50 10 -55 9 -61Q25 -51 23 -35L12 -27Z',blue,ink,1.5)+
    shape('M9 -61Q22 -54 18 -43L14 -36Q19 -48 9 -61Z',teal)+
    spot(22,-34,4.4))
  return group('translate(197 107) rotate(-17)',
    shape(tail,ink)+pen('M1 41Q3 90 34 96',blue,2)+
    shape(back,'url(#skin)',ink,1.8)+clip('ray',back,wing(1)+wing(-1)+
      shape('M-17 -40C-22 -4 -6 19 0 43Q21 -2 15 -40Z',blue)+
      repeat(21,i=>dot(14*Math.cos(i*2.15),-28+i*2.85,i%4*.47+.57,foam))+
      pen('M0 -29Q7 -4 0 37',teal,1.8))+
    pen(back,ink,1.8)+
    shape('M-157 -40Q-127 -33 -89 -25L-109 -11Z',blue,ink,1.3)+
    shape('M107 -17Q125 -14 151 -32Q119 -26 92 -26Z',foam,ink,1.45)+
    shape('M-12 21Q-20 37 -9 46L0 42L10 46Q17 35 12 21L0 38Z',ink)+
    shape('M0 25Q4 29 5 49L0 44Z',teal,ink,.8)+
    horn(-1)+horn(1)+
    shape('M-17 -39Q0 -49 17 -39Q0 -34 -17 -39',ink)+
    pen('M-12 -40Q0 -44 12 -40',foam,1.4))
}

// A fluted scallop for collections brought in by the user.
function scallop() {
  const ribs=repeat(21,i=>group(`rotate(${(i-10)*7.25})`,
    shape('M0 0Q-5 -23 -8 -57Q0 -69 8 -57Q5 -22 0 0Z',i%4===1?'url(#skin)':'url(#shell)',ink,.52)+
    pen('M0 -7Q-1 -44 -3 -58M2 -13Q3 -36 4 -57',blue,.5)+
    repeat(4,j=>dot(-1.3,-46-j*3, .42+.11*j, i%4===1?lime:blue,.9))))
  return group('translate(199 181) rotate(10) scale(2.36)',
    shape('M-23 -11L-24 0Q0 5 24 0V-12Z',teal,ink,.7)+ribs+
    repeat(9,i=>pen(`M${-24-i*3.7} ${-8-i*1.1}Q0 ${-37-i*6.6} ${24+i*3.7} ${-8-i*1.1}`,ink,.28,.64)))
}

const pigment='<defs>'+wash('skin',[teal,sea,blue,ink])+wash('shell',[foam,'#d1f6ef','#82e6eb',teal])+
  wash('medusa',[foam,teal,sea,blue])+wash('fin',[blue,sea,teal,foam])+'</defs>'

function current() {
  // A few ripples and air bubbles, leaving a wide strip of negative space.
  return repeat(6,i=>pen(`M-4 ${145+i*4}C64 ${135+i*5} 72 ${187+i*4} 150 ${179+i*3}S316 ${38+i*4} 404 ${49+i*5}`,sea,.75,.21))+
    [[67,47,4.4],[56,93,2],[308,51,3.5],[347,135,4.4],[284,189,1.6],[69,184,3],[317,32,1.5]].map(
      ([x,y,r])=>`<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${sea}" stroke-width="1.1" opacity=".64"/>`+
      dot(x-r*.4,y-r*.38,r*.23,'white')).join('')
}

// Isolate all gradients and clipping paths inside the image document. Cache the
// finished image so that repeated model rows can share a single decoded icon.
const images=new Map()
function image(draw,className,bounds) {
  if(!images.has(draw)){
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${bounds}" fill="none" stroke-linecap="round" stroke-linejoin="round">${pigment}${draw()}</svg>`
    const src='data:image/svg+xml,'+encodeURIComponent(svg)
    images.set(draw,`<img alt="" class="${className}" src="${src}" draggable="false">`)
  }
  return images.get(draw)
}
const streams=encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 225">'+current()+'</svg>')
export function datasetArt(id) {
  const [draw,label]=id==='tools' ? [nautilus,'nautilus'] : id==='inbox' ? [jelly,'jelly'] :
    id==='travel' ? [ray,'ray'] : [scallop,'scallop']
  return '<span class="gp-specimen gp-'+label+'" aria-hidden="true" style="background-image:url(data:image/svg+xml,'+streams+')">'+
    image(draw,'marine','0 0 400 225')+'</span>'
}

// Small natural-history marks for the five training methods.
function fish() {
  return group('rotate(-12 36 32)',
    shape('M44 31L64 16Q60 33 65 46L44 38Z',teal,ink,1.5)+
    shape('M8 30Q23 5 45 6Q36 14 52 31Q39 57 20 47Z',blue,ink,1.55)+
    shape('M7 31Q15 21 28 21Q23 34 28 44Q17 44 7 31Z',teal,ink,1.4)+
    shape('M33 10Q27 32 38 46Q34 48 31 48Q21 27 33 10M39 13Q35 27 45 41L41 44Q31 25 39 13',foam)+
    shape('M23 35Q33 34 39 57Q27 49 23 35Z',sea,ink,1.2)+spot(18,30,4))
}

function star() {
  return group('translate(36 32) rotate(18)',
    repeat(5,i=>group('rotate('+(i*72)+')',
      shape('M-10 -8Q-6 -10 -3 -25Q0 -35 4 -24Q6 -11 10 -8L0 5Z','url(#skin)',ink,1.3)+
      pen('M-1 -6Q-3 -9 0 -25',foam,1.3)+
      repeat(4,j=>dot(3,-8-j*4,1.2-j*.13,lime))))+
    dot(0,0,8,blue)+dot(0,0,4,teal)+dot(0,0,1.4,ink))
}

function shell() {
  return group('rotate(-21 36 32)',
    shape('M44 31Q60 43 62 55L31 54Q5 51 8 27Q11 4 37 6Q55 9 57 23Z','url(#shell)',ink,1.6)+
    pen('M55 21Q62 40 41 43C23 46 18 19 34 18C45 16 48 29 39 32Q29 35 33 26',blue,4.5)+
    repeat(11,i=>group(`rotate(${-156+24*i} 35 31)`,shape('M32 8Q33 15 37 19L36 7Z',ink)))+
    shape('M38 44Q49 44 54 39L61 54L48 53Z',teal,ink,1.3))
}

function squid() {
  return group('translate(35 31) rotate(29)',
    shape('M0 -29Q8 -16 20 -12Q17 -6 5 -9L-5 -9Q-16 -6 -20 -12Q-8 -16 0 -29','url(#skin)',ink,1.4)+
    repeat(5,i=>pen(`M${i*4-8} 6c${i-4} 9 ${i*3-13} 13 ${i*4-8} 21`,i%2?ink:sea,2.4))+
    shape('M0 -29Q20 12 0 10Q-20 12 0 -29Z','url(#fin)',ink,1.5)+
    pen('M0 -21V-4',foam,1.1)+spot(-7,4,4.75)+spot(7,4,4.75))
}

function medusa() {
  return group('translate(36 29) rotate(18)',
    repeat(7,i=>pen(`M${i*5-16} -2q8 8 0 14t-1 ${11+i*2%7}`,[ink,sea,blue][i%3],2))+
    shape('M-21 1C-20 -32 20 -32 21 1Q0 9 -21 1Z','url(#skin)',ink,1.55)+
    repeat(5,i=>pen(`M${i*2-4} -20Q${i*9-18} -18 ${i*9-18} 0`,foam,1.1))+
    repeat(7,i=>dot(i*6-18,3-i%2*2,2,i%3?teal:lime)))
}

export function modelArt(mode) {
  const draw=mode==='Words' ? fish : mode==='Pieces' ? star :
    mode==='Mixed' ? shell : mode==='LoRA' ? squid : medusa
  return image(draw,'gp-model','0 0 72 64')
}
