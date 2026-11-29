import assert from "node:assert/strict";
import test from "node:test";
import type { WorldScenePlacement } from "../shared/worlds/worldSceneContent";
import { worldDoubleTap, worldShortTap, worldTapSlop, worldPlacementLocal, worldTerrainHitIndex, WORLD_TAP_MAX_DURATION, worldJoystickCenter, worldJoystickHit, WORLD_DOUBLE_TAP_INTERVAL, WORLD_DOUBLE_TAP_RADIUS } from "../client/src/lib/worldSceneInput";

test("double tap requires two nearby completed taps of the same pointer type", () => {
  const first = { x: 70, y: 100, at: 100, pointerType: "touch" };
  assert.equal(worldDoubleTap(null, first), false);
  assert.equal(worldDoubleTap(first, { ...first, at: 100 + WORLD_DOUBLE_TAP_INTERVAL, x: 70 + WORLD_DOUBLE_TAP_RADIUS }), true);
  assert.equal(worldDoubleTap(first, { ...first, at: 101 + WORLD_DOUBLE_TAP_INTERVAL }), false);
  assert.equal(worldDoubleTap(first, { ...first, at: 200, x: 70 + WORLD_DOUBLE_TAP_RADIUS + 1 }), false);
  assert.equal(worldDoubleTap(first, { ...first, at: 200, pointerType: "mouse" }), false);
  assert.equal(worldDoubleTap(first, { ...first, at: 99 }), false);
  assert.equal(worldDoubleTap(first, { ...first, startedAt: 96, at: 115 }), true,
    "sequential native touches may have slightly overlapping timestamps");
  assert.equal(worldDoubleTap(first, { ...first, startedAt: 40, at: 115 }), false);
  assert.equal(worldDoubleTap(first, { ...first, startedAt: 100 + WORLD_DOUBLE_TAP_INTERVAL - 30,
    at: 100 + WORLD_DOUBLE_TAP_INTERVAL + 180 }), true, "second press begins in time even when its release is delayed");
});

test("delivered sequential taps survive reversed browser release timestamps", () => {
  const first = { x: 64, y: 504, at: 8074, startedAt: 8064, receivedAt: 8080, pointerType: "touch" };
  // Observed in a real native Chromium touch sequence: the second complete
  // tap was delivered next, but its browser start AND release were earlier.
  const second = { ...first, startedAt: 8033, at: 8048, receivedAt: 8096 };
  assert.equal(worldDoubleTap(first, second), true);
  assert.equal(worldDoubleTap(first, { ...second, receivedAt: 8080 + WORLD_DOUBLE_TAP_INTERVAL + 1 }), false);
  assert.equal(worldDoubleTap(first, { ...second, receivedAt: 8079 }), false);
  assert.equal(worldDoubleTap(first, { ...second, x: 500 }), false);
  assert.equal(worldDoubleTap(first, { ...second, startedAt: 9000, at: 9020 }), false,
    "normal late taps cannot borrow delivery time");
});

test("the joystick is hit-testable only inside its enabled circle", () => {
  const point = { x: 70, y: 100 };
  assert.equal(worldJoystickHit(point, null, 36), false);
  assert.equal(worldJoystickHit({ x: 105, y: 100 }, point, 36), true);
  assert.equal(worldJoystickHit({ x: 105, y: 135 }, point, 36), false);
  assert.equal(worldJoystickHit({ x: 107, y: 100 }, point, 36), false);
});

test("joystick placement stays inside the current device viewport", () => {
  assert.deepEqual(worldJoystickCenter({ x: 1, y: 900 }, { width: 390, height: 844 }, 44), { x: 44, y: 800 });
  assert.deepEqual(worldJoystickCenter({ x: 900, y: 300 }, { width: 834, height: 1194 }, 44), { x: 790, y: 300 });
  assert.deepEqual(worldJoystickCenter({ x: 9, y: 9 }, { width: 60, height: 50 }, 44), { x: 30, y: 25 });
});

test("tap duration uses the event clock instead of handler execution time", () => {
  assert.equal(worldShortTap(100, 100 + WORLD_TAP_MAX_DURATION), true);
  assert.equal(worldShortTap(100, 101 + WORLD_TAP_MAX_DURATION), false);
  assert.equal(worldShortTap(100, 99), false);
  assert.equal(worldShortTap(100, 99, 20), true, "ordered short press with reversed native clock");
  assert.equal(worldShortTap(100, 99, 600), false);
  assert.equal(worldShortTap(100, 100 + WORLD_TAP_MAX_DURATION + 1, 20), false, "real long press remains excluded");
});

test("touch jitter has a forgiving tap threshold without loosening mouse drag", () => {
  assert.ok(worldTapSlop("touch") > 14);
  assert.ok(worldTapSlop("mouse") < 8);
});

test("terrain hit index returns precise rotated diamonds and prefers garden plots over water", () => {
  const world = { width: 2700, height: 4050 };
  const water = { id: "water", kind: "terrain", effectType: "water_path", xPct: .5, yPct: .5, size: 300, rotation: 90 } as WorldScenePlacement;
  const plot = { ...water, id: "plot", effectType: "garden_plot", size: 120, rotation: 0 } as WorldScenePlacement;
  const distant = Array.from({length: 900}, (_, i) => ({ ...water, id: "other-" + i, xPct: .05 + (i % 30) * .005, yPct: .05 + Math.floor(i / 30) * .004 }));
  const hit = worldTerrainHitIndex([water, ...distant, plot], world);
  assert.equal(hit({x: .5, y: .5}), plot);
  assert.equal(hit({x: .5, y: .5 + 130 / world.height}), water);
  assert.equal(hit({x: .5 + 90 / world.width, y: .5}), undefined);
  assert.equal(hit({x: .9, y: .9}), undefined);
  const uv = worldPlacementLocal({...water, flipped: true}, { x: .5, y: .5 + 75 / world.height }, world);
  assert.ok(Math.abs(uv.x - .25) < 1e-8 && Math.abs(uv.y - .5) < 1e-8);
});
