import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../shared/schema";
import { saveBankConfig, getBankState, getAdminBankConfig, saveBankerPlacement, joinBank, transferBankCoins } from "../server/worldBanks";
import { exchangeCurrency, getExchangeState, saveExchangeRate, loadExchangeRate } from "../server/worldBankExchange";
import { DEFAULT_EXCHANGE_RATE } from "../shared/worlds/worldBankExchange";
import { BANK_DEFAULTS, DEFAULT_BANKER_PLACEMENT } from "../shared/worlds/worldBanks";
import { roomButtonKey } from "../shared/worlds/worldRoomButtons";

// Only use the explicitly disposable CI database. Every test owns a unique
// schema in that database; never connect to a deployed game database.
const connectionString = process.env.PURCHASE_TEST_DATABASE_URL;
test("real PostgreSQL bank migrations, membership progression, isolation and idempotent transfers", {
  skip: !connectionString && "Requires disposable PostgreSQL (PURCHASE_TEST_DATABASE_URL)",
}, async () => {
  const root = new pg.Pool({ connectionString });
  const namespace = "bank_test_" + randomUUID().replaceAll("-", "");
  await root.query("CREATE SCHEMA " + namespace);
  const pool = new pg.Pool({ connectionString, options: "-c search_path=" + namespace, max: 5 });
  const db = drizzle(pool, { schema });
  const a = randomUUID(), b = randomUUID(), c = randomUUID(), asset = randomUUID(), otherAsset = randomUUID(), npc = randomUUID();
  try {
    await pool.query(`
      CREATE TABLE users (id varchar PRIMARY KEY, coins integer NOT NULL, essence integer NOT NULL);
      CREATE TABLE game_settings (key text PRIMARY KEY, value text NOT NULL);
      CREATE TABLE shop_items (id varchar PRIMARY KEY, type text, world_id text, name text, image_url text);
      CREATE TABLE npc_phases (npc_id varchar REFERENCES shop_items(id), phase text, image_url text);
      CREATE TABLE world_scene_placements (id varchar PRIMARY KEY, world_id text NOT NULL, kind text, is_shop boolean, legacy_location_id varchar, asset_id varchar, UNIQUE(id, world_id));
      CREATE TABLE world_scene_assets (id varchar PRIMARY KEY, world_id text, name text, interior_image_url text);
    `);
    const source = readFileSync("server/startup/migrations/ensureWorldBankStorage.ts", "utf8");
    const sql = source.match(/await db\.execute\(sql`([\s\S]*?)`\);/)?.[1];
    assert.ok(sql);
    await pool.query(sql);
    await pool.query(sql);
    // Membership now writes its starter box in the same transaction. Use
    // the production lock-box table and CHECK upgrade without the item fixtures.
    const lockBoxStorage = readFileSync("server/startup/migrations/ensureWorldBankLockBoxStorage.ts", "utf8")
      .match(/await db\.execute\(sql`([\s\S]*?)`\);/)?.[1];
    assert.ok(lockBoxStorage);
    const boxDDL = lockBoxStorage.split("CREATE TABLE IF NOT EXISTS world_bank_lock_box_slots")[0];
    await pool.query(boxDDL);
    await pool.query(boxDDL);
    await pool.query("INSERT INTO users VALUES ('player', 2000, 1000), ('other-player', 500, 1000)");
    await pool.query("INSERT INTO world_scene_assets VALUES ($1,'swamp','Elysian Bank','/interior'),($2,'haunted_woods','Haunted Bank','/other')", [asset, otherAsset]);
    await pool.query("INSERT INTO world_scene_placements VALUES ($1,'swamp','building',false,NULL,$4),($2,'haunted_woods','building',false,NULL,$5),($3,'swamp','building',false,NULL,$4)", [a,b,c,asset,otherAsset]);
    await pool.query("INSERT INTO shop_items VALUES ($1,'npc','__npc_catalog__','Teller','/base')", [npc]);
    await pool.query("INSERT INTO npc_phases VALUES ($1,'happy','/happy'),($1,'talking_casual','/talk')", [npc]);
    await pool.query("INSERT INTO game_settings VALUES ('world-locked:swamp','false'),('world-locked:haunted_woods','false')");
    const old = { id: randomUUID(), label: "Open Account", x: .2, y: .4, width: .17, height: .11 };
    await pool.query("INSERT INTO game_settings VALUES ($1,$2)", [roomButtonKey("swamp", a), JSON.stringify({ revision: 1, buttons: [old] })]);
    assert.equal(await getBankState(db, "swamp", a, { id: "player" }), null);
    await saveBankConfig(db, "swamp", a, true, 0, { ...BANK_DEFAULTS, bankerNpcId: npc });
    await saveBankConfig(db, "haunted_woods", b, true, 0);
    await saveBankConfig(db, "swamp", c, true, 0);
    const player = { id: "player" }, other = { id: "other-player" };
    const state = await getBankState(db, "swamp", a, player);
    assert.equal(state?.openingFee, 100);
    assert.equal(state?.banker?.phases.happy, "/happy");
    assert.deepEqual(state?.bankerPlacement, DEFAULT_BANKER_PLACEMENT);
    assert.deepEqual((await getAdminBankConfig(db, "swamp", a))?.bankerPlacement, DEFAULT_BANKER_PLACEMENT);
    const placement = { xPct: .73, yPct: .44, size: 222, flipped: true };
    const placed = await saveBankerPlacement(db, "swamp", a, npc, 1, 0, placement);
    assert.deepEqual(placed, { ...placement, revision: 1 });
    assert.deepEqual((await getBankState(db, "swamp", a, player))?.bankerPlacement, placed);
    assert.deepEqual((await getBankState(db, "swamp", a, other))?.bankerPlacement, placed);
    assert.equal((await getBankState(db, "haunted_woods", b, player))?.bankerPlacement, null);
    await assert.rejects(saveBankerPlacement(db, "swamp", a, npc, 1, 0, placement), /another editor/);
    await assert.rejects(saveBankerPlacement(db, "haunted_woods", a, npc, 1, 1, placement), /Building not found/);
    await assert.rejects(saveBankerPlacement(db, "swamp", b, npc, 1, 0, placement), /Building not found/);
    await assert.rejects(saveBankerPlacement(db, "swamp", a, randomUUID(), 1, 1, placement), /bank settings have changed/);
    // The same character can be another bank's teller with independent geometry.
    await saveBankConfig(db, "haunted_woods", b, true, 1, { ...BANK_DEFAULTS, bankerNpcId: npc });
    assert.deepEqual((await getBankState(db, "haunted_woods", b, player))?.bankerPlacement, DEFAULT_BANKER_PLACEMENT);
    const otherPlacement = await saveBankerPlacement(db, "haunted_woods", b, npc, 2, 0, { ...placement, xPct: .14 });
    await saveBankConfig(db, "haunted_woods", b, true, 2, BANK_DEFAULTS);
    const emptyBanker = await getBankState(db, "haunted_woods", b, player);
    assert.equal(emptyBanker?.banker, null);
    assert.equal(emptyBanker?.bankerPlacement, null);
    await saveBankConfig(db, "haunted_woods", b, true, 3, { ...BANK_DEFAULTS, bankerNpcId: npc });
    assert.deepEqual((await getBankState(db, "haunted_woods", b, player))?.bankerPlacement, otherPlacement);
    assert.deepEqual((await getBankState(db, "swamp", a, player))?.bankerPlacement, placed);
    assert.equal(state?.buttons.find(x => x.label === "Open Account")?.x, old.x);
    await assert.rejects(getBankState(db, "haunted_woods", a, player), /Building not found/);
    await assert.rejects(transferBankCoins(db, "swamp", a, player, "deposit", 1, randomUUID()), /Open an account/);
    // Concurrent duplicate joins spend only once; second bank's quote advances.
    await assert.rejects(joinBank(db, "swamp", a, player, 100, 13), /no longer available/);
    assert.equal((await getBankState(db, "swamp", a, player))?.coins, 2000);
    assert.equal((await getBankState(db, "swamp", a, player))?.account, null);
    const joined = await Promise.all([joinBank(db, "swamp", a, player, 100, 4), joinBank(db, "swamp", a, player, 100, 7)]);
    assert.deepEqual(joined.map(s => s.coins), [1900, 1900]);
    const firstBoxes = (await pool.query("SELECT number, price_paid FROM world_bank_lock_boxes WHERE building_id=$1 AND user_id='player'", [a])).rows;
    assert.equal(firstBoxes.length, 1);
    assert.ok([4,7].includes(firstBoxes[0].number));
    assert.equal(firstBoxes[0].price_paid, 0);
    assert.equal((await getBankState(db, "haunted_woods", b, player))?.openingFee, 300);
    const simultaneous = await Promise.allSettled([joinBank(db, "haunted_woods", b, player, 300, 2), joinBank(db, "swamp", c, player, 300, 3)]);
    assert.equal(simultaneous.filter(result => result.status === "fulfilled").length, 1);
    const remaining = await getBankState(db, "swamp", c, player);
    const remainingWorld = remaining?.account ? "haunted_woods" : "swamp";
    const remainingBank = remaining?.account ? b : c;
    assert.equal((await getBankState(db, remainingWorld, remainingBank, player))?.openingFee, 500);
    await joinBank(db, remainingWorld, remainingBank, player, 500, 5);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM world_bank_lock_boxes WHERE user_id='player' AND price_paid=0")).rows[0].n, 3);
    const action = randomUUID();
    const deposited = await Promise.all([transferBankCoins(db, "swamp", a, player, "deposit", 600, action),
      transferBankCoins(db, "swamp", a, player, "deposit", 600, action)]);
    assert.deepEqual(deposited.map(s => [s.coins, s.account?.balance]), [[500,600], [500,600]]);
    assert.equal((await getBankState(db, "haunted_woods", b, player))?.account?.balance, 0);
    assert.equal((await getBankState(db, "swamp", a, other))?.account, null);
    await assert.rejects(transferBankCoins(db, "swamp", a, player, "withdraw", 601, randomUUID()), /balance/);
    await assert.rejects(transferBankCoins(db, "swamp", a, player, "deposit", 1, action), /reference/);
    const withdrawals = await Promise.allSettled([transferBankCoins(db, "swamp", a, player, "withdraw", 400, randomUUID()), transferBankCoins(db, "swamp", a, player, "withdraw", 400, randomUUID())]);
    assert.equal(withdrawals.filter(x => x.status === "fulfilled").length, 1);
    assert.deepEqual(await getBankState(db, "swamp", a, player).then(s => [s?.coins,s?.account?.balance]), [900,200]);
    assert.deepEqual(await loadExchangeRate(db), DEFAULT_EXCHANGE_RATE);
    await assert.rejects(getExchangeState(db, "swamp", a, other), /Open an account/);
    const order = { direction: "coins-to-essence" as const, amount: 100, revision: 0, actionId: randomUUID() };
    await assert.rejects(exchangeCurrency(db, "swamp", a, player, order), /closed/);
    const rate = await saveExchangeRate(db, { coins: 25, essence: 4, enabled: true, revision: 0 });
    await assert.rejects(saveExchangeRate(db, { ...rate, revision: 0 }), /Another administrator/);
    await assert.rejects(exchangeCurrency(db, "swamp", a, player, order), /rate has changed/);
    const quoted = { ...order, revision: rate.revision };
    const exchanged = await Promise.all([exchangeCurrency(db, "swamp", a, player, quoted), exchangeCurrency(db, "swamp", a, player, quoted)]);
    assert.deepEqual(exchanged.map(s => [s.coins, s.essence]), [[800,1016],[800,1016]]);
    await assert.rejects(exchangeCurrency(db, "haunted_woods", b, player, quoted), /reference/);
    await assert.rejects(exchangeCurrency(db, "swamp", a, player, { ...quoted, amount: 25 }), /reference/);
    const reverse = { direction: "essence-to-coins" as const, amount: 16, revision: rate.revision, actionId: randomUUID() };
    assert.deepEqual(await exchangeCurrency(db, "haunted_woods", b, player, reverse), { coins: 900, essence: 1000, rate });
    assert.equal((await getBankState(db, "swamp", a, player))?.account?.balance, 200);
    await assert.rejects(exchangeCurrency(db, "swamp", a, player, { ...quoted, actionId: randomUUID(), amount: 1000 }), /wallet balance/);
    const simultaneousExchanges = await Promise.allSettled([exchangeCurrency(db, "swamp", a, player, { ...quoted, amount: 900, actionId: randomUUID() }),
      exchangeCurrency(db, "haunted_woods", b, player, { ...quoted, amount: 900, actionId: randomUUID() })]);
    assert.equal(simultaneousExchanges.filter(result => result.status === "fulfilled").length, 1);
    assert.deepEqual(await getExchangeState(db, "swamp", a, player), { coins: 0, essence: 1144, rate });
    const paused = await saveExchangeRate(db, { ...rate, enabled: false });
    assert.deepEqual(await exchangeCurrency(db, "swamp", a, player, quoted), { coins: 0, essence: 1144, rate: paused });
    await assert.rejects(exchangeCurrency(db, "swamp", a, player, { ...reverse, actionId: randomUUID(), revision: paused.revision }), /closed/);
    await assert.rejects(saveBankConfig(db, "swamp", a, false, 1), /members/);
    await assert.rejects(pool.query("DELETE FROM world_scene_placements WHERE id=$1", [a]), /foreign key constraint/);
    await pool.query("UPDATE game_settings SET value='true' WHERE key='world-locked:haunted_woods'");
    await assert.rejects(getBankState(db, "haunted_woods", b, player), /Coming Soon/);
  } finally {
    await pool.end();
    await root.query("DROP SCHEMA " + namespace + " CASCADE");
    await root.end();
  }
});
