import type { WorldQuestItemScene, WorldQuestItemView } from "./worldQuestItems";
import type { DecorSwimScene } from "../decorSwimAreas";
import type { WorldEnemyScene } from "./worldEnemyPlacements";
import type { WorldSwimScene } from "./worldSwimAreas";
import type { SceneMiniPet, MiniPetAnimation } from "../miniPet";
import type { ParkDecorEffect } from "../petParkDecorEffects";
import type { ParkShopPlacement } from "../petParkShopPlacements";
import { isValidParkDecorEffects } from "../petParkDecorEffects";
import { isParkEffect, isValidParkLightColor, type ParkEffectType } from "../petParkEffects";
import { isPaintableParkTerrainDetail, type ParkPaintableTerrainType } from "../petParkTerrainDetails";
import type { WorldDecorSurface } from "../decorSurface";

export type WorldAssetKind = "decor" | "building";
export type WorldScenePlacementKind = WorldAssetKind | "effect" | "terrain" | "npc" | "mini_pet" | "enemy" | "quest_item";
export type WorldSceneInteriorKind = "decor" | "effect" | "mini_pet";

export type WorldSceneAsset = {
  decorSwim?: DecorSwimScene;
  /** Published outdoor roam metadata, null for a decor with no creatures.
   * Absent in editor/older server responses. */
  decorRoam?: import("../sceneRoam").RoamPayload | null;
  id: string; worldId: string; kind: WorldAssetKind; name: string;
  imageUrl: string; tapImageUrl: string | null; interiorImageUrl: string | null;
  nightInteriorImageUrl: string | null;
};

export type WorldScenePlacement = {
  id: string; worldId: string; kind: WorldScenePlacementKind;
  npcId: string | null; // Existing shared catalog NPC; never copy its media or dialogue.
  enemyId?: string | null;
  questItem?: WorldQuestItemView;
  miniPetId?: string | null; idleAnimation?: MiniPetAnimation | null;
  assetId: string | null; effectType: string | null; effectColor: string | null; terrainKey: string | null;
  /** Per-placed-building room dimming, unaffected by the outdoor day/night clock. */
  interiorDarkness: number;
  interiorNightDarkness: number | null;
  xPct: number; yPct: number; size: number; flipped: boolean; rotation?: number; layer: number;
  decorEffects: ParkDecorEffect[]; isWaterSource: boolean; decorSurface: WorldDecorSurface;
  holidayEntrance?: import("./holidayEvent").HolidayEntrance;
  isShop: boolean; isBank?: boolean; roomPurpose?: import("./worldHatchery").RoomPurpose; miniGameActivity?: import("./worldSceneActions").WorldSceneAction; hatchingSpots?: import("./worldRoomButtons").RoomButton[]; hatcheryNpc?: import("./worldHatchery").HatcheryNpcView; costumeShop?: import("./worldCostumeShop").CostumeShopView; costumeShopLocked?: boolean; lonelleQuestShop?: boolean; legacyLocationId: string | null;
  shopItemIds: string[]; shopItemPlacements: ParkShopPlacement[];
};

export type WorldSceneInteriorItem = {
  id: string; worldId: string; buildingId: string;
  /** API reference: world artwork for decor, shared Mini Pet catalog for mini_pet. */
  kind: WorldSceneInteriorKind; assetId: string | null; effectType: string | null;
  /** Optional for older saved scenes; null preserves the original lamp artwork. */
  effectColor?: string | null;
  xPct: number; yPct: number; size: number; flipped: boolean; rotation?: number;
};

export type WorldSceneContent = Partial<WorldSwimScene> & Partial<WorldEnemyScene> & Partial<WorldQuestItemScene> & {
  miniPets?: SceneMiniPet[];
  buildingTrails?: import("./worldSceneBuildingTrails").WorldBuildingTrail[];
  assets: WorldSceneAsset[];
  placements: WorldScenePlacement[];
  interiorItems: WorldSceneInteriorItem[];
  /** Older scenes without a custom exit use a compact, always-reachable fallback. */
};

export const WORLD_TERRAIN_BRUSH_SIZES = [150, 300] as const;
export type WorldTerrainType = ParkPaintableTerrainType;
export function isWorldTerrainType(value: unknown): value is WorldTerrainType {
  return isPaintableParkTerrainDetail(value);
}
export function validSceneId(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9-]{36}$/i.test(value);
}
/** Match the existing processWorldImage base64 limit; keep request bodies below Express's 50 MiB limit. */
export const WORLD_ARTWORK_MAX_BASE64 = 30 * 1024 * 1024;
export const WORLD_ARTWORK_TARGET_BYTES = 5_900_000;
export const WORLD_ARTWORK_MAX_REQUEST_DATA = 48 * 1024 * 1024;
export const WORLD_SCENE_MAX_ASSETS = 300;
export const WORLD_ARTWORK_ACCEPT = "image/png,image/jpeg,image/webp,image/gif";
const artworkHeader = /^data:image\/(?:png|jpeg|webp|gif);base64,/;
export function worldArtworkError(value: unknown): "format" | "size" | null {
  if (typeof value !== "string") return "format";
  const header = artworkHeader.exec(value);
  if (!header) return "format";
  if (value.length - header[0].length > WORLD_ARTWORK_MAX_BASE64) return "size";
  const payload = value.slice(header[0].length);
  return payload.length % 4 === 0 && /^[a-zA-Z0-9+/]+={0,2}$/.test(payload) ? null : "format";
}
export function validWorldArtwork(value: unknown): value is string {
  return worldArtworkError(value) === null;
}
export function worldArtworkRequestFits(values: unknown[]): boolean {
  return values.reduce<number>((total, value) => total + (typeof value === "string" ? value.length : 0), 0)
    <= WORLD_ARTWORK_MAX_REQUEST_DATA;
}
export function validPosition(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
}
export function validSize(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 1000;
}
export function validLayer(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= -10000 && value <= 10000;
}
/** Clockwise degrees; older scenes and older clients omit rotation = 0. */
export const WORLD_SCENE_ROTATION_STEP = 5;
export function validWorldSceneRotation(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < 360;
}
export function canRotateWorldSceneKind(kind: string): boolean {
  return kind === "decor" || kind === "building";
}
export function stepWorldSceneRotation(rotation: number | undefined, direction: -1 | 1): number {
  return ((rotation ?? 0) + direction * WORLD_SCENE_ROTATION_STEP + 360) % 360;
}
/** Same center pivot and flip-before-rotate ordering in editor and player. */
export function worldSceneRotationCss(rotation?: number): string {
  return rotation ? ` rotate(${rotation}deg)` : "";
}
export function worldSceneRotatedSquareExtent(size: number, rotation?: number): number {
  if (!rotation) return size;
  const radians = rotation * Math.PI / 180;
  return size * (Math.abs(Math.cos(radians)) + Math.abs(Math.sin(radians)));
}
export function validPlacementTransform(v: unknown): v is {
  xPct: number; yPct: number; size: number; flipped: boolean; rotation?: number; layer: number;
} {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const p = v as Record<string, unknown>;
  return validPosition(p.xPct) && validPosition(p.yPct) && validSize(p.size) &&
    typeof p.flipped === "boolean" && validLayer(p.layer) &&
    (p.rotation === undefined || validWorldSceneRotation(p.rotation));
}
export function validDecorEffects(value: unknown): value is ParkDecorEffect[] {
  return isValidParkDecorEffects(value) &&
    value.every(effect => effect.type !== "sleep" && validEffect(effect.type));
}
export function validEffect(value: unknown): value is ParkEffectType {
  return isParkEffect(value);
}
/** Sleeping spots use the same centered square as their editor preview. The
 * caller supplies the scene's dimensions and the effect-size conversion, so
 * narrow rooms and zoomed outdoor maps agree with their drawn boundaries. */
type SleepSceneItem = { kind: string; effectType: string | null; xPct: number; yPct: number; size: number };
export function worldSleepSpots<T extends SleepSceneItem>(items: readonly T[]): T[] {
  return items.filter(item => item.kind === "effect" && item.effectType === "sleep");
}
export function worldMiniPetSleeping(
  pet: Pick<SleepSceneItem, "kind" | "xPct" | "yPct">,
  spots: readonly SleepSceneItem[], width: number, height: number, scale = 1, scheduled = false,
): boolean {
  if (pet.kind !== "mini_pet" || width <= 0 || height <= 0 || scale <= 0) return false;
  return scheduled || spots.some(spot => spot.kind === "effect" && spot.effectType === "sleep" &&
    Math.abs((pet.xPct - spot.xPct) * width) <= spot.size * scale / 2 &&
    Math.abs((pet.yPct - spot.yPct) * height) <= spot.size * scale / 2);
}
/** Encode an interior Mini Pet as a typed internal effect reference so the
 * existing room-row FK, position, cascade and size constraints remain intact.
 * Never accept this reserved value as a user-authored visual effect. Decode
 * before sending any room rows to a client or auditing world activation. */
const ROOM_MINI_PET_PREFIX = "scene_mini_pet:";
export function roomMiniPetEffectReference(id: string): string {
  if (!validSceneId(id)) throw new Error("Invalid Mini Pet reference");
  return ROOM_MINI_PET_PREFIX + id;
}
export function decodeWorldInteriorItem<T extends { kind: string; assetId: string | null; effectType: string | null }>(row: T): Omit<T, "kind" | "assetId" | "effectType"> & { kind: string; assetId: string | null; effectType: string | null } {
  if (row.kind === "effect" && row.assetId === null && row.effectType?.startsWith(ROOM_MINI_PET_PREFIX)) {
    const id = row.effectType.slice(ROOM_MINI_PET_PREFIX.length);
    if (validSceneId(id)) return { ...row, kind: "mini_pet", assetId: id, effectType: null };
  }
  return row;
}
export function worldSceneMiniPetIds(
  placements: readonly { miniPetId?: string | null }[],
  interiors: readonly { kind: string; assetId: string | null }[],
): (string | null | undefined)[] {
  return [...placements.map(p => p.miniPetId), ...interiors.filter(i => i.kind === "mini_pet").map(i => i.assetId)];
}
/** Only standalone interior lamp effects can store a custom orb color. */
export function validInteriorEffectColor(kind: unknown, effectType: unknown, color: unknown): color is string {
  return kind === "effect" && (effectType === "lamp_light" || effectType === "colored_light") &&
    isValidParkLightColor(color);
}
export function validShopIds(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= 40 &&
    value.every(validSceneId) && new Set(value).size === value.length;
}
export function belongsToWorld(item: { worldId: string } | null | undefined, worldId: string) {
  return !!item && item.worldId === worldId;
}

/** Terrain shares Pet Park's centered 2:1 diamond grid, not its saved items. */
export function worldTerrainCell(
  point: { xPct: number; yPct: number }, world: { width: number; height: number },
  type: WorldTerrainType, size: number,
): { xPct: number; yPct: number; key: string } | null {
  if (!validPosition(point.xPct) || !validPosition(point.yPct) ||
    !WORLD_TERRAIN_BRUSH_SIZES.includes(size as 150 | 300) || !isWorldTerrainType(type)) return null;
  const x = (point.xPct - 0.5) * world.width / size;
  const y = (point.yPct - 0.5) * world.height / size;
  const u = Math.round(x + 2 * y), v = Math.round(-x + 2 * y);
  const cx = 0.5 + (u - v) * size / (2 * world.width);
  const cy = 0.5 + (u + v) * size / (4 * world.height);
  if (cx * world.width < size / 2 || cx * world.width > world.width - size / 2 ||
      cy * world.height < size / 4 || cy * world.height > world.height - size / 4) return null;
  return { xPct: cx, yPct: cy, key: `${type}:${size}:${u}:${v}` };
}
