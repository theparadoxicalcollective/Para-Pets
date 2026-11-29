import assert from "node:assert/strict";
import test from "node:test";
import { advanceWorldWalkGait, worldGaitHip, REST_WORLD_GAIT, WORLD_GAIT_CYCLE } from "../client/src/lib/worldWalkGait";

function travel(distance: number, dx = 1, dy = 0, samples = 8) {
  let pose = REST_WORLD_GAIT;
  for (let i = 0; i < samples; i++) pose = advanceWorldWalkGait(pose, distance * dx / samples, distance * dy / samples);
  return pose;
}

test("world gait follows actual distance, not rendering frames or joystick pressure", () => {
  const half = WORLD_GAIT_CYCLE / 2;
  const slow = travel(half), fast = travel(half, 1, 0, 4);
  assert.ok(Math.abs(slow.phase - fast.phase) < 1e-9);
  assert.equal(advanceWorldWalkGait(slow, 0, 0), slow, "blocked feet do not step");
  assert.deepEqual(advanceWorldWalkGait(slow, 500, 0), REST_WORLD_GAIT, "spawn is not a footfall");
});

test("front-facing steps alternate shortening without ever separating or extending the legs", () => {
  const quarter = WORLD_GAIT_CYCLE / 4;
  const first = travel(quarter), second = travel(quarter * 3);
  assert.equal(first.leftScale, .76);
  assert.equal(first.rightScale, 1);
  assert.equal(second.rightScale, .76);
  assert.equal(second.leftScale, 1);
  assert.equal(travel(quarter, 0, -1).leftScale, first.leftScale, "same gait for vertical travel");
  assert.equal(travel(quarter, -1, 0).leftScale, first.leftScale, "no mirrored gait on horizontal reversal");
  assert.ok(first.armSwing > 0 && second.armSwing < 0);
  let pose = REST_WORLD_GAIT;
  for (let i = 0; i < 100; i++) {
    pose = advanceWorldWalkGait(pose, 4, 3);
    assert.ok(pose.leftScale >= .76 && pose.leftScale <= 1);
    assert.ok(pose.rightScale >= .76 && pose.rightScale <= 1);
    assert.ok(pose.leftScale === 1 || pose.rightScale === 1, "one foot stays planted");
    assert.ok(pose.squash >= .833 - 1e-9 && pose.squash <= .84);
  }
});

test("full-canvas hip follows the visible leg top; cropped legacy art uses the authored joint", () => {
  const part = { partType: "left_leg" as const, imageUrl: "/api/media/fixture", xPct: 50, yPct: 50,
    widthPct: 100, pivotXPct: 50, pivotYPct: 50, rotationDeg: 0, zIndex: 40 };
  assert.equal(worldGaitHip(part, {left:.4, top:.64, width:.1, height:.25}), 66);
  assert.equal(worldGaitHip(part, {left:0, top:0, width:1, height:1}), 60);
  assert.equal(worldGaitHip({...part,widthPct:22,yPct:68}),68);
});
