import assert from "node:assert/strict";
import test from "node:test";
import { worldDoubleTap, worldShortTap, WORLD_TAP_MAX_DURATION, worldJoystickCenter, worldJoystickHit, WORLD_DOUBLE_TAP_INTERVAL, WORLD_DOUBLE_TAP_RADIUS } from "../client/src/lib/worldSceneInput";

test("double tap requires two nearby completed taps of the same pointer type", () => {
  const first = { x: 70, y: 100, at: 100, pointerType: "touch" };
  assert.equal(worldDoubleTap(null, first), false);
  assert.equal(worldDoubleTap(first, { ...first, at: 100 + WORLD_DOUBLE_TAP_INTERVAL, x: 70 + WORLD_DOUBLE_TAP_RADIUS }), true);
  assert.equal(worldDoubleTap(first, { ...first, at: 101 + WORLD_DOUBLE_TAP_INTERVAL }), false);
  assert.equal(worldDoubleTap(first, { ...first, at: 200, x: 70 + WORLD_DOUBLE_TAP_RADIUS + 1 }), false);
  assert.equal(worldDoubleTap(first, { ...first, at: 200, pointerType: "mouse" }), false);
  assert.equal(worldDoubleTap(first, { ...first, at: 99 }), false);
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
});
