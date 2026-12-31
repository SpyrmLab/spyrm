// SPDX-License-Identifier: MIT
// Y is up. Echo faces +Z. All pivots are in model space.
import * as T from './vendor/three.js'
const {sin,cos,PI}=Math
const v=(x,y,z)=>new T.Vector3(x,y,z)
const geo=(positions,indices,uv)=>{
  const g=new T.BufferGeometry()
  g.setIndex(indices)
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  if(uv)g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.computeVertexNormals()
  return g
}

// A sweep with welded longitude and single vertices at the poles.
function sweep(rows,sides,point){
  const pos=[],uv=[],indices=[]
  const key=(i,k)=>i===0?0:i===rows?1+(rows-1)*sides:1+(i-1)*sides+k%sides
  for(let i=0;i<=rows;i++)for(let k=0;k<sides;k++){
    if(i>0&&i<rows||!k){
      const p=point(i/rows,k*2*PI/sides)
      pos.push(p.x,p.y,p.z)
      uv.push(i/rows,k/sides)
    }
    if(i===rows)continue
    const a=key(i,k),b=key(i,k+1),c=key(i+1,k),d=key(i+1,k+1)
    if(i!==0)indices.push(a,c,b)
    if(i!==rows-1)indices.push(b,c,d)
  }
  return geo(pos,indices,uv)
}
// One welded skin from the front pole of the face to the rounded tail tip.
// The first rings lie on the same ellipsoid that seats the eye lenses.
// At the shoulder the rings turn into a flattened, curling ribbon.
function body(small){
  const near=small==='near'
  const face=near?24:small?16:36,sides=near?44:small?26:68,subdivisions=small?2:3
  const az=.26,tilt=.68
  const axis=v(cos(az)*cos(tilt),sin(az)*cos(tilt),-sin(tilt))
  const down=v(sin(az),-cos(az),0),deep=down.clone().cross(axis)
  const shoulder=2.03
  function head(angle,c,s){
    const p=axis.clone().multiplyScalar(-cos(angle))
      .addScaledVector(down,sin(angle)*c).addScaledVector(deep,sin(angle)*s)
    const f=1-.055*p.y
    return p.set(1.16*f*p.x,1.03*p.y,1.07*f*p.z)
  }
  // Spine, outer half-axis, depth half-axis in model space. The inside
  // of the bend stays open as the section rolls from the cheek to the tip.
  const profile=[
    [ .450,.016,-.394, .210,-.716,-.018, .436,.112,.564],
    [ .627,.066,-.517, .205,-.621,-.041, .327,.106,.481],
    [ .800,.134,-.621, .235,-.522,-.054, .255,.115,.403],
    [ .942,.230,-.704, .295,-.423,-.062, .177,.119,.341],
    [1.060,.363,-.775, .356,-.306,-.068, .106,.119,.285],
    [1.144,.540,-.837, .394,-.166,-.065, .041,.100,.246],
    [1.174,.740,-.877, .394,-.031,-.055,-.016,.073,.208],
    [1.117,.975,-.890, .342, .100,-.039,-.027,.023,.196],
    [ .960,1.18,-.890, .265, .193,-.024,-.010,.012,.183],
    [ .719,1.35,-.850, .180, .244,-.005, .026,.005,.168],
    [ .432,1.45,-.800, .081, .249, .011, .040,.000,.153],
    [ .111,1.48,-.744,-.003, .221, .028, .046,.002,.134],
    [-.179,1.46,-.695,-.054, .185, .041, .043,.006,.115],
    [-.415,1.40,-.657,-.076, .146, .047, .041,.009,.094],
    [-.605,1.32,-.622,-.061, .088, .030, .028,.004,.063],
    [-.682,1.27,-.609,    0,    0,    0,    0,   0,   0]
  ]
  const steps=profile.length+1,rows=face+steps*subdivisions
  // Use uniform cubic splines along the body for fluid highlights.
  // The first two control rings impose the ellipsoid position and tangent.
  const meridians=Array.from({length:sides},(_,k)=>{
    const a=k*2*PI/sides,c=cos(a),s=sin(a)
    const p=head(shoulder,c,s)
    const tangent=head(shoulder+.001,c,s).sub(head(shoulder-.001,c,s)).multiplyScalar(.21/.002)
    const next=head(shoulder+.21,c,s)
    const prev=next.clone().addScaledVector(tangent,-2)
    const mid=p.multiplyScalar(1.5).addScaledVector(next,-.25).addScaledVector(prev,-.25)
    const points=[prev,mid,next]
    for(const [x,y,z,ux,uy,uz,vx,vy,vz] of profile){
      points.push(v(x+.28+ux*c+vx*s,y+.145+uy*c+vy*s,z-.18+uz*c+vz*s))
    }
    // Mirror the penultimate ring through its center. The spine comes
    // to a stop at the pole with a rounded dome instead of a flat end.
    const [x,y,z]=profile.at(-2)
    const center=v(x+.28,y+.145,z-.18)
    points.at(-1).multiplyScalar(1.5).addScaledVector(center,-.5)
    points.push(center.multiplyScalar(2).sub(points.at(-2)))
    return points
  })
  const sample=(i,k)=>{
    const a=k*2*PI/sides
    if(i<=face)return head(shoulder*i/face,cos(a),sin(a))
    const u=(i-face)/subdivisions,b=Math.min(Math.floor(u),steps-1)
    const t=u-b,r=1-t,q=meridians[k]
    return v().addScaledVector(q[b],r*r*r/6)
      .addScaledVector(q[b+1],(4-6*t*t+3*t*t*t)/6)
      .addScaledVector(q[b+2],(4-6*r*r+3*r*r*r)/6)
      .addScaledVector(q[b+3],t*t*t/6)
  }
  // Articulate in unit-sphere space so the shoulder can slide around the
  // back of the head. The vertex shader restores the exact lens surface.
  const at=(i,k)=>{
    const p=sample(i,k),h=p.y/1.03,f=1-.055*h
    return p.set(p.x/(1.16*f),h,p.z/(1.07*f))
  }
  const g=sweep(rows,sides,(t,a)=>at(Math.round(t*rows),Math.round(a*sides/(2*PI))))
  const {position,normal,uv}=g.attributes
  const gradients=new Float32Array(position.count*3)
  // The gradient of the longitudinal parameter lets the vertex shader
  // carry the normals along with the wave without rebuilding the mesh.
  for(let j=0;j<position.count;j++){
    const i=Math.round(uv.getX(j)*rows),k=Math.round(uv.getY(j)*sides)
    const t=(i-face)/(rows-face)
    uv.setX(j,t)
    if(i<=face){
      const n=v().fromBufferAttribute(position,j).normalize()
      normal.setXYZ(j,n.x,n.y,n.z)
    }else if(i<rows){
      const tangent=at(i+1,k).sub(at(i-1,k))
      const across=at(i,(k+1)%sides).sub(at(i,(k+sides-1)%sides))
      const n=tangent.clone().cross(across).normalize()
      normal.setXYZ(j,n.x,n.y,n.z)
      const grad=across.cross(n)
      grad.multiplyScalar(2/((rows-face)*grad.dot(tangent))).toArray(gradients,3*j)
    }
  }
  g.setAttribute('flowGradient',new T.BufferAttribute(gradients,3))
  const spine=Array.from({length:9},(_,i)=>{
    const r=face+(rows-face)*i/8
    return at(r,0).lerp(at(r,sides/2),.5)
  })
  return {geometry:g,spine}
}
function lens(small){
  // A common capsule for both eyes. The vertex shader seats it against
  // the curved face even as the lids close.
  return sweep(26,small==='near'?18:small?12:28,(t,a)=>{
    const s=(t-.5)*26
    const y=Math.max(-1,Math.min(1,s/4))
    const phi=PI*(s-4*y)/18
    return v(cos(phi)*cos(a),sin(phi)+y,cos(phi)*sin(a))
  })
}
// Positions, normals, flow derivatives and indices can be prepared on
// another thread. Transfer the typed arrays without changing precision.
const prepared=new Map()
export function buildShapes(){
  const transfer=[]
  const pack=g=>{
    const attr=a=>{
      transfer.push(a.array.buffer)
      return [a.array,a.itemSize]
    }
    return {index:attr(g.index),attributes:Object.entries(g.attributes).map(([key,a])=>[key,attr(a)])}
  }
  const shapes=[true,'near',false].map(key=>{
    const {geometry,spine}=body(key)
    return {key,skin:pack(geometry),eye:pack(lens(key)),spine:spine.map(v=>v.toArray())}
  })
  return {shapes,transfer}
}
export function acceptShapes(shapes){
  const unpack=raw=>{
    const g=new T.BufferGeometry()
    g.setIndex(new T.BufferAttribute(...raw.index))
    for(const [key,attr] of raw.attributes)g.setAttribute(key,new T.BufferAttribute(...attr))
    return g
  }
  for(const {key,skin,eye,spine} of shapes)
    prepared.set(key,{geometry:unpack(skin),eye:unpack(eye),spine:spine.map(p=>v(...p))})
}
export function echoShape(materials,small=false){
  const root=new T.Group()
  root.name='Echo'
  const add=(name,geometry,material,x=0,y=0,z=0)=>{
    const mesh=new T.Mesh(geometry,material)
    mesh.name=name
    mesh.position.set(x,y,z)
    root.add(mesh)
    return mesh
  }
  const mesh=prepared.get(small)
  prepared.delete(small)
  const {geometry,spine}=mesh||body(small)
  const crown=add('Body',geometry,materials[0],-.28,-.145,.18)
  const eye=mesh?.eye||lens(small)
  add('Left lens',eye,materials[1],...crown.position)
  add('Right lens',eye,materials[2],...crown.position)
  return {root,crown,spine}
}
