import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {containsRoamPoint,moveRoamCreatureAnchor,parseRoamAreas,reshapeRoamArea,roamCorners,roamCreatureAnchor,type RoamArea} from "../shared/sceneRoam";
import {containedRoamPlan} from "../shared/roamContainment";

const bird={id:randomUUID(),kind:"bird" as const,assetId:randomUUID(),size:100,speed:1,perch:{x:.2,y:.2}};
const insect={id:randomUUID(),kind:"insect" as const,assetId:randomUUID(),size:60,speed:1,start:{x:.8,y:.8}};
const area:RoamArea={id:randomUUID(),x:.1,y:.2,width:.7,height:.6,creatures:[bird,insect]};
test("one corner changes without moving the other three; anchors are kept or projected into the cage",()=>{
  const shape=reshapeRoamArea(area,0,{x:.42,y:.3},"world");
  assert.ok(shape?.contained&&shape.corners);
  const old=roamCorners(area),next=roamCorners(shape);
  for(let i=1;i<4;i++)assert.ok(Math.hypot(next[i].x-old[i].x,next[i].y-old[i].y)<1e-9);
  assert.deepEqual(parseRoamAreas([shape]),[shape]);
  assert.equal(containsRoamPoint(shape,{x:.11,y:.21}),false);
  assert.ok(shape.creatures.every(c=>containsRoamPoint(shape,roamCreatureAnchor(shape,c))));
  const before=roamCreatureAnchor(area,insect),after=roamCreatureAnchor(shape,shape.creatures[1]);
  assert.ok(Math.hypot(before.x-after.x,before.y-after.y)<1e-9);
  const moved=moveRoamCreatureAnchor(shape,bird.id,{x:1,y:0},"world");
  assert.deepEqual(roamCorners(moved),next);assert.ok(parseRoamAreas([moved]));
  assert.equal(reshapeRoamArea(area,0,{x:.8,y:.8},"world"),null);
  assert.equal(parseRoamAreas([{...shape,corners:[{x:0,y:0},{x:1,y:1},{x:1,y:0},{x:0,y:1}]}]),null);
  assert.deepEqual(parseRoamAreas([area]),[area],"legacy rectangles still roundtrip");
});
test("safe paths keep the complete banked sprite inside angled cages in every aspect ratio",()=>{
  const shape=reshapeRoamArea(area,0,{x:.42,y:.3},"world")!;
  for(const [width,height] of [[60,180],[670,140],[220,220]])for(const aspect of [.4,1,2.5])for(const size of [5,25,100]){
    const plan=containedRoamPlan(shape,width,height,aspect,size)!;
    const pixelArea={...shape,x:0,y:0,width,height};
    const route=[[.02,.07],[.9,.1],[.9,.8],[.05,.95],[.2,.2]].map(([x,y])=>plan.waypoint(x,y));
    assert.ok(plan.width>0&&plan.width<=width*size/100+1e-9);
    for(let i=0;i<route.length;i++)for(let step=0;step<=20;step++){
      const a=route[i],b=route[(i+1)%route.length],t=step/20;
      const center={x:a.x+(b.x-a.x)*t+plan.width/2,y:a.y+(b.y-a.y)*t+plan.height/2};
      for(let angle=0;angle<Math.PI*2;angle+=Math.PI/16)
        assert.ok(containsRoamPoint(pixelArea,{x:center.x+Math.cos(angle)*plan.radius,y:center.y+Math.sin(angle)*plan.radius}));
    }
  }
});
