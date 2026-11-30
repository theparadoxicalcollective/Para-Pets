import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const source = (name: string) => fs.readFileSync("client/src/components/" + name + ".tsx", "utf8");

test("bird and insect layer editors omit size controls but keep plant sizing, placement and joints", () => {
  const editor = source("AnimatedPlantAdminPanel");
  assert.match(editor, /structured=insect\|\|bird/);
  assert.match(editor, /\{!structured&&<div className="flex gap-2">\s*<SwimEditorButton[^\n]*>Size −[\s\S]*?>Size \+<\/SwimEditorButton>\s*<\/div>\}/);
  assert.match(editor, /initialPlantPlacement\(plant.aspect,aspect\)/);
  assert.match(editor, /\["x","y"\]/);
  assert.match(editor, /<ArtworkJointHandle/);
  assert.match(editor, /Move Joint/);
  assert.doesNotMatch(editor, /Joint X|Joint Y/);
});

test("enemy parts retain saved dimensions, upload fit, placement and layer order without width/height inputs", () => {
  const editor = source("EnemyPartsEditor");
  assert.doesNotMatch(editor, /\["width","Width"|\["height","Height"/);
  assert.match(editor, /\{partType,posX,posY,width,height,zIndex/);
  assert.match(editor, /200\/Math.max\(dimensions.width,dimensions.height\)/);
  assert.match(editor, /\["posX","X position"/);
  assert.match(editor, /\["zIndex","Layer"/);
});

test("mini pet editor keeps existing artwork fit and position controls without manual resizing", () => {
  const editor = source("MiniPetPartEditor");
  assert.doesNotMatch(editor, /mini-pet-part-scale|setScalePercent|currentScalePercent/);
  assert.match(editor, /initialPlacement\(image.naturalWidth, image.naturalHeight\)/);
  assert.match(editor, /X position/);
  assert.match(editor, /Y position/);
  assert.match(editor, /OUTPUT_SIZE = 1000/);
});

test("fish parts retain artwork dimensions and drag/layer controls without size inputs", () => {
  const editor = source("FishingAdminPanel");
  assert.doesNotMatch(editor, /value=\{selectedPart\.(?:width|height)\}/);
  assert.match(editor, /part.width \/ CANVAS_SIZE/);
  assert.match(editor, /part.height \/ CANVAS_SIZE/);
  assert.match(editor, /posX: dragPos.x, posY: dragPos.y/);
  assert.match(editor, /value=\{selectedPart.zIndex\}/);
});
