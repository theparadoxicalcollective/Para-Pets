import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { HATCHING_SPOT_PREFIX, HATCHING_SPOT_LABEL, hatcheryButtonsValid, hatcherySpots, hatcheryProgress, isRoomPurpose, parseHatcheryAssignments, parseHatcheryNpc, resizeHatchingSpot } from "../shared/worlds/worldHatchery";
import { parseRoomButtons } from "../shared/worlds/worldRoomButtons";

const spot={id:HATCHING_SPOT_PREFIX+randomUUID().slice(9),label:HATCHING_SPOT_LABEL,x:.2,y:.3,width:.2,height:.1};
test("special building types and semantic hatchery spots cannot become ordinary player actions",()=>{
  for(const purpose of ["hatchery","mini_game","attraction"])assert.equal(isRoomPurpose(purpose),true);
  assert.equal(isRoomPurpose("shop"),false);
  assert.deepEqual(parseRoomButtons([spot]),[spot]);
  assert.equal(hatcheryButtonsValid([spot],"hatchery"),true);
  assert.equal(hatcheryButtonsValid([spot],"attraction"),false);
  assert.equal(hatcheryButtonsValid([{...spot,label:"Other action"}],"hatchery"),false);
  assert.deepEqual(hatcherySpots({revision:1,buttons:[spot,{...spot,id:randomUUID()}],roomPurpose:"hatchery"}),[spot]);
  assert.deepEqual(hatcherySpots({revision:1,buttons:[spot],roomPurpose:"mini_game"}),[]);
});
test("a resized hatchery spot stays circular on portrait and landscape artwork and within the scene",()=>{
  for(const [width,height] of [[700,1100],[1200,600],[320,568]]){
    const small=resizeHatchingSpot(spot,60,width,height),big=resizeHatchingSpot(spot,140,width,height);
    assert.ok(small.width<big.width);
    assert.ok(Math.abs(big.width*width-big.height*height)<.00001);
    assert.ok(parseRoomButtons([big]));
    const max=resizeHatchingSpot(spot,10000,width,height);assert.ok(parseRoomButtons([max]));
    assert.ok(Math.abs(max.width*width-max.height*height)<.00001);
  }
});
test("assignment state is unique per player egg and building spot and ignores malformed entries",()=>{
  const a={worldId:"swamp",buildingId:randomUUID(),spotId:spot.id,inventoryId:randomUUID()};
  assert.deepEqual(parseHatcheryAssignments([a,{...a,spotId:HATCHING_SPOT_PREFIX+randomUUID().slice(9)},{...a,inventoryId:randomUUID()},null,{...a,worldId:"invalid"}]),[a]);
  const b={...a,buildingId:randomUUID(),inventoryId:randomUUID()};
  assert.deepEqual(parseHatcheryAssignments([a,b]),[a,b]);
});
test("progress preserves the original egg start and does not hatch before the configured duration",()=>{
  const now=Date.now(),egg={hatchTime:2,hatchStartedAt:new Date(now-3600000).toISOString()};
  assert.deepEqual(hatcheryProgress(egg,now),{ready:false,remaining:3600000,fraction:.5});
  assert.equal(hatcheryProgress(egg,now+3600000).ready,true);
  assert.equal(hatcheryProgress({...egg,hatchStartedAt:null,hatchTime:0},now).ready,false);
  assert.equal(hatcheryProgress({...egg,hatchTime:0},now).ready,true);
});

test("hatchery NPC settings accept only a catalog identity and valid room geometry",()=>{
  const config={npcId:randomUUID(),position:{xPct:.25,yPct:.55,size:180,flipped:true}};
  assert.deepEqual(parseHatcheryNpc({...config,imageUrl:"untrusted",position:{...config.position,revision:9}}),config);
  assert.equal(parseHatcheryNpc(null),null);
  for(const invalid of [{...config,npcId:"not-an-id"},{...config,position:{...config.position,xPct:-.1}},
    {...config,position:{...config.position,size:501}},{...config,position:{...config.position,flipped:"true"}}]){
    assert.equal(parseHatcheryNpc(invalid),null);
  }
});
