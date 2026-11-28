import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { calculateStageLayout, calculateViewportSurfaceRect } from "../client/src/lib/stage";

const aquarium = readFileSync("client/src/pages/AquariumPage.tsx", "utf8");
const shell = readFileSync("client/src/tabletStageShell.css", "utf8");
const stageViewport = readFileSync("client/src/lib/stageViewport.ts", "utf8");

test("Aquarium tablet presentation owns one top viewport while the canonical tank remains unchanged", () => {
  const layout = calculateStageLayout(834, 1194, 0, 0, { fitPortraitReference: true });
  const surface = calculateViewportSurfaceRect(layout);
  assert.equal(layout.designWidth, 390);
  assert.equal(layout.designHeight, 844);
  assert.ok(surface.width > layout.designWidth);
  assert.match(aquarium, /data-testid="aquarium-page"/);
  assert.match(aquarium, /data-testid="aquarium-viewport-backdrop"/);
  assert.doesNotMatch(aquarium, /ViewportBackdropPortal/);
});

test("Aquarium fish positions and add/drop boundary remain canonical percentages", () => {
  assert.match(aquarium, /translate3d\(\$\{x \* width \/ 100\}px, \$\{y \* height \/ 100\}px, 0\)/);
  assert.match(aquarium, /clientPointInStageElement\(container, e\.clientX, e\.clientY\)/);
  assert.match(aquarium, /const py = \(y \/ container\.offsetHeight\) \* 100/);
  assert.match(aquarium, /if \(py < 78\) addFish\(d\.fish\)/);
  assert.doesNotMatch(aquarium, /\(e\.clientY - rect\.top\) \/ rect\.height/);
  assert.match(aquarium, /const AQ_MAX = 30/);
});

test("Aquarium blocking overlays remain inside the top Aquarium owner", () => {
  assert.match(aquarium, /data-testid="button-return-fish-to-bag"/);
  assert.match(aquarium, /data-testid="button-buy-aquarium"/);
  assert.match(aquarium, /data-testid="button-confirm-buy-aquarium"/);
  assert.match(aquarium, /data-testid="aquarium-page"/);
});


test("Aquarium measures actual tank geometry only to keep rarity-scaled artwork within the viewport", () => {
  const motion = readFileSync("client/src/lib/aquariumFishMotion.ts", "utf8");
  assert.match(aquarium, /new ResizeObserver\(measure\)/);
  assert.match(aquarium, /stepAquariumFish\(previous, \+\+tick, width, height\)/);
  assert.match(motion, /return \{ left: Math\.max\(5, half\), right: Math\.min\(91, 100 - half\) \}/);
  assert.match(motion, /const BOTTOM_MIN = FISH_BOTTOM_MIN \* 100/);
  assert.match(motion, /const BOTTOM_MAX = FISH_BOTTOM_MAX \* 100/);
});

test("aquarium has one display-synced loop, bounded catch-up, and no per-tick React state updates", () => {
  assert.match(aquarium, /window\.requestAnimationFrame\(advance\)/);
  assert.match(aquarium, /Math\.min\(AQUARIUM_STEP_MS \* 3,/);
  assert.match(aquarium, /paint\(remainder \/ AQUARIUM_STEP_MS\)/);
  assert.match(aquarium, /window\.cancelAnimationFrame\(frame\)/);
  assert.match(aquarium, /document\.addEventListener\("visibilitychange", sync\)/);
  assert.match(aquarium, /document\.removeEventListener\("visibilitychange", sync\)/);
  assert.doesNotMatch(aquarium, /setSwimmers|window\.setInterval\(/);
  assert.match(aquarium, /scaleX\(var\(--aquarium-fish-facing, 1\)\)/);
});
