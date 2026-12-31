// SPDX-License-Identifier: MIT
// Shared, CSS-pixel flight path for the smaller pools and page margins.
// No layout reads, timers or per-frame buffers. The same clock drives
// the bodies, fin strokes and turns, including on a 120 Hz display.
const {sin,cos,min,max,exp,hypot}=Math
const clamp=(x,a,b)=>max(a,min(b,x))
const delay=[.54,1.02,1.49,1.96,2.48,0]
const sizes=[.36,.32,.31,.34,.3,1]
export const ease=x=>{x=clamp(x,0,1);return x*x*(3-2*x)}
export function currentPath(){
  const poses=delay.map((_,i)=>({x:0,y:0,size:0,vx:0,vy:0,phase:i*1.89,focus:i===5?1:0}))
  let time=0,started=false
  function step(dt,box){
    const {left,top,width:w,height:h}=box
    const span=min(w,h),long=max(w,h)
    // On a long bank follow a lazy S instead of spinning in a tight ring.
    const vertical=ease((h/w-.85)/1.3)
    const small=ease((92-span)/76)
    const size=min(205,span*(.64+small*.29),long*.49)
    const speed=clamp(330/long,.37,.91)*(1-.22*small*vertical)
    time+=dt*speed
    for(let i=5;i>=0;i--){
      const p=poses[i],offset=delay[i]
      const phase=time+.16*sin(.71*time)-offset*(.83-.32*vertical+.06*sin(.46*time))
      const wave=phase+.17*sin(phase*1.36)
      const local=phase*1.72+p.phase
      // Let each child break away briefly, then join its own place in
      // the wake. The outer turns slow down before the next tail kick.
      const wander=i===5?0:(.19+.48*ease((sin(.69*time+i*2.2)-.21)*1.35))*(1-.51*vertical)
      const along=.83*sin(wave)+.12*sin(2.17*phase+.4)
      const across=.72*cos(wave)+.23*sin(phase*2.62+.8)
      const winding=.59*sin(phase*2.36-.64)+.36*cos(phase)
      const x=along+(winding-along)*vertical
      const y=across+(along-across)*vertical
      const depth=.94+.068*sin(local*.77)
      const radius=max(.01,size*(i===5?1:sizes[i]+.32*small)*depth)
      const edge=radius*.47
      let dx=x+(sin(local*1.3)-x)*wander,dy=y+(cos(local*.83)-y)*wander
      let tx=left+.5*w+dx*max(0,w*.49-edge)
      let ty=top+.5*h+dy*max(0,h*.49-edge)
      // Resolve crossings in formation order, keeping the leading head free.
      for(let j=5;j>i;j--){
        const q=poses[j],ax=tx-q.x,ay=ty-q.y
        const dist=hypot(ax,ay),gap=(radius+q.size)*.49
        if(dist<gap){
          const k=(gap-dist)/max(.1,dist)
          tx+=k*ax;ty+=k*ay
        }
      }
      tx=clamp(tx,left+edge,left+w-edge)
      ty=clamp(ty,top+edge,top+h-edge)
      if(!started){p.x=tx;p.y=ty;p.size=radius}
      if(dt>0){
        // A short low-pass filter keeps the arc continuous when a pair
        // crosses or a swipe changes the available water.
        const glide=1-exp(-dt*(i===5?12:8.2))
        const approach=1-exp(-dt*12)
        const vx=(tx-p.x)*glide/dt,vy=(ty-p.y)*glide/dt
        p.vx+=(vx-p.vx)*approach
        p.vy+=(vy-p.vy)*approach
        p.x+=vx*dt;p.y+=vy*dt
        p.size+=(radius-p.size)*glide
      }
    }
    started=true
    return poses
  }
  return {poses,step}
}

// Geometry shared by the worker and the page. Reduce radius while the
// swimmers bank right, before they drop below the last line of the title.
export function readingPool(width,height,top,bottom,margin){
  const gap=clamp(margin,1,width)
  const space=max(0,bottom-max(0,top))
  const leave=ease(1-space/max(92,min(152,height*.27)))
  const left=(width-gap)*ease(leave/.68)
  const roof=clamp(top+4,0,max(0,height-1))
  const end=clamp(bottom,roof+1,height)
  return {left,top:roof,width:max(1,width-left),height:max(1,end-roof+(height-end)*ease((leave-.68)/.32)-5)}
}
