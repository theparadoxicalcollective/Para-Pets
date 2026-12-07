import test from "node:test";
import assert from "node:assert/strict";
import { createWorldWalkResolver, WORLD_AVATAR_SIZE, worldWalkArtworkMask, worldWalkBarrierHint, worldWalkMaskCrosses, WORLD_WALK_MASK_SIZE, worldWalkBounds, worldWalkCollision, worldWalkPlacementDepth, worldWalkPlacementDepthAt, worldWalkSpawn, worldWalkStep, worldWalkCameraPan, WORLD_WALK_SPEED } from "../client/src/lib/worldSceneWalk";
import { worldWalkFrameSeconds } from "../client/src/lib/worldSceneInput";
import { worldEditorCameraGeometry } from "../client/src/lib/worldEditorCamera";
import type { WorldScenePlacement } from "../shared/worlds/worldSceneContent";

const world = { width: 1800, height: 2700 };
const placement = (props: Partial<WorldScenePlacement>) => ({ id: "p", kind: "decor", xPct: .5, yPct: .5,
  size: 180, decorSurface: "barrier", isWaterSource: false, rotation: 0, flipped: false, ...props } as WorldScenePlacement);

// Express fixture points in the authored square, then transform as the scene
// does. This also checks zoom-independent rotation and mirroring.
const pointAt = (p: WorldScenePlacement, u: number, v: number) => {
  const x = ((p.flipped ? 1 - u : u) - .5) * p.size, y = (v - .5) * p.size;
  const r = (p.rotation ?? 0) * Math.PI / 180;
  return { x: p.xPct + (x * Math.cos(r) - y * Math.sin(r)) / world.width,
    y: p.yPct + (x * Math.sin(r) + y * Math.cos(r)) / world.height };
};

test("tall barriers block only a shallow ground footprint", () => {
  const p = placement({ size: 360 });
  const mask = worldWalkArtworkMask((x, y) => x > .1 && x < .4 && y > .2 && y < .8);
  const blocked = worldWalkCollision([p], world, () => mask);
  assert.equal(blocked(pointAt(p, .25, .5)), false, "upper art is walkable");
  assert.equal(blocked(pointAt(p, .25, .72)), false, "collider stays close to the ground");
  assert.equal(blocked(pointAt(p, .25, .79)), true, "at the opaque ground-contact base");
  assert.equal(blocked(pointAt(p, .25, .805)), false, "not even a small invisible clearance band");
  assert.equal(blocked(pointAt(p, .25, .85)), false, "in front of the visible base");
  assert.equal(blocked(pointAt(p, .6, .79)), false, "transparent side remains open");
  for (const transform of [{ flipped: true }, { rotation: 90 }, { rotation: 35, flipped: true }]) {
    const changed = { ...p, ...transform };
    const collision = worldWalkCollision([changed], world, () => mask);
    assert.equal(collision(pointAt(changed, .25, .79)), true);
    assert.equal(collision(pointAt(changed, .25, .5)), false);
  }
  for (const decorSurface of ["grass", "ground"] as const) {
    assert.equal(worldWalkCollision([{ ...p, decorSurface }], world, () => mask)(pointAt(p, .25, .79)), false);
  }
  const source = worldWalkCollision([{ ...p, isWaterSource: true }], world, () => mask);
  assert.equal(source(pointAt(p, .25, .5)), false, "large refill decor does not block its elevated art");
  assert.equal(source(pointAt(p, .25, .79)), true, "large refill decor still has a solid base");
  assert.equal(worldWalkCollision([{ ...p, size: 180, isWaterSource: true }], world, () => mask)
    (pointAt({ ...p, size: 180 }, .25, .79)), true, "small water sources still block at the base");
  assert.equal(worldWalkCollision([{ ...p, kind: "building" }], world, () => mask)(pointAt(p, .25, .5)), false);
  assert.equal(worldWalkCollision([{ ...p, kind: "building" }], world, () => mask)(pointAt(p, .25, .79)), true);
  assert.equal(worldWalkCollision([{ ...p, kind: "building" }], world, () => mask)(pointAt(p, .25, .68)), true, "building foundation blocks beyond the old thin strip");
  assert.equal(worldWalkCollision([{ ...p, kind: "building" }], world, () => mask)(pointAt(p, .6, .68)), false, "building padding is never solid");
  const loading = worldWalkCollision([p], world, () => undefined);
  assert.equal(loading(pointAt(p, .25, .5)), false);
  assert.equal(loading(pointAt(p, .25, .85)), false, "unloaded art does not add an invisible rectangle");
});

test("trees and refill scenery allow walk-behind while sloped rails stop feet at either end", () => {
  const p = placement({ size: 360 });
  const tree = worldWalkArtworkMask((u, v) =>
    (u > .1 && u < .9 && v > .1 && v < .45) || (u > .44 && u < .56 && v > .4 && v < .9));
  const small = {...p,size:180};
  const solid = worldWalkCollision([small], world, () => tree);
  assert.equal(solid(pointAt(small, .2, .42)), false, "small props can also have overhead artwork");
  const blocked = worldWalkCollision([p], world, () => tree);
  assert.equal(blocked(pointAt(p,.2,.42)), false, "large canopy no longer blocks walk-behind");
  const refill = worldWalkCollision([{ ...p, isWaterSource: true }], world, () => tree);
  for(const [u,v] of [[.2,.42],[.5,.6],[.5,.89],[.5,.8]]) assert.equal(blocked(pointAt(p,u,v)),refill(pointAt(p,u,v)));
  assert.equal(blocked(pointAt(p, .2, .42)), false, "behind the overhanging canopy");
  assert.equal(blocked(pointAt(p, .5, .6)), false, "behind the trunk base");
  assert.equal(blocked(pointAt(p, .5, .88)), true);
  assert.equal(blocked(pointAt(p, .5, .80)), false, "trunk above the bottom tenth is walkable");
  const slope = worldWalkArtworkMask((u, v) => u > .1 && u < .9 &&
    v > .2 + .5 * u && v < .45 + .5 * u);
  const slopeCollision = worldWalkCollision([p], world, () => slope);
  assert.equal(slopeCollision(pointAt(p, .12, .44 + .5 * .12)), true, "the raised end of a continuous sloping rail blocks the feet");
  assert.equal(slopeCollision(pointAt(p, .88, .44 + .5 * .88)), true, "opaque lowest visible edge");
  assert.ok(slope.groundContact(90, false)! > .88, "the left and right rotated ends use the full sloping footprint");
  assert.ok(slope.groundContact(90, true)! > .88, "mirrored raised end is also included in projected draw depth");
  for (const transform of [{ flipped: true }, { rotation: 35 }, { rotation: 35, flipped: true }]) {
    const rail = { ...p, ...transform };
    const blocks = worldWalkCollision([rail], world, () => slope);
    assert.equal(blocks(pointAt(rail, .12, .44 + .5 * .12)), true, "raised rail remains solid after transforms");
    assert.equal(blocks(pointAt(rail, .12, .24 + .5 * .12)), false, "the painted upper rail does not block the feet");
  }
  const hole = worldWalkArtworkMask((u, v) => u > .1 && u < .9 && v > .2 && v < .9 && !(u > .45 && u < .55));
  assert.equal(hole.footprint(.5, .88), false, "transparent opening is not solid");
  assert.equal(hole.footprint(.25, .88), true);
  const collision = worldWalkCollision([p], world, () => hole);
  assert.equal(collision(pointAt(p, .451, .88)), false, "no inflated collision on the actual transparent edge");
  const gap = pointAt(p, .5, .7);
  const through = worldWalkStep(gap, { x: gap.x, y: gap.y + 100 / WORLD_WALK_SPEED }, world, collision);
  assert.ok(through.y > pointAt(p, .5, .9).y, "transparent gap can be traversed at full speed");
});

test("huge uneven tree crowns no longer catch feet; roots still obstruct and scenery keeps local depth", () => {
  const tree = worldWalkArtworkMask((u,v) =>
    ((u-.43)/.37)**2 + ((v-.27)/.25)**2 < 1 ||
    ((u-.67)/.26)**2 + ((v-.30)/.23)**2 < 1 ||
    (u>.44 && u<.56 && v>.38 && v<.93) ||
    (u>.34 && u<.66 && v>.84 && v<.93));
  for(const transform of [{},{flipped:true},{rotation:35,flipped:true}]){
    const p=placement({size:720,...transform});
    const collision=worldWalkCollision([p],world,()=>tree);
    const start=pointAt(p,.05,.30), finish=pointAt(p,.95,.30);
    const attempt=(from:typeof start,to:typeof start)=>({
      x:from.x+(to.x-from.x)*world.width/WORLD_WALK_SPEED,
      y:from.y+(to.y-from.y)*world.height/WORLD_WALK_SPEED,
    });
    const walkBehind=worldWalkStep(start,attempt(start,finish),world,collision);
    assert.ok(Math.hypot((walkBehind.x-finish.x)*world.width,(walkBehind.y-finish.y)*world.height)<.01,"travel beneath the whole canopy");
    assert.equal(collision(pointAt(p,.5,.925)),true,"actual roots remain solid");
    const behind=pointAt(p,.5,.72), root=pointAt(p,.5,.94);
    const stop=worldWalkStep(behind,attempt(behind,root),world,collision);
    assert.equal(collision(stop),false);
    assert.ok(Math.hypot((stop.x-root.x)*world.width,(stop.y-root.y)*world.height)>5,"does not walk through the roots");
    const retreat=worldWalkStep(stop,attempt(stop,behind),world,collision);
    assert.ok(Math.hypot((retreat.x-behind.x)*world.width,(retreat.y-behind.y)*world.height)<.01,"can immediately walk away");
    // Collision and draw depth use the same non-solid ground-contact profile.
    const contact=tree.groundContact(p.rotation??0,!!p.flipped);
    assert.equal(worldWalkPlacementDepth(p,world.height,tree),worldWalkPlacementDepth({...p,isWaterSource:true},world.height,tree));
    assert.ok(contact!==undefined);
  }
});

test("wide fences stop feet in a thin strip across their base at every size", () => {
  const mask = worldWalkArtworkMask((u, v) =>
    u > .12 && u < .88 && ((v > .25 && v < .30) || (v > .65 && v < .70)) ||
    ((u > .12 && u < .18) || (u > .82 && u < .88)) && v > .25 && v < .70);
  for (const size of [120,299,300,600,1200]) for (const props of [{}, { flipped: true }, { rotation: 35 }, { rotation: 90, flipped: true }]) {
    const p = placement({ size, ...props });
    const blocks = worldWalkCollision([p], world, () => mask);
    assert.equal(blocks(pointAt(p, .5, .28)), false, "upper rail can overlap the avatar");
    assert.equal(blocks(pointAt(p, .5, .45)), false, "transparent gap between rails");
    assert.ok(blocks(pointAt(p, .5, .695)), "bottom rail");
    assert.equal(blocks(pointAt(p, .04, .45)), false, "outer transparent padding");
    assert.equal(blocks(pointAt(p, .5, .10)), false, "space above fence");
    assert.equal(worldWalkCollision([p], world, () => undefined)(pointAt(p, .5, .45)), false,
      "unloaded artwork never invents opaque pixels");
    for (const decorSurface of ["grass", "ground"] as const) {
      assert.equal(worldWalkCollision([{ ...p, decorSurface }], world, () => mask)(pointAt(p, .5, .45)), false);
    }
  }
  const p = placement({ size: 300 });
  assert.equal(worldWalkCollision([p], world, () => mask)(pointAt(p, .5, .695)), true,
    "resizing preserves the ground footprint");
  const splitPosts = worldWalkArtworkMask((u, v) =>
    ((u > .15 && u < .20) || (u > .8 && u < .85)) && v > .3 && v < .8);
  assert.equal(splitPosts.opaque(.5, .5), false, "transparent columns are never a solid wall");
});

test("small thin rails cannot be crossed during a long frame and a player trapped by new art can escape", () => {
  const p = placement({ size: 180 });
  const mask = worldWalkArtworkMask((u, v) => u > .1 && u < .9 && v > .49 && v < .51);
  const blocked = worldWalkCollision([p], world, () => mask);
  const from = pointAt(p, .5, .43);
  const stop = worldWalkStep(from, { x: from.x, y: from.y + .12 }, world, blocked);
  assert.ok(stop.y < p.yPct);
  assert.equal(blocked(stop), false);
  const trapped = pointAt(p, .5, .5);
  assert.ok(blocked(trapped));
  const recovered = worldWalkStep(trapped, { x: trapped.x + .01, y: trapped.y }, world, blocked);
  assert.equal(blocked(recovered), false);
  assert.ok(Math.hypot((recovered.x - trapped.x) * world.width, (recovered.y - trapped.y) * world.height) < 30);
});


test("large padded refill artwork uses its physical base for both collision and stacking", () => {
  const p = placement({ size: 420, isWaterSource: true });
  const mask = worldWalkArtworkMask((u, v) =>
    (u > .15 && u < .85 && v > .18 && v < .45) || (u > .35 && u < .65 && v > .4 && v < .72));
  const blocked = worldWalkCollision([p], world, () => mask);
  const contact = mask.groundContact(0, false)!;
  assert.ok(Math.abs(contact - .72) < .006, "transparent padding is excluded");
  assert.ok(worldWalkPlacementDepth(p, world.height, mask) <
    worldWalkPlacementDepth(p, world.height), "actual base, not the padded square, determines occlusion");
  for (const props of [{}, { flipped: true }, { rotation: 35, flipped: true }]) {
    const q = {...p, ...props};
    const collision = worldWalkCollision([q], world, () => mask);
    const behind = pointAt(q, .5, .57);
    assert.equal(collision(behind), false);
    assert.equal(collision(pointAt(q, .5, .705)), true);
    assert.equal(collision(pointAt(q, .5, .74)), false);
    const next = worldWalkStep(behind, { x: behind.x - .2, y: behind.y }, world, collision);
    assert.ok(next.x < behind.x, "can leave the area behind the source");
    assert.equal(collision(next), false);
  }
  const asymmetric = worldWalkArtworkMask((u,v) => u > .2 && u < .4 && v > .2 && v < .8);
  assert.ok(asymmetric.groundContact(90, false)! < .41);
  assert.ok(asymmetric.groundContact(90, true)! > .79);
  assert.equal(worldWalkArtworkMask(() => false).groundContact(0, false), undefined);
});

test("water tiles block walking but walkable opaque ground art can bridge them", () => {
  const water = placement({ kind: "terrain", effectType: "water_path", size: 300 });
  const bridge = placement({ id: "bridge", decorSurface: "ground" });
  const center = { x: .5, y: .5 };
  assert.equal(worldWalkCollision([water], world, () => undefined)(center), true);
  assert.equal(worldWalkCollision([water], world, () => undefined)({ x: .57, y: .53 }), false);
  const rotated = {...water, rotation: 90};
  const rotatedBlocked = worldWalkCollision([rotated], world, () => undefined);
  assert.equal(rotatedBlocked({x: .5, y: .5 + 130 / world.height}), true);
  assert.equal(rotatedBlocked({x: .5 + 90 / world.width, y: .5}), false);
  assert.equal(worldWalkCollision([water, bridge], world, () => worldWalkArtworkMask(() => true))(center), false);
  assert.equal(worldWalkCollision([water, bridge], world, () => worldWalkArtworkMask(() => false))(center), true);
  assert.equal(worldWalkCollision([placement({ kind: "effect" })], world, () => undefined)(center), false);
});

test("the same joystick displacement moves equal world distances on all map sizes and slides at a barrier", () => {
  for (const size of [world, { width: 5400, height: 8100 }]) {
    const from = { x: .5, y: .5 }, next = worldWalkStep(from, { x: .5 + .05, y: .5 }, size, () => false);
    assert.ok(Math.abs((next.x - from.x) * size.width - WORLD_WALK_SPEED * .05) < 1e-8);
  }
  const from = { x: .5, y: .5 };
  const block = (p: { x: number; y: number }) => p.x > .501 && p.x < .505;
  const next = worldWalkStep(from, { x: .55, y: .53 }, world, block);
  assert.ok(next.x <= .501);
  assert.ok(next.y > from.y);
  const bounds = worldWalkBounds(world);
  assert.ok(worldWalkCollision([], world, () => undefined)({ x: bounds.xMin / 2, y: .5 }));
});

test("cardinal input slides along sloped barrier artwork without crossing it or increasing speed", () => {
  const p = placement({ size: 250 });
  const mask = worldWalkArtworkMask((u, v) => u > .1 && u < .9 && v > .25 + .5 * u && v < .42 + .5 * u);
  const blocked = worldWalkCollision([p], world, () => mask);
  const start = pointAt(p, .68, .42 + .5 * .68 - .05);
  assert.equal(blocked(start), false);
  let current = start;
  for (let i = 0; i < 12; i++) {
    const next = worldWalkStep(current, { x: current.x - .04, y: current.y }, world, blocked);
    assert.equal(blocked(next), false, "each resolved step remains on open ground");
    assert.ok(Math.hypot((next.x - current.x) * world.width, (next.y - current.y) * world.height) <= .04 * WORLD_WALK_SPEED + 1e-8);
    current = next;
  }
  assert.ok((start.x - current.x) * world.width > 40, "horizontal input advances along angled fence");
  assert.ok((start.y - current.y) * world.height > 15, "avatar glides along the upper edge rather than getting stuck");
  const reversed = worldWalkStep(current, { x: current.x + .04, y: current.y }, world, blocked);
  assert.ok(reversed.x > current.x, "reversing immediately moves away from the obstacle");
});

test("straight walls stop the actor without crawling indefinitely; a shallow overlap recovers locally", () => {
  let probes = 0;
  const blocked = (p: { x: number; y: number }) => { probes++; return p.x >= .5; };
  const start = { x: .5 - 1 / world.width, y: .5 };
  let current = start;
  for (let i = 0; i < 30; i++) {
    current = worldWalkStep(current, { x: current.x + .03, y: current.y }, world, blocked);
    assert.equal(blocked(current), false);
  }
  assert.ok(probes < 30 * 20, "flat wall contact has bounded collision work");
  assert.ok(Math.abs(current.y - start.y) * world.height < 3, "normal input into a flat wall does not cause sideways wandering");
  const away = worldWalkStep(current, { x: current.x - .03, y: current.y }, world, blocked);
  assert.ok(away.x < current.x);
  const overlap = { x: .5 + .2 / world.width, y: .5 };
  assert.deepEqual(worldWalkStep(overlap, overlap, world, blocked), overlap, "no movement on a zero-time frame");
  const recovered = worldWalkStep(overlap, { x: overlap.x - .002, y: overlap.y }, world, blocked);
  assert.equal(blocked(recovered), false);
  assert.ok(Math.abs(recovered.x - overlap.x) * world.width < 2, "escape does not jump 12 world units");
});

test("pushing straight into a short fence near its end does not steer around it or trap upward movement", () => {
  const size = { width: 2700, height: 4050 };
  const p = placement({ xPct: .56, yPct: .487, size: 120 });
  const mask = worldWalkArtworkMask((u, v) => u >= 0 && u < .5 && v >= 0 && v <= 1);
  const blocked = worldWalkCollision([p], size, () => mask);
  let current = { x: .5, y: .5 };
  for (let i = 0; i < 90; i++) {
    current = worldWalkStep(current, { x: current.x + .016, y: current.y }, size, blocked);
  }
  assert.ok(current.x > .53 && current.x < .539, "the fence still stops a held joystick");
  assert.ok(Math.abs(current.y - .5) * size.height < 1, "no unintended drift toward either end");
  for (let i = 0; i < 80; i++) {
    current = worldWalkStep(current, { x: current.x, y: current.y - .016 }, size, blocked);
    assert.equal(blocked(current), false);
  }
  assert.ok(current.y < .47, "changing direction glides freely along the side");
});

test("spawn is on clear ground and camera follows without exposing outside the world", () => {
  const blocked = worldWalkCollision([placement({})], world, () => undefined);
  assert.equal(blocked(worldWalkSpawn(world, blocked)), false);
  for (const viewport of [{ width: 320, height: 700 }, { width: 834, height: 1194 }, { width: 1194, height: 834 }]) {
    const camera = worldEditorCameraGeometry(viewport.width, viewport.height, 4, .9);
    const initial = { x: -camera.limitX / 2, y: -camera.limitY / 2 };
    assert.deepEqual(worldWalkCameraPan({ x: .5, y: .5 }, camera, viewport), initial);
    const shift = { x: .5 + 5 / camera.sceneWidth, y: .5 - 5 / camera.sceneHeight };
    const pan = worldWalkCameraPan(shift, camera, viewport);
    assert.ok(Math.abs(shift.x * camera.sceneWidth + pan.x - viewport.width / 2) < 1e-8);
    assert.ok(Math.abs(shift.y * camera.sceneHeight + pan.y - viewport.height / 2) < 1e-8);
    const next = worldWalkCameraPan({ x: .99, y: .99 }, camera, viewport);
    assert.equal(next.x, -camera.limitX);
    assert.equal(next.y, -camera.limitY);
  }
});

test("large late-loading overlaps recover without repeatedly searching on every animation frame", () => {
  const size = { width: 5400, height: 8100 };
  let revision = 0, probes = 0;
  const start = { x: .5, y: .5 };
  let fullyBlocked = true;
  const blocks = (p: { x: number; y: number }) => {
    probes++;
    return fullyBlocked || Math.hypot((p.x-start.x)*size.width,(p.y-start.y)*size.height) < 700 ||
      p.x <= 0 || p.x >= 1 || p.y <= 0 || p.y >= 1;
  };
  const resolve = createWorldWalkResolver(size, blocks, () => revision);
  const attempted = {x: .51, y: .5};
  assert.equal(resolve(start, attempted), start);
  const first = probes;
  for(let i=0;i<60;i++) assert.equal(resolve(start, attempted), start);
  assert.ok(probes-first<=60, "one collision check, not a full search, per trapped frame");
  fullyBlocked = false; revision++;
  const escaped = resolve(start, attempted);
  assert.ok(!blocks(escaped), "a changed mask can free a player even beyond the former 600-unit limit");
  assert.equal(WORLD_AVATAR_SIZE, 180);
});

test("a delayed rail mask rolls a completed crossing back to its approach side", () => {
  const size = { width: 1000, height: 1000 };
  let revision = 0;
  const blocked = (p: { x: number }) => revision > 0 && p.x >= .502 && p.x <= .504;
  const resolve = createWorldWalkResolver(size, blocked, () => revision);
  let feet = { x: .5, y: .5 };
  const step = () => { feet = resolve(feet, { x: feet.x + .045, y: feet.y }); };
  step();
  assert.ok(feet.x > .504);
  revision++;
  step();
  assert.ok(feet.x >= .5 && feet.x < .502);
  step();
  assert.ok(feet.x < .502);
});


test("collision reuses a prepared mask until the artwork revision changes", () => {
  const p = placement({ size: 180 });
  let mask: ReturnType<typeof worldWalkArtworkMask> | undefined;
  let revision = 0;
  let reads = 0;
  const blocked = worldWalkCollision([p], world, () => { reads++; return mask; }, () => revision);
  const center = pointAt(p, .5, .98);
  assert.equal(blocked(center), false);
  assert.equal(blocked(center), false);
  assert.equal(reads, 1, "even an unavailable mask is cached for its revision");
  mask = worldWalkArtworkMask(() => true);
  revision++;
  assert.equal(blocked(center), true, "a decoded barrier becomes authoritative immediately");
  assert.equal(blocked(center), true);
  assert.equal(reads, 2);
  mask = undefined;
  revision++;
  assert.equal(blocked(center), false, "a pruned mask cannot become a stale invisible barrier");
  assert.equal(reads, 3);
});


test("slanted artwork draws locally in front or behind feet without changing the collision mask", () => {
  const p = placement({ size: 360 });
  const rail = worldWalkArtworkMask((u, v) => u > .1 && u < .9 && v > .34 + .5 * u && v < .44 + .5 * u);
  for (const flipped of [false, true]) {
    const q = { ...p, flipped };
    const high = pointAt(q, .18, .57);
    const low = pointAt(q, .8, .57);
    const highDepth = worldWalkPlacementDepthAt(q, world, high.x, rail)!;
    const lowDepth = worldWalkPlacementDepthAt(q, world, low.x, rail)!;
    const actorDepth = Math.round(5_000_000 + high.y * world.height * 32);
    assert.ok(highDepth < actorDepth && lowDepth > actorDepth, "the same rail is behind feet at its raised end, ahead at its lower end");
    assert.ok(worldWalkPlacementDepth(q, world.height, rail) > actorDepth, "global lowest corner alone gets the high end wrong");
    assert.equal(worldWalkCollision([q], world, () => rail)(high), false);
  }
  const rotated = {...p, rotation: 90};
  const edge = pointAt(rotated, .7, .76);
  assert.ok(Number.isFinite(worldWalkPlacementDepthAt(rotated, world, edge.x, rail)));
  assert.equal(worldWalkPlacementDepthAt(p, world, p.xPct + p.size / world.width, rail), undefined);
});


test("solid barrier local depth follows disconnected raised opaque columns, including rotated and flipped art", () => {
  const mask=worldWalkArtworkMask((u,v)=>
    (u>.1&&u<.45&&v>.2&&v<.35)||(u>.55&&u<.9&&v>.55&&v<.8));
  // Small solid object has a raised left rail that the old ground-band
  // depth profile skipped, incorrectly painting it in front of the player.
  for(const flipped of [false,true]){
    const p=placement({size:240,flipped});
    const high=pointAt(p,.25,.35),low=pointAt(p,.75,.8);
    const highDepth=worldWalkPlacementDepthAt(p,world,high.x,mask,0,true)!;
    const lowDepth=worldWalkPlacementDepthAt(p,world,low.x,mask,0,true)!;
    assert.ok(highDepth<lowDepth);
    assert.ok(highDepth<worldWalkPlacementDepth(p,world.height,mask));
    assert.equal(worldWalkCollision([p],world,()=>mask,undefined,()=>true)(pointAt(p,.25,.347)),true);
    assert.equal(worldWalkCollision([p],world,()=>mask)(pointAt(p,.5,.5)),false);
  }
  const p=placement({size:240,rotation:35,flipped:true});
  assert.ok(Number.isFinite(worldWalkPlacementDepthAt(p,world,pointAt(p,.25,.3).x,mask,0,true)));
});

test("world walking has a brisker speed and retains authored-distance movement", () => {
  assert.equal(WORLD_WALK_SPEED,168);
  const from={x:.5,y:.5};
  const to=worldWalkStep(from,{x:from.x+.05,y:from.y},world,()=>false);
  assert.ok(Math.abs((to.x-from.x)*world.width-8.4)<1e-6);
});

test("one decoded alpha pixel cannot be tunneled through between world-step samples", () => {
  const grid = WORLD_WALK_MASK_SIZE;
  const rail = worldWalkArtworkMask((u, v) => Math.floor(u * grid) === 81 && v >= .2 && v <= .8);
  for (const props of [{}, { flipped: true }, { rotation: 35 }, { rotation: 90, flipped: true }]) {
    const p = placement({ size: 12, ...props });
    const from = pointAt(p, .4, .79), end = pointAt(p, .5, .79);
    const blocked = worldWalkCollision([p], world, () => rail);
    assert.equal(blocked(from), false);
    assert.equal(blocked(end), false);
    assert.equal(blocked({ x: (from.x+end.x)/2, y: (from.y+end.y)/2 }), false,
      "endpoints and midpoint all miss the one pixel");
    assert.equal(blocked.crosses(from, end), true, "swept grid detects the crossing");
    const attempt = { x: from.x + (end.x-from.x) * world.width / WORLD_WALK_SPEED,
      y: from.y + (end.y-from.y) * world.height / WORLD_WALK_SPEED };
    const stopped = worldWalkStep(from, attempt, world, blocked);
    assert.equal(blocked(stopped), false);
    assert.equal(blocked.crosses(from, stopped), false, "resolved motion stays on the approach side");
    const away = worldWalkStep(stopped, {x: stopped.x-(attempt.x-from.x), y: stopped.y-(attempt.y-from.y)},world,blocked);
    assert.ok(Math.hypot((away.x-stopped.x)*world.width,(away.y-stopped.y)*world.height) > .5, "reverse input releases contact");
    const gapStart=pointAt(p,.35,.1), gapEnd=pointAt(p,.55,.1);
    assert.equal(blocked.crosses(gapStart,gapEnd),false,"transparent padding remains traversable");
  }
  // A corner graze must not make the two neighbouring transparent cells solid.
  const corner = 80/grid;
  assert.equal(worldWalkMaskCrosses({x:corner-1/grid,y:corner-1/grid},{x:corner+1/grid,y:corner+1/grid},
    (x,y)=>Math.floor(x*grid)===80 && Math.floor(y*grid)===79),false);
});

test("a thin late-decoded barrier rolls the walk trail back even if no sampled foot point hits it", () => {
  const grid = WORLD_WALK_MASK_SIZE;
  const p = placement({size:12});
  const rail = worldWalkArtworkMask((u,v)=>Math.floor(u*grid)===81 && v>.2 && v<.8);
  let revision=0;
  const blocked = worldWalkCollision([p],world,()=>revision ? rail : undefined,()=>revision);
  const resolve = createWorldWalkResolver(world,blocked,()=>revision);
  let feet=pointAt(p,.4,.79);
  const start=feet;
  const attempted=()=>({x:feet.x+1.2/WORLD_WALK_SPEED,y:feet.y});
  feet=resolve(feet,attempted());
  assert.ok(feet.x>pointAt(p,.48,.79).x);
  revision++;
  feet=resolve(feet,attempted());
  assert.deepEqual(feet,start,"crossed rail restores last clear approach point");
  assert.equal(blocked(feet),false);
});

test("local visual depth uses the adjacent visible artwork when feet are in a transparent gap", () => {
  const mask = worldWalkArtworkMask((u,v)=>
    (u>.1 && u<.45 && v>.2 && v<.35) || (u>.55 && u<.9 && v>.55 && v<.8));
  for (const flipped of [false,true]) {
    const p=placement({size:360,flipped});
    const nearHigh=pointAt(p,.46,.57), nearLow=pointAt(p,.54,.57);
    const feetDepth=Math.round(5_000_000+nearHigh.y*world.height*32);
    assert.equal(worldWalkPlacementDepthAt(p,world,nearHigh.x,mask,0,true),undefined);
    assert.ok(worldWalkPlacementDepthAt(p,world,nearHigh.x,mask,50,true)! < feetDepth, "avatar in front of raised art");
    assert.ok(worldWalkPlacementDepthAt(p,world,nearLow.x,mask,50,true)! > feetDepth, "avatar behind lower art");
    const blocked = worldWalkCollision([p],world,()=>mask);
    assert.equal(blocked(nearHigh),false);
    assert.equal(blocked(nearLow),false);
  }
});

test("raised rope fences use a continuous ground line between posts, not elevated artwork", () => {
  const mask = worldWalkArtworkMask((u, v) =>
    (u > .1 && u < .9 && v > .43 && v < .47) ||
    ((u > .1 && u < .2) || (u > .8 && u < .9)) && v > .2 && v < .75);
  for (const size of [90, 360, 720]) for (const props of [{}, { flipped: true }, { rotation: 35 }, { rotation: 90, flipped: true }]) {
    const p = placement({ size, ...props, decorSurface: "fence" });
    const fence = worldWalkCollision([p], world, () => mask);
    assert.equal(fence(pointAt(p, .15, .3)), false, "post top is overhead");
    assert.equal(fence(pointAt(p, .5, .45)), false, "raised rope is overhead");
    assert.equal(fence.crosses!(pointAt(p, .5, .6), pointAt(p, .5, .85)), true, "between posts feet cannot cross");
    assert.equal(fence.crosses!(pointAt(p, .05, .6), pointAt(p, .05, .85)), false, "walk around the end");
    assert.equal(fence.crosses!(pointAt(p, .5, .3), pointAt(p, .5, .6)), false, "walk behind the rope");
    assert.equal(fence.crosses!(pointAt(p, .19, .6), pointAt(p, .21, .85)), true, "no gap at rope-to-post transition");
    const inferred = worldWalkCollision([{...p, decorSurface: "barrier"}], world, () => mask, undefined, () => worldWalkBarrierHint("ElysianRopeFence01.png"));
    assert.equal(inferred.crosses!(pointAt(p, .5, .6), pointAt(p, .5, .85)), true, "named legacy assets retain automatic fence behavior");
    if (!props.rotation) {
      const feet = pointAt(p,.5,.75);
      const behind = pointAt(p,.5,.6), ahead = pointAt(p,.5,.85);
      const localDepth = worldWalkPlacementDepthAt(p,world,feet.x,mask)!;
      assert.ok(Math.abs(localDepth-(5_000_000+feet.y*world.height*32)) <= size*32/WORLD_WALK_MASK_SIZE+1);
      assert.ok(5_000_000+behind.y*world.height*32 < localDepth);
      assert.ok(5_000_000+ahead.y*world.height*32 > localDepth);
    }
  }
});

test("explicit Fence follows a sloping foot line and preserves genuinely open passages", () => {
  const mask = worldWalkArtworkMask((u,v) => {
    if (u>.12 && u<.58) {
      const rail = .28 + .45*u, base = .53 + .45*u;
      return (v>rail-.05 && v<rail) || ((u<.18 || u>.52) && v>rail-.15 && v<base);
    }
    return u>.76 && u<.88 && v>.4 && v<.8;
  });
  for (const transform of [{},{flipped:true},{rotation:35},{rotation:325,flipped:true}]) {
    const p = placement({size:480,decorSurface:"fence",...transform});
    const blocks = worldWalkCollision([p],world,()=>mask);
    const base = .53+.45*.35;
    const foot = pointAt(p,.35,base);
    assert.equal(blocks.crosses!(pointAt(p,.35,base-.12),pointAt(p,.35,base+.12)),true,"slanted foot line is continuous");
    assert.equal(blocks.crosses!(pointAt(p,.35,.3),pointAt(p,.35,base-.12)),false,"raised rail isn't a collision wall");
    assert.equal(blocks.crosses!(pointAt(p,.67,.3),pointAt(p,.67,.95)),false,"real gap is walkable");
    if (!transform.rotation) assert.equal(worldWalkPlacementDepthAt(p,world,pointAt(p,.67,.65).x,mask,0),undefined);
    const depth = worldWalkPlacementDepthAt(p,world,foot.x,mask)!;
    const feetDepth = 5_000_000+foot.y*world.height*32;
    assert.ok(Math.abs(depth-feetDepth)<480*32*.045,"collision and visual depth agree along the rotated foot line");
    // Holding movement cannot tunnel through, even in one delayed frame.
    const from=pointAt(p,.35,base-.12), to=pointAt(p,.35,base+.12);
    const result=worldWalkStep(from,{x:from.x+(to.x-from.x)*world.width/WORLD_WALK_SPEED,y:from.y+(to.y-from.y)*world.height/WORLD_WALK_SPEED},world,blocks);
    assert.equal(blocks.crosses!(from,result),false);
    assert.ok(Math.hypot((result.x-to.x)*world.width,(result.y-to.y)*world.height)>10);
    const grass={...p,decorSurface:"grass" as const};
    assert.equal(worldWalkCollision([grass],world,()=>mask,undefined,()=>true).crosses!(from,to),false,"walkable role overrides a legacy name hint");
  }
});

test("archway feet block swept movement while the passage under hanging artwork stays open", () => {
  const art = worldWalkArtworkMask((u, v) =>
    (u > .1 && u < .9 && v > .15 && v < .23) ||
    (u > .4 && u < .6 && v > .2 && v < .59) ||
    (u > .12 && u < .24 && v > .2 && v < .74) ||
    (u > .76 && u < .88 && v > .2 && v < .87));
  for (const kind of ["decor", "building"] as const) for (const size of [90, 360, 720]) for (const transform of [{}, { flipped: true }, { rotation: 35 }, { rotation: 90, flipped: true }]) {
    const p = placement({ kind, size, ...transform, decorSurface: "archway" });
    // Even an asset named "SwampGate" needs to obey the new explicit role.
    const collision = worldWalkCollision([p], world, () => art, undefined, () => true);
    assert.equal(collision.crosses!(pointAt(p, .5, .96), pointAt(p, .5, .1)), false);
    assert.equal(collision.crosses!(pointAt(p, .5, .1), pointAt(p, .5, .96)), false);
    assert.equal(collision.crosses!(pointAt(p, .18, .54), pointAt(p, .18, .8)), true, "raised post");
    assert.equal(collision.crosses!(pointAt(p, .82, .7), pointAt(p, .82, .96)), true, "lower post");
    assert.equal(collision(pointAt(p, .18, .3)), false, "post above the ground strip");
    assert.equal(collision(pointAt(p, .5, .55)), false, "hanging ornament");
    assert.equal(collision.crosses!(pointAt(p, .08, .6), pointAt(p, .08, .96)), false, "transparent padding");
  }
});

test("archway buildings and decor draw against the raised and lower support independently", () => {
  const mask = worldWalkArtworkMask((u, v) =>
    (u > .1 && u < .9 && v > .15 && v < .23) ||
    (u > .4 && u < .6 && v > .2 && v < .59) ||
    (u > .12 && u < .24 && v > .2 && v < .74) ||
    (u > .76 && u < .88 && v > .2 && v < .87));
  const depthAt = (y: number) => 5_000_000 + y * world.height * 32;
  for (const kind of ["decor","building"] as const) for (const flipped of [false, true]) {
    const p = placement({kind, size: 720, flipped, decorSurface: "archway"});
    const high = pointAt(p, .18, .79), low = pointAt(p, .82, .79);
    assert.ok(worldWalkPlacementDepthAt(p, world, high.x, mask)! < depthAt(high.y), "raised post goes behind avatar");
    assert.ok(worldWalkPlacementDepthAt(p, world, low.x, mask)! > depthAt(low.y), "lower post goes in front");
    assert.equal(worldWalkPlacementDepthAt(p, world, pointAt(p,.5,.59).x, mask,0), undefined, "no invented center support");
    assert.ok(worldWalkPlacementDepthAt(p, world, pointAt(p,.25,.79).x, mask,20)! < depthAt(high.y), "nearby higher foot wins over far post");
    for (const rotation of [15, 345]) {
      const rotated = {...p,rotation};
      for (const [u,v] of [[.18,.74],[.82,.87]]) {
        const foot = pointAt(rotated,u,v);
        assert.ok(Math.abs(worldWalkPlacementDepthAt(rotated,world,foot.x,mask)!-depthAt(foot.y)) < rotated.size*32*.04);
      }
    }
    assert.equal(worldWalkPlacementDepth({...p,kind:"building"},world.height,mask),
      worldWalkPlacementDepth({...p,kind:"decor"},world.height,mask));
  }
});

test("clear walking cells skip repeated mask probes, retain door substeps and keep bridges over water", () => {
  const ground = Array.from({length:30},(_,i)=>placement({id:"ground"+i, size:120, xPct:.35+i*.001, yPct:.35, decorSurface:"ground"}));
  let maskReads=0;
  const mask=worldWalkArtworkMask(()=>true);
  const open=worldWalkCollision(ground,world,()=>{maskReads++;return mask;});
  const start={x:.35,y:.35}, attempted={x:.35+.2,y:.35};
  assert.equal(open.clearSegment!(start,{x:start.x+WORLD_WALK_SPEED*.2/world.width,y:start.y}),true);
  const observed: Array<{x:number;y:number}>=[];
  const resolver=createWorldWalkResolver(world,open,()=>0,(_from,to)=>{observed.push(to);return false;});
  const next=resolver(start,attempted);
  assert.ok(Math.abs((next.x-start.x)*world.width-WORLD_WALK_SPEED*.2)<.001);
  assert.ok(observed.length>10,"door transitions retain the swept step granularity");
  assert.equal(maskReads,0,"dry ground-only decorations need no collision masks");
  const water=placement({kind:"terrain",effectType:"water_path",size:140,xPct:.35,yPct:.35});
  const blocked=worldWalkCollision([water],world,()=>mask);
  assert.equal(blocked.clearSegment!(start,next), false, "water is never considered clear");
  assert.equal(blocked(start),true);
  assert.equal(worldWalkCollision([water,...ground],world,()=>mask)(start),false,"ground bridge remains traversable over water");
  const obstacle=placement({kind:"building",xPct:.35,yPct:.35,size:200});
  assert.equal(worldWalkCollision([obstacle],world,()=>mask).clearSegment!(start,next),false);
  assert.equal(open.clearSegment!(start,{x:1,y:.35}),false,"world boundary cannot be crossed");
});

test("legacy uploaded fence names recognize camel case, underscores and numbered art",()=>{
  for (const name of ["ElysianFencePiece01.png","Wooden_Fence_02","Railings","rope-fence3","SwampGate","Fence01"])
    assert.equal(worldWalkBarrierHint(name),true,name);
  for (const name of ["Ancient Oak Tree","GrassPatch","Trail Marker","Gatehouse"])
    assert.equal(worldWalkBarrierHint(name),false,name);
});
test("large trees with broad roots allow crown passage but preserve real root collisions",()=>{
  const mask=worldWalkArtworkMask((u,v)=>(u>.1&&u<.9&&v>.1&&v<.5)||
    (u>.44&&u<.56&&v>.45&&v<.9)||(u>.15&&u<.85&&v>.85&&v<.95));
  for(const props of [{},{flipped:true},{rotation:35,flipped:true}]){
    const p=placement({size:720,...props});
    const blocks=worldWalkCollision([p],world,()=>mask,undefined,()=>worldWalkBarrierHint("Ancient Oak Tree"));
    assert.equal(blocks(pointAt(p,.25,.25)),false);
    assert.equal(blocks(pointAt(p,.25,.945)),true);
    assert.equal(blocks(pointAt(p,.05,.945)),false);
  }
});
test("4fps catch-up retains full speed on open ground and cannot tunnel through thin rotated fences",()=>{
  const initial={x:.3,y:.4};
  const path=(fps:number,blocks:ReturnType<typeof worldWalkCollision>,start=initial)=>{
    let point=start;
    for(let i=0;i<fps;i++)point=worldWalkStep(point,{x:point.x+worldWalkFrameSeconds(1000/fps),y:point.y},world,blocks);
    return point;
  };
  const open=worldWalkCollision([],world,()=>undefined);
  const fast=path(60,open),slow=path(4,open);
  assert.ok(Math.abs((slow.x-fast.x)*world.width)<.01);
  assert.ok(Math.abs((slow.x-initial.x)*world.width-WORLD_WALK_SPEED)<.01);
  const p=placement({size:600,rotation:105});
  const rail=worldWalkArtworkMask((u,v)=>v>.497&&v<.503&&u>.1&&u<.9);
  const blocks=worldWalkCollision([p],world,()=>rail);
  const start=pointAt(p,.5,.6);
  const stop=path(4,blocks,start);
  const angle = p.rotation! * Math.PI / 180;
  const localY = -(stop.x - p.xPct) * world.width * Math.sin(angle) +
    (stop.y - p.yPct) * world.height * Math.cos(angle);
  assert.ok(localY > 0, "feet stay on the approach side of the rotated rail");
  assert.equal(blocks(stop),false);
});

test("a distant mask becoming available does not replay a long walk through clear ground", () => {
  const far = placement({xPct: .9, yPct: .9, size: 50});
  const mask = worldWalkArtworkMask(() => true);
  let version = 0, probes = 0;
  const collision = worldWalkCollision([far], world, () => version ? mask : undefined, () => version);
  const instrumented = Object.assign((point: {x:number; y:number}) => {
    probes++;
    return collision(point);
  }, {crosses: collision.crosses, changedIn: collision.changedIn});
  const walk = createWorldWalkResolver(world, instrumented, () => version);
  let feet = {x: .2, y: .2};
  const advance = () => { feet = walk(feet, {x: feet.x + 1 / WORLD_WALK_SPEED, y: feet.y}); };
  for (let i = 0; i < 240; i++) advance();
  version++;
  probes = 0;
  advance();
  assert.ok(probes < 12, "a distant decode should cost only the ordinary movement probes");
});
