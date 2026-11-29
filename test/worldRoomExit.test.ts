import assert from "node:assert/strict";
import test from "node:test";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import type { db } from "../server/db";
import { loadWorldSceneExits } from "../server/worldSceneExits";
import { readWorldRoomExit, stepWorldExitSize, validWorldExitSize, worldRoomExitArtworkBox, worldRoomExitKey, worldRoomExitReachable } from "../shared/worlds/worldRoomExit";

const first = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const copy = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const sign = { buildingId: first, imageUrl: "/api/media/cccccccc-cccc-cccc-cccc-cccccccccccc", xPct: .5, yPct: .4, size: 160 };

test("exit settings are per placed building and per world, not per shared artwork asset", () => {
  assert.notEqual(worldRoomExitKey("swamp", first), worldRoomExitKey("haunted_woods", first));
  assert.notEqual(worldRoomExitKey("swamp", first), worldRoomExitKey("swamp", copy));
  assert.deepEqual(readWorldRoomExit(JSON.stringify(sign), first), sign);
  assert.equal(readWorldRoomExit(JSON.stringify(sign), copy), null);
  for (const invalid of [
    { imageUrl: "https://other-site.com/image.png" }, { imageUrl: "/api/media/not-a-uuid" },
    { xPct: -1 }, { yPct: 1.1 }, { size: 39 }, { size: 601 }, { size: 42.5 },
  ]) assert.equal(readWorldRoomExit(JSON.stringify({ ...sign, ...invalid }), first), null);
  assert.equal(readWorldRoomExit("{invalid", first), null);
  assert.equal(readWorldRoomExit(undefined, first), null);
});

test("exit artwork preserves aspect and authored scale with a usable touch target", () => {
  assert.deepEqual(worldRoomExitArtworkBox(160, 850, 2), { width: 160, height: 80, hitWidth: 160, hitHeight: 80 });
  assert.deepEqual(worldRoomExitArtworkBox(40, 425, .5), { width: 10, height: 20, hitWidth: 44, hitHeight: 44 });
  assert.equal(stepWorldExitSize(40, -1), 40);
  assert.equal(stepWorldExitSize(160, 1), 180);
  assert.equal(stepWorldExitSize(600, 1), 600);
  assert.equal(validWorldExitSize("160"), false);
});

test("fallback is required whenever the custom exit is not reachable inside the viewport", () => {
  const viewport = { width: 390, height: 844 };
  const room = { width: 800, height: 1000, pan: { x: -205, y: -78 } };
  assert.equal(worldRoomExitReachable(sign, room, viewport, 2), true);
  assert.equal(worldRoomExitReachable({ ...sign, xPct: .98 }, room, viewport, 2), false);
  assert.equal(worldRoomExitReachable({ ...sign, yPct: .02 }, room, viewport, 2), false);
  assert.equal(worldRoomExitReachable({ ...sign, yPct: .88 }, room, viewport, 2, 80), false);
});

test("scene loader queries only placed buildings and ignores invalid or unrelated rows", async () => {
  const key = worldRoomExitKey("swamp", first);
  const copyKey = worldRoomExitKey("swamp", copy);
  const rows = [{ key, value: JSON.stringify(sign) }, { key: copyKey, value: JSON.stringify(sign) },
    { key: worldRoomExitKey("haunted_woods", first), value: JSON.stringify(sign) }];
  const predicates: unknown[][] = [];
  const fixture = { select() { return { from() { return this; }, where(predicate: SQL) {
    predicates.push(new PgDialect().sqlToQuery(predicate).params);
    return Promise.resolve(rows);
  } }; } } as unknown as typeof db;
  assert.deepEqual(await loadWorldSceneExits(fixture, "swamp", [{ id: first, kind: "decor" }]), []);
  assert.equal(predicates.length, 0);
  assert.deepEqual(await loadWorldSceneExits(fixture, "swamp", [{ id: first, kind: "building" }, { id: copy, kind: "building" }]), [sign]);
  assert.deepEqual(predicates, [[key, copyKey]]);
});

// Register and invoke the real PATCH route using an isolated transactional DB
// double. Unlike the browser fixture this exercises the server's validation,
// placement scope, upload path and replacement semantics.
test("admin exit PATCH uploads, moves, resizes and replaces only its placed building", async () => {
  const { registerWorldSceneContentRoutes } = await import("../server/routes/worldSceneContent.routes");
  const { gameSettings, worldScenePlacements } = await import("../shared/schema");
  const { default: express } = await import("express");
  const app = express();
  const admin: import("express").RequestHandler = (_req, _res, next) => next();
  const settings = new Map<string, string>();
  const uploads: number[] = [];
  const dialect = new PgDialect();
  const fixture = {
    select(fields?: { id?: unknown }) {
      return { from(table: unknown) { return { where(predicate: SQL) {
        const params = dialect.sqlToQuery(predicate).params;
        if (table === gameSettings) {
          const value = settings.get(String(params[0]));
          return Promise.resolve(value ? [{ value }] : []);
        }
        assert.equal(table, worldScenePlacements);
        const exists = params.includes("swamp") && params.includes(first);
        const decor = params.includes("swamp") && params.includes(copy);
        const rows = exists ? [{ id: first, kind: "building" }] : decor ? [{ id: copy, kind: "decor" }] : [];
        const result = Promise.resolve(rows);
        return fields?.id ? Object.assign(result, { for: (mode: string) => {
          assert.equal(mode, "update"); assert.ok(params.includes("building")); return result;
        } }) : result;
      } }; } };
    },
    insert(table: unknown) { assert.equal(table, gameSettings); return { values(row: { key: string; value: string }) {
      return { onConflictDoUpdate: async () => { settings.set(row.key, row.value); } };
    } }; },
    transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(fixture),
  } as unknown as typeof db;
  registerWorldSceneContentRoutes(app, { db: fixture, isAdmin: admin, processWorldImage: async (_data, size) => {
    uploads.push(size);
    return uploads.length === 1 ? sign.imageUrl : "/api/media/dddddddd-dddd-dddd-dddd-dddddddddddd";
  } });
  const stack = (app as any).router?.stack ?? (app as any)._router.stack;
  const route = stack.find((entry: any) => entry.route?.path === "/api/admin/world-editor/:worldId/buildings/:buildingId/exit").route;
  assert.equal(route.stack[0].handle, admin);
  const invoke = async (body: unknown, worldId = "swamp", buildingId = first) => {
    const res = { statusCode: 200, body: undefined as any, status(n: number) { this.statusCode = n; return this; },
      json(value: unknown) { this.body = value; return this; } };
    await route.stack.at(-1).handle({ body, params: { worldId, buildingId } }, res);
    return res;
  };
  const imageData = "data:image/png;base64,YWJj";
  assert.equal((await invoke({ size: 180 })).statusCode, 404);
  assert.equal((await invoke({ imageData }, "haunted_woods")).statusCode, 404);
  assert.equal((await invoke({ imageData }, "swamp", copy)).statusCode, 404);
  assert.equal((await invoke({ xPct: 1.5 })).statusCode, 400);
  assert.equal((await invoke({ imageUrl: "https://example.com/sign.png" })).statusCode, 400);
  assert.equal((await invoke({ imageData: "data:image/svg+xml;base64,YWJj" })).statusCode, 400);
  assert.equal(uploads.length, 0);
  assert.deepEqual((await invoke({ imageData, xPct: .5, yPct: .4 })).body, sign);
  const layout = { xPct: .6, yPct: .7, size: 220 };
  assert.deepEqual((await invoke(layout)).body, { ...sign, ...layout });
  const replacement = await invoke({ imageData, xPct: .1, yPct: .1, size: 40 });
  assert.deepEqual(replacement.body, { ...sign, ...layout, imageUrl: "/api/media/dddddddd-dddd-dddd-dddd-dddddddddddd" });
  assert.deepEqual(uploads, [1000, 1000]);
  assert.deepEqual([...settings.keys()], [worldRoomExitKey("swamp", first)]);
});
