import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { isWorldCombatView, nearestWorldEnemy, nearbyWorldLoot, orderWorldBag, moveWorldBagItem,
  worldDistance, worldEnemyFeet, worldLootLanding, worldPartyNearEnemies, WORLD_PARTY_PET_SCALE, WORLD_LOOT_JUMP_MS,
  WORLD_ENEMY_RESPAWN_MS, WORLD_LOOT_LIFETIME_MS } from "../shared/worlds/worldExplorationCombat";
import { worldCombatRequestSchema, worldCombatView, worldEncounterExpired } from "../server/worldExplorationCombat";
import type { WorldBagItem, WorldDrop } from "../shared/worlds/worldBag";

const world={width:1800,height:2700};
const origin={x:.5,y:.5};
const visitId=randomUUID(),placementId=randomUUID(),chestId=randomUUID(),dropId=randomUUID(),enemyId=randomUUID();
const coin:WorldDrop={kind:"coin",assetId:"coin",name:"Coin",imageUrl:"/coin.png",quantity:2};
const landed=worldLootLanding(origin,0,1,world);
test("combat accepts only target and position, never client damage/rewards or invalid coordinates",()=>{
  const request={action:"attack",placementId,position:origin,visitId};
  assert.ok(worldCombatRequestSchema.safeParse(request).success);
  for(const extra of [{damage:9999},{coins:20},{worldId:"other"},{reward:coin}])
    assert.equal(worldCombatRequestSchema.safeParse({...request,...extra}).success,false);
  assert.equal(worldCombatRequestSchema.safeParse({...request,position:{x:1.1,y:.5}}).success,false);
  assert.equal(worldCombatRequestSchema.safeParse({...request,placementId:"untrusted"}).success,false);
  assert.ok(worldCombatRequestSchema.safeParse({action:"pickup",chestId,dropId,position:landed,visitId}).success);
});
test("attack targets nearest live authored enemy with world-space reach, not device pixels",()=>{
  const near={id:"near",xPct:.52,yPct:.496,size:44};
  const other={id:"other",xPct:.54,yPct:.495,size:48};
  const far={id:"far",xPct:.9,yPct:.9,size:100};
  assert.equal(nearestWorldEnemy(origin,[far,other,near],{},world)?.id,"near");
  assert.equal(nearestWorldEnemy(origin,[far,near,other],{near:{health:0,defeated:true}},world)?.id,"other");
  assert.equal(nearestWorldEnemy(origin,[far],{},world),undefined);
  assert.ok(worldDistance(origin,worldEnemyFeet(near,world),world)<50);
});
test("loot scatters from chest, lands within walkable edge bounds, and cannot collect before opening/landing",()=>{
  const edge={x:0,y:0};
  for(let i=0;i<7;i++){
    const p=worldLootLanding(edge,i,7,world);
    assert.ok(p.x>=14/world.width&&p.y>=14/world.height);
    assert.ok(worldDistance(edge,p,world)>30);
  }
  const drop={...coin,id:dropId,position:landed};
  const closed={id:chestId,position:origin,openedAt:null,drops:[drop]};
  assert.equal(nearbyWorldLoot([closed],landed,world,10000),undefined);
  const open={...closed,openedAt:5000};
  assert.equal(nearbyWorldLoot([open],landed,world,5000+WORLD_LOOT_JUMP_MS-1),undefined);
  assert.equal(nearbyWorldLoot([open],origin,world,6000),undefined);
  assert.deepEqual(nearbyWorldLoot([open],landed,world,6000),{action:"pickup",chestId,dropId,position:landed});
});
test("server snapshots conceal unopened rewards and remove claimed drops without respawning early",()=>{
  const chest={id:chestId,position:origin,openedAt:null,createdAt:1000,
    loot:[{id:dropId,position:landed,drop:coin,claimed:false}]};
  const encounter={enemyId,health:0,chest};
  const state={version:1 as const,lastAttackAt:1000,encounters:{[placementId]:encounter},visitId:null,bag:[]};
  const closed=worldCombatView(state,1200);
  assert.ok(isWorldCombatView(closed));
  assert.deepEqual(closed.chests[0].drops,[]);
  assert.equal(closed.enemies[placementId].defeated,true);
  assert.equal(worldEncounterExpired(encounter,1000+WORLD_ENEMY_RESPAWN_MS),false);
  const opened={...encounter,chest:{...chest,openedAt:1200}};
  const openState={...state,encounters:{[placementId]:opened}};
  assert.equal(worldCombatView(openState,1800).chests[0].drops[0].id,dropId);
  const claimed={...opened,chest:{...opened.chest,loot:[{...chest.loot[0],claimed:true}]}};
  const collected={...state,encounters:{[placementId]:claimed}};
  assert.deepEqual(worldCombatView(collected,2000).chests,[]);
  assert.ok(worldCombatView(collected,2000).enemies[placementId].defeated);
  assert.deepEqual(worldCombatView(collected,1000+WORLD_ENEMY_RESPAWN_MS).enemies,{});
  assert.equal(worldEncounterExpired(encounter,1000+WORLD_LOOT_LIFETIME_MS),true);
  assert.equal(isWorldCombatView({enemies:{},chests:[{id:"bad",position:{x:NaN,y:0},openedAt:null,drops:[]}]}),false);
});
test("rearranging the bag preserves every entry without losing or cloning rewards",()=>{
  const items:WorldBagItem[]=Array.from({length:13},(_,i)=>({...coin,kind:"item",key:"item-"+i,quantity:1}));
  const order=moveWorldBagItem(items,"item-12","item-0");
  const sorted=orderWorldBag(items,order);
  assert.equal(sorted.length,13);
  assert.equal(sorted[0].key,"item-12");
  assert.equal(new Set(sorted.map(item=>item.key)).size,13);
  assert.equal(orderWorldBag(items.filter(i=>i.key!=="item-12"),order)[0].key,"item-0");
});

test("party emerges only near enemy placements with a stable exit threshold and smaller scale",()=>{
  const map={width:1000,height:1000};
  const enemy={id:"enemy",xPct:.5,yPct:.475,size:100}; // feet at .5,.5
  assert.equal(worldPartyNearEnemies({x:.5,y:.5},[],map),false);
  assert.equal(worldPartyNearEnemies({x:.5,y:.5},[enemy],map),true);
  assert.equal(worldPartyNearEnemies({x:.84,y:.5},[enemy],map),false);
  assert.equal(worldPartyNearEnemies({x:.84,y:.5},[enemy],map,true),true);
  assert.equal(worldPartyNearEnemies({x:.95,y:.5},[enemy],map,true),false);
  assert.ok(WORLD_PARTY_PET_SCALE>0 && WORLD_PARTY_PET_SCALE<1);
});
