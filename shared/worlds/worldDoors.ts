import { validSceneId, type WorldScenePlacement } from "./worldSceneContent";

/** A door reuses an outdoor effect placement's existing transform and storage.
 * Its reserved reference is never accepted by the ordinary visual-effect API. */
const PREFIX = "scene_door:";
export const DEFAULT_WORLD_DOOR_SIZE = 100;
export const MIN_WORLD_DOOR_SIZE = 20;
export function worldDoorReference(buildingId: string) {
  if (!validSceneId(buildingId)) throw new Error("Invalid door destination");
  return PREFIX + buildingId;
}
export function worldDoorTarget(item: { kind: string; effectType?: string | null } | null | undefined): string | null {
  if (item?.kind !== "effect" || !item.effectType?.startsWith(PREFIX)) return null;
  const id = item.effectType.slice(PREFIX.length);
  return validSceneId(id) ? id : null;
}
type Point = { x: number; y: number };
type Size = { width: number; height: number };
export type WorldDoorArea = { id: string; buildingId: string; left: number; right: number; top: number; bottom: number };

/** Only doors with an existing, enterable destination are passable.
 * The square matches the admin's marker in authored world units, not CSS pixels. */
export function worldDoorAreas(placements: readonly WorldScenePlacement[], world: Size, destinations: ReadonlySet<string>): WorldDoorArea[] {
  return placements.flatMap(item => {
    const buildingId = worldDoorTarget(item);
    if (!buildingId || !destinations.has(buildingId) || item.size < MIN_WORLD_DOOR_SIZE || world.width <= 0 || world.height <= 0) return [];
    const w = item.size / (2 * world.width), h = item.size / (2 * world.height);
    return [{ id: item.id, buildingId, left: item.xPct - w, right: item.xPct + w, top: item.yPct - h, bottom: item.yPct + h }];
  });
}
export function worldDoorContains(door: WorldDoorArea, point: Point) {
  return point.x >= door.left && point.x <= door.right && point.y >= door.top && point.y <= door.bottom;
}
export function worldDoorEntered(doors: readonly WorldDoorArea[], from: Point, to: Point) {
  // Spawn/reset never invokes this function. Leaving a room at its original
  // entrance does not reopen it: feet must first leave and then walk back in.
  return doors.find(door => !worldDoorContains(door, from) && worldDoorContains(door, to));
}

/** Interior doors use the same effect-row convention as walk-in entrances.
 * The only permitted artwork is a server-processed media blob, never a
 * client-supplied URL. A marker can be positioned before artwork is uploaded. */
const ROOM_PREFIX = "scene_room_door:";
const roomMediaUrl = /^\/api\/media\/[a-f0-9-]{36}$/i;
export function roomDoorReference(imageUrl = "") {
  if (imageUrl && !roomMediaUrl.test(imageUrl)) throw new Error("Invalid room artwork reference");
  return ROOM_PREFIX + imageUrl;
}
export function isRoomDoor(item: { kind: string; effectType?: string | null } | null | undefined) {
  if (item?.kind !== "effect" || !item.effectType?.startsWith(ROOM_PREFIX)) return false;
  const url = item.effectType.slice(ROOM_PREFIX.length);
  return !url || roomMediaUrl.test(url);
}
export function roomDoorImage(item: { kind: string; effectType?: string | null } | null | undefined): string | null {
  return isRoomDoor(item) ? item!.effectType!.slice(ROOM_PREFIX.length) || null : null;
}
