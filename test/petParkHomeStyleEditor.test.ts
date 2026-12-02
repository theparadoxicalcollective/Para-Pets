import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { HOUSE_OUTDOOR_EFFECT_TYPES } from "../shared/housing";
import {
  isParkEffect, isParkOutdoorEffect, isParkWaterEffect, PARK_WATER_EFFECT_TYPES,
} from "../shared/petParkEffects";

const page = readFileSync("client/src/pages/PetParkPage.tsx", "utf8");
const panel = readFileSync("client/src/components/PetParkAdminPanel.tsx", "utf8");
const visual = readFileSync("client/src/components/ParkEffectVisual.tsx", "utf8");
const home = readFileSync("client/src/components/HomeInteriorEffect.tsx", "utf8");
const routes = readFileSync("server/routes/petParkAdmin.routes.ts", "utf8");

test("Pet Park supports eight Home Bundle effects and all five park water effects", () => {
  assert.deepEqual([...HOUSE_OUTDOOR_EFFECT_TYPES].sort(), [
    "candle_light", "dust_motes", "fire", "lamp_light", "sleep", "soft_mist", "sparkles", "warm_glow",
  ]);
  assert.equal(HOUSE_OUTDOOR_EFFECT_TYPES.length + PARK_WATER_EFFECT_TYPES.length, 13);
  for (const type of [...HOUSE_OUTDOOR_EFFECT_TYPES, ...PARK_WATER_EFFECT_TYPES]) {
    assert.equal(isParkEffect(type), true, `unsupported ${type}`);
  }
  for (const invalid of ["arbitrary", "", null, 1]) {
    assert.equal(isParkEffect(invalid), false);
  }
  assert.equal(isParkOutdoorEffect("fire"), true);
  assert.equal(isParkOutdoorEffect("sleep"), true);
  assert.equal(isParkEffect("sleep"), true);
  assert.equal(isParkWaterEffect("fire"), false);
  assert.match(routes, /kind === "effect" && !isParkEffect\(effectType\)/);
  assert.match(routes, /isAdmin/);
});

test("home outdoor artwork is reused, not duplicated, for Pet Park visuals", () => {
  assert.match(visual, /<HomeOutdoorEffectVisual type=\{type\} reducedMotion=\{reducedMotion\} adminPreview=\{adminPreview\}/);
  assert.match(home, /export function HomeOutdoorEffectVisual/);
  assert.match(home, /<EffectVisual type=\{type\} adminPreview=\{adminPreview\}/);
  assert.match(home, /prefers-reduced-motion: reduce/);
  assert.match(page, /<ParkEffectVisual type=\{item.effectType\}/);
});

test("mobile Pet Park editor matches the Home Bundle layout while keeping actual park placement", () => {
  assert.match(page, /\["effects", "\+ Effects"\]/);
  assert.match(page, /\["decor", "\+ Decor"\]/);
  assert.match(page, /\["scene", "\+ Building"\]/);
  assert.match(page, /Double-tap artwork to move/);
  assert.match(page, /Expand Ground/);
  assert.doesNotMatch(page, /Zoom in to Pet Park|Zoom out of Pet Park|Park camera zoom controls/);
  assert.match(page, /touchPoints.current.size === 2/);
  assert.match(page, /parkClampZoom\(pinch.current.zoom \* distance/);
  assert.match(page, /onWheel=\{e =>/);
  assert.match(page, /api\/admin\/pet-park\/ground/);
  assert.match(page, /role="dialog" aria-modal="true"/);
  assert.match(page, /max-h-\[min\(78dvh,780px\)\]/);
  assert.match(page, /pb-\[max\(24px,env\(safe-area-inset-bottom\)\)\]/);
  assert.match(page, /beginCreate\(mode\)/);
  assert.match(page, /\["decor", "\+ Decor"\]/);
  assert.match(page, /\["scene", "\+ Building"\]/);
  assert.match(page, /xPct: Math.max\(0, Math.min\(1, \(viewportSize.width \/ 2 - camera.x\) \/ sceneWidth\)\)/);
  assert.match(page, /setSelectedPlacement\(\{ kind: object.kind, id: object.id \}\)/);
  assert.doesNotMatch(page, /Advanced edit/);
});

test("effect picker exposes Home effect cards and existing and vertical-flow water options", () => {
  assert.match(panel, /HOME_OUTDOOR_EFFECT_OPTIONS\.map\(option/);
  assert.match(panel, /PARK_WATER_EFFECT_OPTIONS\.map\(option/);
  assert.deepEqual([...PARK_WATER_EFFECT_TYPES].sort(), ["water_drop", "water_flow", "water_ripple", "water_shimmer", "waterfall_mist"].sort());
  assert.match(panel, /onClick=\{\(\) => addEffect\(option.type/);
  assert.match(panel, /disabled=\{mutation.isPending\}/);
  assert.match(panel, /Rest Spot/);
  assert.match(panel, /Pet Park decor size preview/);
  assert.match(panel, /size: itemSize/);
  assert.match(page, /parkSleepSpotAtPosition\(position, scene.items/);
  assert.match(panel, /maxPets: PET_PARK_BUILDING_CAPACITY_MIN/, "new buildings retain their minimum capacity and can be configured by admins");
  assert.match(panel, /data-testid="button-create-park-building"/);
  assert.match(panel, /data-testid="button-create-park-item"/);
  assert.match(panel, /Upload Building Image/);
  assert.match(panel, /mode === "settings"/);
});
