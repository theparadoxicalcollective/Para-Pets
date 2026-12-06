import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createPlayerTrailVisit, playerTrailFootstepPairs, playerTrailPairStyle, playerTrailStartArrow } from "../client/src/components/world/WorldHatchery.Trail";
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

test("player displays only the saved quest destination, without another movement loop or automatic route guessing", () => {
  const page = readFileSync("client/src/pages/WorldScenePlayerPage.tsx", "utf8");
  const artwork = readFileSync("client/src/components/world/WorldHatchery.Trail.tsx", "utf8");
  assert.match(page,/buildingTrails\?\.find\(trail => trail.buildingId === welcomeHatcheryId\)/);
  assert.match(page,/entryReady && welcomeTravel && welcomeBayouIntro && welcomeTrail && <PlayerBuildingTrailArtwork/);
  assert.match(page,/if \(points.current.size\) welcomeTrailArtwork.current\?\.walkOver\(previous, position\)/);
  assert.match(page,/key=\{visitId \+ ":" \+ welcomeTrail.buildingId\} ref=\{welcomeTrailArtwork\}/);
  assert.doesNotMatch(page,/HatcheryWayfinding|hatcheryGuide|createHatcheryWayfinding/);
  assert.doesNotMatch(artwork, /requestAnimationFrame|setInterval|setTimeout|useState|actorPosition|animate-|fetch\(/);
  assert.match(artwork, /pointer-events-none/);
  assert.match(artwork, /visit.walkOver\(from, to, id =>/);
  assert.match(artwork, /stamp.style.visibility = "hidden"/);
  assert.match(artwork, /!document.hidden \|\| !visit.reset\(\)/);
  assert.match(artwork,/total \/ 48/); // authoring preview retains its arrows
  assert.match(artwork, /welcome-hatchery-trail-footprints/);
  assert.doesNotMatch(artwork, /welcome-hatchery-trail-line/);
  const playerArtwork = artwork.slice(artwork.indexOf("export const PlayerBuildingTrailArtwork"));
  assert.match(playerArtwork, /className="contents pointer-events-none"/);
  assert.doesNotMatch(playerArtwork, /<svg|<canvas|viewBox|sceneWindow|strokeDasharray|filter=|useReducer|repaint/);
  const style = readFileSync("client/src/components/world/WorldHatchery.Trail.css","utf8");
  assert.match(style, /contain: paint/);
  assert.match(style, /welcome-trail-stamp::before,\s*\.welcome-trail-stamp::after/);
  assert.doesNotMatch(style, /animation:|filter:|will-change:|position: fixed/);
  assert.match(page, /data-testid="player-new-world-art"[\s\S]*?<PlayerBuildingTrailArtwork/);
  const api = readFileSync("server/routes/worldScenePublication.routes.ts","utf8");
  assert.match(api,/worldBuildingTrailsAtLevel/);
  assert.match(api,/visiblePlacements.some\(placement => placement.kind === "building" && placement.id === trail.buildingId\)/);
});

test("footsteps are staggered in small pairs, with generous gaps and ordered turns", () => {
  const line = [{x:100,y:100},{x:300,y:100},{x:300,y:300}];
  const pairs = playerTrailFootstepPairs(line);
  assert.deepEqual(pairs[0], {center:{x:124,y:100},steps:[
    {x:114,y:93,dx:1,dy:0,side:-1}, {x:134,y:107,dx:1,dy:0,side:1},
  ]});
  assert.deepEqual(pairs[1].center, {x:228,y:100});
  assert.deepEqual(pairs[2].center, {x:300,y:132});
  assert.deepEqual(pairs[2].steps, [{x:307,y:122,dx:0,dy:1,side:-1},{x:293,y:142,dx:0,dy:1,side:1}]);
  assert.ok(pairs.every(pair => pair.steps.length === 2));
  const corner = playerTrailFootstepPairs([{x:0,y:0},{x:24,y:0},{x:24,y:100}])[0];
  assert.deepEqual(corner.steps, [{x:14,y:-7,dx:1,dy:0,side:-1},{x:17,y:10,dx:0,dy:1,side:1}]);
  assert.equal(playerTrailFootstepPairs([{x:0,y:0},{x:0,y:0}]).length, 0);
  assert.equal(playerTrailFootstepPairs([{x:0,y:0},{x:4,y:0}]).length, 1);
  assert.ok(playerTrailFootstepPairs([{x:0,y:0},{x:1000000,y:0}]).length <= 192);
});

test("only physically crossed pairs disappear, and each visit starts fresh", () => {
  const pairs = playerTrailFootstepPairs([{x:100,y:100},{x:500,y:100}]);
  const world = {width:1000,height:1000};
  const visit = createPlayerTrailVisit(pairs, world);
  const point = (x:number,y:number) => ({x:x/world.width,y:y/world.height});
  // Walking parallel to the trail doesn't clear any of it.
  assert.equal(visit.walkOver(point(100,150),point(145,150)), false);
  assert.equal(visit.walkOver(point(100,100),point(100,100)), false);
  // A teleport across the trail is not a walking sample.
  assert.equal(visit.walkOver(point(100,100),point(450,100)), false);
  // Visiting the second pair first must not remove the first.
  const changed: number[] = [];
  assert.equal(visit.walkOver(point(204,100),point(252,100),id=>changed.push(id)), true);
  assert.deepEqual(changed,[1]);
  assert.deepEqual([...visit.visited], [1]);
  assert.equal(visit.walkOver(point(252,100),point(204,100),id=>changed.push(id)), false);
  assert.deepEqual(changed,[1],"already visited pairs never trigger another DOM update");
  assert.equal(visit.walkOver(point(100,100),point(148,100)), true);
  assert.deepEqual([...visit.visited], [1,0]);
  // Even if a sample's endpoints are outside the hit radius, the swept
  // segment through the pair still clears it after a dropped frame.
  assert.equal(visit.walkOver(point(332,72),point(332,128)), true);
  assert.deepEqual([...visit.visited], [1,0,2]);
  assert.equal(visit.reset(), true);
  assert.equal(visit.visited.size, 0);
  assert.equal(visit.reset(), false);
  assert.equal(visit.walkOver(point(100,100),point(148,100)), true);
  assert.equal(createPlayerTrailVisit(pairs, world).visited.size, 0);
});

test("the arrow points only to the first waypoint, with no camera-dependent direction", () => {
  const line = [{x:100,y:100},{x:300,y:100},{x:300,y:300}];
  assert.deepEqual(playerTrailStartArrow(line), {x:52,y:100,angle:0});
  assert.deepEqual(playerTrailStartArrow([{x:100,y:100},{x:100,y:100},{x:100,y:300}]), {x:100,y:52,angle:90});
  assert.deepEqual(playerTrailStartArrow([...line].reverse()), {x:300,y:348,angle:-90});
  assert.equal(playerTrailStartArrow([{x:0,y:0},{x:0,y:0}]), undefined);
});

test("each gold stamp is a bounded, world-relative pair, including at turns and different viewport scales", () => {
  const pair = playerTrailFootstepPairs([{x:0,y:0},{x:24,y:0},{x:24,y:100}])[0];
  const style = playerTrailPairStyle(pair, .5) as Record<string, string | number>;
  assert.equal(style.width,32);
  assert.equal(style.height,32);
  assert.equal(style.left,-4);
  assert.equal(style.top,-16);
  assert.equal(style["--left-angle"],"0deg");
  assert.equal(style["--right-angle"],"90deg");
  assert.equal(style["--stamp-width"],"17px");
  const full = playerTrailPairStyle(pair,1) as Record<string, string | number>;
  assert.equal(full.width,64);
  assert.equal(full.left, -8);
  assert.equal(full["--right-angle"],style["--right-angle"]);
});
