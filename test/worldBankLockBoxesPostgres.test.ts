import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { getTableColumns } from "drizzle-orm";
import * as schema from "../shared/schema";
import { readWorldBag, recordWorldPickup } from "../server/worldBag";
import { BANK_DEFAULTS } from "../shared/worlds/worldBanks";
import { defaultLockBoxTiles } from "../shared/worlds/worldBankLockBoxes";
import { saveBankConfig, joinBank } from "../server/worldBanks";
import { getLockBoxCandidates, getLockBoxContents, getPlayerLockBoxState, moveLockBoxItem, purchaseLockBox, saveLockBoxLayout } from "../server/worldBankLockBoxes";

const connectionString = process.env.PURCHASE_TEST_DATABASE_URL;
const migration = (file: string) => Array.from(readFileSync(file, "utf8").matchAll(/await db\.execute\(sql`([\s\S]*?)`\);/g), m => m[1]);

test("PostgreSQL: lock box layouts, private ownership, atomic purchases, contents, bag round-trips, stale requests and capacity", {
  skip: !connectionString && "Requires disposable PostgreSQL (PURCHASE_TEST_DATABASE_URL)",
}, async () => {
  const root = new pg.Pool({ connectionString });
  const namespace = "bank_box_test_" + randomUUID().replaceAll("-", "");
  await root.query("CREATE SCHEMA " + namespace);
  const pool = new pg.Pool({ connectionString, options: "-c search_path=" + namespace, max: 5 });
  const db = drizzle(pool, { schema });
  const bank = randomUUID(), otherBank = randomUUID(), art = randomUUID(), otherArt = randomUUID();
  const player = { id: "player" }, other = { id: "other" };
  const ids = Object.fromEntries(["stack", "pole", "pet", "listed", "equipped", "fish", "aquarium", "decor", "quest", "foreign"].map(name => [name, randomUUID()]));
  const physicalColumns = Object.values(getTableColumns(schema.userInventory)).map(c => {
    const fallback = c.name === "id" ? " PRIMARY KEY" : c.dataType === "date" ? " DEFAULT now()" : c.dataType === "number" ? " DEFAULT 0" : c.dataType === "boolean" ? " DEFAULT false" : "";
    return '"' + c.name + '" ' + c.getSQLType() + fallback;
  }).join(",");
  try {
    await pool.query(`
      CREATE TABLE users (id varchar PRIMARY KEY, coins integer NOT NULL);
      CREATE TABLE game_settings (key text PRIMARY KEY, value text NOT NULL);
      CREATE TABLE shop_items (id varchar PRIMARY KEY, type text, world_id text, name text, image_url text, fishing_type text, rarity integer, star_rarity integer);
      CREATE TABLE npc_phases (npc_id varchar, phase text, image_url text);
      CREATE TABLE world_scene_placements (id varchar PRIMARY KEY, world_id text NOT NULL, kind text, is_shop boolean, legacy_location_id varchar, asset_id varchar, UNIQUE(id, world_id));
      CREATE TABLE world_scene_assets (id varchar PRIMARY KEY, world_id text, name text, interior_image_url text);
      CREATE TABLE user_inventory (${physicalColumns});
      CREATE TABLE player_fish_inventory (id varchar PRIMARY KEY, user_id varchar NOT NULL, shop_item_id varchar NOT NULL, caught_at timestamp DEFAULT now(), in_aquarium boolean DEFAULT false, aquarium_slot text DEFAULT 'main');
      CREATE TABLE home_decor_items (id varchar PRIMARY KEY, name text, image_url text);
      CREATE TABLE user_home_decor_inventory (id varchar PRIMARY KEY, user_id varchar NOT NULL, decor_item_id varchar NOT NULL, quantity integer NOT NULL);
      CREATE TABLE pet_equipped_accessories (accessory_inventory_id varchar);
      CREATE TABLE pet_equipped_costumes (costume_inventory_id varchar);
      CREATE TABLE pet_equipped_mini_pets (mini_pet_inventory_id varchar);
      CREATE TABLE player_avatar_equipment (inventory_id varchar);
      CREATE TABLE user_clearing_loadouts (helmet_inventory_id varchar,weapon_inventory_id varchar,armor_inventory_id varchar,charm_inventory_id varchar,boots_inventory_id varchar);
      CREATE TABLE player_fishing_equipment (pole_inventory_id varchar,bait_inventory_id varchar);
      CREATE TABLE pet_house_positions (inventory_id varchar);
      CREATE TABLE user_ginny_mini_pet_quests (mini_pet_inventory_id varchar, reward_claimed_at timestamp);
      CREATE TABLE historical_purchase (inventory_id varchar REFERENCES user_inventory(id) ON DELETE RESTRICT);
    `);
    for (const ddl of migration("server/startup/migrations/ensureWorldBankStorage.ts")) {
      await pool.query(ddl); await pool.query(ddl);
    }
    const boxDDL = migration("server/startup/migrations/ensureWorldBankLockBoxStorage.ts");
    // Simulate an already-deployed bank with the original positive-only
    // price constraint before applying the new migration twice.
    await pool.query(boxDDL[0].split("-- Existing paid boxes")[0].replace("price_paid >= 0", "price_paid > 0"));
    for (const ddl of boxDDL) { await pool.query(ddl); await pool.query(ddl); }
    await pool.query("INSERT INTO users VALUES ('player', 4000),('other', 500),('legacy', 500)");
    await pool.query("INSERT INTO world_scene_assets VALUES ($1,'swamp','Elysian Bank','/interior'),($2,'haunted_woods','Other Bank','/interior')", [art, otherArt]);
    await pool.query("INSERT INTO world_scene_placements VALUES ($1,'swamp','building',false,NULL,$3),($2,'haunted_woods','building',false,NULL,$4)", [bank, otherBank, art, otherArt]);
    await pool.query("INSERT INTO game_settings VALUES ('world-locked:swamp','false'),('world-locked:haunted_woods','false')");
    await pool.query(`INSERT INTO shop_items VALUES
      ('potion','potion','swamp','Potion','/p',NULL,1,NULL),
      ('pole','fishing','swamp','Pole','/pole','pole',NULL,NULL),
      ('pet','pet','swamp','Pet','/pet',NULL,1,NULL),
      ('armor','clearing_equipment','swamp','Armor','/armor',NULL,NULL,3),
      ('mini','mini_pet','swamp','Mini Pet','/mini',NULL,2,NULL),
      ('fish','fishing','swamp','Fish','/fish','fish',2,NULL)`);
    for (const [key, item, qty, listed] of [["stack","potion",21,false],["pole","pole",1,false],["pet","pet",1,false],["listed","potion",1,true],["equipped","armor",1,false],["quest","mini",1,false],["foreign","potion",1,false]] as const) {
      await pool.query("INSERT INTO user_inventory(id,user_id,shop_item_id,quantity,is_listed,pole_uses_left) VALUES ($1,$2,$3,$4,$5,$6)",
        [ids[key], key === "foreign" ? "other" : "player", item, qty, listed, key === "pole" ? 7 : null]);
    }
    await pool.query("INSERT INTO historical_purchase VALUES ($1)", [ids.pole]);
    await pool.query("INSERT INTO user_clearing_loadouts(armor_inventory_id) VALUES ($1)", [ids.equipped]);
    await pool.query("INSERT INTO user_ginny_mini_pet_quests VALUES ($1,NULL)", [ids.quest]);
    await pool.query("INSERT INTO player_fish_inventory(id,user_id,shop_item_id,in_aquarium) VALUES ($1,'player','fish',false),($2,'player','fish',true)", [ids.fish,ids.aquarium]);
    await pool.query("INSERT INTO home_decor_items VALUES ('decor','Lamp','/lamp')");
    await pool.query("INSERT INTO user_home_decor_inventory VALUES ($1,'player','decor',2)", [ids.decor]);

    await saveBankConfig(db, "swamp", bank, true, 0, BANK_DEFAULTS);
    await saveBankConfig(db, "haunted_woods", otherBank, true, 0, BANK_DEFAULTS);
    await assert.rejects(purchaseLockBox(db, "swamp", bank, player, 1, 100), /Open an account/);
    await joinBank(db, "swamp", bank, player, 100, 4);
    assert.deepEqual((await getPlayerLockBoxState(db,"swamp",bank,player)).boxes.owned,[{number:4,occupied:0}]);
    assert.deepEqual((await getLockBoxContents(db,"swamp",bank,player,4)).slots,[]);
    assert.equal((await purchaseLockBox(db,"swamp",bank,player,4,100)).coins,3900,"the included box cannot be bought again");
    await pool.query("ALTER TABLE world_bank_lock_boxes ADD CONSTRAINT reject_test_box CHECK (number <> 8)");
    await assert.rejects(joinBank(db, "swamp", bank, other, 100, 8));
    assert.deepEqual((await pool.query("SELECT coins FROM users WHERE id='other'")).rows,[{coins:500}]);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM world_bank_accounts WHERE user_id='other'")).rows[0].n,0);
    await pool.query("ALTER TABLE world_bank_lock_boxes DROP CONSTRAINT reject_test_box");
    await joinBank(db, "swamp", bank, other, 100, 4);
    await joinBank(db, "haunted_woods", otherBank, player, 300, 6);
    // Existing memberships cannot be re-opened to obtain another free box.
    await pool.query("INSERT INTO world_bank_accounts(building_id,user_id,opening_fee,balance) VALUES ($1,'legacy',100,0)", [bank]);
    await pool.query("INSERT INTO world_bank_lock_boxes(building_id,user_id,number,price_paid) VALUES ($1,'legacy',2,100)",[bank]);
    assert.equal((await joinBank(db,"swamp",bank,{id:"legacy"},100,3)).coins,500);
    assert.deepEqual((await getPlayerLockBoxState(db,"swamp",bank,{id:"legacy"})).boxes.owned,[{number:2,occupied:0}]);
    assert.equal((await pool.query("SELECT price_paid FROM world_bank_lock_boxes WHERE user_id='legacy'")).rows[0].price_paid,100);
    await assert.rejects(purchaseLockBox(db, "swamp", bank, player, 13, 100), /not available/);
    await assert.rejects(purchaseLockBox(db, "swamp", bank, player, 1, 99), /price changed/);
    const bought = await Promise.all([purchaseLockBox(db, "swamp", bank, player, 1, 100), purchaseLockBox(db, "swamp", bank, player, 1, 100)]);
    assert.deepEqual(bought.map(x => x.coins), [3500,3500]);
    await purchaseLockBox(db, "swamp", bank, player, 12, 100);
    await purchaseLockBox(db, "swamp", bank, other, 1, 100);
    await purchaseLockBox(db, "haunted_woods", otherBank, player, 1, 100);
    assert.deepEqual((await pool.query("SELECT number,price_paid FROM world_bank_lock_boxes WHERE building_id=$1 AND user_id='player' ORDER BY number",[bank])).rows,
      [{number:1,price_paid:100},{number:4,price_paid:0},{number:12,price_paid:100}]);
    await assert.rejects(pool.query("INSERT INTO world_bank_lock_boxes(building_id,user_id,number,price_paid) VALUES ($1,'player',5,-1)",[bank]),/check constraint/);
    assert.equal((await getPlayerLockBoxState(db,"swamp",bank,player)).boxes.owned.length,3);
    assert.equal((await getPlayerLockBoxState(db,"swamp",bank,other)).boxes.owned.length,2);
    await assert.rejects(saveBankConfig(db,"swamp",bank,true,1,{...BANK_DEFAULTS,lockBoxCount:11}), /member owns/);
    const layout = defaultLockBoxTiles(12); layout[0].corners[1].x -= .02;
    assert.deepEqual((await saveLockBoxLayout(db,"swamp",bank,0,layout)).tiles,layout);
    await assert.rejects(saveLockBoxLayout(db,"swamp",bank,0,layout), /layout changed/);
    assert.deepEqual((await getPlayerLockBoxState(db,"haunted_woods",otherBank,player)).layout.tiles,defaultLockBoxTiles(12));

    // A stored pickup's actual native row is a normal bank candidate.
    await recordWorldPickup(db,player.id,"swamp",{id:randomUUID(),owned:{id:ids.pole,table:"inventory"},
      drops:[{kind:"item",assetId:"pole",name:"Pole",imageUrl:"/pole",quantity:1}]});
    assert.equal((await readWorldBag(db,player.id,"swamp")).length,1);
    const available = await getLockBoxCandidates(db,"swamp",bank,player,1);
    assert.deepEqual(new Set(available.map(i=>i.id)),new Set([ids.stack,ids.pole,ids.fish,ids.decor]));
    const deposit = (source: "inventory" | "fish" | "decor", itemId: string, actionId = randomUUID()) =>
      moveLockBoxItem(db,"swamp",bank,player,1,{kind:"deposit",source,itemId,actionId});
    for (const id of [ids.pet,ids.listed,ids.equipped,ids.quest,ids.foreign]) await assert.rejects(deposit("inventory",id), /no longer available/);
    await assert.rejects(deposit("fish",ids.aquarium), /no longer available/);
    const request = randomUUID();
    const same = await Promise.all([deposit("inventory",ids.stack,request),deposit("inventory",ids.stack,request)]);
    assert.deepEqual(same.map(x=>x.contents.slots.length),[1,1]);
    assert.equal((await pool.query("SELECT quantity FROM user_inventory WHERE id=$1",[ids.stack])).rows[0].quantity,20);
    const stored = await deposit("inventory",ids.pole);
    const poleSlot = stored.contents.slots.find(s=>s.name==="Pole")!;
    assert.ok(poleSlot);
    assert.deepEqual(await readWorldBag(db,player.id,"swamp"),[],"bank custody removes the pickup from the world bag");
    assert.equal((await pool.query("SELECT user_id FROM user_inventory WHERE id=$1",[ids.pole])).rows[0].user_id.startsWith("bank-vault:"),true);
    await assert.rejects(pool.query("UPDATE user_inventory SET quantity=2 WHERE id=$1",[ids.pole]),/secured in a bank/);
    await assert.rejects(pool.query("INSERT INTO player_fishing_equipment(pole_inventory_id) VALUES ($1)",[ids.pole]),/Retrieve this item/);
    await assert.rejects(deposit("inventory",ids.pole),/no longer available/);
    await deposit("fish",ids.fish);
    await deposit("decor",ids.decor);
    const withdraw = (itemId: string, actionId = randomUUID()) => moveLockBoxItem(db,"swamp",bank,player,1,{kind:"withdraw",itemId,actionId});
    const attempt = randomUUID();
    await Promise.all([withdraw(poleSlot.id,attempt),withdraw(poleSlot.id,attempt)]);
    assert.equal((await readWorldBag(db,player.id,"swamp")).length,1,"withdraw restores the native pickup");
    assert.deepEqual((await pool.query("SELECT user_id,pole_uses_left FROM user_inventory WHERE id=$1",[ids.pole])).rows,[{user_id:"player",pole_uses_left:7}]);
    const slots = (await getLockBoxContents(db,"swamp",bank,player,1)).slots;
    await assert.rejects(moveLockBoxItem(db,"swamp",bank,other,1,{kind:"withdraw",itemId:slots[0].id,actionId:randomUUID()}),/no longer in this lock box/);
    assert.equal((await getLockBoxContents(db,"haunted_woods",otherBank,player,1)).slots.length,0);
    await withdraw(slots.find(s=>s.source==="fish")!.id);
    await withdraw(slots.find(s=>s.source==="decor")!.id);
    assert.equal((await pool.query("SELECT user_id FROM player_fish_inventory WHERE id=$1",[ids.fish])).rows[0].user_id,"player");
    assert.equal((await pool.query("SELECT quantity FROM user_home_decor_inventory WHERE id=$1",[ids.decor])).rows[0].quantity,2);
    for(let i=0;i<12;i++) await deposit("inventory",ids.stack);
    assert.equal((await getLockBoxContents(db,"swamp",bank,player,1)).slots.length,13);
    await assert.rejects(deposit("inventory",ids.stack),/full/);
    assert.equal((await pool.query("SELECT quantity FROM user_inventory WHERE id=$1",[ids.stack])).rows[0].quantity,8);
    await saveBankConfig(db,"swamp",bank,true,1,{...BANK_DEFAULTS,lockBoxCount:13,lockBoxPrice:200});
    assert.equal((await getPlayerLockBoxState(db,"swamp",bank,player)).layout.tiles.length,13);
    assert.equal((await getLockBoxContents(db,"swamp",bank,player,1)).slots.length,13);
    await pool.query("DELETE FROM users WHERE id='player'");
    assert.equal((await pool.query("SELECT count(*)::int n FROM world_bank_lock_box_slots WHERE user_id='player'")).rows[0].n,0);
    assert.equal((await pool.query("SELECT count(*)::int n FROM user_inventory WHERE user_id LIKE 'bank-vault:%'")).rows[0].n,0);
  } finally {
    await pool.end();
    await root.query("DROP SCHEMA " + namespace + " CASCADE");
    await root.end();
  }
});
