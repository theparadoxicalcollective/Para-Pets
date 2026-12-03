import test from "node:test";
import assert from "node:assert/strict";
import { worldDoorAreas, worldDoorContains, worldDoorEntered, worldDoorReference, worldDoorTarget } from "../shared/worlds/worldDoors";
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
