import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { MINI_PET_PART_TYPES, miniPetLayerOrder, type MiniPetPartType, miniPetCreateSchema, miniPetPartSchema } from "../shared/miniPet";

test("Mini Pets expose the supported animation part types including optional face and head layers", () => {
  assert.deepEqual(MINI_PET_PART_TYPES, [
    "body", "tail", "left_wing", "right_wing", "head", "left_ear", "right_ear", "eyes", "closed_eyes", "closed_mouth", "open_mouth", "head_accessory",
    "left_accessory_front", "right_accessory_front", "left_accessory_back", "right_accessory_back",
  ]);
  assert.equal(miniPetPartSchema.safeParse({
    partType: "closed_eyes",
    imageData: "data:image/png;base64,AA==",
  }).success, true);
  assert.equal(miniPetPartSchema.safeParse({
    partType: "head_accessory",
    imageData: "data:image/png;base64,AA==",
  }).success, true);
  for (const partType of ["left_accessory_front", "right_accessory_front", "left_accessory_back", "right_accessory_back", "closed_mouth", "open_mouth"]) {
    assert.equal(miniPetPartSchema.safeParse({ partType, imageData: "data:image/png;base64,AA==" }).success, true);
  }
  assert.equal(miniPetPartSchema.safeParse({ partType: "middle_accessory", imageData: "data:image/png;base64,AA==" }).success, false);
});

test("accessory layer order is identical in authoring, shop, world and equipped renders", () => {
  const legacy: MiniPetPartType[] = ["tail", "left_wing", "right_wing", "body", "left_ear", "right_ear",
    "head", "eyes", "closed_eyes", "head_accessory"];
  assert.deepEqual(miniPetLayerOrder(legacy).filter(type => legacy.includes(type)), legacy,
    "old pets retain their established layer relationships");
  const all = miniPetLayerOrder(MINI_PET_PART_TYPES);
  assert.deepEqual(all, ["left_wing", "right_wing", "left_accessory_back", "right_accessory_back", "tail", "body",
    "left_ear", "right_ear", "head", "head_accessory", "left_accessory_front", "right_accessory_front", "eyes", "closed_eyes", "closed_mouth", "open_mouth"]);
  assert.equal(new Set(all).size, MINI_PET_PART_TYPES.length);
  for (const front of ["left_accessory_front", "right_accessory_front"] as const) {
    const order = miniPetLayerOrder([...legacy, front]).filter(type => legacy.includes(type) || type === front);
    assert.deepEqual(order.slice(0, 7), legacy.slice(0, 7), "unrelated tail/wing layering is preserved");
    assert.ok(order.indexOf("head_accessory") < order.indexOf(front) && order.indexOf(front) < order.indexOf("eyes"));
  }
  for (const back of ["left_accessory_back", "right_accessory_back"] as const) {
    const order = miniPetLayerOrder([...legacy, back]).filter(type => legacy.includes(type) || type === back);
    assert.deepEqual(order.slice(0, 4), ["left_wing", "right_wing", back, "tail"]);
    assert.equal(order.at(-1), "head_accessory", "unrelated eye/head accessory layering is preserved");
  }
  const renderer = readFileSync(new URL("../client/src/components/MiniPetRenderer.tsx", import.meta.url), "utf8");
  const editor = readFileSync(new URL("../client/src/components/MiniPetPartEditor.tsx", import.meta.url), "utf8");
  assert.match(renderer, /miniPetLayerOrder\(authoredParts.map/);
  assert.match(editor, /miniPetLayerOrder\(\[partType, \.\.\.previewParts.map/);
});

test("Mini Pet boot permits every supported part on new and existing databases", () => {
  const boot = readFileSync(new URL("../server/startup/migrations/runEssentialBoot.ts", import.meta.url), "utf8");
  const partChecks = [...boot.matchAll(/CHECK\(part_type IN \(([^)]+)\)\)/g)];
  assert.equal(partChecks.length, 2, "new-table and upgrade checks should stay in sync");
  for (const [, values] of partChecks) {
    const allowed = values.match(/'[^']+'/g)?.map(value => value.slice(1, -1)) ?? [];
    assert.deepEqual(new Set(allowed), new Set(MINI_PET_PART_TYPES));
  }
  assert.match(boot, /pg_get_constraintdef\(oid\) NOT LIKE '%closed_eyes%'/);
  assert.match(boot, /pg_get_constraintdef\(oid\) NOT LIKE '%head_accessory%'/);
  for (const partType of ["left_accessory_front", "right_accessory_front", "left_accessory_back", "right_accessory_back", "closed_mouth", "open_mouth"]) {
    assert.ok(boot.includes("pg_get_constraintdef(oid) NOT LIKE '%" + partType + "%'"), "existing check expands for " + partType);
  }
  assert.match(boot, /ALTER TABLE mini_pet_parts DROP CONSTRAINT mini_pet_parts_part_type_check/);
});

test("Mini Pet blinking pairs open and closed eye frames with an eyes-only fallback", () => {
  const renderer = readFileSync(new URL("../client/src/components/MiniPetRenderer.tsx", import.meta.url), "utf8");
  const editor = readFileSync(new URL("../client/src/components/MiniPetPartEditor.tsx", import.meta.url), "utf8");
  assert.match(renderer, /const hasBlinkPair = parts\.some/);
  assert.match(renderer, /part\.partType !== "closed_eyes" \|\| hasBlinkPair/);
  assert.match(renderer, /mini-pet-eyes-open/);
  assert.match(renderer, /mini-pet-eyes-closed/);
  assert.match(renderer, /mini-pet-eyes-fallback/);
  assert.match(renderer, /miniPetBlinkClosed/);
  assert.match(editor, /partType === "closed_eyes" \? part.partType !== "eyes" : part.partType !== "closed_eyes"/);
});

test("Mini Pet Head Accessory uses a subtle independent bob without changing the pet idle cycle", () => {
  const renderer = readFileSync(new URL("../client/src/components/MiniPetRenderer.tsx", import.meta.url), "utf8");
  assert.match(renderer, /case "head_accessory": return "mini-pet-head-accessory"/);
  assert.match(renderer, /@keyframes miniPetHeadAccessoryBob/);
  assert.match(renderer, /mini-pet-head-accessory\{animation:miniPetHeadAccessoryBob 4\.35s ease-in-out infinite -\.72s/);
  assert.match(renderer, /mini-pet-breath\{animation:miniPetBreath 4\.8s/);
  assert.match(renderer, /mini-pet-float\{animation:miniPetFloat 5\.2s/);
});

test("equipped Mini Pet wings flap faster and front accessories mirror one another gently", () => {
  const renderer = readFileSync(new URL("../client/src/components/MiniPetRenderer.tsx", import.meta.url), "utf8");
  for (const [side, direction] of [["left", "Left"], ["right", "Right"]] as const) {
    assert.ok(renderer.includes(`case "${side}_accessory_front": return "mini-pet-front-accessory mini-pet-front-accessory-${side}"`));
    assert.ok(renderer.includes(`.mini-pet-front-accessory-${side}{animation:miniPetFrontAccessory${direction} 3.6s ease-in-out infinite -.55s}`));
    assert.ok(renderer.includes(`.mini-pet-wing-${side}{animation:miniPetWing${direction} 2.8s ease-in-out infinite}`));
  }
  const rotations = (name: string) => {
    const body = renderer.split(`@keyframes ${name} {`)[1].split("\n}")[0];
    return [...body.matchAll(/rotate\((-?[\d.]+)deg\)/g)].map(match => Number(match[1]));
  };
  assert.deepEqual(rotations("miniPetWingLeft"), [-3, 6]);
  assert.deepEqual(rotations("miniPetWingRight"), rotations("miniPetWingLeft").map(degrees => -degrees));
  assert.deepEqual(rotations("miniPetFrontAccessoryLeft"), [-1.4, 1.4]);
  assert.deepEqual(rotations("miniPetFrontAccessoryRight"), rotations("miniPetFrontAccessoryLeft").map(degrees => -degrees));
  assert.match(renderer, /@media \(prefers-reduced-motion: reduce\)\{[^}]+\.mini-pet-front-accessory\{animation:none!important\}/);
  // Preserve cheap scenery/shop rendering and stationary thumbnails.
  assert.match(renderer, /animated && \(!scene \|\| part\.partType === "eyes" \|\| part\.partType === "closed_eyes"\)/);
  assert.doesNotMatch(renderer, /case "(?:left|right)_accessory_back": return/);
});

test("Mini Pet validation permits combined stat boosts and only subtle animation profiles", () => {
  const payload = {
    name: "Willow Wisp",
    imageData: "data:image/png;base64,AA==",
    rarity: 5,
    price: 1250,
    atkBoost: 25,
    healthBoost: 100,
    defBoost: 15,
    animationStyle: "float" as const,
  };
  const valid = miniPetCreateSchema.safeParse(payload);
  assert.equal(valid.success, true);
  assert.equal(miniPetCreateSchema.safeParse({ ...payload, animationStyle: "spin" }).success, false);
  assert.equal(miniPetCreateSchema.safeParse({ ...payload, rarity: 6 }).success, false);
});

test("Mini Pet routes enforce ownership, listing, exclusivity, and atomic stat deltas", () => {
  const source = readFileSync(new URL("../server/routes/miniPet.routes.ts", import.meta.url), "utf8");
  assert.match(source, /ui\.user_id=\$\{user\.id\}/);
  assert.match(source, /si\.type='mini_pet' AND ui\.is_listed=false/);
  assert.match(source, /already equipped/);
  assert.match(source, /db\.transaction/);
  assert.match(source, /pet_atk=GREATEST/);
  assert.match(source, /ON CONFLICT\(pet_inventory_id\) DO UPDATE/);
  assert.match(source, /UPDATE user_inventory pet SET/);
});

test("public profile Mini Pets use a read-only lookup while owner actions stay protected", () => {
  const routes = readFileSync(new URL("../server/routes/miniPet.routes.ts", import.meta.url), "utf8");
  const renderer = readFileSync(new URL("../client/src/components/MiniPetRenderer.tsx", import.meta.url), "utf8");
  assert.match(routes, /app\.get\("\/api\/pet\/:petInventoryId\/mini-pet\/public", requireAuthenticated/);
  assert.match(routes, /eq\(userInventory\.isHatched, true\)/);
  assert.match(routes, /return res\.json\(\{ equipped: await getEquippedMiniPet\(petInventoryId\) \}\)/);
  assert.match(renderer, /queryKey: \["\/api\/pet", petInventoryId, "mini-pet", access\]/);
  assert.match(renderer, /access === "public" \? "\/public" : ""/);
  assert.match(renderer, /animated = true/);
  assert.match(renderer, /data-mini-pet-motion=\{animated \? "animated" : "static"\}/);
  assert.match(renderer, /opacity: !animated && part\.partType === "closed_eyes" \? 0 : undefined/);
});

test("admins can set and edit a validated Mini Pet coin price", () => {
  const admin = readFileSync(new URL("../client/src/components/MiniPetAdminPanel.tsx", import.meta.url), "utf8");
  const routes = readFileSync(new URL("../server/routes/miniPet.routes.ts", import.meta.url), "utf8");
  assert.match(admin, /input-mini-pet-price/);
  assert.match(admin, /button-edit-mini-pet/);
  assert.match(routes, /app\.patch\("\/api\/admin\/mini-pets\/:shopItemId"/);
  assert.match(routes, /price: parsed\.data\.price/);
});

test("Adornment shops and Active Pet screens render the Mini Pet entry points without moving existing controls", () => {
  const shop = readFileSync(new URL("../client/src/pages/WorldScenePlayerPage.tsx", import.meta.url), "utf8");
  const home = readFileSync(new URL("../client/src/pages/HomePage.tsx", import.meta.url), "utf8");
  assert.match(shop, /<WorldCostumeBedArtwork/);
  assert.match(shop, /<WorldCostumeMiniPetPicker/);
  assert.match(home, /active-pet-mini-pet-overlay/);
  assert.match(home, /left: "3%"/);
});
