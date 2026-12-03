import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { enemyDropListSchema, readEnemyCatalogDrops, rollEnemyCatalogDrops } from "../shared/enemyDropCatalog";
import { parseWorldQuestItems, visibleWorldQuestItems, worldQuestItemReceipt, type WorldQuestItem } from "../shared/worlds/worldQuestItems";
import { fishJointLayer, jointAt, jointAncestors, jointParents, jointPoint, parseArtworkJoint, resolvedJointLayers, validJointGraph } from "../shared/artworkJoints";
import { parseBirdLayers, parseInsectLayers } from "../shared/animatedInsects";
const id1="00000000-0000-4000-8000-000000000001",id2="00000000-0000-4000-8000-000000000002";
const layer=(id:string,x:number,y:number)=>({id,x,y,width:.5,height:.5,pivotX:.5,pivotY:.5});
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);

test("enemy drops validate true catalog references, odds, maximum and duplicates",()=>{
  const drops=[{itemId:"scarf",source:"shop",rate:100},{itemId:"decor",source:"home_decor",rate:50},{itemId:"home",source:"home_bundle",rate:1}];
  assert.ok(enemyDropListSchema.safeParse(drops).success);
  assert.equal(enemyDropListSchema.safeParse([...drops,drops[0]]).success,false);
  assert.equal(enemyDropListSchema.safeParse([{...drops[0],rate:101}]).success,false);
  assert.equal(enemyDropListSchema.safeParse([{...drops[0],source:"npc"}]).success,false);
  const parsed=readEnemyCatalogDrops(JSON.stringify(drops));
  assert.deepEqual(rollEnemyCatalogDrops(parsed,()=>.5).map(x=>x.itemId),["scarf"]);
  assert.deepEqual(rollEnemyCatalogDrops(parsed,()=>0,new Set(["scarf"])).map(x=>x.itemId),["decor","home"]);
  assert.equal(rollEnemyCatalogDrops(Array.from({length:20},(_,i)=>({...parsed[0],itemId:String(i)})),()=>0).length,5);
});

test("unlinked quest placements never leak, active/claimed visibility is per player",()=>{
  const item:WorldQuestItem={id:id1,itemId:"scarf",source:"shop",questKey:null,xPct:.5,yPct:.5,size:100,flipped:false,groundLevel:1};
  const activated={...item,id:id2,questKey:"quest"};
  assert.deepEqual(parseWorldQuestItems(JSON.stringify([item,activated])),[item,activated]);
  assert.equal(parseWorldQuestItems(JSON.stringify([item,item])),null);
  assert.deepEqual(visibleWorldQuestItems([item,activated],new Set(),new Set()),[]);
  assert.deepEqual(visibleWorldQuestItems([item,activated],new Set(["quest"]),new Set()),[activated]);
  assert.deepEqual(visibleWorldQuestItems([item,activated],new Set(["quest"]),new Set([id2])),[]);
  assert.notEqual(worldQuestItemReceipt("player-a",id2),worldQuestItemReceipt("player-b",id2));
  const routes=readFileSync("server/routes/worldQuestItems.routes.ts","utf8");
  assert.match(routes,/questKey:null/);
  assert.match(routes,/await activeQuestKeys\(tx,viewer.id,worldId\)/);
  assert.match(routes,/onConflictDoNothing\(\)/);
  assert.match(routes,/grantLiveCatalogItem\(tx,viewer.id,catalog\)/);
});

test("draggable joint produces two coincident anchors; moving the parent moves the child",()=>{
  const body=layer(id1,.5,.5),wing=layer(id2,.25,.4);
  const attached={...wing,...jointAt(wing,{x:.4,y:.5},body)};
  assert.equal(attached.jointParentId,id1);
  near(jointPoint(attached).x,.4);near(jointPoint(attached).y,.5);
  const current=resolvedJointLayers([{...body,x:.6,y:.7},attached]);
  near(current[1].x,.35);near(current[1].y,.6);
  near(jointPoint(current[1]).x,.5);near(jointPoint(current[1]).y,.7);
  assert.deepEqual(jointAncestors(current[1],current).map(l=>l.id),[id1]);
  assert.deepEqual(jointParents(current[0],current),[]);
  assert.equal(validJointGraph([{...body,jointParentId:id2},attached]),false);
  assert.equal(parseArtworkJoint({...attached,pivotX:2}),null);
});

test("bird and insect joints round-trip without changing older layers and reject cycles or cross-view attachments",()=>{
  const body={...layer(id1,.5,.5),part:"body",view:"front"};
  const wing={...layer(id2,.25,.4),part:"leftWingDown",view:"front"};
  const linked={...wing,...jointAt(wing,{x:.4,y:.5},body)};
  assert.deepEqual(parseBirdLayers([body,linked]),[body,linked]);
  assert.equal(parseBirdLayers([{...body,jointParentId:id2,jointParentX:.5,jointParentY:.5},linked]),null);
  const insectWing={...linked,part:"leftWing"};
  assert.deepEqual(parseInsectLayers([body,insectWing],"flying"),[body,insectWing]);
  assert.equal(parseInsectLayers([{...body,view:"side"},insectWing],"flying"),null);
});

test("fish legacy animation origins are kept until an admin explicitly adjusts them",()=>{
  const tail=fishJointLayer({id:id2,partType:"tail",posX:50,posY:100,width:200,height:100});
  near(tail.pivotX!,.15);near(tail.pivotY!,.5);
  const point=jointPoint(tail);near(point.x,.16);near(point.y,.3);
  const body=fishJointLayer({id:id1,partType:"body",posX:100,posY:100,width:200,height:200});
  const updated={...tail,...jointAt(tail,{x:.3,y:.3},body)};
  assert.equal(updated.jointParentId,id1);
  near(jointPoint(updated).x,.3);
  const renderer=readFileSync("client/src/components/FishPartsArtwork.tsx","utf8");
  assert.match(renderer,/jointAncestors\(part,layers\)/);
});
