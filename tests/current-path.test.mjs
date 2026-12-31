// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict'
import test from 'node:test'
import {currentPath,readingPool} from '../public/current-path.mjs'

test('the pool clears the copy before extending below a partly scrolled title',()=>{
  for(const [w,h,gap] of [[400,900,125],[118,844,22],[176,320,28]]){
    const header=readingPool(w,h,96,286,gap)
    assert.equal(header.left,0)
    assert.ok(header.top>=96&&header.top+header.height<=286)
    for(let bottom=200;bottom>=-50;bottom--){
      const b=readingPool(w,h,bottom-180,bottom,gap)
      assert.ok(b.left>=0&&b.width>0&&b.left+b.width<=w+.001)
      assert.ok(b.top>=0&&b.height>0&&b.top+b.height<=h+.001)
      assert.ok(b.top+b.height<=bottom||b.left>=w-gap,'crossed the copy at '+bottom)
    }
    const offscreen=readingPool(w,h,h+52,h+146,gap)
    assert.ok(offscreen.top+offscreen.height<=h)
    const bank=readingPool(w,h,-400,-210,gap)
    assert.equal(bank.width,gap)
    assert.ok(bank.height>h*.9)
  }
})

test('all six keep swimming after scrolling into narrow margins and back',()=>{
  const path=currentPath()
  for(const box of [readingPool(416,900,90,304,124),readingPool(118,844,-600,-420,22),
    {left:1132,top:82,width:148,height:630},readingPool(118,844,96,256,22)]){
    // The filter briefly carries the previous direction across a resize.
    for(let frame=0;frame<90;frame++){
      for(const p of path.step(1/60,box))assert.ok(Object.values(p).every(Number.isFinite))
    }
    const start=structuredClone(path.poses)
    assert.equal(new Set(start.map(p=>[p.x,p.y].join())).size,6)
    assert.deepEqual(start.map(p=>p.focus),[0,0,0,0,0,1])
    assert.deepEqual(path.step(0,box),start)
    const travel=start.map(()=>0)
    for(let frame=0;frame<720;frame++){
      path.step(1/60,box).forEach(({x,y,size,vx,vy},i)=>{
        assert.ok([x,y,size,vx,vy].every(Number.isFinite)&&size>0)
        const r=.32*size
        assert.ok(x-r>=box.left&&x+r<=box.left+box.width)
        assert.ok(y-r>=box.top&&y+r<=box.top+box.height)
        travel[i]=Math.max(travel[i],Math.hypot(x-start[i].x,y-start[i].y))
      })
    }
    assert.ok(travel.every(d=>d>Math.max(box.width,box.height)*.2))
  }
})

test('the same twelve seconds of swimming agree at 30, 60 and 120 Hz',()=>{
  function trace(hz){
    const path=currentPath(),box=readingPool(410,900,-625,-475,112),samples=[]
    path.step(0,box)
    for(let i=1;i<=12*hz;i++){
      const group=path.step(1/hz,box)
      if(i%hz===0)for(const {x,y} of group)samples.push({x,y})
    }
    return samples
  }
  const ref=trace(120)
  for(const hz of [30,60]){
    const deltas=trace(hz).map(({x,y},i)=>Math.hypot(x-ref[i].x,y-ref[i].y))
    // A few pixels of turn lag are expected from the collision filter.
    assert.ok(Math.max(...deltas)<9)
    assert.ok(deltas.reduce((sum,v)=>sum+v,0)/deltas.length<3)
  }
})
