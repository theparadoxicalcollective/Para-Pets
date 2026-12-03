import { validSceneId, type WorldScenePlacement } from "./worldSceneContent";

/** A door reuses an outdoor effect placement's existing transform and storage.
 * Its reserved reference is never accepted by the ordinary visual-effect API. */
const PREFIX = "scene_door:";
export const ATTACHED_WORLD_DOOR_PREFIX = "scene_attached_door:";
export const DEFAULT_WORLD_DOOR_SIZE = 100;
export const MIN_WORLD_DOOR_SIZE = 20;
export function worldDoorReference(buildingId: string) {
  if (!validSceneId(buildingId)) throw new Error("Invalid door destination");
  return PREFIX + buildingId;
}
export function attachedWorldDoorReference(buildingId: string) {
  if (!validSceneId(buildingId)) throw new Error("Invalid door destination");
  return ATTACHED_WORLD_DOOR_PREFIX + buildingId;
}
export function isAttachedWorldDoor(item: { kind: string; effectType?: string | null } | null | undefined) {
  return item?.kind === "effect" && !!item.effectType?.startsWith(ATTACHED_WORLD_DOOR_PREFIX);
}
export function worldDoorTarget(item: { kind: string; effectType?: string | null } | null | undefined): string | null {
  if (item?.kind !== "effect" || !item.effectType) return null;
  const prefix = isAttachedWorldDoor(item) ? ATTACHED_WORLD_DOOR_PREFIX : PREFIX;
  if (!item.effectType.startsWith(prefix)) return null;
  const id = item.effectType.slice(prefix.length);
  return validSceneId(id) ? id : null;
}
type Point = { x: number; y: number };
type Size = { width: number; height: number };
// Attached fits are in the unflipped artwork's square: normalized center,
// and size in thousandths of the building's width. No schema change is needed.
export type WorldDoorFit = { xPct: number; yPct: number; size: number };
type BuildingTransform = WorldDoorFit & { flipped: boolean; rotation?: number };
export function validAttachedWorldDoorFit(fit: WorldDoorFit) {
  const half = fit.size / 2000;
  return Number.isInteger(fit.size) && fit.size >= MIN_WORLD_DOOR_SIZE && fit.size <= 1000 &&
    Number.isFinite(fit.xPct) && Number.isFinite(fit.yPct) &&
    // PostgreSQL stores the normalized coordinates as float32; permit its
    // rounding at a boundary, but not an out-of-frame marker.
    fit.xPct >= half - 1e-7 && fit.xPct <= 1 - half + 1e-7 &&
    fit.yPct >= half - 1e-7 && fit.yPct <= 1 - half + 1e-7;
}
export function clampWorldDoorFit(fit: WorldDoorFit): WorldDoorFit {
  const size = Math.max(MIN_WORLD_DOOR_SIZE, Math.min(1000, Math.round(fit.size)));
  const half = size / 2000;
  const clamp = (value: number) => Math.max(half, Math.min(1 - half, value));
  return { xPct: clamp(fit.xPct), yPct: clamp(fit.yPct), size };
}
export function buildingWorldDoorFit(door: WorldDoorFit & { kind: string; effectType?: string | null }, building: BuildingTransform, world: Size): WorldDoorFit {
  if (isAttachedWorldDoor(door)) return clampWorldDoorFit(door);
  const radians = (building.rotation ?? 0) * Math.PI / 180;
  const cos = Math.cos(radians), sin = Math.sin(radians);
  const dx = (door.xPct - building.xPct) * world.width / building.size;
  const dy = (door.yPct - building.yPct) * world.height / building.size;
  return clampWorldDoorFit({
    xPct: .5 + (building.flipped ? -1 : 1) * (dx * cos + dy * sin),
    yPct: .5 - dx * sin + dy * cos,
    size: door.size / building.size * 1000,
  });
}
export type WorldDoorArea = { id: string; buildingId: string; left: number; right: number; top: number; bottom: number;
  attached?: { center: Point; half: number; cos: number; sin: number; world: Size } };

/** Legacy markers keep their original world-space geometry until fitted to
 * their building. Attached ones inherit the building's full transform. */
export function worldDoorAreas(placements: readonly WorldScenePlacement[], world: Size, destinations: ReadonlySet<string>): WorldDoorArea[] {
  if (world.width <= 0 || world.height <= 0) return [];
  const buildings = new Map(placements.filter(p => p.kind === "building").map(p => [p.id, p]));
  return placements.flatMap(item => {
    const buildingId = worldDoorTarget(item);
    if (!buildingId || !destinations.has(buildingId) || item.size < MIN_WORLD_DOOR_SIZE) return [];
    if (isAttachedWorldDoor(item)) {
      const building = buildings.get(buildingId);
      if (!building || !validAttachedWorldDoorFit(item)) return [];
      const radians = (building.rotation ?? 0) * Math.PI / 180;
      const cos = Math.cos(radians), sin = Math.sin(radians);
      const fit = clampWorldDoorFit(item);
      const dx = (fit.xPct - .5) * building.size * (building.flipped ? -1 : 1);
      const dy = (fit.yPct - .5) * building.size;
      const center = { x: building.xPct + (dx * cos - dy * sin) / world.width,
        y: building.yPct + (dx * sin + dy * cos) / world.height };
      const half = item.size * building.size / 2000;
      const extent = half * (Math.abs(cos) + Math.abs(sin));
      return [{ id: item.id, buildingId, left: center.x - extent / world.width, right: center.x + extent / world.width,
        top: center.y - extent / world.height, bottom: center.y + extent / world.height,
        attached: { center, half, cos, sin, world } }];
    }
    const w = item.size / (2 * world.width), h = item.size / (2 * world.height);
    return [{ id: item.id, buildingId, left: item.xPct - w, right: item.xPct + w, top: item.yPct - h, bottom: item.yPct + h }];
  });
}
export function worldDoorContains(door: WorldDoorArea, point: Point) {
  if (door.attached) {
    const { center, half, cos, sin, world } = door.attached;
    const dx = (point.x - center.x) * world.width, dy = (point.y - center.y) * world.height;
    return Math.abs(dx * cos + dy * sin) <= half + 1e-7 && Math.abs(-dx * sin + dy * cos) <= half + 1e-7;
  }
  return point.x >= door.left && point.x <= door.right && point.y >= door.top && point.y <= door.bottom;
}
/** A fitted doorway exempts only its owner, never overlapping scenery. */
export function worldDoorOpensPlacement(door: WorldDoorArea, placementId: string, point: Point) {
  if (door.attached) {
    if (door.buildingId !== placementId) return false;
    // The painted threshold can sit above the foundation. Cut a passage of
    // its authored width to the front edge of this building's own artwork.
    const { center, half, cos, sin, world } = door.attached;
    const dx = (point.x - center.x) * world.width, dy = (point.y - center.y) * world.height;
    return Math.abs(dx * cos + dy * sin) <= half + 1e-7 && -dx * sin + dy * cos >= -half - 1e-7;
  }
  if (door.buildingId === placementId)
    return point.x >= door.left && point.x <= door.right && point.y >= door.top;
  return worldDoorContains(door, point);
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
