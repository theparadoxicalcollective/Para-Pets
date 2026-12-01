import test from "node:test";
import assert from "node:assert/strict";
import { worldRoamAreaNearby } from "../client/src/lib/worldRoamVisibility";
import type { RoamArea, RoamPayload } from "../shared/sceneRoam";
const area: RoamArea = {id:"birds",x:.65,y:.45,width:.1,height:.1,creatures:[
  {id:"bird",kind:"bird",assetId:"bird",size:30,speed:1,perch:{x:0,y:0}},
]};
const catalog = {"bird:bird":{aspect:1}} as RoamPayload["catalog"];
const view = {x:0,y:0,width:700,height:900,sceneWidth:4000,sceneHeight:6000};
test("only nearby world roam areas mount, retaining oversized/perched artwork across camera cells",()=>{
  assert.equal(worldRoamAreaNearby(area,catalog,view),false);
  assert.equal(worldRoamAreaNearby(area,catalog,{...view,x:2300,y:2300}),true);
  assert.equal(worldRoamAreaNearby(area,catalog,{...view,x:1800,y:1900}),true,"overscan covers overhanging artwork");
  const tall = {"bird:bird":{aspect:.25}} as RoamPayload["catalog"];
  assert.equal(worldRoamAreaNearby({...area,creatures:[{...area.creatures[0],size:100}]},tall,{...view,x:2200,y:500}),true);
});
