import test from "node:test";
import assert from "node:assert/strict";
import { worldDoorAreas, worldDoorContains, worldDoorEntered, worldDoorReference, worldDoorTarget, attachedWorldDoorReference, buildingWorldDoorFit, clampWorldDoorFit, validAttachedWorldDoorFit } from "../shared/worlds/worldDoors";
import { validEffect, type WorldScenePlacement } from "../shared/worlds/worldSceneContent";
import { createWorldWalkResolver, worldWalkArtworkMask, worldWalkCollision, WORLD_WALK_SPEED } from "../client/src/lib/worldSceneWalk";

const buildingId = "00000000-0000-4000-8000-000000000001";
const world = { width: 1000, height: 2000 };
const building = { id: buildingId, kind: "building", xPct: .5, yPct: .5, size: 200, flipped: false, rotation: 0, decorSurface: "barrier" } as WorldScenePlacement;
const door = { id: "door", kind: "effect", effectType: worldDoorReference(buildingId), xPct: .5, yPct: .55, size: 80 } as WorldScenePlacement;
const doors = worldDoorAreas([building, door], world, new Set([buildingId]));
const mask = worldWalkArtworkMask(() => true);
const p = (x: number, y: number) => ({x, y});

test("door references are reserved for the dedicated admin destination field", () => {
  assert.equal(worldDoorTarget(door), buildingId);
  assert.equal(worldDoorTarget({...door, kind: "decor"}), null);
  assert.equal(worldDoorTarget({...door, effectType: "scene_door:invalid"}), null);
  assert.equal(validEffect(door.effectType), false);
  assert.throws(() => worldDoorReference("invalid"));
  assert.deepEqual(worldDoorAreas([door], world, new Set()), []);
});

test("door bounds match the authored world square across map sizes", () => {
  assert.equal(doors.length, 1);
  assert.equal(worldDoorContains(doors[0], p(.539, .569)), true);
  assert.equal(worldDoorContains(doors[0], p(.541, .55)), false);
  assert.equal(worldDoorContains(doors[0], p(.5, .571)), false);
  const bigger = worldDoorAreas([door], {width: 2000, height: 4000}, new Set([buildingId]));
  assert.equal(worldDoorContains(bigger[0], p(.525, .55)), false);
});

test("doors open a passage in a building foundation and fence without weakening adjacent masks", () => {
  for (const placement of [building, {...building, kind:"decor" as const, decorSurface:"fence" as const},
    {...building, kind:"decor" as const, rotation:180, flipped:true, decorSurface:"fence" as const, yPct:.6}]) {
    const blocked = worldWalkCollision([placement], world, () => mask, undefined, undefined, doors);
    const base = placement.rotation ? .55 : .5499;
    assert.equal(blocked(p(.5, base)), false);
    assert.equal(blocked(p(.43, base)), true);
    assert.equal(blocked.crosses!(p(.5, .58), p(.5, .54)), false);
    assert.equal(blocked.crosses!(p(.43, .58), p(.43, .54)), true);
    // A passage cannot erase water or the world boundary.
    const water = {...building, kind:"terrain" as const, effectType:"water_path", yPct:.55};
    assert.equal(worldWalkCollision([placement, water], world, () => mask, undefined, undefined, doors)(p(.5,.55)), true);
  }
});

test("walking stops on the first resolved doorway step; exiting does not immediately enter again", () => {
  const blocked = worldWalkCollision([building], world, () => mask, undefined, undefined, doors);
  let entered: string | null = null;
  const walk = createWorldWalkResolver(world, blocked, () => 0, (from, to) => {
    const arrival = worldDoorEntered(doors, from, to);
    if (arrival) entered = arrival.buildingId;
    return !!arrival;
  });
  const start = p(.5, .59);
  const entry = walk(start, p(start.x, start.y - 120 / WORLD_WALK_SPEED));
  assert.equal(entered, buildingId);
  assert.equal(worldDoorContains(doors[0], entry), true);
  assert.ok(entry.y > .568, "stop at the first entered step rather than running through the threshold");
  entered = null;
  const leaving = walk(entry, p(entry.x, entry.y + 30 / WORLD_WALK_SPEED));
  assert.equal(entered, null);
  assert.equal(worldDoorContains(doors[0], leaving), false);
  walk(leaving, p(leaving.x, leaving.y - 60 / WORLD_WALK_SPEED));
  assert.equal(entered, buildingId, "reentering intentionally opens the room again");
});

test("interior room doors are inert until a server media image is attached", async () => {
  const { isRoomDoor, roomDoorImage, roomDoorReference } = await import("../shared/worlds/worldDoors");
  const empty = { kind:"effect", effectType:roomDoorReference() };
  assert.equal(isRoomDoor(empty), true);
  assert.equal(roomDoorImage(empty), null);
  const url = "/api/media/" + buildingId;
  const uploaded = {...empty, effectType:roomDoorReference(url)};
  assert.equal(roomDoorImage(uploaded), url);
  assert.equal(validEffect(uploaded.effectType), false);
  assert.throws(() => roomDoorReference("https://example.com/room.png"));
  assert.equal(isRoomDoor({...empty, effectType:"scene_room_door:javascript:alert(1)"}), false);
  assert.equal(roomDoorImage({...uploaded, kind:"decor"}), null);
});


test("building-local doors inherit movement, size, flip and rotation without leaking out of the facade", () => {
  const attached = { ...door, effectType: attachedWorldDoorReference(buildingId), xPct: .7, yPct: .8, size: 200 };
  assert.equal(worldDoorTarget(attached), buildingId);
  assert.equal(validEffect(attached.effectType), false);
  assert.equal(validAttachedWorldDoorFit(attached), true);
  assert.equal(validAttachedWorldDoorFit({ ...attached, xPct: .95 }), false);
  assert.equal(validAttachedWorldDoorFit({ ...attached, size: 1001 }), false);
  assert.equal(validAttachedWorldDoorFit({ xPct: Math.fround(.9), yPct: Math.fround(.1), size: 200 }), true);
  assert.deepEqual(clampWorldDoorFit({ xPct: 2, yPct: -1, size: 400 }), { xPct: .8, yPct: .2, size: 400 });
  const original = worldDoorAreas([building, attached], world, new Set([buildingId]))[0];
  assert.ok(worldDoorContains(original, p(.54, .53)));
  assert.ok(!worldDoorContains(original, p(.54, .541)));
  const transformed = { ...building, xPct: .6, yPct: .4, size: 400, flipped: true, rotation: 90 };
  const moved = worldDoorAreas([transformed, attached], world, new Set([buildingId]))[0];
  assert.ok(worldDoorContains(moved, p(.48, .36)));
  assert.ok(!worldDoorContains(moved, p(.48, .381)));
  assert.ok(!worldDoorContains(moved, p(.54, .53)));
  const diagonal = worldDoorAreas([{ ...transformed, rotation: 45 }, attached], world, new Set([buildingId]))[0];
  assert.ok(worldDoorContains(diagonal, diagonal.attached!.center));
  assert.ok(!worldDoorContains(diagonal, p(diagonal.left + .001, diagonal.top + .001)), "rotated square, not its bounding rectangle");
  assert.deepEqual(worldDoorAreas([attached], world, new Set([buildingId])), []);
  assert.deepEqual(worldDoorAreas([building, attached], world, new Set()), []);
});

test("attached entrance opens its own foundation only, even if overlapping a fence or another building", () => {
  const attached = { ...door, effectType: attachedWorldDoorReference(buildingId), xPct: .5, yPct: .8, size: 400 };
  const areas = worldDoorAreas([building, attached], world, new Set([buildingId]));
  const passage = p(.5, .5499);
  const walk = worldWalkCollision([building], world, () => mask, undefined, undefined, areas);
  assert.equal(walk(passage), false);
  assert.equal(walk.crosses!(p(.5,.56), passage), false);
  for (const obstacle of [{ ...building, id: "other", kind: "decor" as const, decorSurface: "fence" as const }, { ...building, id: "other" }]) {
    const collision = worldWalkCollision([building, obstacle], world, () => mask, undefined, undefined, areas);
    assert.equal(collision(passage), true);
    assert.equal(collision.crosses!(p(.5,.56), passage), true);
  }
});

test("older door markers can be fitted into the owner square without changing the original until saved", () => {
  const legacy = { ...door, yPct: .53 };
  const fit = buildingWorldDoorFit(legacy, building, world);
  assert.deepEqual(fit, { xPct: .5, yPct: .8, size: 400 });
  const original = worldDoorAreas([building, legacy], world, new Set([buildingId]))[0];
  const fitted = worldDoorAreas([building, { ...legacy, ...fit, effectType: attachedWorldDoorReference(buildingId) }], world, new Set([buildingId]))[0];
  for (const key of ["left", "right", "top", "bottom"] as const) assert.ok(Math.abs(original[key] - fitted[key]) < 1e-9);
  assert.equal(legacy.effectType, worldDoorReference(buildingId));
});

test("an inset attached door has a walkable approach through the front of its own foundation", () => {
  const marker = { ...door, effectType: attachedWorldDoorReference(buildingId), xPct: .65, yPct: .65, size: 120 };
  for (const rotation of [0, 45, 90]) for (const flipped of [false, true]) {
    const owner = { ...building, rotation, flipped };
    const areas = worldDoorAreas([owner, marker], world, new Set([buildingId]));
    const blocked = worldWalkCollision([owner], world, () => mask, undefined, undefined, areas);
    const transform = (u: number, v: number) => {
      const angle = rotation * Math.PI / 180;
      const x = (u - .5) * owner.size * (flipped ? -1 : 1), y = (v - .5) * owner.size;
      return { x: owner.xPct + (x * Math.cos(angle) - y * Math.sin(angle)) / world.width,
        y: owner.yPct + (x * Math.sin(angle) + y * Math.cos(angle)) / world.height };
    };
    const outside = transform(.65, 1.05), approach = transform(.65, .96), threshold = transform(.65, .68);
    assert.equal(blocked(approach), false);
    assert.equal(blocked.crosses!(outside, threshold), false);
    assert.equal(worldDoorEntered(areas, outside, approach), undefined);
    assert.equal(worldDoorEntered(areas, approach, threshold)?.buildingId, owner.id);
    assert.equal(blocked(transform(.78, .96)), true);
  }
});
