import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import express, { type RequestHandler } from "express";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import type { db as database } from "../server/db";
import { registerWorldBagRoutes } from "../server/routes/worldBag.routes";
import { readWorldBag, recordWorldPickup } from "../server/worldBag";
import type { WorldPickup } from "../shared/worlds/worldBag";

test("world bag stores pickups once, isolates accounts and worlds, and exposes only authenticated reads (Postgres)", {
  skip: !process.env.PURCHASE_TEST_DATABASE_URL,
}, async () => {
  const schema = "world_bag_" + randomUUID().replaceAll("-", "");
  const url = process.env.PURCHASE_TEST_DATABASE_URL!;
  const setup = new pg.Pool({ connectionString: url });
  await setup.query(`CREATE SCHEMA "${schema}"`);
  const pool = new pg.Pool({ connectionString: url, options: `-c search_path=${schema}` });
  const db = drizzle(pool) as unknown as typeof database;
  const app = express();
  const auth: RequestHandler = (req, res, next) => {
    const id = req.header("x-test-player");
    if (!id) { res.status(401).end(); return; }
    Object.assign(req, { user: { id } });
    next();
  };
  registerWorldBagRoutes(app, { db, isAuthenticated: auth });
  const server = app.listen(0, "127.0.0.1");
  try {
    await pool.query("CREATE TABLE game_settings (key varchar PRIMARY KEY, value text NOT NULL)");
    const coin = { kind: "coin", assetId: "gold", name: "Coins", imageUrl: "/gold.png", quantity: 5 } as const;
    const pickup: WorldPickup = { id: "defeat-1", drops: [coin] };
    const owner = "player%_one";
    const other = "player-two";
    assert.equal(await recordWorldPickup(db, owner, "swamp", pickup), true);
    assert.equal(await recordWorldPickup(db, owner, "swamp", pickup), false);
    assert.equal(await recordWorldPickup(db, owner, "haunted_woods", pickup), true);
    assert.equal(await recordWorldPickup(db, other, "swamp", { ...pickup, drops: [{ ...coin, quantity: 7 }] }), true);
    await assert.rejects(recordWorldPickup(db, owner, "swamp", { ...pickup, id: "invalid", drops: [{ ...coin, quantity: -1 }] }), /Invalid world pickup/);
    assert.equal((await readWorldBag(db, owner, "swamp"))[0].quantity, 5);
    assert.equal((await readWorldBag(db, owner, "haunted_woods"))[0].quantity, 5);
    assert.equal((await readWorldBag(db, other, "swamp"))[0].quantity, 7);

    await new Promise<void>(resolve => server.listening ? resolve() : server.once("listening", resolve));
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const call = (world: string, id?: string, method = "GET") =>
      fetch(`http://127.0.0.1:${address.port}/api/worlds/${world}/exploration-bag`, {
        method, headers: id ? { "x-test-player": id } : {},
      });
    assert.equal((await call("swamp")).status, 401);
    assert.equal((await call("unknown_world", owner)).status, 404);
    assert.equal((await call("swamp", owner, "POST")).status, 404, "there is no client pickup grant endpoint");
    const result = await call("swamp", owner);
    assert.equal(result.status, 200);
    assert.equal(result.headers.get("cache-control"), "private, no-store");
    assert.equal((await result.json())[0].quantity, 5);
    assert.equal((await (await call("volcanic", owner)).json()).length, 0);
    assert.equal((await (await call("swamp", other)).json())[0].quantity, 7);

    // Malformed persisted rewards must fail safely without leaking raw data.
    await pool.query("UPDATE game_settings SET value = $1", [JSON.stringify({ id: "invalid", drops: [{ ...coin, quantity: -1 }] })]);
    const invalid = await call("swamp", owner);
    assert.equal(invalid.status, 500);
    assert.deepEqual(await invalid.json(), { message: "Could not load world rewards" });
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await pool.end();
    await setup.query(`DROP SCHEMA "${schema}" CASCADE`);
    await setup.end();
  }
});
