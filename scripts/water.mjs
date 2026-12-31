// SPDX-License-Identifier: MIT
// Rebuild the light field with "node scripts/water.mjs". Trace sunlight
// through two superimposed sets of waves onto a shallow pool floor.
import {deflateSync,crc32} from 'node:zlib'
import {writeFileSync} from 'node:fs'
const W=2048,H=896
let seed=274
const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
const clamp=v=>Math.min(1,Math.max(0,v))
const smooth=v=>clamp(v)**2*(3-2*clamp(v))
const {sin,cos}=Math
const wave=Array.from({length:21},(_,i)=>{
  const a=i*2.387+random()*.7,k=(.013+.006*i)*(.9+random()*.2)
  return [k*cos(a),k*sin(a),random()*6.28,.41/k]
})
const light=new Float32Array(W*H)
const margin=110
for(let y=-margin;y<H+margin;y+=.5){
  const row=wave.map(([u,v,p,a])=>[u,y*v+p,a*u/Math.hypot(u,v),a*v/Math.hypot(u,v)])
  for(let x=-margin;x<W+margin;x+=.5){
    let fx=x,fy=y
    for(let i=0;i<row.length;i++){
      const w=row[i],f=cos(x*w[0]+w[1])
      fx+=f*w[2];fy+=f*w[3]
    }
    if(fx<0||fy<0||fx>=W-1||fy>=H-1)continue
    const offset=(fy|0)*W+(fx|0),a=fx%1,b=fy%1
    light[offset]+=(1-a)*(1-b)
    light[offset+1]+=a*(1-b)
    light[offset+W]+=(1-a)*b
    light[offset+W+1]+=a*b
  }
}
const blur=(pixels,r,dx,dy,width,height)=>{
  const out=new Float32Array(pixels.length)
  for(let j=0;j<height;j++){
    const read=x=>pixels[j*dy+Math.max(0,Math.min(x,width-1))*dx]
    let sum=0
    for(let i=-r;i<=r;i++)sum+=read(i)
    for(let x=0;x<width;x++){
      out[j*dy+x*dx]=sum/(2*r+1)
      sum+=read(x+1+r)-read(x-r)
    }
  }
  return out
}
const smear=(field,r)=>blur(blur(field,r,1,W,W,H),r,W,1,H,W)
const middle=smear(smear(light,2),2),wide=smear(smear(middle,10),10)
function render(night){
const raw=Buffer.alloc((3*W+1)*H)
for(let i=0;i<W*H;i++){
  const x=(i%W)/W,y=(i/W|0)/H
  const u=x+.057*sin(4.1*y+2.4)+.04*cos(7*y+1)
  const depth=smooth((u-.18)*1.06)
  const far=smooth(.68*x+.69*y-.31)
  const surf=(light[i]*.3+middle[i]*.7)/4
  const diffuse=wide[i]/4-.96
  const ray=clamp(.07*surf**1.36+.13*diffuse)
  const hue=night?[8-4*depth,23+21*depth+12*far,43+35*depth+14*far]:[232-119*depth-64*far,250-18*depth-31*far,248-12*depth+4*far]
  const shimmer=(1-Math.exp(-ray*1.15))*(.18+.75*depth)
  for(let c=0;c<3;c++){
    const v=hue[c]+shimmer*(night?[7,77,85][c]:(282-hue[c]))+diffuse*(night?(c?4:1):(c?3:9))
    raw[(i/W|0)+1+3*i+c]=Math.round(255*clamp(v/255))
  }
}
const int=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b}
function chunk(tag,bytes){
  const data=Buffer.concat([Buffer.from(tag),bytes])
  return Buffer.concat([int(bytes.length),data,int(crc32(data))])
}
const file=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
  chunk('IHDR',Buffer.concat([int(W),int(H),Buffer.from([8,2,0,0,0])])),
  chunk('IDAT',deflateSync(raw,{level:9})),chunk('IEND',Buffer.alloc(0))])
writeFileSync(new URL(night?'../public/art/lagoon-night.png':'../public/art/lagoon.png',import.meta.url),file)
}
render(false)
render(true)
