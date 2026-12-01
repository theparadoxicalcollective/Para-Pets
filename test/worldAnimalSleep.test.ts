import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {worldAnimalsSleepAt} from "../client/src/lib/homeOutdoorLighting";
import {worldMiniPetSleeping} from "../shared/worlds/worldSceneContent";
import {PARK_SCENE_FIREFLY_RADIUS,PARK_SCENE_FIREFLY_ORB_RADIUS,PARK_SCENE_FIREFLY_MAX_REVEAL,PARK_SCENE_LAMP_MAX_REVEAL,PARK_SCENE_FIREFLY_FALLOFF,parkSceneFireflyMaskChannel} from "../client/src/lib/parkSceneLighting";

test("world animals rest from 20:00 to 05:00 in the viewer's timezone, including midnight and DST",()=>{
  for(const [iso,expected] of [["2026-12-01T01:59:59Z",false],["2026-12-01T02:00:00Z",true],["2026-12-01T05:00:00Z",true],["2026-12-01T10:59:59Z",true],["2026-12-01T11:00:00Z",false]] as const)
    assert.equal(worldAnimalsSleepAt(new Date(iso),"America/Chicago"),expected,iso);
  assert.equal(worldAnimalsSleepAt(new Date("2026-07-05T01:00:00Z"),"America/Chicago"),true);
  assert.equal(worldAnimalsSleepAt(new Date("2026-07-05T10:00:00Z"),"America/Chicago"),false);
});
test("scheduled sleep needs no sleep square, and never affects a quest NPC or enemy",()=>{
  const pet={kind:"mini_pet",xPct:.5,yPct:.5};
  assert.ok(worldMiniPetSleeping(pet,[],100,100,1,true));
  assert.equal(worldMiniPetSleeping(pet,[],100,100,1,false),false);
  for(const kind of ["npc","enemy","decor","building"])assert.equal(worldMiniPetSleeping({...pet,kind},[],100,100,1,true),false);
  assert.ok(worldMiniPetSleeping(pet,[{kind:"effect",effectType:"sleep",xPct:.5,yPct:.5,size:10}],100,100,1,false),"daytime sleep spots retained");
});
test("firefly illumination extends beyond the orb but remains softer than lamps and fades to no reveal",()=>{
  assert.ok(PARK_SCENE_FIREFLY_RADIUS >= PARK_SCENE_FIREFLY_ORB_RADIUS*3);
  assert.ok(PARK_SCENE_FIREFLY_MAX_REVEAL < PARK_SCENE_LAMP_MAX_REVEAL);
  assert.ok(PARK_SCENE_FIREFLY_FALLOFF.every(([offset,falloff],i,all)=>i===0||offset>all[i-1][0]&&falloff<all[i-1][1]));
  assert.equal(parkSceneFireflyMaskChannel(0,1),255);
  assert.equal(parkSceneFireflyMaskChannel(1,0),255);
  const svg=readFileSync("client/src/components/ParkFireflySwarm.tsx","utf8");
  assert.doesNotMatch(svg,/mixBlendMode/,"no WebKit-sensitive blending inside the mask");
});
