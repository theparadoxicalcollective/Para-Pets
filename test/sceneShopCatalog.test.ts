import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import type { db } from "../server/db";
import { parseSceneShopCatalogQuery, readSceneShopCatalog, readLiveGameCatalog, readLiveCatalogItems } from "../server/sceneShopCatalog";
import { SCENE_SHOP_CATALOG_PAGE_SIZE, SCENE_SHOP_FILTERS, sceneShopItemLabel } from "../shared/sceneShopCatalog";
import { AVATAR_CLOTHING_UNRELEASED_WORLD } from "../shared/playerClothingAdmin";

test("catalog paging and search parameters are bounded, and categories and labels are user-readable", () => {
  assert.deepEqual(parseSceneShopCatalogQuery({ q: "  Silver Fish ", type: "fish", page: "2" }),
    { search: "Silver Fish", filter: "fish", page: 2 });
  for (const page of ["-1", "1.5", "Infinity", "9007199254740993", {}, ["2"], undefined])
    assert.equal(parseSceneShopCatalogQuery({ page }).page, 0);
  assert.equal(parseSceneShopCatalogQuery({ q: "a".repeat(100), type: "npc" }).search.length, 75);
  assert.equal(parseSceneShopCatalogQuery({ type: "npc" }).filter, "all");
  assert.equal(sceneShopItemLabel({ type: "fishing", fishingType: "fish" }), "Fish");
  assert.equal(sceneShopItemLabel({ type: "garden_seed", fishingType: null }), "Garden Seed");
  assert.ok(SCENE_SHOP_FILTERS.some(f => f.type === "clothing"));
});

test("both admin endpoints use the same bounded catalog and both shelves browse pages", () => {
  for (const file of ["server/routes/petParkAdmin.routes.ts", "server/routes/worldSceneContent.routes.ts"]) {
    const source = readFileSync(file, "utf8");
    assert.match(source, /shop-catalog", isAdmin/);
    assert.match(source, /readSceneShopCatalog\(db, req.query\)/);
  }
  for (const file of ["client/src/components/PetParkShopShelf.tsx", "client/src/components/world-editor/WorldShopShelf.tsx"]) {
    const source = readFileSync(file, "utf8");
    assert.match(source, /SCENE_SHOP_FILTERS.map/);
    assert.match(source, /page: String\(page\)/);
    assert.match(source, /catalog.data\?\.hasMore/);
    assert.match(source, /setFilter\(event.target.value as SceneShopFilter\); setPage\(0\)/);
  }
});

test("only pickup catalog queries depend on native lamp metadata", async () => {
  const statements: string[] = [];
  const dialect = new PgDialect();
  const database = { execute: async (query: SQL) => {
    statements.push(dialect.sqlToQuery(query).sql);
    return { rows: [] };
  }} as unknown as typeof db;
  for (const purpose of ["shop", "quest", "drop"] as const) {
    await readLiveGameCatalog(database, {}, purpose);
    await readLiveCatalogItems(database, ["live-decor"], purpose);
  }
  for (const query of statements) assert.doesNotMatch(query, /home_effect|homeEffect/);
  statements.length = 0;
  await readLiveGameCatalog(database, {}, "pickup");
  await readLiveCatalogItems(database, ["live-decor"], "pickup");
  for (const query of statements) {
    assert.match(query, /"shop_items"\."home_effect" AS "homeEffect"/);
    assert.match(query, /"home_decor_items"\."home_effect" AS "homeEffect"/);
    assert.match(query, /NULL::text AS "homeEffect"/);
  }
});

// Executed with a real disposable Postgres in CI. Also reusable with an
// isolated local SQL engine; no production tables or credentials involved.
export async function exerciseSceneShopCatalog(database: typeof db,
  execute: (query: string, params?: unknown[]) => Promise<unknown>) {
  await execute(`
    CREATE TABLE shop_items (
      id varchar PRIMARY KEY, name text NOT NULL, type text NOT NULL, price int NOT NULL,
      world_id text NOT NULL DEFAULT 'all', fishing_type text, image_url text,
      egg_image_url text, hatched_image_url text, rarity int, description text, special_type text, star_rarity int, clearing_slot text, atk_boost int, def_boost int, health_boost int
    );
    CREATE TABLE home_decor_items (id varchar PRIMARY KEY, name text NOT NULL, price int NOT NULL, image_url text);
    CREATE TABLE house_bundles (id varchar PRIMARY KEY, name text NOT NULL, price int NOT NULL, shop_image_url text, bg_image_url text);
    CREATE TABLE player_clothing_drafts (
      shop_item_id varchar UNIQUE, universal boolean NOT NULL DEFAULT true,
      deleted_at timestamp, published_at timestamp, published_category text,
      published_segments jsonb, shop_image_url text
    );
  `);
  const item = (id: string, name: string, type: string, subtype: string | null = null,
    price = 100, art = "/art.png", world = "all") => execute(
    "INSERT INTO shop_items (id,name,type,fishing_type,price,image_url,world_id) VALUES ($1,$2,$3,$4,$5,$6,$7)",
    [id, name, type, subtype, price, art, world]);
  await execute(`INSERT INTO shop_items (id,name,type,price,image_url)
    SELECT 'item-' || n, 'A Item ' || LPAD(n::text, 3, '0'), 'potion', 10, '/potion.png'
    FROM generate_series(1,130) n`);
  await item("duplicate-a", "Unique duplicate", "item");
  await item("duplicate-b", "Unique duplicate", "gift");
  for (const [id, name, type, subtype] of [
    ["fish", "Z Silver Fish", "fishing", "fish"], ["pole", "Z Pole", "fishing", "pole"],
    ["bait", "Z Bait", "fishing", "bait"], ["pet", "Z Pet", "pet", null],
    ["mini", "Z Mini Pet", "mini_pet", null], ["seed", "Z Seed", "garden_seed", null],
    ["tool", "Z Tool", "garden_tool", null], ["decor", "Z Decor", "decor", null],
    ["adornment", "Z Adornment", "costume", null], ["accessory", "Z Accessory", "accessory", null],
    ["npc", "A NPC", "npc", null], ["arm", "A Arm", "character_part", null],
    ["leg", "A Leg", "body_part", null], ["shirt-piece", "A Shirt Piece", "clothing_part", null],
    ["fruit", "A Fruit", "garden_fruit", null], ["bad-fish", "A Invalid Fishing Record", "fishing", null],
    ["literal", "Potion 100%_Strong", "potion", null], ["wildcard", "Potion 100XXStrong", "potion", null],
  ] as const) await item(id, name, type, subtype);
  for (const id of ["complete", "free", "missing-art", "unpublished", "deleted", "orphan", "bad-category", "empty"]) {
    await item(id, "Z Clothing " + id, "clothing", null, id === "free" ? 0 : 100, "/sleeve.png",
      AVATAR_CLOTHING_UNRELEASED_WORLD);
    if (id === "orphan") continue;
    await execute(`INSERT INTO player_clothing_drafts
      (shop_item_id, published_at, published_category, published_segments, shop_image_url, deleted_at)
      VALUES ($1, $2, $3, $4::jsonb, $5, $6)`,
      [id, id === "unpublished" ? null : "2026-11-28", id === "bad-category" ? "wrong" : "top",
        JSON.stringify(id === "empty" ? [] : [{ slot: "part_1", imageUrl: "/sleeve.png" }]),
        id === "missing-art" ? " " : "/full-shirt.png", id === "deleted" ? "2026-11-28" : null]);
  }
  await execute("UPDATE shop_items SET rarity=4 WHERE id='pet'");
  await execute("INSERT INTO home_decor_items VALUES ('live-decor','Z Uploaded Decor',75,'/decor.png')");
  await execute("INSERT INTO house_bundles VALUES ('live-home','Z Uploaded Home',200,'/home.png','/background.png')");
  const get = (type: string, page = 0, q = "") => readSceneShopCatalog(database, { type, page: String(page), q });
  assert.equal((await get("pet")).items.find(item=>item.id==="pet")?.rarity,4);
  const ids = (rows: Awaited<ReturnType<typeof get>>) => rows.items.map(item => item.id);
  const all = [];
  for (let page = 0; page < 20; page++) {
    const result = await get("all", page);
    assert.ok(result.items.length <= SCENE_SHOP_CATALOG_PAGE_SIZE);
    all.push(...ids(result));
    if (!result.hasMore) break;
  }
  assert.equal(new Set(all).size, all.length, "no duplicate or lost rows between pages");
  assert.equal(all.length, 147);
  for (const id of ["fish","pole","bait","pet","mini","seed","tool","decor","adornment","accessory","complete","item-130","live-decor","live-home"])
    assert.ok(all.includes(id), id);
  for (const id of ["npc","arm","leg","shirt-piece","fruit","bad-fish","free","missing-art","unpublished","deleted","orphan","bad-category","empty"])
    assert.ok(!all.includes(id), id);
  assert.deepEqual(ids(await get("fish")), ["fish"]);
  assert.deepEqual(ids(await get("pole")), ["pole"]);
  assert.deepEqual(ids(await get("bait")), ["bait"]);
  assert.deepEqual(ids(await get("item", 0, "Unique duplicate")), ["duplicate-a", "duplicate-b"]);
  assert.deepEqual(ids(await get("item", 0, "A Item 130")), ["item-130"]);
  assert.deepEqual(ids(await get("item", 0, "100%_Strong")), ["literal"]);
  assert.deepEqual(ids(await get("all", 0, "npc")), []);
  assert.deepEqual(ids(await get("home_bundle")), ["live-home"]);
  assert.deepEqual(ids(await get("decor", 0, "Uploaded")), ["live-decor"]);
  assert.equal((await readLiveCatalogItems(database, ["live-home"]))[0].source, "home_bundle");
  const quest = await readLiveGameCatalog(database, {type:"all"}, "quest");
  for (const id of ["duplicate-b","adornment","accessory","live-decor"]) assert.ok(ids(quest).includes(id));
  for (const id of ["live-home","fish","pole","complete"]) assert.ok(!ids(quest).includes(id));
  assert.deepEqual(ids(await readLiveGameCatalog(database, {q:"A Fruit"}, "drop")), ["fruit"]);
  assert.equal((await readLiveCatalogItems(database, ["live-decor"], "quest"))[0].source, "home_decor");
  const clothing = await get("clothing");
  assert.deepEqual(ids(clothing), ["complete"]);
  assert.equal(clothing.items[0].imageUrl, "/full-shirt.png");
  assert.equal(clothing.hasMore, false);
  assert.equal((await get("all", 0)).hasMore, true);
  assert.deepEqual(ids(await get("all", 100)), []);

  // The original shop/quest/drop queries above deliberately ran against
  // the minimal legacy fixture without Home effect columns. Pickups alone
  // read the native lamp fields already provisioned by essential startup.
  for (const table of ["shop_items", "home_decor_items"]) {
    await execute(`ALTER TABLE ${table} ADD COLUMN home_effect text,
      ADD COLUMN home_effect_x real NOT NULL DEFAULT 0.5,
      ADD COLUMN home_effect_y real NOT NULL DEFAULT 0.5,
      ADD COLUMN home_effect_size integer NOT NULL DEFAULT 40`);
  }
  await execute("UPDATE shop_items SET home_effect='lamp_light', home_effect_x=0.25, home_effect_y=0.75, home_effect_size=35 WHERE id='decor'");
  await execute("UPDATE home_decor_items SET home_effect='lamp_light', home_effect_x=0.75, home_effect_y=0.25, home_effect_size=50 WHERE id='live-decor'");
  const pickupItems = await readLiveCatalogItems(database, ["decor", "live-decor", "live-home", "fruit"], "pickup");
  const byId = new Map(pickupItems.map(item => [item.id, item]));
  for (const [id, x, y, size] of [["decor", 0.25, 0.75, 35], ["live-decor", 0.75, 0.25, 50]] as const) {
    const lamp = byId.get(id)!;
    assert.equal(lamp.homeEffect, "lamp_light");
    assert.equal(lamp.homeEffectX, x);
    assert.equal(lamp.homeEffectY, y);
    assert.equal(lamp.homeEffectSize, size);
  }
  assert.equal(byId.get("live-home")?.homeEffect, null);
  assert.equal(byId.get("fruit")?.homeEffect, null);
  assert.deepEqual(ids(await readLiveGameCatalog(database, {q: "Z Uploaded Decor"}, "pickup")), ["live-decor"]);
  assert.equal((await readLiveCatalogItems(database, ["decor"], "drop"))[0].homeEffect, undefined);
}

test("real catalog query pages more than 100 entries and filters before selecting artwork", {
  skip: !process.env.PURCHASE_TEST_DATABASE_URL,
}, async () => {
  const schema = "scene_shop_" + randomUUID().replaceAll("-", "");
  const url = process.env.PURCHASE_TEST_DATABASE_URL!;
  const setup = new pg.Pool({ connectionString: url });
  await setup.query(`CREATE SCHEMA "${schema}"`);
  const pool = new pg.Pool({ connectionString: url, options: `-c search_path=${schema}` });
  try {
    await exerciseSceneShopCatalog(drizzle(pool) as unknown as typeof db,
      (query, params) => pool.query(query, params));
  } finally {
    await pool.end();
    await setup.query(`DROP SCHEMA "${schema}" CASCADE`);
    await setup.end();
  }
});
