import test from "node:test";
import assert from "node:assert/strict";
import { mouthFrameVisible, petMouthFrame, petEditorMouthVisible } from "../shared/faceFrames";
import { PLAYER_FACE_SLOTS, clothingSlotPartType, clothingLayerDepth } from "../shared/playerCharacterClothing";
import { saveUniversalClothingItemSchema } from "../shared/playerClothingAdmin";
import { MINI_PET_PART_TYPES, miniPetPartSchema, miniPetLayerOrder } from "../shared/miniPet";

test("mouth frames are mutually exclusive and a single authored frame never disappears", () => {
  for (const [open, closed] of [["open_mouth", "closed_mouth"], ["mouth", "mouth_closed"], ["face_open_mouth", "face_mouth"]]) {
    const pair = new Set([open, closed]);
    assert.equal(mouthFrameVisible(closed, pair, false, open, closed), true);
    assert.equal(mouthFrameVisible(open, pair, false, open, closed), false);
    assert.equal(mouthFrameVisible(closed, pair, true, open, closed), false);
    assert.equal(mouthFrameVisible(open, pair, true, open, closed), true);
    assert.equal(mouthFrameVisible(open, new Set([open]), false, open, closed), true);
    assert.equal(mouthFrameVisible(closed, new Set([closed]), true, open, closed), true);
    assert.equal(mouthFrameVisible("head", pair, true, open, closed), true);
  }
});
test("both mini-pet mouth slots can be saved, have a single depth each, and follow the head", () => {
  const order = miniPetLayerOrder(MINI_PET_PART_TYPES);
  for (const partType of ["closed_mouth", "open_mouth"] as const) {
    assert.equal(miniPetPartSchema.safeParse({ partType, imageData: "data:image/png;base64,AA==" }).success, true);
    assert.ok(order.indexOf(partType) > order.indexOf("head"));
    assert.equal(order.filter(type => type === partType).length, 1);
  }
});
test("character face requires all four frames for new saves but retains existing single-mouth assets", () => {
  const images = PLAYER_FACE_SLOTS.map(slot => ({slot,partType:"head",imageData:"data:image/png;base64,aGVsbG8="}));
  const face = {name:"Face", category:"face", images, keep:[]};
  assert.equal(saveUniversalClothingItemSchema.safeParse(face).success, true);
  const oldFace = {...face,images:images.filter(img=>img.slot!=="face_open_mouth")};
  assert.equal(saveUniversalClothingItemSchema.safeParse(oldFace).success, false);
  assert.equal(saveUniversalClothingItemSchema.safeParse({...oldFace,id:"00000000-0000-4000-8000-000000000001",expectedRevision:1}).success, true);
  assert.equal(clothingSlotPartType("face_open_mouth"), "head");
  assert.equal(clothingLayerDepth("face","face_open_mouth"), clothingLayerDepth("face","face_mouth"));
});


test("regular pet editor previews only one mouth per head, including when positioning a selected layer", () => {
  const slots = new Set(["head", "mouth", "mouth_closed", "h2_mouth", "h2_mouth_closed", "h3_mouth"]);
  const visible = (open: boolean, selected?: string) => [...slots].filter(slot => petEditorMouthVisible(slot, slots, open, selected));
  assert.deepEqual(visible(false), ["head", "mouth_closed", "h2_mouth_closed", "h3_mouth"]);
  assert.deepEqual(visible(true), ["head", "mouth", "h2_mouth", "h3_mouth"]);
  assert.deepEqual(visible(false, "h2_mouth"), ["head", "mouth_closed", "h2_mouth", "h3_mouth"]);
  assert.deepEqual(visible(true, "mouth_closed"), ["head", "mouth_closed", "h2_mouth", "h3_mouth"]);
  assert.equal(petMouthFrame("h3_mouth_closed")?.open, false);
  assert.equal(petMouthFrame("eyes_closed"), undefined);
});
