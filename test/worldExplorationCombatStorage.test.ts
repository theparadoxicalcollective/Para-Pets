import { registerWorldSceneDraftRoutes } from "../server/routes/worldSceneDraft.routes";
import { readAttractionDimmer } from "../server/attractionSceneAccess";
import { registerHolidayEventRoutes } from "../server/routes/holidayEvent.routes";
import { readHolidayBalance, readHolidayEvent } from "../server/holidayEvent";
import { defaultHolidayEvent, holidayEventKey, HOLIDAY_DAY_MS } from "../shared/worlds/holidayEvent";
import { attractionSceneId } from "../shared/worlds/worldAttractions";
import { roomButtonKey } from "../shared/worlds/worldRoomButtons";
import { worldLockKey } from "../shared/worlds/worldAccess";
import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import type { db as database } from "../server/db";
import { applyWorldCombatCommand, readWorldCombat, readWorldVisitBag, returnWorldVisitPickup } from "../server/worldExplorationCombat";
import { advanceLonelleQuest, loadLonelleQuest } from "../server/lonelleQuest";
import { lonelleQuestSetting, LONELLE_ADORNMENT_SHOP_QUEST_KEY as QUEST } from "../shared/worlds/lonelleQuest";
import { lonelleAdornmentShopLocked } from "../server/routes/worldScenePublication.routes";
import { LONELLE_ADORNMENT_SHOP_QUEST_KEY } from "../shared/worlds/elysianBayou";
import { registerWorldQuestItemRoutes, loadWorldQuestItems } from "../server/routes/worldQuestItems.routes";
import { readWorldBag, recordWorldPickup } from "../server/worldBag";
import { applyWorldGround, readWorldGround, restoreLegacyLanternBag } from "../server/worldBagGround";
import { DEFAULT_PICKUP_FIT, worldQuestItemKey, worldQuestItemReceipt, type WorldQuestItemScene } from "../shared/worlds/worldQuestItems";
import { enemyDropKey } from "../shared/enemyDropCatalog";
import { worldEnemyKey } from "../shared/worlds/worldEnemyPlacements";
import { WORLD_ATTACK_COOLDOWN_MS, WORLD_LOOT_JUMP_MS } from "../shared/worlds/worldExplorationCombat";

// A disposable, minimal native inventory/catalog fixture. Never uses the
// deployment database or changes its schema.
export const combatFixtureDDL = `
CREATE TABLE game_settings (key varchar PRIMARY KEY, value text NOT NULL);
CREATE TABLE world_scene_drafts(world_id varchar PRIMARY KEY, ground_level integer NOT NULL);
CREATE TABLE enemies(id varchar PRIMARY KEY, health integer NOT NULL, is_boss boolean NOT NULL);
CREATE TABLE user_clearing_loadouts(user_id varchar PRIMARY KEY, helmet_inventory_id varchar,weapon_inventory_id varchar,
 armor_inventory_id varchar,charm_inventory_id varchar,boots_inventory_id varchar,updated_at timestamp DEFAULT now());
CREATE TABLE users(id varchar PRIMARY KEY,coins integer DEFAULT 0,essence integer DEFAULT 0,total_coins_earned integer DEFAULT 0);
CREATE TABLE shop_items(id varchar PRIMARY KEY,name text,type text,price integer,world_id varchar,fishing_type text,
 image_url text,egg_image_url text,hatched_image_url text,rarity integer,description text,special_type text,star_rarity integer,
 clearing_slot text,atk_boost integer,def_boost integer,health_boost integer,pole_max_uses integer,is_refillable boolean,clearing_attack_style text,home_effect text,home_effect_x real,home_effect_y real,home_effect_size integer);
CREATE TABLE player_clothing_drafts(shop_item_id varchar,shop_image_url text,universal boolean,deleted_at timestamp,
 published_at timestamp,published_category text,published_segments jsonb);
CREATE TABLE home_decor_items(id varchar PRIMARY KEY,name text,price integer,image_url text,home_effect text,home_effect_x real,home_effect_y real,home_effect_size integer);
CREATE TABLE house_bundles(id varchar PRIMARY KEY,name text,price integer,shop_image_url text,bg_image_url text);
CREATE TABLE user_inventory(id varchar PRIMARY KEY DEFAULT gen_random_uuid(),user_id varchar,shop_item_id varchar,
 quantity integer,hatch_started_at timestamp,pole_uses_left integer,garden_water_left integer,acquired_at timestamp DEFAULT now(),is_listed boolean DEFAULT false,
 is_hatched boolean DEFAULT false,pet_atk integer,pet_def integer,pet_level integer DEFAULT 1,pet_level_points integer DEFAULT 0,
 xp_boost_until timestamp,xp_boost_pct integer DEFAULT 0);
CREATE TABLE pvp_battle_groups(user_id varchar PRIMARY KEY,pet_inventory_ids text[]);
CREATE TABLE player_progression(user_id varchar PRIMARY KEY,level integer DEFAULT 1,total_xp integer DEFAULT 0,stars integer DEFAULT 1,cycle_start_xp integer DEFAULT 0,updated_at timestamp DEFAULT now());
CREATE TABLE player_xp_receipts(id varchar PRIMARY KEY DEFAULT gen_random_uuid(),user_id varchar,source text,event_id varchar,amount integer,
 level_after integer,total_xp_after integer,created_at timestamp DEFAULT now(),UNIQUE(user_id,source,event_id));
CREATE TABLE daily_quests(quest_key text,is_active boolean);
CREATE TABLE user_daily_quest_progress(id varchar PRIMARY KEY DEFAULT gen_random_uuid(),quest_key text,user_id varchar,quest_date text,completed boolean);
CREATE TABLE user_janson_quests(user_id varchar,quest_key text,accepted_at timestamp,completed_at timestamp,reward_claimed_at timestamp);
CREATE TABLE user_janson_daily_quests(user_id varchar,quest_day date,accepted_at timestamp,completed_at timestamp,reward_claimed_at timestamp);
CREATE TABLE user_ginny_mini_pet_quests(user_id varchar,accepted_at timestamp,completed_at timestamp,reward_claimed_at timestamp);
CREATE TABLE user_home_decor_inventory(id varchar PRIMARY KEY DEFAULT gen_random_uuid(),user_id varchar,decor_item_id varchar,quantity integer);

`;
export async function exerciseWorldCombatStore(db:typeof database) {
  const user={id:"player-one"},other={id:"player-two"},enemyId=randomUUID(),placementId=randomUUID(),itemId=randomUUID(),visitId=randomUUID();
  const position={x:.5,y:.5},now=1_000_000;
  await db.execute(sql`INSERT INTO users(id) VALUES(${user.id}),(${other.id})`);
  await db.execute(sql`INSERT INTO world_scene_drafts VALUES('swamp',1)`);
  await db.execute(sql`INSERT INTO enemies VALUES(${enemyId},20,false)`);
  await db.execute(sql`INSERT INTO shop_items(id,name,type,price,image_url) VALUES(${itemId},'Test collectible','item',0,'/reward.png')`);
  await db.execute(sql`INSERT INTO game_settings(key,value) VALUES
    (${worldEnemyKey("swamp")},${JSON.stringify([{id:placementId,enemyId,xPct:.5,yPct:.49,size:108,flipped:false,groundLevel:1}])}),
    (${enemyDropKey(enemyId)},${JSON.stringify([{itemId,source:"shop",rate:100}])})`);
  const attack={action:"attack" as const,placementId,position,visitId};
  await assert.rejects(applyWorldCombatCommand(db,user,"swamp",{...attack,position:{x:.9,y:.9}},now),/closer/);
  await assert.rejects(applyWorldCombatCommand(db,user,"swamp",attack,now),/Equip a weapon first/);
  assert.deepEqual((await readWorldCombat(db,user,"swamp")).enemies,{},"unarmed attack cannot mutate monster HP");
  const swordId=randomUUID(),ownedSword=randomUUID();
  await db.execute(sql`INSERT INTO shop_items(id,name,type,price,clearing_slot,star_rarity,atk_boost) VALUES
    (${swordId},'Test sword','clearing_equipment',0,'weapon',1,0)`);
  await db.execute(sql`INSERT INTO user_inventory(id,user_id,shop_item_id,quantity) VALUES(${ownedSword},${user.id},${swordId},1)`);
  await assert.rejects(applyWorldCombatCommand(db,user,"swamp",attack,now),/Equip a weapon first/);
  await db.execute(sql`INSERT INTO user_clearing_loadouts(user_id,weapon_inventory_id) VALUES(${user.id},${ownedSword}),(${other.id},${ownedSword})`);
  await assert.rejects(applyWorldCombatCommand(db,other,"swamp",attack,now),/Equip a weapon first/);
  await db.execute(sql`UPDATE user_inventory SET is_listed=true WHERE id=${ownedSword}`);
  await assert.rejects(applyWorldCombatCommand(db,user,"swamp",attack,now),/Equip a weapon first/);
  await db.execute(sql`UPDATE user_inventory SET is_listed=false WHERE id=${ownedSword}`);
  const petSku=randomUUID(),petA=randomUUID(),petB=randomUUID(),egg=randomUUID(),foreign=randomUUID(),unselected=randomUUID();
  await db.execute(sql`INSERT INTO shop_items(id,name,type,price) VALUES(${petSku},'Pet','pet',0)`);
  await db.execute(sql`INSERT INTO user_inventory(id,user_id,shop_item_id,quantity,is_hatched,pet_level_points,xp_boost_pct,xp_boost_until)
    VALUES(${petA},${user.id},${petSku},1,true,132,50,now()+interval '1 day'),
    (${petB},${user.id},${petSku},1,true,0,0,null),
    (${egg},${user.id},${petSku},1,false,0,0,null),
    (${unselected},${user.id},${petSku},1,true,0,0,null),
    (${foreign},${other.id},${petSku},1,true,0,0,null)`);
  await db.execute(sql`INSERT INTO pvp_battle_groups VALUES(${user.id},ARRAY[${petA},${egg},${foreign}])`);
  const first=await applyWorldCombatCommand(db,user,"swamp",attack,now);
  assert.equal(first.enemies[placementId].health,10);
  await assert.rejects(applyWorldCombatCommand(db,user,"swamp",attack,now+1),/recovering/);
  await db.execute(sql`UPDATE user_clearing_loadouts SET weapon_inventory_id=null WHERE user_id=${user.id}`);
  await assert.rejects(applyWorldCombatCommand(db,user,"swamp",attack,now+WORLD_ATTACK_COOLDOWN_MS),/Equip a weapon first/);
  await db.execute(sql`UPDATE user_clearing_loadouts SET weapon_inventory_id=${ownedSword} WHERE user_id=${user.id}`);
  // A team change between hits preserves the first participant and adds the
  // new selected pet, but never eggs, outsiders or unselected pets.
  await db.execute(sql`UPDATE pvp_battle_groups SET pet_inventory_ids=ARRAY[${petB}] WHERE user_id=${user.id}`);
  const second=await applyWorldCombatCommand(db,user,"swamp",attack,now+WORLD_ATTACK_COOLDOWN_MS);
  const chest=second.chests[0];
  assert.equal(second.enemies[placementId].defeated,true);
  await assert.rejects(applyWorldCombatCommand(db,user,"swamp",attack,now+2*WORLD_ATTACK_COOLDOWN_MS),/already been defeated/);
  const xp=Object.fromEntries((await db.execute(sql`SELECT id,pet_level,pet_level_points FROM user_inventory WHERE shop_item_id=${petSku}`)).rows
    .map(row=>[row.id,[row.pet_level,row.pet_level_points]]));
  assert.deepEqual(xp[petA],[2,5],"boosted XP uses existing pet curve");
  assert.deepEqual(xp[petB],[1,5]);
  for(const id of [egg,unselected,foreign])assert.deepEqual(xp[id],[1,0]);
  assert.equal((await db.execute(sql`SELECT total_xp FROM player_progression WHERE user_id=${user.id}`)).rows[0].total_xp,3);
  assert.equal((await db.execute(sql`SELECT count(*)::int n FROM player_xp_receipts WHERE user_id=${user.id}`)).rows[0].n,1);
  assert.equal(chest.openedAt,null);
  assert.deepEqual(chest.drops,[]);
  assert.deepEqual((await readWorldCombat(db,other,"swamp")).enemies,{});
  await assert.rejects(applyWorldCombatCommand(db,other,"swamp",{action:"open",chestId:chest.id,position,visitId},now+800),/no longer/);
  const openTime=now+WORLD_ATTACK_COOLDOWN_MS+10;
  const opened=await applyWorldCombatCommand(db,user,"swamp",{action:"open",chestId:chest.id,position,visitId},openTime);
  assert.equal(opened.chests[0].drops.length,2,"currency plus configured catalog item");
  assert.equal((await db.execute(sql`SELECT coins FROM users WHERE id=${user.id}`)).rows[0].coins,0);
  assert.deepEqual(await readWorldVisitBag(db,user.id,"swamp",visitId),[]);
  for(const drop of opened.chests[0].drops){
    const pickup={action:"pickup" as const,chestId:chest.id,dropId:drop.id,position:drop.position,visitId};
    await assert.rejects(applyWorldCombatCommand(db,user,"swamp",pickup,openTime+1),/land/);
    await assert.rejects(applyWorldCombatCommand(db,user,"swamp",{...pickup,position:{x:.9,y:.9}},openTime+WORLD_LOOT_JUMP_MS),/Walk over/);
    // Retrying a pickup cannot grant another item or currency.
    await Promise.all([
      applyWorldCombatCommand(db,user,"swamp",pickup,openTime+WORLD_LOOT_JUMP_MS),
      applyWorldCombatCommand(db,user,"swamp",pickup,openTime+WORLD_LOOT_JUMP_MS+1),
    ]);
  }
  const saved=await readWorldVisitBag(db,user.id,"swamp",visitId);
  assert.equal(saved.length,2);
  const earned=saved.find(row=>row.kind==="coin")!.quantity;
  assert.equal(Number((await db.execute(sql`SELECT coins FROM users WHERE id=${user.id}`)).rows[0].coins),earned);
  assert.equal((await db.execute(sql`SELECT id FROM user_inventory WHERE user_id=${user.id} AND shop_item_id=${itemId}`)).rows.length,1);
  assert.deepEqual(await readWorldVisitBag(db,user.id,"haunted_woods",visitId),[]);
  assert.deepEqual(await readWorldVisitBag(db,user.id,"swamp",randomUUID()),[],"the next visit has no old followers");
  assert.deepEqual(await readWorldVisitBag(db,other.id,"swamp",visitId),[]);
  // A native sale removes the ownership record and therefore the follower.
  await db.execute(sql`DELETE FROM user_inventory WHERE user_id=${user.id} AND shop_item_id=${itemId}`);
  assert.equal((await readWorldVisitBag(db,user.id,"swamp",visitId)).length,1);
}

test("world combat persists one-time native reward grants, private chests and visit-only chest bags and one-time team/player XP (Postgres)",{
  skip:!process.env.PURCHASE_TEST_DATABASE_URL,
},async()=>{
  const schema="world_combat_"+randomUUID().replaceAll("-","");
  const url=process.env.PURCHASE_TEST_DATABASE_URL!;
  const setup=new pg.Pool({connectionString:url});
  await setup.query(`CREATE SCHEMA "${schema}"`);
  const pool=new pg.Pool({connectionString:url,options:`-c search_path=${schema}`});
  try{
    await pool.query(combatFixtureDDL);
    await exerciseWorldCombatStore(drizzle(pool) as unknown as typeof database);
  }finally{
    await pool.end();await setup.query(`DROP SCHEMA "${schema}" CASCADE`);await setup.end();
  }
});

export async function exerciseWorldPickupStore(db:typeof database){
  const owner={id:"pickup-owner"},other={id:"pickup-other"},placementId=randomUUID(),decorId=randomUUID();
  const placement={id:placementId,itemId:decorId,source:"home_decor",questKey:null,pickup:true,xPct:.5,yPct:.5,size:90,flipped:false,groundLevel:1};
  await db.execute(sql`INSERT INTO users(id) VALUES(${owner.id}),(${other.id})`);
  await db.execute(sql`INSERT INTO world_scene_drafts VALUES('swamp',1)`);
  await db.execute(sql`INSERT INTO home_decor_items(id,name,image_url,price) VALUES(${decorId},'Lantern','/lamp.png',100)`);
  await db.execute(sql`INSERT INTO game_settings(key,value) VALUES(${worldQuestItemKey("swamp")},${JSON.stringify([placement])})`);
  let handler:any,fitHandler:any;
  const app={get(){},put(path:string,_auth:any,fn:any){if(path.endsWith("/pickups/:source/:itemId"))fitHandler=fn;},patch(){},delete(){},post(path:string,_auth:any,fn:any){if(path.endsWith("/:action"))handler=fn;}};
  registerWorldQuestItemRoutes(app as any,{db,isAuthenticated:((_req:any,_res:any,next:any)=>next()),isAdmin:((_req:any,_res:any,next:any)=>next())});
  const call=async(action:string,body:any,user=owner)=>{
    let status=200,payload:any;
    await handler({params:{worldId:"swamp",placementId,action},body,user},{status(code:number){status=code;return this;},json(data:any){payload=data;}});
    return {status,payload};
  };
  assert.equal(await lonelleAdornmentShopLocked(db,"swamp",owner),true);
  assert.equal(await lonelleAdornmentShopLocked(db,"haunted_woods",owner),false);
  assert.equal(await lonelleAdornmentShopLocked(db,"swamp",{...owner,isAdmin:true}),false);
  await db.execute(sql`INSERT INTO user_daily_quest_progress(quest_key,user_id,quest_date,completed) VALUES
    ('lonelle_old_scarf',${owner.id},'2026-01-01',true),
    (${LONELLE_ADORNMENT_SHOP_QUEST_KEY},${other.id},'2026-01-01',true),
    (${LONELLE_ADORNMENT_SHOP_QUEST_KEY},${owner.id},'2026-01-01',false)`);
  assert.equal(await lonelleAdornmentShopLocked(db,"swamp",owner),true,"old, other-player and incomplete quests cannot unlock");
  await db.execute(sql`UPDATE user_daily_quest_progress SET completed=true WHERE user_id=${owner.id} AND quest_key=${LONELLE_ADORNMENT_SHOP_QUEST_KEY}`);
  assert.equal(await lonelleAdornmentShopLocked(db,"swamp",owner),true,"reserved daily rows do not grant story completion");
  await db.execute(sql`INSERT INTO game_settings(key,value) VALUES(${lonelleQuestSetting(owner.id)},${JSON.stringify({stage:"complete",rewardInventoryId:"old-reward",rewardItemId:"reward-sku"})})`);
  assert.equal(await lonelleAdornmentShopLocked(db,"swamp",owner),false,"completion remains valid on a later day");
  assert.equal((await call("collect",{position:{x:.9,y:.9}})).status,400);
  const grab=await call("collect",{position:{x:.5,y:.5}});
  assert.equal(grab.status,200);
  const held=(grab.payload as WorldQuestItemScene).carriedPickup!;
  assert.ok(held.holdId);
  assert.deepEqual(grab.payload.questItems,[]);
  assert.equal((await loadWorldQuestItems(db,"swamp",owner)).carriedPickup?.holdId,held.holdId);
  const saveFit=async(body:any)=>{
    let status=200,payload:any;
    await fitHandler({params:{source:"home_decor",itemId:decorId},body},{status(code:number){status=code;return this;},json(data:any){payload=data;}});
    return {status,payload};
  };
  const newFit={...DEFAULT_PICKUP_FIT,holdOut:true,rotationDeg:-10,
    carryPose:{xPct:88,yPct:62,rotationDeg:18}};
  assert.equal((await saveFit({...newFit,partType:"head"})).status,400);
  assert.equal((await saveFit({...newFit,rotationDeg:181})).status,400);
  const saved=await saveFit(newFit);
  assert.equal(saved.status,200);assert.deepEqual(saved.payload,newFit);
  const refreshed=(await loadWorldQuestItems(db,"swamp",owner)).carriedPickup;
  assert.equal(refreshed?.holdId,held.holdId,"updating appearance must not change the reservation");
  assert.deepEqual(refreshed?.fit,newFit);
  assert.equal((await loadWorldQuestItems(db,"swamp",other)).questItems.length,1,"other players retain their own placement");
  assert.deepEqual(await readWorldBag(db,owner.id,"swamp"),[]);
  assert.equal((await db.execute(sql`SELECT count(*)::int n FROM user_home_decor_inventory`)).rows[0].n,0);
  assert.equal((await call("store",{holdId:held.holdId},other)).status,409);
  const drop=await call("drop",{holdId:held.holdId,position:{x:.9,y:.9}});
  assert.equal(drop.status,200);assert.equal(drop.payload.carriedPickup,null);
  assert.equal(drop.payload.questItems[0].xPct,.5);assert.equal(drop.payload.questItems[0].yPct,.5);
  const again=await call("collect",{position:{x:.5,y:.5}});
  assert.notEqual(again.payload.carriedPickup.holdId,held.holdId);
  assert.deepEqual(again.payload.carriedPickup.fit,newFit);
  assert.equal((await call("drop",{holdId:held.holdId})).status,409,"stale drop cannot clear later hold");
  const requests=await Promise.all([call("store",{holdId:again.payload.carriedPickup.holdId}),call("store",{holdId:again.payload.carriedPickup.holdId})]);
  assert.deepEqual(requests.map(r=>r.status).sort(),[200,409]);
  assert.equal((await db.execute(sql`SELECT quantity FROM user_home_decor_inventory WHERE user_id=${owner.id}`)).rows[0].quantity,1);
  assert.equal((await readWorldBag(db,owner.id,"swamp"))[0].name,"Lantern");
  assert.deepEqual(await readWorldBag(db,owner.id,"haunted_woods"),[]);
  assert.equal((await loadWorldQuestItems(db,"swamp",owner)).questItems.length,0);
  assert.equal((await call("collect",{position:{x:.5,y:.5}})).status,409);
  assert.equal((await db.execute(sql`SELECT count(*)::int n FROM game_settings WHERE key=${worldQuestItemReceipt(owner.id,placementId)}`)).rows[0].n,1);
}

test("Postgres pickup reservations survive reload, return to original location, and store once in native and world inventory",{
  skip:!process.env.PURCHASE_TEST_DATABASE_URL,
},async()=>{
  const schema="world_pickup_"+randomUUID().replaceAll("-","");
  const url=process.env.PURCHASE_TEST_DATABASE_URL!;
  const setup=new pg.Pool({connectionString:url});await setup.query(`CREATE SCHEMA "${schema}"`);
  const pool=new pg.Pool({connectionString:url,options:`-c search_path=${schema}`});
  try{await pool.query(combatFixtureDDL);await exerciseWorldPickupStore(drizzle(pool) as unknown as typeof database);}
  finally{await pool.end();await setup.query(`DROP SCHEMA "${schema}" CASCADE`);await setup.end();}
});

export async function exerciseWorldBagGround(db:typeof database){
  const player={id:"legacy-merchant"},other={id:"other-merchant"},visitId=randomUUID();
  const lanternId=randomUUID(),originId=randomUUID(),ordinaryId=randomUUID(),otherId=randomUUID(),ordinarySku=randomUUID();
  const original={id:originId,itemId:lanternId,source:"home_decor",questKey:null,pickup:true,xPct:.4,yPct:.6,size:90,flipped:false,groundLevel:1};
  await db.execute(sql`INSERT INTO users(id) VALUES(${player.id}),(${other.id})`);
  await db.execute(sql`INSERT INTO world_scene_drafts VALUES('swamp',1)`);
  await db.execute(sql`INSERT INTO home_decor_items(id,name,image_url,price) VALUES
    (${lanternId},'Lantern','/lantern.png',100),(${ordinarySku},'Bowl','/bowl.png',100)`);
  await db.execute(sql`INSERT INTO game_settings(key,value) VALUES
    (${worldQuestItemKey("swamp")},${JSON.stringify([original])}),
    (${worldQuestItemReceipt(player.id,originId)},'pickup')`);
  await db.execute(sql`INSERT INTO user_home_decor_inventory(id,user_id,decor_item_id,quantity) VALUES
    (${otherId},${player.id},${lanternId},2),(${ordinaryId},${player.id},${ordinarySku},2)`);
  await Promise.all([restoreLegacyLanternBag(db,player.id,"swamp",visitId),restoreLegacyLanternBag(db,player.id,"swamp",visitId)]);
  await restoreLegacyLanternBag(db,other.id,"swamp",visitId);
  const getQty=async(id:string)=>Number((await db.execute(sql`SELECT quantity FROM user_home_decor_inventory WHERE id=${id}`)).rows[0]?.quantity??0);
  assert.equal(await getQty(otherId),2,"the old lantern grant is linked, not duplicated");
  assert.deepEqual(await readWorldBag(db,other.id,"swamp"),[]);
  let bag=await readWorldBag(db,player.id,"swamp");
  assert.equal(bag.length,1);
  assert.equal(bag[0].name,"Lantern");assert.equal(bag[0].canDrop,true);
  assert.equal((await loadWorldQuestItems(db,"swamp",player)).questItems.length,0);
  const returned={action:"place" as const,visitId,key:bag[0].key,actionId:randomUUID(),position:{x:.8,y:.8}};
  assert.equal((await applyWorldGround(db,player,"swamp",returned)).returned,true);
  assert.equal((await applyWorldGround(db,player,"swamp",returned)).returned,true,"retry does not consume another owned item");
  assert.equal(await getQty(otherId),1);
  assert.deepEqual(await readWorldBag(db,player.id,"swamp"),[]);
  assert.equal((await loadWorldQuestItems(db,"swamp",player)).questItems[0].xPct,.4);
  assert.equal((await loadWorldQuestItems(db,"swamp",other)).questItems[0].yPct,.6);
  await restoreLegacyLanternBag(db,player.id,"swamp",visitId);
  assert.deepEqual(await readWorldBag(db,player.id,"swamp"),[],"cleared claim is not recreated");
  const bowlPickup={id:randomUUID(),owned:{table:"decor" as const,id:ordinaryId},drops:[{kind:"item" as const,assetId:ordinarySku,name:"Bowl",imageUrl:"/bowl.png",quantity:2}]};
  await recordWorldPickup(db,player.id,"swamp",bowlPickup);
  bag=await readWorldBag(db,player.id,"swamp");
  assert.equal(bag.length,2);
  const place={action:"place" as const,visitId,key:bag[0].key,position:{x:.45,y:.55},actionId:randomUUID()};
  const dropped=await applyWorldGround(db,player,"swamp",place);
  assert.equal(dropped.returned,false);assert.equal(dropped.ground.length,1);
  assert.equal(dropped.ground[0].xPct,.45);assert.equal(dropped.ground[0].temporary,true);
  assert.equal((await applyWorldGround(db,player,"swamp",place)).ground.length,1);
  assert.equal(await getQty(ordinaryId),1);
  assert.equal((await readWorldBag(db,player.id,"swamp")).length,1);
  assert.deepEqual(await readWorldGround(db,other,"swamp",visitId),[]);
  assert.deepEqual(await readWorldGround(db,player,"swamp",randomUUID()),[]);
  await assert.rejects(applyWorldGround(db,other,"swamp",{action:"collect",visitId,id:dropped.ground[0].id,position:place.position}),/no longer/);
  await assert.rejects(applyWorldGround(db,player,"swamp",{action:"collect",visitId,id:dropped.ground[0].id,position:{x:.9,y:.9}}),/closer/);
  const picked=await applyWorldGround(db,player,"swamp",{action:"collect",visitId,id:dropped.ground[0].id,position:place.position});
  assert.deepEqual(picked.ground,[]);assert.equal(await getQty(ordinaryId),2);
  assert.equal((await readWorldBag(db,player.id,"swamp")).length,2);
  await assert.rejects(applyWorldGround(db,player,"swamp",{action:"collect",visitId,id:dropped.ground[0].id,position:place.position}),/no longer/);
  // A chest item uses its original visit-only inventory lifetime after
  // placement and retrieval, rather than becoming a second persistent grant.
  const chestSku=randomUUID(),chestOwned=randomUUID(),chestId=randomUUID();
  await db.execute(sql`INSERT INTO home_decor_items(id,name,image_url,price) VALUES(${chestSku},'Chest decor','/chest.png',100)`);
  await db.execute(sql`INSERT INTO user_home_decor_inventory(id,user_id,decor_item_id,quantity) VALUES(${chestOwned},${player.id},${chestSku},1)`);
  await db.transaction(tx=>returnWorldVisitPickup(tx,player.id,"swamp",visitId,{id:chestId,owned:{table:"decor",id:chestOwned},drops:[{kind:"item",assetId:chestSku,name:"Chest decor",imageUrl:"/chest.png",quantity:1}]}));
  const chestBag=await readWorldVisitBag(db,player.id,"swamp",visitId);
  const chestDrop=await applyWorldGround(db,player,"swamp",{...place,key:chestBag[0].key,actionId:randomUUID()});
  assert.deepEqual(await readWorldVisitBag(db,player.id,"swamp",visitId),[]);
  await applyWorldGround(db,player,"swamp",{action:"collect",visitId,id:chestDrop.ground[0].id,position:place.position});
  assert.equal((await readWorldVisitBag(db,player.id,"swamp",visitId)).length,1);
  assert.equal((await readWorldBag(db,player.id,"swamp")).length,2);
  bag=await readWorldBag(db,player.id,"swamp");
  await applyWorldGround(db,player,"swamp",{...place,key:bag[0].key,actionId:randomUUID()});
  await applyWorldGround(db,player,"swamp",{action:"leave",visitId});
  assert.deepEqual(await readWorldGround(db,player,"swamp",visitId),[]);
  assert.equal(await getQty(ordinaryId),2,"abandoned artwork vanishes, native ownership is not destroyed");
  assert.equal((await readWorldBag(db,player.id,"swamp")).length,1,"abandoned object does not return to world bag");
  assert.equal((await db.execute(sql`SELECT count(*)::int n FROM user_home_decor_inventory WHERE user_id LIKE 'world-ground:%'`)).rows[0].n,0);
  await assert.rejects(applyWorldGround(db,player,"swamp",{...place,actionId:randomUUID()}),/visit ended/);
  assert.deepEqual(await readWorldGround(db,player,"swamp",randomUUID()),[]);
}

test("Postgres legacy Lantern recovery and authenticated visit-ground items preserve provenance and native ownership",{
  skip:!process.env.PURCHASE_TEST_DATABASE_URL,
},async()=>{
  const schema="world_ground_"+randomUUID().replaceAll("-","");
  const url=process.env.PURCHASE_TEST_DATABASE_URL!;
  const setup=new pg.Pool({connectionString:url});await setup.query(`CREATE SCHEMA "${schema}"`);
  const pool=new pg.Pool({connectionString:url,options:`-c search_path=${schema}`});
  try{await pool.query(combatFixtureDDL);await exerciseWorldBagGround(drizzle(pool) as unknown as typeof database);}
  finally{await pool.end();await setup.query(`DROP SCHEMA "${schema}" CASCADE`);await setup.end();}
});

export const lonelleFixtureDDL=combatFixtureDDL+`
CREATE TABLE pet_equipped_costumes(id varchar PRIMARY KEY DEFAULT gen_random_uuid(),pet_inventory_id varchar,costume_inventory_id varchar,slot integer);
`;
export async function exerciseLonelleLostScarf(db:typeof database){
  const held={id:"held-scarf-player"},stored={id:"stored-scarf-player"},other={id:"other-player"};
  const scarf=randomUUID(),reward=randomUUID(),placementId=randomUUID(),extraPlacementId=randomUUID(),petSku=randomUUID();
  await db.execute(sql`INSERT INTO users(id) VALUES(${held.id}),(${stored.id}),(${other.id})`);
  await db.execute(sql`INSERT INTO world_scene_drafts VALUES('swamp',1)`);
  await db.execute(sql`INSERT INTO shop_items(id,name,type,price,image_url) VALUES
    (${scarf},'Lonelle’s Scarf','costume',0,'/scarf.png'),
    (${reward},'Firefly Cluster','costume',0,'/firefly.png'),
    (${petSku},'Pet','pet',0,'/pet.png')`);
  const placement={id:placementId,itemId:scarf,source:"shop",questKey:null,pickup:true,xPct:.5,yPct:.5,size:90,flipped:false,groundLevel:1};
  await db.execute(sql`INSERT INTO game_settings(key,value) VALUES(${worldQuestItemKey("swamp")},${JSON.stringify([placement,{...placement,id:extraPlacementId,questKey:QUEST}])})`);
  const oldScarf=randomUUID();
  await db.execute(sql`INSERT INTO user_inventory(id,user_id,shop_item_id,quantity) VALUES(${oldScarf},${stored.id},${scarf},1)`);
  let handler:any;
  const app={get(){},put(){},patch(){},delete(){},post(path:string,_auth:any,fn:any){if(path.endsWith("/:action"))handler=fn;}};
  registerWorldQuestItemRoutes(app as any,{db,isAuthenticated:((_req:any,_res:any,next:any)=>next()),isAdmin:((_req:any,_res:any,next:any)=>next())});
  const call=async(action:string,body:any,user=held)=>{
    let status=200,payload:any;
    await handler({params:{worldId:"swamp",placementId,action},body,user},{status(code:number){status=code;return this;},json(data:any){payload=data;}});
    assert.equal(status,200,JSON.stringify(payload));return payload;
  };
  for(const player of [held,stored]){
    assert.equal(await lonelleAdornmentShopLocked(db,"swamp",player),true);
    assert.equal((await loadWorldQuestItems(db,"swamp",player)).questItems.length,0);
    assert.equal((await advanceLonelleQuest(db,player,"start")).stage,"finding");
    assert.equal((await loadWorldQuestItems(db,"swamp",player)).questItems.length,2);
    await assert.rejects(advanceLonelleQuest(db,player,"give"),/Bring Lonelle/);
    const grab=await call("collect",{position:{x:.5,y:.5}},player);
    assert.equal((await loadLonelleQuest(db,player.id)).hasScarf,true);
    assert.equal(await lonelleAdornmentShopLocked(db,"swamp",player),false);
    if(player===stored){
      await call("store",{holdId:grab.carriedPickup.holdId},player);
      assert.equal((await readWorldBag(db,player.id,"swamp")).length,1);
    }
    const returned=await advanceLonelleQuest(db,player,"give");
    assert.equal(returned.stage,"reward");assert.equal(returned.reward?.id,reward);
    assert.equal((await advanceLonelleQuest(db,player,"give")).reward?.inventoryId,returned.reward?.inventoryId);
    assert.equal((await readWorldBag(db,player.id,"swamp")).length,0);
    assert.equal((await loadWorldQuestItems(db,"swamp",player)).carriedPickup,null);
    assert.equal((await loadWorldQuestItems(db,"swamp",player)).questItems.length,0);
    assert.equal((await db.execute(sql`SELECT id FROM user_inventory WHERE user_id=${player.id} AND shop_item_id=${reward}`)).rows.length,1);
    await assert.rejects(advanceLonelleQuest(db,player,"finish"),/lesson/);
    await advanceLonelleQuest(db,player,"continue");
    const pet=randomUUID();
    await db.execute(sql`INSERT INTO user_inventory(id,user_id,shop_item_id,quantity,is_hatched) VALUES(${pet},${player.id},${petSku},1,true)`);
    await assert.rejects(advanceLonelleQuest(db,player,"equip",pet),/right-hand/);
    await db.execute(sql`INSERT INTO pet_equipped_costumes(pet_inventory_id,costume_inventory_id,slot) VALUES(${pet},${returned.reward!.inventoryId},3)`);
    assert.equal((await advanceLonelleQuest(db,player,"equip",pet)).stage,"equipped");
    assert.equal((await advanceLonelleQuest(db,player,"finish")).stage,"complete");
    assert.equal(await lonelleAdornmentShopLocked(db,"swamp",player),false);
  }
  assert.equal((await db.execute(sql`SELECT id FROM user_inventory WHERE id=${oldScarf}`)).rows.length,1,"legacy inventory preserved");
  assert.equal((await loadLonelleQuest(db,other.id)).stage,"available");
  assert.equal(await lonelleAdornmentShopLocked(db,"swamp",other),true);
  await advanceLonelleQuest(db,other,"start");
  assert.equal((await loadWorldQuestItems(db,"swamp",other)).questItems.length,2,"another player's scarf remains available");
  assert.equal((await db.execute(sql`SELECT value FROM game_settings WHERE key=${worldQuestItemReceipt(held.id,placementId)}`)).rows[0].value,QUEST);
}

test("Lost Scarf held and stored return are atomic, private and reward once (Postgres)",{
  skip:!process.env.PURCHASE_TEST_DATABASE_URL,
},async()=>{
  const schema="lonelle_"+randomUUID().replaceAll("-",""),url=process.env.PURCHASE_TEST_DATABASE_URL!;
  const setup=new pg.Pool({connectionString:url});await setup.query(`CREATE SCHEMA "${schema}"`);
  const pool=new pg.Pool({connectionString:url,options:`-c search_path=${schema}`});
  try{await pool.query(lonelleFixtureDDL);await exerciseLonelleLostScarf(drizzle(pool) as unknown as typeof database);}
  finally{await pool.end();await setup.query(`DROP SCHEMA "${schema}" CASCADE`);await setup.end();}
});

test("holiday event admin lifecycle, combat currency and concurrent reward purchases use the live catalog and isolated runs (Postgres)",{
  skip:!process.env.PURCHASE_TEST_DATABASE_URL,
},async()=>{
  const schema="holiday_"+randomUUID().replaceAll("-","");
  const url=process.env.PURCHASE_TEST_DATABASE_URL!;
  const setup=new pg.Pool({connectionString:url});
  await setup.query(`CREATE SCHEMA "${schema}"`);
  const pool=new pg.Pool({connectionString:url,options:`-c search_path=${schema}`});
  const db=drizzle(pool) as unknown as typeof database;
  try {
    await pool.query(combatFixtureDDL);
    await pool.query(`CREATE TABLE world_scene_placements(id varchar PRIMARY KEY,world_id varchar,kind varchar,is_shop boolean,legacy_location_id varchar);
      CREATE TABLE npc_phases(npc_id varchar,phase varchar,image_url text);`);
    const buildingId=randomUUID(),scene=attractionSceneId("swamp",buildingId)!;
    const owner={id:"holiday-player"},other={id:"other-player"},admin={id:"event-admin",isAdmin:true};
    const npc=randomUUID(),reward=randomUUID(),enemy=randomUUID(),placementId=randomUUID(),sword=randomUUID(),ownedSword=randomUUID(),visitId=randomUUID();
    await db.execute(sql`INSERT INTO users(id) VALUES(${owner.id}),(${other.id}),(${admin.id})`);
    await db.execute(sql`INSERT INTO world_scene_placements VALUES(${buildingId},'swamp','building',false,null)`);
    await db.execute(sql`INSERT INTO world_scene_drafts VALUES(${scene},1)`);
    await db.execute(sql`INSERT INTO shop_items(id,name,type,price,world_id,image_url,clearing_slot,star_rarity,atk_boost) VALUES
      (${npc},'Event guide','npc',0,'__npc_catalog__','/npc.png',null,null,null),
      (${reward},'Event prize','item',0,'swamp','/reward.png',null,null,null),
      (${sword},'Sword','clearing_equipment',0,'swamp','/sword.png','weapon',1,0)`);
    await db.execute(sql`INSERT INTO user_inventory(id,user_id,shop_item_id,quantity) VALUES(${ownedSword},${owner.id},${sword},1)`);
    await db.execute(sql`INSERT INTO user_clearing_loadouts(user_id,weapon_inventory_id) VALUES(${owner.id},${ownedSword})`);
    await db.execute(sql`INSERT INTO enemies VALUES(${enemy},10,false)`);
    await db.execute(sql`INSERT INTO game_settings(key,value) VALUES
      (${roomButtonKey("swamp",buildingId)},${JSON.stringify({revision:1,roomPurpose:"attraction",buttons:[]})}),
      (${worldLockKey("swamp")},'false'),
      (${worldEnemyKey(scene)},${JSON.stringify([{id:placementId,enemyId:enemy,xPct:.5,yPct:.49,size:108,flipped:false,groundLevel:1}])})`);
    const handlers=new Map<string,any>();
    const app=Object.fromEntries(["get","put","post"].map(method=>[method,(path:string,_auth:unknown,handler:unknown)=>handlers.set(method+" "+path,handler)]));
    registerWorldSceneDraftRoutes(app as any,{db,isAdmin:((_r:any,_s:any,n:any)=>n())});
    registerHolidayEventRoutes(app as any,{db,isAuthenticated:((_r:any,_s:any,n:any)=>n()),isAdmin:((_r:any,_s:any,n:any)=>n()),processWorldImage:async(_data,size)=>"/event-"+size+".png"});
    async function call(method:string,suffix:string,body:any,user=owner){
      let status=200,payload:any;
      await handlers.get(method+" /api/worlds/:worldId/holiday-event"+suffix)({params:{worldId:scene},body,user},{
        status(code:number){status=code;return this;},json(value:unknown){payload=value;return this;},set(){return this;}
      });
      return {status,payload};
    }
    const configured={enabled:true,days:2,npcId:npc,rewards:defaultHolidayEvent().rewards.map((_,i)=>i===0?{itemId:reward,source:"shop",price:1}:null)};
    assert.equal((await call("put","/admin",{action:"save",revision:0,draft:configured},admin)).status,200);
    assert.equal((await call("get","",undefined)).status,403);
    const attack={action:"attack" as const,placementId,position:{x:.5,y:.5},visitId};
    await assert.rejects(applyWorldCombatCommand(db,owner,scene,attack),/not open/);
    for(const [field,revision] of [["currencyImage",1],["shopImage",2]] as const){
      assert.equal((await call("put","/admin",{action:"image",revision,field,image:"data:image/png;base64,AA=="},admin)).status,200);
    }
    const unlocked=await call("put","/admin",{action:"unlock",revision:3},admin);
    assert.equal(unlocked.status,200);
    // Lighting has a separate admin-only setting and is editable even while
    // the live event's reward configuration is frozen.
    const saveLighting=async(dimmer:unknown,worldId=scene)=>{
      let status=200,payload:any;
      await handlers.get("put /api/admin/world-editor/:worldId/lighting")({params:{worldId},body:{dimmer},user:admin},{
        status(code:number){status=code;return this;},json(value:unknown){payload=value;return this;}
      });
      return {status,payload};
    };
    assert.equal((await saveLighting(-1)).status,400);
    assert.equal((await saveLighting(50,"swamp" as any)).status,404);
    assert.equal((await saveLighting(65)).status,200);
    assert.equal(await readAttractionDimmer(db,scene),65);
    assert.equal(await readAttractionDimmer(db,"swamp"),undefined);
    const run=unlocked.payload.event.run;
    assert.equal(run.endsAt-run.startedAt,2*HOLIDAY_DAY_MS);
    assert.equal((await call("put","/admin",{action:"save",revision:4,draft:{...configured,days:1}},admin)).status,409);
    assert.equal((await call("get","",undefined)).payload.balance,0);
    const now=Date.now();
    const defeated=await applyWorldCombatCommand(db,owner,scene,attack,now);
    const chest=defeated.chests[0];
    const open=await applyWorldCombatCommand(db,owner,scene,{action:"open",chestId:chest.id,position:attack.position,visitId},now+10);
    const currency=open.chests[0].drops.find(d=>d.kind==="eventCurrency")!;
    assert.ok(currency);assert.equal(currency.imageUrl,"/event-128.png");
    assert.equal(open.chests[0].drops.some(d=>d.kind==="coin"),false);
    const pickup={action:"pickup" as const,chestId:chest.id,dropId:currency.id,position:currency.position,visitId};
    await Promise.all([applyWorldCombatCommand(db,owner,scene,pickup,now+10+WORLD_LOOT_JUMP_MS),applyWorldCombatCommand(db,owner,scene,pickup,now+11+WORLD_LOOT_JUMP_MS)]);
    assert.equal(await readHolidayBalance(db,scene,run.id,owner.id),currency.quantity);
    assert.equal(await readHolidayBalance(db,scene,run.id,other.id),0);
    assert.equal((await db.execute(sql`SELECT coins FROM users WHERE id=${owner.id}`)).rows[0].coins,0);
    assert.equal((await call("post","/purchase",{runId:run.id,slot:0},other)).status,409);
    // Spend the balance concurrently; exactly one succeeds if the price is the full balance.
    const current=await readHolidayEvent(db,scene);
    const priced={...current,rewards:current.rewards.map((r,i)=>r&&i===0?{...r,price:currency.quantity}:r)};
    await db.execute(sql`UPDATE game_settings SET value=${JSON.stringify(priced)} WHERE key=${holidayEventKey(scene)}`);
    const results=await Promise.all([call("post","/purchase",{runId:run.id,slot:0}),call("post","/purchase",{runId:run.id,slot:0})]);
    assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
    assert.equal(await readHolidayBalance(db,scene,run.id,owner.id),0);
    assert.equal((await db.execute(sql`SELECT id FROM user_inventory WHERE user_id=${owner.id} AND shop_item_id=${reward}`)).rows.length,1);
    const ended={...priced,run:{...run,endsAt:Date.now()-1}};
    await db.execute(sql`UPDATE game_settings SET value=${JSON.stringify(ended)} WHERE key=${holidayEventKey(scene)}`);
    assert.equal((await call("get","",undefined)).payload.message,"This event has ended");
    assert.equal((await call("post","/purchase",{runId:run.id,slot:0})).status,403);
    await assert.rejects(applyWorldCombatCommand(db,owner,scene,attack),/This event has ended/);
    const restarted=await call("put","/admin",{action:"unlock",revision:current.revision},admin);
    assert.equal(restarted.status,200);
    assert.notEqual(restarted.payload.event.run.id,run.id);
    assert.deepEqual((await readWorldCombat(db,owner,scene)).chests,[]);
    assert.equal((await call("get","",undefined)).payload.balance,0);
    assert.equal((await call("post","/purchase",{runId:run.id,slot:0})).status,409);
  }finally{await pool.end();await setup.query(`DROP SCHEMA "${schema}" CASCADE`);await setup.end();}
});
