import assert from "node:assert/strict";
import test from "node:test";
import type { WorldScenePlacement } from "../shared/worlds/worldSceneContent";
import { worldGestureViewportInvalidated, worldWalkDeflected, worldIntentionalWalk, worldWalkFrameSeconds, worldJoystickDirection, worldShortTap, worldTapSlop, worldPlacementLocal, worldTerrainHitIndex, WORLD_TAP_MAX_DURATION, worldJoystickCenter, WORLD_JOYSTICK_HOLD_MS } from "../client/src/lib/worldSceneInput";

test("held joystick responds to a gentle deflection while quick taps tolerate jitter", () => {
  assert.ok(WORLD_JOYSTICK_HOLD_MS > 100 && WORLD_JOYSTICK_HOLD_MS < 300);
  assert.equal(worldWalkDeflected(14, "touch", false, false), false);
  assert.equal(worldWalkDeflected(16, "touch", false, false), true);
  assert.equal(worldWalkDeflected(3, "touch", true, false), false);
  assert.equal(worldWalkDeflected(4, "touch", true, false), true);
  assert.equal(worldWalkDeflected(0, "touch", true, true), true, "return to center stops movement");
  assert.equal(worldWalkDeflected(6, "mouse", false, false), true);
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

test("published-world radial joystick has a continuous dead zone and normalized top speed", () => {
  assert.deepEqual(worldJoystickDirection(0, 0, 26), {dx: 0, dy: 0});
  assert.deepEqual(worldJoystickDirection(4, 0, 26), {dx: 0, dy: 0});
  assert.ok(worldJoystickDirection(5, 0, 26).dx < .05);
  assert.equal(worldJoystickDirection(15, 0, 26).dx, .5);
  assert.deepEqual(worldJoystickDirection(0, -50, 26), {dx: 0, dy: -1});
  const d = worldJoystickDirection(45, 45, 26);
  assert.ok(Math.abs(Math.hypot(d.dx,d.dy)-1) < 1e-9);
});

test("small iOS viewport height changes keep the active gesture; rotation cancels it",()=>{
  const before={width:390,height:844};
  assert.equal(worldGestureViewportInvalidated(before,{width:390,height:816}),false);
  assert.equal(worldGestureViewportInvalidated(before,{width:390,height:780}),false);
  assert.equal(worldGestureViewportInvalidated(before,{width:844,height:390}),true);
  assert.equal(worldGestureViewportInvalidated(before,{width:390,height:400}),true);
});

 test("intentional world drags respond before hold while small jitter stays still", () => {
  assert.equal(worldIntentionalWalk(8, "touch", false, false), false);
  assert.equal(worldIntentionalWalk(9, "touch", false, false), true);
  assert.equal(worldIntentionalWalk(0, "touch", true, true), true);
  assert.equal(worldIntentionalWalk(6, "mouse", false, false), true);
});
test("world frame catch-up preserves short stalls and bounds long stalls", () => {
  assert.equal(worldWalkFrameSeconds(120), .12);
  assert.equal(worldWalkFrameSeconds(5000), 0);
  assert.equal(worldWalkFrameSeconds(-1), 0);
  assert.equal(worldWalkFrameSeconds(200), .2);
  assert.equal(worldWalkFrameSeconds(500), .25);
  assert.equal(worldWalkFrameSeconds(NaN), 0);
  for (const fps of [4,5,10,30,60]) {
    const elapsed = Array.from({length:fps}, () => worldWalkFrameSeconds(1000/fps)).reduce((a,b)=>a+b,0);
    assert.ok(Math.abs(elapsed - 1) < 1e-9, `full movement time at ${fps}fps`);
  }
  assert.equal(worldWalkFrameSeconds(16), .016);
  assert.equal(worldWalkFrameSeconds(33), .033);
});
