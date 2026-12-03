import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq, sql } from "drizzle-orm";
import type { RequestHandler } from "express";
import type { db as database } from "../server/db";
import { worldScenePlacements } from "../shared/schema";
import { registerWorldSceneContentRoutes } from "../server/routes/worldSceneContent.routes";
import { registerWorldSceneDraftRoutes } from "../server/routes/worldSceneDraft.routes";
import { attachedWorldDoorReference, worldDoorReference, validAttachedWorldDoorFit } from "../shared/worlds/worldDoors";

// Run the actual scene DDL in an isolated, disposable schema, never the game DB.
const migrationDDL = (file: string) => readFileSync("server/startup/migrations/" + file, "utf8").split("sql`")[1].split("`")[0];
export const doorFixtureDDL = `
CREATE TABLE shop_items(id varchar PRIMARY KEY);
CREATE TABLE world_locations(id varchar PRIMARY KEY, bg_url text);
CREATE TABLE game_settings(key varchar PRIMARY KEY, value text NOT NULL);
CREATE TABLE world_bank_accounts(building_id varchar, user_id varchar);
` + migrationDDL("ensureWorldSceneDraftStorage.ts") + migrationDDL("ensureWorldSceneContentStorage.ts");

export async function exerciseWorldDoorStore(db: typeof database) {
  const id = randomUUID(), other = randomUUID(), foreign = randomUUID(), asset = randomUUID(), emptyAsset = randomUUID();
  await db.execute(sql`INSERT INTO world_scene_assets(id,world_id,kind,name,image_url,interior_image_url)
    VALUES(${asset},'swamp','building','Cabin','/cabin.png','/room.png'),
    (${emptyAsset},'swamp','building','Empty','/empty.png',NULL)`);
  await db.execute(sql`INSERT INTO world_scene_placements(id,world_id,kind,asset_id,x_pct,y_pct,size)
    VALUES(${id},'swamp','building',${asset},.5,.5,200),(${other},'swamp','building',${emptyAsset},.7,.7,200)`);
  await db.execute(sql`INSERT INTO world_scene_assets(id,world_id,kind,name,image_url,interior_image_url)
    VALUES(${foreign},'haunted_woods','building','Other','/other.png','/room.png')`);
  await db.execute(sql`INSERT INTO world_scene_placements(id,world_id,kind,asset_id)
    VALUES(${foreign},'haunted_woods','building',${foreign})`);
  await db.execute(sql`INSERT INTO world_scene_drafts(world_id,ground_level,ground_theme) VALUES('swamp',1,'swamp')`);
  const handlers = new Map<string, RequestHandler>();
  const admin: RequestHandler = (_req, _res, next) => next();
  const app = Object.fromEntries(["get", "post", "patch", "put", "delete"].map(method => [method, (path: string, auth: RequestHandler, handler: RequestHandler) => {
    assert.equal(auth, admin);
    handlers.set(method + " " + path, handler);
  }]));
  registerWorldSceneContentRoutes(app as any, { db, isAdmin: admin, processWorldImage: async () => "/unused" });
  registerWorldSceneDraftRoutes(app as any, { db, isAdmin: admin });
  const invoke = async (method: string, path: string, body: unknown, placementId?: string) => {
    const result = { code: 200, body: undefined as any, status(code: number) { this.code = code; return this; }, json(value: unknown) { this.body = value; return this; } };
    await (handlers.get(method + " /api/admin/world-editor/:worldId/" + path)! as any)({ params: { worldId: "swamp", placementId }, body }, result);
    return result;
  };
  const create = (body: unknown) => invoke("post", "placements", body);
  const patch = (target: string, body: unknown) => invoke("patch", "placements/:placementId", body, target);
  const read = async (target: string) => (await db.select().from(worldScenePlacements).where(eq(worldScenePlacements.id, target)))[0];
  const fit = { xPct: .3, yPct: .9, size: 200 };
  const base = { kind: "effect", assetId: null, doorBuildingId: id, flipped: false, layer: 0, ...fit };
  for (const body of [
    { ...base, attachedDoor: true, yPct: .95 },
    { ...base, attachedDoor: true, size: 1001 },
    { ...base, attachedDoor: true, doorBuildingId: other },
    { ...base, attachedDoor: true, doorBuildingId: foreign },
    { ...base, doorBuildingId: undefined, effectType: attachedWorldDoorReference(id) },
  ]) assert.equal((await create(body)).code, 400);
  const created = await create({ ...base, attachedDoor: true });
  assert.equal(created.code, 201);
  assert.equal(created.body.effectType, attachedWorldDoorReference(id));
  const doorId = created.body.id;
  const fitted = await read(doorId);
  assert.ok(validAttachedWorldDoorFit(fitted), "float32 storage round-trips a fit touching the edge");
  assert.equal((await patch(doorId, { yPct: .99 })).code, 400);
  assert.equal((await patch(doorId, { doorBuildingId: other })).code, 400);
  assert.equal((await patch(doorId, { attachedDoor: true, xPct: .4 })).code, 400);
  assert.equal((await patch(doorId, { attachedDoor: true, xPct: .25, yPct: .875, size: 250 })).code, 200);
  const saved = await read(doorId);
  const legacy = await create({ ...base, xPct: .5, yPct: .52, size: 80 });
  assert.equal(legacy.code, 201);
  assert.equal(legacy.body.effectType, worldDoorReference(id));
  assert.equal((await patch(id, { xPct: .65, yPct: .6, rotation: 35, size: 300, flipped: true })).code, 200);
  const converted = await read(legacy.body.id);
  assert.equal(converted.effectType, attachedWorldDoorReference(id), "moving a building attaches its old markers");
  assert.ok(validAttachedWorldDoorFit(converted));
  assert.equal(converted.size, 400);
  assert.deepEqual(await read(doorId), saved, "parent transform never rewrites attached fit");
  const expanded = await invoke("put", "draft", { groundLevel: 2, groundTheme: "swamp" });
  assert.equal(expanded.code, 200);
  assert.ok(Math.abs((await read(id)).xPct - .6) < 1e-6);
  assert.deepEqual(await read(doorId), saved, "ground expansion never reprojects local coordinates");
  assert.deepEqual(await read(legacy.body.id), converted);
  assert.equal((await invoke("put", "draft", { groundLevel: 1, groundTheme: "swamp" })).code, 200,
    "a door near the local edge cannot prevent valid ground shrink");
  assert.equal((await invoke("delete", "placements/:placementId", undefined, id)).code, 200);
  assert.equal(await read(doorId), undefined);
  assert.equal(await read(legacy.body.id), undefined);
  assert.ok(await read(other));
  assert.ok(await read(foreign));
}

test("Postgres building doors fit, remain attached across transforms and ground resizing, and delete with their owner", {
  skip: !process.env.PURCHASE_TEST_DATABASE_URL,
}, async () => {
  const schema = "world_doors_" + randomUUID().replaceAll("-", "");
  const url = process.env.PURCHASE_TEST_DATABASE_URL!;
  const setup = new pg.Pool({ connectionString: url });
  await setup.query(`CREATE SCHEMA "${schema}"`);
  const pool = new pg.Pool({ connectionString: url, options: `-c search_path=${schema}` });
  try {
    await pool.query(doorFixtureDDL);
    await exerciseWorldDoorStore(drizzle(pool) as unknown as typeof database);
  } finally {
    await pool.end();
    await setup.query(`DROP SCHEMA "${schema}" CASCADE`);
    await setup.end();
  }
});
