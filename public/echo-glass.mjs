// SPDX-License-Identifier: MIT
import * as T from './vendor/three.js'
import {lightTime} from './water-light.mjs'

// Bake a little studio light rig into a normal-space lookup. Each channel
// contains one light family, so the same rig works on glass and enamel.
let lookup
const size=512
export function lightPixels(){
  const data=new Uint8Array(size*size*4)
  const bell=x=>Math.exp(-x*x)
  const soft=x=>Math.min(1,Math.max(0,x))
  for(let i=0;i<size*size;i++){
    const x=((i%size)+.5)*2/size-1,y=(Math.floor(i/size)+.5)*2/size-1
    const r=Math.hypot(x,y)
    const u=.86*x+.51*y,f=-.51*x+.86*y
    // Long curved softbox and a pair of small catch lights.
    const focus=soft(1-((u+.04)*1.98)**2)
    const strip=soft((.017*focus+.005-Math.abs(f-.803+.65*u*u))/.007)*focus
    const key=1.07*strip+.10*bell((f-.804+.63*u*u)*26)*bell(u*3.2)
    const spot=soft((1-Math.hypot((x-.154)*14,(y-.826-.10*x)*62))*3)*(.66-x)
    const blue=.76*bell((r-.86)*12)*soft(y+.24)+.58*bell((r-.91)*24)*soft(-x+.06)
    const fill=(.5+.5*y)**3+.17*bell((x+.5)*3)*bell((y-.4)*3)
    const bounce=bell((y+.78-.38*x*x-.13*x)*12)*soft(.84-x*.64)
    const side=bell((r-.947)*26)*(.5+.5*Math.cos(Math.atan2(y,x)*5+.24))
    data.set([key+spot,blue+.18*fill,bounce+.59*side,fill].map(s=>Math.round(255*soft(s))),i*4)
  }
  return data
}
export function studio(data){
  if(lookup)return lookup
  if(data===undefined)data=lightPixels()
  if(!(data instanceof Uint8Array)||data.length!==size*size*4)throw Error('Incomplete light map.')
  const table=new T.DataTexture(data,size,size,T.RGBAFormat)
  table.magFilter=table.minFilter=T.LinearFilter
  table.needsUpdate=true
  lookup=table
  return table
}
const vertexShader=`
#ifdef SCHOOL_SIZE
  uniform vec3 expressions[SCHOOL_SIZE];
  uniform vec4 markings[SCHOOL_SIZE];
  varying vec4 tint;
  varying vec2 gaze;
  varying float lid;
#else
  uniform vec2 gaze;
  uniform float lid;
#endif
#ifdef BODY
  #ifdef SCHOOL_SIZE
    uniform mat4 bones[9*SCHOOL_SIZE];
  #else
    uniform mat4 bones[9];
  #endif
  attribute vec3 flowGradient;
#endif
varying vec3 P,N;
varying vec2 uvFlow;
#ifdef BODY
  varying vec2 around;
#endif
varying float crossFin;
void main(){
  #ifdef SCHOOL_SIZE
    int start=gl_InstanceID*9;
    tint=markings[gl_InstanceID];
    gaze=expressions[gl_InstanceID].xy;
    lid=expressions[gl_InstanceID].z;
  #else
    const int start=0;
  #endif
  vec3 p=position,n=normal;
  uvFlow=uv;
  crossFin=0.;
  #ifdef BODY
    // Smoothly distribute each hinge across the skin, including the
    // crease-prone inner part of the bend. The gradient term transports
    // reflected light with the deformed surface through the entire curl.
    float t=max(uv.x,0.);
    if(t>0.){
      float u=t*8.;
      int k=int(floor(u));
      float r=fract(u),l=1.-r;
      mat4 a=bones[start+max(0,k-1)],b=bones[start+k],c=bones[start+min(8,k+1)];
      mat4 skin=b+.5*(l*l*(a-b)+r*r*(c-b));
      vec4 rest=vec4(position,1.);
      p=(skin*rest).xyz;
      vec3 ds=8.*((l*(b-a)+r*(c-b))*rest).xyz;
      mat3 J=mat3(skin)+outerProduct(ds,flowGradient);
      n=normal.x*cross(J[1],J[2])+normal.y*cross(J[2],J[0])+normal.z*cross(J[0],J[1]);
    }else{
      p=mat3(bones[start])*p;
      n=mat3(bones[start])*n;
    }
    // Restore the pear-shaped mantle and its inverse-transpose normals.
    float f=1.-.055*p.y;
    n=vec3(n.x/(1.16*f),(n.y+.055*dot(n.xz,p.xz)/f)/1.03,n.z/(1.07*f));
    p*=vec3(1.16*f,1.03,1.07*f);
    around=vec2(cos(6.2831853*uv.y),sin(6.2831853*uv.y));
    crossFin=around.x*(1.-smoothstep(.88,1.,t));
  #endif
  #ifdef LENS
    #ifdef LEFT
      vec2 center=vec2(-.455,.006);
      float size=.177, lengthY=.224, slant=.16;
    #else
      vec2 center=vec2(.36,-.186);
      float size=.162, lengthY=.14, slant=.23;
    #endif
    float signY=clamp(position.y,-1.,1.);
    vec3 q=vec3(position.x,position.y-signY,position.z);
    float stretch=mix(.12,1.,lid);
    vec2 pt=vec2(q.x*size,(q.y*size+lengthY*signY)*stretch);
    p.xy=vec2(pt.x+pt.y*slant,pt.y)+center+gaze;
    float h=p.y/1.03, f=1.-.055*h;
    float z=1.07*sqrt(max(.001,(1.-h*h)*f*f-p.x*p.x/1.3456));
    float rise=.076*(.45+.55*lid);
    p.z=z+rise*q.z+.017;
    vec2 slope=vec2(p.x/1.3456,(h*f*f+.055*(1.-h*h)*f)/1.03)*1.1449/z;
    n=vec3(vec2(q.x,q.y-slant*q.x*stretch)*rise/vec2(size,size*stretch)+slope*q.z,q.z);
  #endif
  #ifdef SCHOOL_SIZE
    // Each tile has a rigid transform with a uniform pixel scale.
    n=mat3(instanceMatrix)*n;
  #endif
  N=normalize(normalMatrix*n);
  #ifdef BODY
    P=p;
  #else
    P=position;
  #endif
  #ifdef SCHOOL_SIZE
    // Perspective within each tile, around its own optical axis.
    // Only a near swimmer has marked foreshortening from head to fin.
    vec3 local=mat3(instanceMatrix)*p;
    local.z/=length(instanceMatrix[0].xyz);
    float distanceToEye=mix(43.,10.5,tint.w);
    local.xy*=distanceToEye/(distanceToEye-local.z);
    p=local+instanceMatrix[3].xyz;
  #endif
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`
const fragmentShader=`
uniform sampler2D lights;
uniform float waterTime;
uniform float grid;
#ifdef SCHOOL_SIZE
  varying vec4 tint;
  varying vec2 gaze;
  varying float lid;
#else
  uniform vec2 gaze;
  uniform float lid;
#endif
varying vec3 P,N;
varying vec2 uvFlow;
#ifdef BODY
  varying vec2 around;
#endif
varying float crossFin;
float sq(float x){return x*x;}
float band(float d,float w){
  float q=d/w;
  return 1./(1.+q*q*(1.+q*q*.48));
}
float corona(vec2 p,float l){
  p.x-=p.y*.152;
  p.y-=clamp(p.y,-l*lid,l*lid);
  p.y/=max(.16,lid);
  return 1.-smoothstep(.09,.46,length(p));
}
float lines(vec2 p){
  vec2 d=abs(fract(p-.5)-.5)/max(fwidth(p),vec2(.001));
  return 1.-smoothstep(.19,1.04,min(d.x,d.y));
}
void main(){
  vec3 n=normalize(N);
  vec4 light=texture2D(lights,n.xy*.495+.5);
  float edge=1.-abs(n.z);
  float rim=sq(edge), sky=light.a;
  vec3 color;
  #ifdef BODY
    // Light entering at grazing angles travels along the inside of the shell.
    // Separate bands keep the middle transparent and the silhouette legible.
    float t=max(0.,uvFlow.x);
    float x=n.x,y=n.y,z=abs(n.z);
    float shoulder=smoothstep(.0,.16,t)*(1.-smoothstep(.28,.55,t));
    float pool=y+.825-.49*x*x-.19*x;
    float low=smoothstep(.12,.92,-y+.2*x);
    float transmission=band(pool,.22)*low;
    float cyan=1.-smoothstep(-.6,.7,x);
    vec3 caustic=mix(vec3(.30,.24,.77),vec3(.00,.68,.64),cyan);
    color=vec3(.004,.017,.074)+vec3(.004,.048,.112)*sky;
    color+=vec3(.012,.14,.29)*edge+vec3(.01,.25,.36)*rim;
    color+=light.g*vec3(.014,.117,.24)+light.b*vec3(.033,.11,.17);
    color+=caustic*transmission*(.8-.34*band(x,.5));
    float fold=pool+.042*sin(7.*x+.61);
    color+=vec3(.17,.57,.66)*band(fold,.031)*low*.67;
    color+=vec3(.88,.37,.63)*band(fold+.048,.083)*band(x-.62,.29);
    color+=vec3(.39,.52,.04)*band(x+.22,.24)*band(y+.938,.082);
    float reflected=band(z-.34,.132)*(.56+.39*sin(5.*x+4.*y));
    color+=vec3(.08,.29,.42)*reflected;
    color+=vec3(.01,.28,.35)*band(z-.41,.034)*max(0.,n.y-.52*x);
    vec3 highlight=vec3(.13,.47,.56)*band(z-.232,.036);
    highlight+=vec3(.6,.93,.97)*band(z-.096,.073);
    highlight+=vec3(.31,.60,.65)*band(z,.112);
    color+=highlight*(1.-.84*shoulder);
    if(P.z>0.){
      vec2 p=P.xy-gaze;
      float glow=corona(p-vec2(-.455,.006),.224)+corona(p-vec2(.36,-.186),.14);
      color+=glow*glow*vec3(.115,.36,.016);
    }
    color+=light.r*vec3(.93,.98,1.);
    vec3 shellColor=color;
    // Cross-section coordinates are carried through the bend. Threads of
    // light stay inside the ribbon when Echo turns his back to the camera.
    float q=crossFin;
    float upper=smoothstep(.27,.73,t);
    float ridge=q-.82*sin(8.48*t-1.52)+.15*n.y;
    float sheet=q+.39+.13*cos(11.*t)-.16*n.x;
    float inner=band(sheet,.45)*upper;
    float arc=band(ridge,.36);
    vec3 violet=vec3(.46,.39,.82),ice=vec3(.04,.68,.7);
    color=mix(vec3(.003,.037,.18),vec3(.002,.154,.31),upper);
    color+=vec3(.0,.09,.21)*sky+vec3(.032,.19,.35)*edge;
    color+=arc*mix(violet,ice,upper)*.63;
    color+=band(ridge+.079,.036)*vec3(.49,.66,.79)*(.16+.56*edge);
    color+=ice*inner*(.92-.34*n.x);
    color+=vec3(.27,.74,.72)*band(sheet+.15,.066)*upper;
    color+=vec3(.18,.43,.84)*band(sheet-.42,.11)*(.4+.35*sky);
    color+=vec3(.1,.38,.51)*band(q-.62-.09*sin(10.*t+n.x),.21);
    color+=vec3(.2,.69,.62)*smoothstep(.867,.995,t);
    color+=vec3(.65,.59,.91)*band(n.y+.42+.22*q,.095)*(.31+.43*arc);
    color+=light.g*vec3(.07,.22,.42)+light.b*vec3(.22,.38,.53);
    color+=vec3(.09,.33,.40)*rim+vec3(.58,.79,.86)*band(n.z-.082,.14);
    color+=vec3(.81,1.,1.)*light.r;
    // The same continuous material spans the cheek and the fin.
    // Light at the face is deeper than the thinner, luminous tip.
    float vein=band(q+.13+.57*sin(6.1*t+.33),.083);
    color+=vec3(.095,.32,.33)*vein*smoothstep(.44,.75,t);
    color=mix(shellColor,color,smoothstep(.014,.49,t));
    color+=vec3(.035,.12,.23)*shoulder*band(q-.14,.45);
    // The overhead ripples reflect in the upper shell and the tail.
    float phase=6.*n.x+3.2*n.y+waterTime*.83;
    float glint=n.y-.81+.21*n.x+.077*sin(phase)+.034*sin(phase*2.7-waterTime*.69);
    float width=.021+.55*fwidth(glint);
    color+=vec3(.11,.27,.29)*band(glint,width)*(.021/width)*sky;
    color+=vec3(.016,.074,.10)*band(glint,.155)*sky;
  #endif
  #ifdef LENS
    float bottom=smoothstep(-1.12,2.16,-P.y-.45*P.x);
    color=mix(vec3(.34,.835,.006),vec3(.857,1.,.042),bottom);
    color+=vec3(.20,.122,.017)*band(P.z-.42,.32);
    color*=.68+.32*smoothstep(-.16,.21,P.z);
    vec2 glint=vec2(P.x+.39,P.y-1.28);
    glint=vec2(dot(glint,vec2(.81,-.58)),dot(glint,vec2(.58,.81)));
    float cap=length(glint*vec2(2.4,1.06));
    color=mix(color,vec3(1.,1.,.90),clamp(.94*band(cap,1.14)+.26*light.r,0.,1.));
    color+=vec3(.09,.052,.03)*band(cap-.84,.14)*smoothstep(.8,1.8,P.y);
  #endif
  #ifdef SCHOOL_SIZE
    #ifdef BODY
      // The tail keeps its own hue at both depths. In the shallows the
      // caustic reflection brightens as the blue attenuation falls off.
      float fin=smoothstep(.14,.7,max(uvFlow.x,0.));
      color=mix(color,tint.rgb*(.22+.92*sky+.48*rim+.24*light.r),fin*.68);
      color+=tint.rgb*(.09+.16*tint.w)*rim;
      color=mix(color,color*(.56+.57*tint.rgb),.68*edge);
      color+=vec3(.13,.22,.25)*tint.w*light.r;
      color*=.94+.085*tint.w;
    #endif
  #endif
  if(grid>.5){
    vec2 coord;
    #ifdef BODY
      // Use circular coordinates across the welded longitude.
      coord=vec2(uvFlow.x*17.,atan(around.y,around.x)*(20./6.2831853));
    #endif
    #ifdef LENS
      coord=P.xy*4.;
    #endif
    color=mix(vec3(.027,.085,.22)+vec3(.05,.32,.44)*edge,
        vec3(.11,.87,.92),lines(coord));
    #ifdef LENS
      color=mix(color,vec3(.69,1.,.03),.76);
    #endif
  }
  gl_FragColor=vec4(color,1.);
}`
export function glass(U,count=0){
  const uniforms={...U,waterTime:lightTime,lights:{value:lookup??studio()}}
  return [{BODY:1},{LENS:1,LEFT:1},{LENS:1}].map(defines=>{
    if(count)defines.SCHOOL_SIZE=count
    return new T.ShaderMaterial({defines,uniforms,vertexShader,fragmentShader})
  })
}
