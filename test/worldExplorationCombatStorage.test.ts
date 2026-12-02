import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import type { db as database } from "../server/db";
import { applyWorldCombatCommand, readWorldCombat, readWorldVisitBag } from "../server/worldExplorationCombat";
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
 image_url text,egg_image_url text,hatched_image_url text,description text,special_type text,star_rarity integer,
 clearing_slot text,atk_boost integer,def_boost integer,health_boost integer,pole_max_uses integer,is_refillable boolean,clearing_attack_style text);
CREATE TABLE player_clothing_drafts(shop_item_id varchar,shop_image_url text,universal boolean,deleted_at timestamp,
 published_at timestamp,published_category text,published_segments jsonb);
CREATE TABLE home_decor_items(id varchar PRIMARY KEY,name text,price integer,image_url text);
CREATE TABLE house_bundles(id varchar PRIMARY KEY,name text,price integer,shop_image_url text,bg_image_url text);
CREATE TABLE user_inventory(id varchar PRIMARY KEY DEFAULT gen_random_uuid(),user_id varchar,shop_item_id varchar,
 quantity integer,hatch_started_at timestamp,pole_uses_left integer,garden_water_left integer,acquired_at timestamp DEFAULT now(),is_listed boolean DEFAULT false);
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
  const first=await applyWorldCombatCommand(db,user,"swamp",attack,now);
  assert.equal(first.enemies[placementId].health,10);
  await assert.rejects(applyWorldCombatCommand(db,user,"swamp",attack,now+1),/recovering/);
  await db.execute(sql`UPDATE user_clearing_loadouts SET weapon_inventory_id=null WHERE user_id=${user.id}`);
  await assert.rejects(applyWorldCombatCommand(db,user,"swamp",attack,now+WORLD_ATTACK_COOLDOWN_MS),/Equip a weapon first/);
  await db.execute(sql`UPDATE user_clearing_loadouts SET weapon_inventory_id=${ownedSword} WHERE user_id=${user.id}`);
  const second=await applyWorldCombatCommand(db,user,"swamp",attack,now+WORLD_ATTACK_COOLDOWN_MS);
  const chest=second.chests[0];
  assert.equal(second.enemies[placementId].defeated,true);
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

test("world combat persists one-time native reward grants, private chests and visit-only trails (Postgres)",{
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
