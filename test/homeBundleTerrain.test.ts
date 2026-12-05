import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { homeTerrainStroke, applyHomeTerrainStroke, homeTerrainWorldWidth, parseHomeTerrain, homeTerrainSettingKey } from "../shared/homeBundleTerrain";
import { PARK_TERRAIN_DETAIL_OPTIONS, isParkConnectedPath, isParkWaterPath, PARK_WATER_PATH_TYPES } from "../shared/petParkTerrainDetails";
import { worldTerrainCell } from "../shared/worlds/worldSceneContent";
import { parkWaterStyleForType } from "../client/src/lib/petParkWaterTexture";

test("all new paint types share world and Home grid validation, water classifications and distinct keys", () => {
  const worldWidth = homeTerrainWorldWidth(640, 800);
  assert.equal(worldWidth, homeTerrainWorldWidth(960, 1200));
  const keys = new Set<string>();
  for (const { type, size } of PARK_TERRAIN_DETAIL_OPTIONS) {
    if (!isParkConnectedPath(type)) continue;
    const points = [{ xPct: .5, yPct: .5 }, { xPct: .5, yPct: .5 }];
    const tiles = homeTerrainStroke({ type, size, points, worldWidth })!;
    assert.equal(tiles.length, 1);
    assert.equal(tiles[0].effectType, type);
    assert.equal(tiles[0].key, worldTerrainCell(points[0], { width: worldWidth, height: 1000 }, type, size)?.key);
    keys.add(tiles[0].key);
  }
  assert.equal(keys.size, 15);
  assert.equal(PARK_WATER_PATH_TYPES.length, 4);
  assert.equal(isParkWaterPath("water_shimmer"), false);
  assert.equal(parkWaterStyleForType("water_path", "volcanic"), "volcanic");
  const styles = PARK_WATER_PATH_TYPES.map(type => parkWaterStyleForType(type, "teal"));
  assert.equal(new Set(styles).size, 4);
});

test("Home strokes round-trip, deduplicate and erase only the selected material; invalid strokes are rejected", () => {
  const body = { type: "dirt_path_sand", size: 150, worldWidth: 800, points: [{ xPct: .5, yPct: .5 }] };
  const dirt = homeTerrainStroke(body)!;
  const water = homeTerrainStroke({ ...body, type: "water_path_blue" })!;
  const grass = homeTerrainStroke({ ...body, type: "grass_path_meadow" })!;
  const saved = applyHomeTerrainStroke(applyHomeTerrainStroke(dirt, water, false), grass, false);
  assert.equal(saved.length, 3);
  assert.deepEqual(parseHomeTerrain(JSON.stringify(saved)), saved);
  assert.deepEqual(applyHomeTerrainStroke(saved, dirt, false), saved);
  assert.deepEqual(applyHomeTerrainStroke(saved, dirt, true), [...water, ...grass]);
  assert.deepEqual(applyHomeTerrainStroke(saved, grass, true), [...dirt, ...water]);
  for (const invalid of [{ type: "garden_plot" }, { type: "water_shimmer" }, { size: 0 }, { worldWidth: Infinity },
    { points: [{ xPct: 0, yPct: 0 }] }, { points: Array(61).fill(body.points[0]) }]) {
    assert.equal(homeTerrainStroke({ ...body, ...invalid }), null);
  }
  assert.deepEqual(parseHomeTerrain("invalid"), []);
  assert.notEqual(homeTerrainSettingKey("one"), homeTerrainSettingKey("two"));
});

test("Home uses the same transparent terrain renderer for admin, owner and visitor, with admin-only writes", () => {
  const read = (path: string) => readFileSync(path, "utf8");
  const layer = read("client/src/components/HomeBundleTerrainLayer.tsx");
  assert.match(layer, /<PetParkTerrain transparentGround/);
  assert.match(layer, /admin && painting && ready/);
  for (const file of ["components/HomeBundleSection.tsx", "pages/PetHousePage.tsx", "pages/VisitPetHousePage.tsx"])
    assert.match(read("client/src/" + file), /<HomeBundleTerrainLayer/);
  const routes = read("server/routes/houseBundle.routes.ts");
  assert.match(routes, /app\.get\("\/api\/house-bundles\/:bundleId\/terrain"/);
  assert.match(routes, /"terrain-erase" : "terrain-strokes"\}\x60, isAdmin/);
  assert.match(routes, /\.where\(eq\(houseBundlesTable\.id, bundleId\)\)\.for\("update"\)/);
});
