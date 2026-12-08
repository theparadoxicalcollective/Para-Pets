import assert from "node:assert/strict";
import test from "node:test";
import { ELYSIAN_BAYOU_LOCATION_IDS, ELYSIAN_BAYOU_WORLD_ID, ELYSIAN_FISHING_ENTRY_HREF, ELYSIAN_MIXING_TREE_HREF } from "../shared/worlds/elysianBayou";
import { resolveWorldSceneAction } from "../shared/worlds/worldSceneActions";
import { shouldUseLegacyWorld } from "../shared/worlds/worldAccess";
import { readWorldFishingSpot } from "../client/src/lib/worldFishingSpot";

const world = ELYSIAN_BAYOU_WORLD_ID;
const asset = { worldId: world, kind: "decor", name: "The Mixing Tree", imageUrl: "/art.png" };

test("Bayou decor links are exact, outdoor and world-scoped", () => {
  for (const [name, action] of [
    [" The Mixing Tree ", "mixing-tree"],
    ["ELYSIAN FISHING LEADERBOARD", "fishing-leaderboard"],
  ]) {
    const named = { ...asset, name };
    assert.equal(resolveWorldSceneAction(world, "decor", named), action);
    assert.equal(resolveWorldSceneAction("haunted_woods", "decor", { ...named, worldId: "haunted_woods" }), null);
    assert.equal(resolveWorldSceneAction(world, "decor", { ...named, worldId: "haunted_woods" }), null);
    assert.equal(resolveWorldSceneAction(world, "building", named), null);
    assert.equal(resolveWorldSceneAction(world, "decor", { ...named, kind: "building" }), null);
  }
  for (const name of ["Mixing Tree Sign", "Elysian Fishing Leaderboard Sign", "Fishing Leaderboard"])
    assert.equal(resolveWorldSceneAction(world, "decor", { ...asset, name }), null);
  assert.equal(resolveWorldSceneAction(world, "effect", null, "water_ripple"), "fishing-spot");
  assert.equal(resolveWorldSceneAction(world, "effect", null, "water_shimmer"), null);
  assert.equal(resolveWorldSceneAction(world, "decor", asset, "water_ripple"), "mixing-tree");
  assert.equal(resolveWorldSceneAction(world, "decor", { ...asset, name: "Tree" }, "water_ripple"), null);
});

test("Mixing Tree buildings open the existing page without an authored interior", () => {
  const building = { ...asset, kind: "building", interiorImageUrl: null };
  for (const name of ["The Mixing Tree", "Mixing Tree", "  THE_MIXING-TREE  "]) {
    assert.equal(resolveWorldSceneAction(world, "building", { ...building, name }), "mixing-tree");
    assert.equal(resolveWorldSceneAction(world, "decor", { ...asset, name }), "mixing-tree");
  }
  for (const name of ["Mixing Tree Sign", "Pet Shop", "Elysian Fishing Leaderboard"])
    assert.equal(resolveWorldSceneAction(world, "building", { ...building, name }), null);
  assert.equal(resolveWorldSceneAction("haunted_woods", "building", { ...building, worldId: "haunted_woods" }), null);
  assert.equal(resolveWorldSceneAction(world, "building", { ...building, worldId: "haunted_woods" }), null);
  assert.equal(resolveWorldSceneAction(world, "building", { ...building, name: "Renamed exterior" },
    null, ELYSIAN_BAYOU_LOCATION_IDS.bayousHeart), "mixing-tree");
  assert.equal(resolveWorldSceneAction(world, "building", { ...building, name: "Pet Shop" },
    null, ELYSIAN_BAYOU_LOCATION_IDS.murkCave), null);
  assert.equal(resolveWorldSceneAction("haunted_woods", "building", null,
    null, ELYSIAN_BAYOU_LOCATION_IDS.bayousHeart), null);
  assert.equal(resolveWorldSceneAction(world, "decor", { ...asset, name: "Sign" },
    null, ELYSIAN_BAYOU_LOCATION_IDS.bayousHeart), null);
});

test("Mixing Tree enters its original location, while the Hub fishing shortcut stays in the published world", () => {
  const mixing = new URL(ELYSIAN_MIXING_TREE_HREF, "https://example.test");
  const fishing = new URL(ELYSIAN_FISHING_ENTRY_HREF, "https://example.test");
  assert.equal(mixing.pathname, `/world/${world}`);
  assert.equal(mixing.searchParams.get("legacyLocationId"), ELYSIAN_BAYOU_LOCATION_IDS.bayousHeart);
  assert.equal(mixing.searchParams.get("returnWorld"), world);
  assert.equal(shouldUseLegacyWorld(world, mixing.searchParams, false), true);
  assert.equal(fishing.pathname, `/world/${world}`);
  assert.equal(fishing.searchParams.get("focusNpc"), "janson");
  assert.equal(shouldUseLegacyWorld(world, fishing.searchParams, false), false);
  assert.equal(shouldUseLegacyWorld(world, fishing.searchParams, true), false);
  // Existing quest guidance intents now stay in the new scene.
  assert.equal(shouldUseLegacyWorld(world, new URLSearchParams("fishHint=1"), false), false);
});

test("Bayou ripple opens an existing fishing location in authored order, excluding shops and other worlds", async () => {
  const pond = { id: "bayou-pond", worldId: world, type: "fishing", isShop: false, name: "Fishing Spot", bgUrl: "/pond.png" };
  const requested: string[] = [];
  const signal = new AbortController().signal;
  const request: typeof fetch = async (path, options) => {
    requested.push(String(path));
    assert.equal(options?.signal, signal);
    assert.equal(options?.credentials, "include");
    return Response.json([
      { ...pond, id: "shop", isShop: true },
      { ...pond, id: "wrong-world", worldId: "haunted_woods" },
      { ...pond, id: "landmark", type: "quest" },
      { ...pond, id: "" },
      pond,
      { ...pond, id: "second-pond" },
    ]);
  };
  assert.deepEqual(await readWorldFishingSpot(world, signal, request), { id: pond.id, name: pond.name, bgUrl: pond.bgUrl });
  assert.deepEqual(requested, [`/api/world/${world}/locations`]);
});

test("no valid Bayou fishing location or request failure does not invent a pond", async () => {
  const signal = new AbortController().signal;
  for (const response of [Response.json([]), Response.json({}), new Response(null, { status: 503 })])
    await assert.rejects(readWorldFishingSpot(world, signal, async () => response));
  await assert.rejects(readWorldFishingSpot("volcanic", signal, async () => {
    assert.fail("Unsupported worlds must not make a fishing request");
  }));
});

test("Mini Game buildings only link code-owned activities in their own world", async () => {
  const {buildingMiniGameActivity,worldMiniGameActivities,parseWorldMiniGameActivity} = await import("../shared/worlds/worldSceneActions");
  assert.deepEqual(worldMiniGameActivities(world).map(a=>a.id),["mixing-tree","fishing-spot","fishing-leaderboard"]);
  assert.deepEqual(worldMiniGameActivities("volcanic").map(a=>a.id),["molten-blocks","lava-crawl"]);
  assert.equal(parseWorldMiniGameActivity("haunted_woods","mixing-tree"),null);
  assert.equal(parseWorldMiniGameActivity(world,"/admin"),null);
  assert.equal(buildingMiniGameActivity(world,{kind:"building",roomPurpose:"mini_game",miniGameActivity:"mixing-tree"}),"mixing-tree");
  for(const kind of ["decor","npc"])assert.equal(buildingMiniGameActivity(world,{kind,roomPurpose:"mini_game",miniGameActivity:"mixing-tree"}),null);
  for(const roomPurpose of ["hatchery","attraction",undefined])assert.equal(buildingMiniGameActivity(world,{kind:"building",roomPurpose,miniGameActivity:"mixing-tree"}),null);
});

test("old Bayou map flags and retired doors cannot activate the legacy page", () => {
  for (const id of [ELYSIAN_BAYOU_LOCATION_IDS.murkCave, ELYSIAN_BAYOU_LOCATION_IDS.clearing]) {
    for (const admin of [false, true]) {
      assert.equal(shouldUseLegacyWorld(world, new URLSearchParams("legacyLocationId=" + id + "&legacyView=1&showRetired=1"), admin), false);
    }
  }
  for (const search of ["legacyView=1", "legacyView=1&showRetired=1", "questNpc=old-npc", "fishHint=1", "openFishMarket=1"])
    assert.equal(shouldUseLegacyWorld(world, new URLSearchParams(search), true), false);
  assert.equal(shouldUseLegacyWorld(world, new URLSearchParams("legacyLocationId=" + ELYSIAN_BAYOU_LOCATION_IDS.bayousHeart), true), true);
});
