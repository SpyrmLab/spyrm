// SPDX-License-Identifier: MIT
// The pressure solver and the visible water have different pixel budgets.
// Heights advance on a fixed clock, light is shaded at display resolution.
export const lightTime={value:0}
export const hull={x:0,y:0,tx:0,ty:0,vx:0,vy:0,r:0,life:0}

// Use the same clip-to-screen transform as the swimmer's CSS box, including
// the smaller size on dives. The y axis is inverted in screen coordinates.
export function projectWake(out,point,head,tip,zoom,vx,vy){
  const half=.5*point.size
  out.x=point.x+head.x*half
  out.y=point.y-head.y*half
  out.tx=point.x+tip.x*half
  out.ty=point.y-tip.y*half
  out.vx=vx;out.vy=vy
  out.r=point.size*.27*zoom
  out.life=.09
}

export function waterSize(w,h,dpr,quality=1){
  const ratio=Math.min(Math.max(1.25,dpr),2.5,Math.sqrt(4500000/(w*h)),4096/Math.max(w,h))*quality
  const cell=Math.max(1.28,w/720,h/500)
  return [w*ratio,h*ratio,w/cell,h/cell].map(n=>Math.max(1,Math.round(n)))
}

const plane=`#version 300 es
out vec2 uv;
void main(){
  uv=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);
  gl_Position=vec4(uv*2.-1.,0.,1.);
}`

// Store signed height and velocity in RGBA8, including on phones without
// float render targets. Decoding is linear so texture filtering still works.
const common=`#version 300 es
precision highp float;
in vec2 uv;
out vec4 result;
uniform sampler2D state;
uniform vec2 size;
const vec2 decode=vec2(256.,1.)*(255./32768.);
float heightAt(vec2 p){return dot(texture(state,p).rg,decode)-1.;}
`

const step=common+`
uniform vec4 head,tail,touch;
uniform vec2 forward;
vec2 encode(float h){
  float i=floor(32768.*(clamp(h,-1.,.99996)+1.)+.5);
  return vec2(floor(i/256.),mod(i,256.))/255.;
}
void main(){
  vec2 d=1./vec2(textureSize(state,0));
  vec4 data=texture(state,uv);
  float h=dot(data.rg,decode)-1.,v=dot(data.ba,decode)-1.;
  float lap=heightAt(uv+d.xy*vec2(1,0))+heightAt(uv-d.xy*vec2(1,0))
           +heightAt(uv+d.xy*vec2(0,1))+heightAt(uv-d.xy*vec2(0,1))-4.*h;
  // Courant number 0.64. The outer band absorbs returning waves.
  vec2 edge=min(uv,1.-uv)/d;
  float loss=mix(.67,.956,smoothstep(0.,12.,min(edge.x,edge.y)));
  v=(v+.41*lap-.006*h)*loss;
  vec2 pos=uv*size;
  if(head.w>0.){
    vec2 q=(pos-head.xy)/head.z;
    // The crest in front of the head splits into two shoulders.
    float along=dot(q,forward);
    float bow=length(q)-1.;
    float push=exp2(-bow*bow*82.)*smoothstep(-.7,.77,along);
    v+=head.w*(.0078*push-.0019*exp2(-dot(q,q)*1.95));
    vec2 s=(pos-tail.xy)/tail.z;
    float r2=dot(s,s);
    v+=tail.w*.024*(1.-1.9*r2)*exp2(-2.*r2);
  }
  if(touch.w>0.){
    vec2 q=(pos-touch.xy)/touch.z;
    float r2=dot(q,q);
    v+=touch.w*(1.-2.*r2)*exp2(-2.*r2);
  }
  result=vec4(encode((h+v)*.994),encode(v));
}`

const optics=common+`
uniform float time,day,viewer;
float sq(float a){return a*a;}
float bell(float a){return exp2(-a*a);}
float fade(float a,float b,float v){return 1.-smoothstep(a,b,v);}

// Project a ray onto the underside of the waves or the bed. Crossed
// gravity waves propagate with frequencies proportional to sqrt(k).
// The Hessian of the height field describes how their normals converge.
vec3 surface(vec2 p,float t){
  vec4 a=vec4(p.x*2.8+p.y*1.3,p.x*1.6-p.y*3.9,p.x*5.3-p.y*1.4,p.x*2.2+p.y*6.1);
  vec4 b=vec4(p.x*7.5+p.y*4.6,p.x*4.1-p.y*9.,p.x*11.4-p.y*2.6,p.x*6.8+p.y*13.2);
  a+=t*vec4(.79,-.92,-1.05,1.14);
  b+=t*vec4(-1.33,1.42,1.53,-1.73);
  vec4 ca=cos(a);
  vec2 slope=vec2(dot(ca,vec4(.65,.2,.4,.11)),dot(ca,vec4(.3,-.49,-.11,.32)));
  // Short ripples travel over the longer crests.
  vec4 h=sin(a),k=sin(b+slope.xyxy*1.55);
  float xx=dot(h,vec4(.40,.085,.52,.048))+dot(k,vec4(.27,.07,.27,.06));
  float yy=dot(h,vec4(.086,.504,.036,.37))+dot(k,vec4(.10,.34,.014,.23));
  float xy=dot(h,vec4(.186,-.207,-.137,.133))+dot(k,vec4(.166,-.156,-.062,.12));
  float focus=(1.-xx)*(1.-yy)-xy*xy;
  float aa=clamp(fwidth(focus)*.47,.012,.40);
  float crest=bell(focus/(.022+aa))*(.060/(.054+aa));
  float lace=bell(focus/.20);
  float sheen=bell((slope.x+.38*slope.y+.14*k.z)*5.2);
  return vec3(crest*(.59+.41*abs(k.w)),lace,sheen);
}

// Sunlight fans out from a narrow opening. Each bundle has its own
// angle and a moving penumbra, with finer highlights nearest the surface.
float shafts(vec2 p,float t,float source){
  float y=p.y;
  float u=(p.x-source+y*mix(.098,.39,day))/(1.+1.26*y);
  float angle=u+.013*sin(t*.62)+.007*cos(t*.83+u*31.);
  vec4 path=vec4(angle)*vec4(35.,76.,146.,241.)+vec4(t*.83,-t*.69,t*1.08,-t*.94);
  vec4 s=.5+.5*cos(path+1.64*sin(path.yxwz*.51));
  float wide=.33+.45*s.x+.31*s.y*s.y;
  float fine=(s.z*s.z*.57+sq(s.w*s.w)*.37)*fade(.12,.57,y);
  float streak=.5+.5*sin(523.*angle+t+2.78*s.z);
  fine+=sq(streak)*s.w*.21*fade(.10,.52,y);
  return bell(u*6.9)*(.13+wide*(.17+fine)+s.x*s.y*.58);
}

void main(){
  vec2 p=vec2(uv.x,1.-uv.y);
  vec2 d=1./vec2(textureSize(state,0));
  float h=heightAt(uv);
  vec2 n=vec2(heightAt(uv+vec2(d.x,0))-heightAt(uv-vec2(d.x,0)),
              heightAt(uv-vec2(0,d.y))-heightAt(uv+vec2(0,d.y)));
  // Refraction acts only on the light generated here. The botanical
  // artwork, lettering and Three.js model are never sampled or stretched.
  p+=clamp(n,-.11,.11)*.21;
  float y=p.y;
  float aspect=clamp(size.x/size.y,.84,2.1);
  float sun=mix(.523,.752,day);
  float mask=smoothstep(.04,.24,p.x)*fade(.83,.973,p.x);
  float key=bell((p.x-sun)*3.85);
  float t=time;
  float upper=fade(.027,.155+.03*key,y);
  float depth=smoothstep(.685,.96,y);
  vec3 color=vec3(0.);
  float weight=0.;
  if(y<.20||y>.68){
    bool ceiling=y<.20;
    float z=ceiling?1./(.37-y):1./(y-.48);
    vec2 hit=vec2((p.x-.5)*aspect*z*2.68,z*(ceiling?3.59:2.88));
    vec3 wave=surface(hit,t);
    float strength=(ceiling?upper:depth*.56)*mask;
    if(!ceiling)strength*=fade(.1,.48,abs(p.x-.5));
    float caustic=wave.x+.20*wave.y+.09*wave.z;
    float fire=ceiling?(.28+.72*key):.63;
    float spec=caustic*fire;
    vec3 water=mix(vec3(.005,.085,.157)+vec3(.0,.23,.34)*key,
                   vec3(.19,.695,.752)+vec3(.18,.13,.08)*key,day);
    vec3 white=mix(vec3(.26,1.,1.),vec3(1.,1.,.92),day);
    float cover=strength*(ceiling?.53:.32);
    color=mix(water,white,min(1.,spec*1.6))*cover;
    color+=white*strength*spec*mix(.23,.08,day);
    // Grazing specular glints near the opening between the leaves.
    if(ceiling){
      float spot=bell((p.x-sun)*10.)*bell((y-.049)*20.);
      float caustics=.4+.9*wave.x+.32*wave.z+.65*wave.y;
      color+=vec3(.53,.92,1.)*caustics*spot*strength*mix(.63,.15,day);
    }
    weight=cover;
  }
  if(y<.78){
    float spread=shafts(p,t,sun)*smoothstep(.01,.15,y)*fade(.13,.78,y);
    float shade=bell((p.x-sun+y*.13)*3.9)*fade(.12,.56,y)*smoothstep(.012,.13,y);
    // Fade light away from the copy and let the deep water absorb it.
    float space=mix(smoothstep(.31,.54,p.x),1.,max(viewer,1.-smoothstep(.94,1.33,aspect)));
    float rays=spread*space;
    color+=mix(vec3(.08,.49,.62),vec3(1.,.993,.74),day)*rays*mix(.42,.52,day);
    weight+=shade*.12+rays*mix(.21,.36,day);
  }
  float slope=length(n);
  float rim=1.-exp2(-14.*slope-.23*abs(h));
  float shine=dot(n,vec2(-.55,-.84));
  float curl=.24+.48*smoothstep(-.018,.036,shine)+.28*bell((shine-.041)*97.);
  vec3 crest=mix(vec3(.36,.93,1.),vec3(.995,1.,1.),day);
  vec3 trough=mix(vec3(.002,.15,.29),vec3(.03,.43,.56),day);
  float a=rim*(.42+.44*curl);
  // A narrow highlight runs along the steep side of a wake.
  a+=.13*bell((shine-.023)*138.)*smoothstep(.006,.025,slope);
  color=mix(color,mix(trough,crest,curl),a);
  weight+=a*(1.-weight);
  result=vec4(clamp(color,0.,1.),clamp(weight,0.,1.));
}`

function makeProgram(gl,fragment){
  const program=gl.createProgram()
  for(const [type,text] of [[gl.VERTEX_SHADER,plane],[gl.FRAGMENT_SHADER,fragment]]){
    const shader=gl.createShader(type)
    gl.shaderSource(shader,text)
    gl.compileShader(shader)
    gl.attachShader(program,shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)){
    const info=gl.getAttachedShaders(program).map(s=>gl.getShaderInfoLog(s)).join(' ')
    throw Error(info+' '+gl.getProgramInfoLog(program))
  }
  const loc={program}
  for(let i=0;i<gl.getProgramParameter(program,gl.ACTIVE_UNIFORMS);i++){
    const name=gl.getActiveUniform(program,i).name
    loc[name]=gl.getUniformLocation(program,name)
  }
  return loc
}

// The background has its own transparent surface so lowering its sample
// density on a busy device never changes the model, type or backing art.
export function waterSurface(canvas,changed){
  const gl=canvas.getContext('webgl2',{depth:false,stencil:false,antialias:false,
    alpha:true,premultipliedAlpha:true,powerPreference:'low-power',failIfMajorPerformanceCaveat:true})
  if(!gl)return null
  let pixelRatio=1,paused=true
  let solver,light,pair,w=0,h=0,cols=0,rows=0,top=0,deep=false
  let current=0,balance=0,slow=0,stable=0,quality=1,active=false,energy=0
  const tap=new Float32Array(4)
  function init(){
    solver=makeProgram(gl,step)
    light=makeProgram(gl,optics)
    gl.disable(gl.DITHER)
    pair=[0,1].map(()=>{
      const tex=gl.createTexture(),target=gl.createFramebuffer()
      gl.bindTexture(gl.TEXTURE_2D,tex)
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
      gl.bindFramebuffer(gl.FRAMEBUFFER,target)
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0)
      return {target,tex}
    })
    gl.clearColor(128/255,0,128/255,0)
    cols=rows=0
    active=true
  }
  function size(reset){
    const [width,height,x,y]=waterSize(w,h,pixelRatio,quality)
    if(canvas.width!==width)canvas.width=width
    if(canvas.height!==height)canvas.height=height
    if(!reset||!active)return
    const resize=cols!==x||rows!==y
    cols=x;rows=y
    gl.viewport(0,0,x,y)
    for(const {target,tex} of pair){
      gl.bindTexture(gl.TEXTURE_2D,tex)
      if(resize)gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,x,y,0,gl.RGBA,gl.UNSIGNED_BYTE,null)
      gl.bindFramebuffer(gl.FRAMEBUFFER,target)
      gl.clear(gl.COLOR_BUFFER_BIT)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,null)
    balance=energy=tap[3]=0
  }
  function reset(open,still,width,height,y,ratio){
    deep=open;paused=still
    w=width;h=height;top=y;pixelRatio=ratio
    if(w&&h&&!still)size(true)
  }
  function touch(x,y,r){
    if(y<top||y>top+h)return
    tap[0]=x;tap[1]=h-y+top;tap[2]=r;tap[3]=.092
  }
  function propagate(drive){
    const speed=Math.max(1,Math.hypot(hull.vx,hull.vy))
    gl.useProgram(solver.program)
    gl.uniform2f(solver.size,w,h)
    gl.uniform2f(solver.forward,hull.vx/speed,-hull.vy/speed)
    gl.uniform4f(solver.head,hull.x,h+top-hull.y,hull.r,drive)
    gl.uniform4f(solver.tail,hull.tx,h+top-hull.ty,Math.max(7,hull.r*.158),drive)
    gl.uniform4fv(solver.touch,tap)
    gl.bindTexture(gl.TEXTURE_2D,pair[current].tex)
    current=1-current
    gl.bindFramebuffer(gl.FRAMEBUFFER,pair[current].target)
    gl.viewport(0,0,cols,rows)
    gl.drawArrays(gl.TRIANGLES,0,3)
    tap[3]=0
  }
  function draw(t,dt,night,drive){
    if(!active||!w||!h||paused)return
    // Protect Echo first. Ignore isolated stalls and wait for sustained
    // headroom before increasing the optical resolution again.
    if(dt>0){
      slow=dt>.024?slow+(dt>=.038?3:1):Math.max(0,slow-1)
      stable=dt<.020?stable+dt:0
      if(slow>=6&&quality>.58){quality=Math.max(.58,quality*.78);slow=0;size(false)}
      if(stable>9&&quality<1){quality=Math.min(1,quality+.10);stable=0;size(false)}
    }
    if(drive||tap[3])energy=2.5
    if(energy>0){
      energy-=dt
      balance+=dt
      while(balance>=1/60){
        propagate(drive)
        balance-=1/60
      }
      if(energy<=0){
        gl.bindFramebuffer(gl.FRAMEBUFFER,pair[current].target)
        gl.clear(gl.COLOR_BUFFER_BIT)
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,null)
    gl.viewport(0,0,canvas.width,canvas.height)
    gl.useProgram(light.program)
    lightTime.value=t
    gl.uniform1f(light.time,t)
    gl.uniform1f(light.day,night?0:1)
    gl.uniform1f(light.viewer,deep?1:0)
    gl.uniform2f(light.size,w,h)
    gl.bindTexture(gl.TEXTURE_2D,pair[current].tex)
    gl.drawArrays(gl.TRIANGLES,0,3)
  }
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault()
    active=false
    changed(false)
  })
  canvas.addEventListener('webglcontextrestored',()=>{
    init()
    if(w&&h&&!paused)size(true)
    changed(true)
  })
  init()
  return {reset,draw,touch,get active(){return active}}
}

export function waterBounds(canvas,scene,viewer,open,still){
  const parent=open?viewer.querySelector('.caustic'):scene
  if(canvas.parentElement!==parent)parent.append(canvas)
  const rect=parent.getBoundingClientRect()
  if(still)lightTime.value=0
  hull.life=0
  return [open,still,rect.width,rect.height,rect.top,devicePixelRatio]
}

export function waterLight(scene,viewer){
  const canvas=document.createElement('canvas')
  canvas.className='water-light'
  canvas.dataset.engine='local'
  let paused=false
  const active=enabled=>{canvas.hidden=paused||!enabled}
  const surface=waterSurface(canvas,active)
  if(!surface)return null
  return {draw:surface.draw,touch:surface.touch,get active(){return surface.active},reset(open,still){
    paused=still
    active(surface.active)
    surface.reset(...waterBounds(canvas,scene,viewer,open,still))
  }}
}
