import { test } from "node:test";
import assert from "node:assert/strict";
import { canInferBirdWingHinge, inferBirdWingGeometry } from "../client/src/lib/birdWingGeometry";
import type { SceneryLayer } from "../shared/animatedInsects";

const n = 64;
const root = {x:.32,y:.49};
function wing(tip:{x:number;y:number}, hinge=root) {
  const data = new Uint8Array(n*n);
  const vx=tip.x-hinge.x,vy=tip.y-hinge.y;
  for(let i=0;i<data.length;i++){
    const x=(i%n+.5)/n-hinge.x,y=(Math.floor(i/n)+.5)/n-hinge.y;
    const t=Math.max(0,Math.min(1,(vx*x+vy*y)/(vx*vx+vy*vy)));
    if(Math.hypot(x-vx*t,y-vy*t)<.045)data[i]=1;
  }
  return data;
}

test("two padded authored frames reveal their shared shoulder and real sweep, not the canvas center",()=>{
  const up=wing({x:.72,y:.18}),down=wing({x:.57,y:.83});
  const result=inferBirdWingGeometry(up,down,n,1);
  assert.ok(result);
  assert.ok(Math.hypot(result.pivot.x-root.x,result.pivot.y-root.y)<.065);
  assert.ok(result.sweep < -25 && result.sweep >= -60);
  const reversed=inferBirdWingGeometry(down,up,n,1);
  assert.ok(reversed);
  assert.deepEqual(reversed.pivot,result.pivot);
  assert.ok(Math.abs(reversed.sweep+result.sweep)<1e-6);
  assert.ok(inferBirdWingGeometry(up,down,n,2)!.sweep>result.sweep,"image aspect affects the physical angle");
});

test("opaque, identical, disconnected and unreadable frames never invent a shoulder",()=>{
  const full=new Uint8Array(n*n).fill(1),up=wing({x:.72,y:.18});
  assert.equal(inferBirdWingGeometry(full,full,n,1),null);
  assert.equal(inferBirdWingGeometry(up,up,n,1),null);
  assert.equal(inferBirdWingGeometry(up,wing({x:.95,y:.98},{x:.85,y:.8}),n,1),null);
  assert.equal(inferBirdWingGeometry(up,new Uint8Array(1),n,1),null);
});

test("joint inference is restricted to aligned full-canvas pairs with default joints",()=>{
  const up:SceneryLayer={id:"up",part:"frontWingUp",x:.5,y:.5,width:1,height:1,pivotX:.5,pivotY:.5};
  const down:SceneryLayer={...up,id:"down",part:"frontWingDown"};
  assert.ok(canInferBirdWingHinge(up,down));
  assert.equal(canInferBirdWingHinge({...up,pivotX:.32},down),false);
  assert.equal(canInferBirdWingHinge(up,{...down,y:.6}),false);
  assert.equal(canInferBirdWingHinge({...up,width:.4},down),false);
});
