import test from "node:test";
import assert from "node:assert/strict";
import { parkPathPoint } from "../client/src/lib/petParkTerrainBrush";
import { createHatcheryWayfinding, hatcheryGuideGoal } from "../client/src/components/world/WorldHatchery.wayfinding";
import { readFileSync } from "node:fs";

const world={width:1800,height:2700};
const point=(u:number,v:number)=>{const p=parkPathPoint({u,v},world,150);return {x:p.xPct,y:p.yPct};};
const tile=(u:number,v:number,effectType="dirt_path")=>({kind:"terrain",xPct:point(u,v).x,yPct:point(u,v).y,size:150,effectType});

test("welcome compass follows connected dirt and stone cells around bends rather than through scenery",()=>{
  const cells=[tile(3,3),tile(2,3),tile(1,3),tile(1,2,"stone_path"),tile(1,1),tile(2,1),tile(3,1,"grass_path_moss")];
  const goal=point(2,1), guide=createHatcheryWayfinding(cells,world,goal);
  assert.deepEqual(guide(point(3,3)),{point:point(2,3),mode:"path"});
  assert.deepEqual(guide(point(2,3)),{point:point(1,3),mode:"path"});
  assert.deepEqual(guide(point(1,3)),{point:point(1,2),mode:"path"});
  assert.deepEqual(guide(point(1,2)),{point:point(1,1),mode:"path"});
  assert.deepEqual(guide(point(1,1)),{point:goal,mode:"path"});
  assert.deepEqual(guide(goal),{point:goal,mode:"direct"});
});

test("overlaid water breaks a path, and departing players are directed to the connected route",()=>{
  const goal=point(0,0), guide=createHatcheryWayfinding(
    [tile(0,0),tile(1,0),tile(2,0),tile(2,0,"water_path"),tile(3,0),tile(4,0)],world,goal);
  assert.deepEqual(guide(point(4,0)),{point:point(1,0),mode:"path"});
  assert.deepEqual(guide(point(1,0)),{point:goal,mode:"path"});
  assert.deepEqual(createHatcheryWayfinding([],world,goal)(point(4,0)),{point:goal,mode:"direct"});
  assert.deepEqual(createHatcheryWayfinding([tile(10,10)],world,goal)(point(4,0)),{point:goal,mode:"direct"});
});

test("guide uses the actual nearest hatchery doorway and older buildings use front edge",()=>{
  const building={id:"hatch",xPct:.5,yPct:.5,size:200};
  const doors=[{id:"wrong",buildingId:"other",left:.1,right:.2,top:.1,bottom:.2},
    {id:"far",buildingId:"hatch",left:.7,right:.8,top:.5,bottom:.6},
    {id:"near",buildingId:"hatch",left:.4,right:.6,top:.5,bottom:.6}];
  assert.deepEqual(hatcheryGuideGoal(building,doors,world,{x:.5,y:.7}),{x:.5,y:.55});
  assert.deepEqual(hatcheryGuideGoal(building,[],world,{x:.5,y:.7}),{x:.5,y:.5+100/world.height});
});

test("guide is player-local, uses existing camera paint, and has no extra movement loop",()=>{
  const page=readFileSync("client/src/pages/WorldScenePlayerPage.tsx","utf8");
  const guide=readFileSync("client/src/components/world/WorldHatchery.Compass.tsx","utf8");
  assert.match(page,/hatcheryGuide\.current\?\.paint\(position, geometry\)/);
  assert.match(page,/entryReady && welcomeTravel && welcomeBayouIntro && welcomeDestination && sceneContent && <HatcheryWayfinding/);
  assert.doesNotMatch(guide,/(requestAnimationFrame\(|setInterval\(|setTimeout\(|getBoundingClientRect\(|useState\(|fetch\()/);
  assert.match(guide,/pointer-events-none/);
});
