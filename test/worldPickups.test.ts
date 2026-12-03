import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_PICKUP_FIT, heldWorldPickupSchema, nearestWorldPickup, parseWorldQuestItems, pickupFitSchema, pickupHoldingArm,
  pickupReachable, reprojectWorldQuestItem, visibleWorldQuestItems, worldQuestItemPlacementView,
  type WorldQuestItemView } from "../shared/worlds/worldQuestItems";
import { parkGroundSize } from "../shared/petParkGround";
import { parkOutdoorLightEffects } from "../shared/petParkAtmosphere";
import { WORLD_GAIT_CYCLE, worldArmLocalPoint } from "../client/src/lib/worldWalkGait";
import { WORLD_WALK_SPEED } from "../client/src/lib/worldSceneWalk";

const pickup:WorldQuestItemView={id:"00000000-0000-4000-8000-000000000001",itemId:"lantern",source:"home_decor",
  pickup:true,questKey:null,xPct:.5,yPct:.5,size:85,groundLevel:1,flipped:false,name:"Lantern",imageUrl:"/lantern.png",collectible:true};
const stored=(({name,imageUrl,collectible,...rest})=>rest)(pickup);
test("new pickups are public once per player, quest-linked and legacy unassigned items maintain their rules",()=>{
  const linked={...stored,id:"00000000-0000-4000-8000-000000000002",questKey:"quest"};
  const legacy={...stored,id:"00000000-0000-4000-8000-000000000003",pickup:undefined};
  assert.deepEqual(visibleWorldQuestItems([stored,linked,legacy],new Set(),new Set()),[stored]);
  assert.deepEqual(visibleWorldQuestItems([stored,linked,legacy],new Set(["quest"]),new Set([stored.id])),[linked]);
  assert.equal(parseWorldQuestItems(JSON.stringify([{...stored,source:"home_bundle"}]))?.[0].source,"home_bundle");
  assert.equal(parseWorldQuestItems(JSON.stringify([{...stored,pickup:false}])),null);
});
test("hand selects only reachable, collectible placements in world units after ground expansion",()=>{
  const size=parkGroundSize(1);
  const near={x:.5+40/size.width,y:.5},far={x:.5+200/size.width,y:.5};
  assert.ok(pickupReachable(near,pickup,size));
  assert.equal(pickupReachable(far,pickup,size),false);
  assert.equal(nearestWorldPickup(near,[{...pickup,collectible:false}],size),undefined);
  assert.equal(nearestWorldPickup(near,[{...pickup,id:"far",xPct:far.x},pickup],size)?.id,pickup.id);
  const expanded=reprojectWorldQuestItem(pickup,2),newSize=parkGroundSize(2);
  assert.ok(pickupReachable({x:.5+40/newSize.width,y:.5},expanded,newSize));
});
test("lamp pickup preserves native effects and uses an arm, normal items retain their configured attachment",()=>{
  const lamp={...pickup,fit:DEFAULT_PICKUP_FIT,decorEffects:[{id:"glow",type:"lamp_light" as const,x:.5,y:.5,size:40}]};
  assert.deepEqual(pickupFitSchema.parse(DEFAULT_PICKUP_FIT),DEFAULT_PICKUP_FIT);
  assert.equal(pickupFitSchema.safeParse({...DEFAULT_PICKUP_FIT,partType:"unknown"}).success,false);
  assert.equal(pickupFitSchema.safeParse({...DEFAULT_PICKUP_FIT,xPct:101}).success,false);
  assert.equal(pickupHoldingArm(lamp),"right_arm");
  assert.equal(pickupHoldingArm({...lamp,fit:{...lamp.fit,partType:"left_arm"}}),"left_arm");
  assert.equal(pickupHoldingArm({...lamp,decorEffects:[]}),null);
  const placement=worldQuestItemPlacementView(lamp,"swamp",1);
  assert.equal(placement.kind,"quest_item");
  assert.deepEqual(placement.decorEffects,lamp.decorEffects);
  const size=parkGroundSize(1);
  assert.equal(parkOutdoorLightEffects([placement],{...size,scale:1},{x:-size.width/2+200,y:-size.height/2+200},{width:400,height:400}).length,1);
});
test("travel is modestly faster while gait cadence is exactly unchanged",()=>{
  assert.ok(WORLD_WALK_SPEED>156&&WORLD_WALK_SPEED<175);
  assert.ok(Math.abs(WORLD_WALK_SPEED/WORLD_GAIT_CYCLE-156/128)<1e-10);
});


test("rigid pickup fittings retain legacy data and independently validate held-out position and rotation",()=>{
  const fit={...DEFAULT_PICKUP_FIT,rotationDeg:-12,holdOut:true,
    carryPose:{xPct:89,yPct:53,rotationDeg:32}};
  assert.deepEqual(pickupFitSchema.parse(fit),fit);
  const held=heldWorldPickupSchema.parse({...stored,name:pickup.name,imageUrl:pickup.imageUrl,
    holdId:"10000000-0000-4000-8000-000000000009",fit});
  assert.deepEqual(held.fit,fit);
  assert.equal(pickupHoldingArm(held),"right_arm");
  assert.equal(pickupHoldingArm({...held,fit:{...fit,holdOut:false}}),null);
  assert.equal(pickupHoldingArm({...held,fit:{...fit,partType:"head"}}),null);
  for(const bad of [
    {...fit,rotationDeg:181},
    {...fit,rotationDeg:Infinity},
    {...fit,carryPose:{...fit.carryPose,xPct:-1}},
    {...fit,carryPose:{...fit.carryPose,rotationDeg:-181}},
    {...fit,carryPose:{...fit.carryPose,skew:10}},
  ])assert.equal(pickupFitSchema.safeParse(bad).success,false);
});

test("held-out positions round-trip through either shoulder without rotating the authored canvas point",()=>{
  const point={xPct:85,yPct:65};
  for(const shoulder of [{x:35,y:45},{x:64,y:45}]){
    const angle=shoulder.x<50?42:-42;
    const local=worldArmLocalPoint(point,shoulder,angle);
    const roundTrip=worldArmLocalPoint(local,shoulder,-angle);
    assert.ok(Math.abs(point.xPct-roundTrip.xPct)<1e-10);
    assert.ok(Math.abs(point.yPct-roundTrip.yPct)<1e-10);
  }
});
