import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WORLD_EDITOR_ZOOM_MIN, worldEditorMinZoom, worldEditorClampCamera,
  worldEditorCameraGeometry } from "../client/src/lib/worldEditorCamera";

const read=(p: string)=>readFileSync(p,"utf8");
test("World Editor keeps its clean header and moves redundant settings into Paint Terrain", () => {
  const page=read("client/src/pages/WorldSceneEditorPage.tsx");
  const controls=read("client/src/components/world-editor/WorldSceneControls.tsx");
  assert.match(page, /button-world-draft-back/);
  assert.match(page, /aria-label="Expand Ground"/);
  assert.doesNotMatch(page, /button-world-options|showWorldOptions/);
  const terrain=read("client/src/components/world-editor/WorldTerrainBrush.tsx");
  assert.doesNotMatch(controls, /button-world-settings|World Settings/);
  assert.match(controls, /button-world-add-enemy/);
  assert.match(terrain, /input-world-editor-zoom/);
  assert.match(terrain, /button-world-fit/);
  assert.match(terrain, /WORLD_GROUND_THEMES/);
  assert.match(terrain, /world-settings-clear-terrain/);
  // Clearing terrain stays accessible but is not a primary creation action.
  const quick=controls.split('data-testid="world-scene-controls"')[1]
    ?.split('{!expanded && selectedItem')[0];
  assert.ok(quick);
  assert.doesNotMatch(quick, /Clear all world terrain|Clear terrain/);
  for (const label of ['+ Building','+ NPC','+ Decor','+ Effects','Paint terrain','+ Enemy'])
    assert.ok(quick.includes(label), label+" remains in the editor toolbar");
  assert.doesNotMatch(controls,/onClick=\{props\.onExit\}/);
  assert.doesNotMatch(controls,/type Panel =[^;]*"terrain"/);
});
test("Being a shop changes functionality, not an on-map badge or label", () => {
  const page=read("client/src/pages/WorldSceneEditorPage.tsx");
  const controls=read("client/src/components/world-editor/WorldSceneControls.tsx");
  assert.doesNotMatch(page, /<span[^>]*>Shop<\/span>/);
  const buildingTypes=read("client/src/components/world-editor/WorldCostumeShopControls.tsx");
  assert.match(controls, /<WorldBuildingTypes/);
  assert.match(buildingTypes, /label="Shop"/);
  assert.doesNotMatch(controls, /openCreator\("shop"\)/);
  assert.match(buildingTypes, /\+ Add Item to place merchandise and position price tags/);
  // The shelf itself is rendered by the entered-building page, not the toolbar.
  assert.match(page, /<WorldShopShelf/);
});
test("World Editor Fit keeps ground behind every pixel of the viewport", () => {
  assert.equal(WORLD_EDITOR_ZOOM_MIN,0.6);
  const wide=worldEditorCameraGeometry(390,844,4,worldEditorMinZoom(390,844,4));
  const pan=worldEditorClampCamera({x:0,y:0},wide,{width:390,height:844});
  assert.ok(wide.sceneWidth>=390 && wide.sceneHeight>=844);
  assert.deepEqual(pan,{x:0,y:0});
  const terrain=read("client/src/components/world-editor/WorldTerrainBrush.tsx");
  assert.match(terrain,/props\.onZoom\(props\.minZoom\)/);
  assert.match(terrain,/max=\{1\.6\}/);
  assert.match(terrain,/step=\{0\.01\}/);
});
