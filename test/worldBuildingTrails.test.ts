import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { playerTrailArrow } from "../client/src/components/world/WorldHatchery.Trail";
import { gameSettings, worldSceneDrafts, worldScenePlacements } from "../shared/schema";
import { registerWorldSceneDraftRoutes } from "../server/routes/worldSceneDraft.routes";
import { parseBuildingTrail, readSavedBuildingTrails, worldBuildingTrailsAtLevel, worldBuildingTrailsKey, WORLD_BUILDING_TRAIL_MAX_POINTS } from "../shared/worlds/worldSceneBuildingTrails";

const a = "10000000-0000-4000-8000-000000000001", b = "10000000-0000-4000-8000-000000000002";
const c = "10000000-0000-4000-8000-000000000003";
const points = [{ xPct: .5, yPct: .5 }, { xPct: .3, yPct: .45 }, { xPct: .3, yPct: .25 }];
const route = { buildingId: a, groundLevel: 1, points };

test("trails validate ordered world-relative points, limits and target identity", () => {
  assert.deepEqual(parseBuildingTrail(route), route);
  for (const patch of [{ buildingId: "unknown" }, { groundLevel: "1" }, { points: [] }, { points: [points[0]] },
    { points: [points[0], points[0]] }, { points: [points[0], { xPct: NaN, yPct: .4 }] },
    { points: [points[0], { xPct: 1.1, yPct: .4 }] },
    { points: Array.from({ length: WORLD_BUILDING_TRAIL_MAX_POINTS + 1 }, (_, i) => ({ xPct: i / 200, yPct: .4 })) }]) {
    assert.equal(parseBuildingTrail({ ...route, ...patch }), null);
  }
  assert.deepEqual(readSavedBuildingTrails("not JSON"), []);
  assert.deepEqual(readSavedBuildingTrails(JSON.stringify([route, { ...route, points: [] }])), [route]);
});

test("trail turns remain in the same world location when the ground expands", () => {
  assert.deepEqual(worldBuildingTrailsAtLevel([route], 1), [{ buildingId: a, points }]);
  const expanded = worldBuildingTrailsAtLevel([route], 2)[0].points;
  assert.deepEqual(expanded[0], points[0]);
  assert.ok(Math.abs((expanded[1].xPct - .5) * 2700 - (points[1].xPct - .5) * 1800) < 1e-9);
  assert.ok(Math.abs((expanded[2].yPct - .5) * 4050 - (points[2].yPct - .5) * 2700) < 1e-9);
  assert.deepEqual(worldBuildingTrailsAtLevel([{ ...route, groundLevel: 4, points: [{ xPct: 0, yPct: 0 }, ...points] }], 1), []);
});

test("actual admin trail write validates ownership and ground level, isolates worlds, replaces/removes only one building", async () => {
  let handler: ((req: any, res: any) => Promise<unknown>) | undefined;
  const admin = () => {};
  const settings = new Map<string, string>();
  const app = { get() {}, put(path: string, auth: unknown, fn: typeof handler) {
    if (path.endsWith("/building-trail")) { assert.equal(auth, admin); handler = fn; }
  }};
  let world: string, key: string;
  const tx = {
    select: () => {
      let table: unknown;
      return {
        from(t: unknown) { table = t; return this; },
        where() { return table === worldScenePlacements ?
          Promise.resolve((world === "swamp" ? [a,b] : [c]).map(id => ({ id }))) : this; },
        for() { return Promise.resolve(table === worldSceneDrafts ? [{ groundLevel: 1 }] :
          [{ key, value: settings.get(key) }]); },
      };
    },
    insert: (table: unknown) => ({ values(row: {key:string;value:string}) {
      assert.equal(table, gameSettings); key = row.key; if (!settings.has(key)) settings.set(key, row.value); return this;
    }, onConflictDoNothing() { return Promise.resolve(); }}),
    update: (table: unknown) => ({ set(row: {value:string}) {
      assert.equal(table, gameSettings); settings.set(key, row.value); return this;
    }, where() { return Promise.resolve(); }}),
  };
  const db = { transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(tx) };
  registerWorldSceneDraftRoutes(app as any, { db: db as any, isAdmin: admin });
  const send = async (worldId: string, body: unknown) => {
    world = worldId;
    let status = 200, result: any;
    await handler!({ params: { worldId }, body }, { status(s: number) { status = s; return this; }, json(r: unknown) { result = r; return this; } });
    return { status, result };
  };
  assert.equal((await send("pet_park", route)).status, 404);
  assert.equal((await send("swamp", { ...route, points: [] })).status, 400);
  assert.equal((await send("swamp", { ...route, buildingId: c })).status, 404);
  assert.equal((await send("swamp", { ...route, groundLevel: 2 })).status, 409);
  assert.equal(settings.size, 0);
  assert.deepEqual((await send("swamp", route)).result.buildingTrails, [{ buildingId: a, points }]);
  await send("swamp", { ...route, buildingId: b });
  await send("haunted_woods", { ...route, buildingId: c });
  await send("swamp", { ...route, points: [...points].reverse() });
  assert.deepEqual(readSavedBuildingTrails(settings.get(worldBuildingTrailsKey("swamp"))).map(t => t.buildingId).sort(), [a,b]);
  assert.deepEqual((await send("swamp", { ...route, points: null })).result.buildingTrails, [{ buildingId: b, points }]);
  assert.deepEqual(readSavedBuildingTrails(settings.get(worldBuildingTrailsKey("haunted_woods"))), [{ ...route, buildingId: c }]);
});

test("player displays only the saved quest destination, with no movement-frame trail work or automatic route guessing", () => {
  const page = readFileSync("client/src/pages/WorldScenePlayerPage.tsx", "utf8");
  const artwork = readFileSync("client/src/components/world/WorldHatchery.Trail.tsx", "utf8");
  assert.match(page,/buildingTrails\?\.find\(trail => trail.buildingId === welcomeHatcheryId\)/);
  assert.match(page,/entryReady && welcomeTravel && welcomeBayouIntro && welcomeTrail && <PlayerBuildingTrailArtwork/);
  assert.doesNotMatch(page,/HatcheryWayfinding|hatcheryGuide|createHatcheryWayfinding/);
  assert.doesNotMatch(artwork, /requestAnimationFrame|setInterval|setTimeout|useState|actorPosition|animate-|fetch\(/);
  assert.match(artwork, /pointer-events-none/);
  assert.match(artwork,/total \/ 48/); // authoring preview retains its arrows
  assert.match(artwork, /welcome-hatchery-trail-line/);
  assert.match(artwork, /absolute overflow-hidden/);
  assert.doesNotMatch(artwork.slice(artwork.indexOf("export const PlayerBuildingTrailArtwork")), /strokeDasharray|filter=/);
  const api = readFileSync("server/routes/worldScenePublication.routes.ts","utf8");
  assert.match(api,/worldBuildingTrailsAtLevel/);
  assert.match(api,/visiblePlacements.some\(placement => placement.kind === "building" && placement.id === trail.buildingId\)/);
});

test("single guide follows ordered trail turns and points to the route when off it", () => {
  const line = [{x:100,y:100},{x:300,y:100},{x:300,y:300}];
  assert.deepEqual(playerTrailArrow(line,{x:120,y:100}),{x:195,y:100,angle:0});
  assert.deepEqual(playerTrailArrow(line,{x:275,y:100}),{x:300,y:150,angle:90});
  const off = playerTrailArrow(line,{x:120,y:250})!;
  assert.equal(off.angle,-90);
  assert.equal(off.x,120);
  assert.ok(off.y<250&&off.y>100);
  const end = playerTrailArrow(line,{x:300,y:300})!;
  assert.deepEqual(end,{x:300,y:300,angle:90});
  assert.equal(playerTrailArrow([{x:0,y:0},{x:0,y:0}],{x:0,y:0}),undefined);
});
