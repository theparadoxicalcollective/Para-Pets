import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const guide = readFileSync("client/src/lib/questGuideViewport.ts", "utf8");
const home = readFileSync("client/src/pages/HomePage.tsx", "utf8");

test("pet menu quest guide follows actual HUD geometry rather than root reference plane", () => {
  assert.match(guide, /anchor\.closest\("#game-viewport-hud"\)/);
  assert.match(guide, /hudOwner \?\? document\.getElementById\("game-viewport-hud"\)/);
  assert.match(guide, /target\.getBoundingClientRect\(\)/);
  assert.match(guide, /rect\.width \/ Math\.max\(1, logicalWidth\)/);
});

test("Pet Menu and Closet retain their configured artwork", () => {
  assert.match(home, /data-testid="active-pet-side-menu"/);
  for (const asset of ["NewPetMenuButton.PNG", "NewClosetBotton.PNG", "NewPowerUpButton.PNG", "NewLevelUpButton.PNG", "NewPetCareButton.PNG"]) {
    assert.ok(home.includes(`@assets/uploads/${asset}?url`), `Missing pet menu artwork: ${asset}`);
  }
});
