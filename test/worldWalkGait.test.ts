import assert from "node:assert/strict";
import test from "node:test";
import { advanceWorldWalkGait, REST_WORLD_GAIT, WORLD_GAIT_CYCLE } from "../client/src/lib/worldWalkGait";

test("world gait follows actual distance, not rendering frames or joystick pressure", () => {
  const half = WORLD_GAIT_CYCLE / 2;
  const smallStep = half / 8;
  let slow = REST_WORLD_GAIT, fast = REST_WORLD_GAIT;
  for (let i = 0; i < 8; i++) slow = advanceWorldWalkGait(slow, smallStep, 0);
  for (let i = 0; i < 2; i++) fast = advanceWorldWalkGait(fast, half / 2, 0);
  assert.ok(Math.abs(slow.phase - fast.phase) < 1e-9);
  assert.equal(advanceWorldWalkGait(slow, 0, 0), slow, "blocked feet do not step");
  assert.deepEqual(advanceWorldWalkGait(slow, 500, 0), REST_WORLD_GAIT, "spawn is not a footfall");
});
test("opposite alternating strides are grounded, directional, and shallow in lift", () => {
  const quarter = WORLD_GAIT_CYCLE / 4;
  const first = advanceWorldWalkGait(REST_WORLD_GAIT, quarter, 0);
  const second = advanceWorldWalkGait(advanceWorldWalkGait(first, quarter, 0), quarter, 0);
  assert.ok(first.stepX > 0 && second.stepX < 0);
  assert.equal(first.stepY, 0);
  const vertical = advanceWorldWalkGait(REST_WORLD_GAIT, 0, quarter);
  assert.equal(vertical.stepX, 0);
  assert.ok(vertical.stepY > 0);
  let pose = REST_WORLD_GAIT;
  for (let i = 0; i < 100; i++) {
    pose = advanceWorldWalkGait(pose, 4, 3);
    assert.ok(pose.leftLift <= 1.35 && pose.rightLift <= 1.35);
    assert.ok(pose.leftLift === 0 || pose.rightLift === 0);
    assert.ok(pose.squash >= .829 - 1e-9 && pose.squash <= .851 + 1e-9);
  }
});
