import test from "node:test";
import assert from "node:assert/strict";
import {
  validWorldArtwork, validPlacementTransform, validDecorEffects, validEffect,
  validShopIds, worldTerrainCell, belongsToWorld, isWorldTerrainType,
  worldSleepSpots, worldMiniPetSleeping, decodeWorldInteriorItem, roomMiniPetEffectReference, worldSceneMiniPetIds,
} from "../shared/worlds/worldSceneContent";
import { parkGroundSize } from "../shared/petParkGround";

test("world scene assets are accepted only as bounded uploaded artwork", () => {
  assert.equal(validWorldArtwork("data:image/png;base64,YWJj"), true);
  assert.equal(validWorldArtwork("/api/media/another-world"), false);
  assert.equal(validWorldArtwork("data:image/svg+xml;base64,YWJj"), false);
  assert.equal(validWorldArtwork("data:text/html;base64,YWJj"), false);
});

test("world scene transforms and effect payloads are validated", () => {
  assert.equal(validPlacementTransform({ xPct: 0.2, yPct: 0.3, size: 150, flipped: false, layer: 0 }), true);
  assert.equal(validPlacementTransform({ xPct: 1.1, yPct: 0.3, size: 150, flipped: false, layer: 0 }), false);
  assert.equal(validPlacementTransform({ xPct: 0.2, yPct: 0.3, size: "150", flipped: false, layer: 0 }), false);
  assert.equal(validDecorEffects([]), true);
  assert.equal(validEffect("sleep"), true);
  assert.equal(validDecorEffects([{ id: "pet-sleep", type: "sleep", x: 0.5, y: 0.5, size: 40 }]), false);
  assert.equal(validEffect("waterfall_mist"), true);
  assert.equal(validShopIds([]), true);
  assert.equal(validShopIds(["not-uuid"]), false);
  assert.equal(isWorldTerrainType("garden_plot"), true);
  assert.equal(isWorldTerrainType("sleep_spot"), false);
});

test("world IDs isolate the same kind of asset across realms", () => {
  assert.equal(belongsToWorld({ worldId: "haunted_woods" }, "haunted_woods"), true);
  assert.equal(belongsToWorld({ worldId: "haunted_woods" }, "swamp"), false);
});

test("2:1 diamond terrain cells stay consistent at each ground level", () => {
  const world = parkGroundSize(1);
  const center = worldTerrainCell({ xPct: 0.5, yPct: 0.5 }, world, "dirt_path", 150);
  assert.ok(center);
  assert.deepEqual(worldTerrainCell(center, world, "dirt_path", 150), center);
  assert.notEqual(worldTerrainCell(center, world, "stone_path", 150)?.key, center.key);
  assert.equal(worldTerrainCell({ xPct: 0, yPct: 0 }, world, "dirt_path", 150), null);
  assert.equal(worldTerrainCell({ xPct: 0.5, yPct: 0.5 }, world, "dirt_path", 200), null);
});

test("world sleeping spots use the authored square and never include decor or NPCs", () => {
  const spot = { kind: "effect", effectType: "sleep", xPct: .5, yPct: .5, size: 100 };
  const pet = { kind: "mini_pet", xPct: .5, yPct: .5 };
  const spots = worldSleepSpots([spot, {...spot, kind:"decor"}, {...spot,effectType:"lamp_light"}]);
  assert.deepEqual(spots, [spot]);
  assert.equal(worldMiniPetSleeping(pet, spots, 1000, 500), true);
  assert.equal(worldMiniPetSleeping({...pet,xPct:.56}, spots, 1000, 500), false);
  assert.equal(worldMiniPetSleeping({...pet,yPct:.59}, spots, 1000, 500), true);
  assert.equal(worldMiniPetSleeping({...pet,kind:"npc"}, spots, 1000, 500), false);
  // Same room at different viewport scales; room items use width/850.
  for (const width of [425, 850, 1700]) {
    assert.equal(worldMiniPetSleeping({...pet, xPct:.54}, spots,width,width * 2,width / 850), true);
    assert.equal(worldMiniPetSleeping({...pet, yPct:.54}, spots,width,width * 2,width / 850), false);
  }
  assert.equal(worldMiniPetSleeping(pet, [], 1000, 500), false);
});

test("indoor Mini Pets use room-row transforms without copying catalog artwork or changing schema", () => {
  const id = "00000000-0000-4000-8000-000000000001";
  const row = { id:"placement", buildingId:"building", kind:"effect", assetId:null,effectType:roomMiniPetEffectReference(id), xPct:.5,yPct:.5,size:88 };
  assert.equal(validEffect(row.effectType),false,"reserved reference cannot be forged as a visual effect");
  const item = decodeWorldInteriorItem(row);
  assert.deepEqual(item,{...row,kind:"mini_pet",assetId:id,effectType:null});
  assert.equal(decodeWorldInteriorItem({...row,effectType:"sleep"}).effectType,"sleep");
  assert.equal(decodeWorldInteriorItem({...row,effectType:"scene_mini_pet:bad"}).kind,"effect");
  assert.throws(()=>roomMiniPetEffectReference("bad"));
  assert.deepEqual(worldSceneMiniPetIds([{miniPetId:id}],[item,{...item,kind:"decor"}]),[id,id]);
});
