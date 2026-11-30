import assert from "node:assert/strict";
import test from "node:test";
import { advanceWorldWalkGait, worldGaitHip, REST_WORLD_GAIT, WORLD_GAIT_CYCLE, worldWalkHeadShift } from "../client/src/lib/worldWalkGait";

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

test("front-facing steps alternate gentler shortening and mirrored inward foot motion", () => {
  const quarter = WORLD_GAIT_CYCLE / 4;
  const first = travel(quarter), second = travel(quarter * 3);
  assert.equal(first.leftScale, .87);
  assert.equal(first.rightScale, 1);
  assert.equal(second.rightScale, .87);
  assert.equal(second.leftScale, 1);
  assert.equal(travel(quarter, 0, -1).leftScale, first.leftScale, "same gait for vertical travel");
  assert.equal(travel(quarter, -1, 0).leftScale, first.leftScale, "no mirrored gait on horizontal reversal");
  assert.ok(first.armSwing > .9 && second.armSwing < -.9);
  assert.ok(Math.abs(first.armSwing + second.armSwing) < 1e-9, "mirrored counter-swing");
  assert.equal(first.leftInward,3.2);
  assert.equal(second.rightInward,-3.2);
  assert.equal(first.rightInward,0);
  assert.equal(second.leftInward,0);
  assert.ok(first.squash > second.squash && second.squash > REST_WORLD_GAIT.squash,"alternating gently raised footfalls");
  const contact=travel(WORLD_GAIT_CYCLE/2+.1);
  assert.ok(contact.squash < REST_WORLD_GAIT.squash - .030, "soft compression at foot contact");
  assert.ok(Math.abs(contact.rightScale-1)<.00001,"soft landing/lift near contact");
  let pose = REST_WORLD_GAIT;
  for (let i = 0; i < 100; i++) {
    pose = advanceWorldWalkGait(pose, 4, 3);
    assert.ok(pose.leftScale >= .87 && pose.leftScale <= 1);
    assert.ok(pose.rightScale >= .87 && pose.rightScale <= 1);
    assert.ok(pose.leftScale === 1 || pose.rightScale === 1, "one foot stays planted");
    assert.ok(pose.squash >= .806 - 1e-9 && pose.squash <= .860 + 1e-9);
    assert.ok(pose.leftInward >= 0 && pose.leftInward <= 3.2);
    assert.ok(pose.rightInward <= 0 && pose.rightInward >= -3.2);
    assert.ok(pose.leftInward === 0 || pose.rightInward === 0);
    if(pose.leftScale===1)assert.equal(pose.leftInward,0);
    if(pose.rightScale===1)assert.ok(Math.abs(pose.rightInward)<1e-9);
  }
});

test("full-canvas hip follows the visible leg top; cropped legacy art uses the authored joint", () => {
  const part = { partType: "left_leg" as const, imageUrl: "/api/media/fixture", xPct: 50, yPct: 50,
    widthPct: 100, pivotXPct: 50, pivotYPct: 50, rotationDeg: 0, zIndex: 40 };
  assert.equal(worldGaitHip(part, {left:.4, top:.64, width:.1, height:.25}), 66);
  assert.equal(worldGaitHip(part, {left:0, top:0, width:1, height:1}), 60);
  assert.equal(worldGaitHip({...part,widthPct:22,yPct:68}),68);
});


test("walking preserves head size and leaves only a tiny shared translation", () => {
  assert.equal(worldWalkHeadShift(.84), 0);
  for (const squash of [.806, .82, .84, .85, .86]) {
    const restShift = .49 * (1 - .84);
    const shift = .49 * (1 - squash) + squash * worldWalkHeadShift(squash) / 100;
    assert.ok(Math.abs(shift - restShift) < .0021, "head shifts less than a quarter percent of the rig height");
  }
});
