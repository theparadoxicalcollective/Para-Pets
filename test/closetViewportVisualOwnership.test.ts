import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const miniEquipment = readFileSync("client/src/hooks/useMiniPetEquipment.ts", "utf8");
const shopPicker = readFileSync("client/src/components/world/WorldCostumeMiniPetPicker.tsx", "utf8");
const shell = readFileSync("client/src/tabletStageShell.css", "utf8");

test("Retired Closet device selectors are gone; common viewport ownership remains", () => {
  assert.match(shell, /data-viewport-visual-owner="scene"/);
  assert.match(shell, /data-canonical-visual-layer="duplicate-backdrop"/);
  assert.doesNotMatch(shell, /data-device-closet|closet-adornment-slots/);
});


test("Shop equipment and Mini Pet data paths remain present", () => {
  assert.match(shopPicker, /useMiniPetEquipment\(petInventoryId\)/);
  assert.match(miniEquipment, /queryKey: \["\/api\/mini-pets\/inventory"\]/);
  assert.match(miniEquipment, /`\/api\/pet\/\$\{petInventoryId\}\/mini-pet`/);
  assert.match(miniEquipment, /"POST", `\/api\/pet\/\$\{petInventoryId\}\/mini-pet\/equip`/);
  assert.match(miniEquipment, /"DELETE", `\/api\/pet\/\$\{petInventoryId\}\/mini-pet`/);
});
