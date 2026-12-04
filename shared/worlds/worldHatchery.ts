import { isWorldSceneId } from "./worldAttractions";
import { validSceneId } from "./worldSceneContent";
import { ROOM_BUTTON_MIN, type RoomButton, type RoomButtonScene } from "./worldRoomButtons";

import { parseBankerPosition, type Banker, type BankerPosition } from "./worldBanks";

export type HatcheryNpcConfig = { npcId: string; position: BankerPosition };
export type HatcheryNpcView = { npc: Banker; position: BankerPosition; specialSkill: string | null };
export function parseHatcheryNpc(value: unknown): HatcheryNpcConfig | null {
  if (!value || typeof value !== "object") return null;
  const config = value as Partial<HatcheryNpcConfig>;
  const position = parseBankerPosition(config.position);
  return validSceneId(config.npcId) && position ? {npcId: config.npcId, position} : null;
}

export const ROOM_PURPOSES = ["hatchery", "mini_game", "attraction"] as const;
export type RoomPurpose = typeof ROOM_PURPOSES[number];
export const isRoomPurpose = (value: unknown): value is RoomPurpose =>
  typeof value === "string" && (ROOM_PURPOSES as readonly string[]).includes(value);
export const HATCHING_SPOT_LABEL = "Hatching Spot";
export const HATCHING_SPOT_PREFIX = "a9170000-";
export const isHatchingSpot = (id: string) => id.startsWith(HATCHING_SPOT_PREFIX);
export const hatcherySpots = (scene: RoomButtonScene) =>
  scene.roomPurpose === "hatchery" ? scene.buttons.filter(b => isHatchingSpot(b.id) && b.label === HATCHING_SPOT_LABEL) : [];
export function hatcheryButtonsValid(buttons: RoomButton[], purpose?: RoomPurpose) {
  return buttons.every(b => !isHatchingSpot(b.id) || (purpose === "hatchery" && b.label === HATCHING_SPOT_LABEL));
}
/** Keep the artwork and its interaction target circular in scene pixels, not
 * normalized coordinates (the room is usually a portrait image). */
export function resizeHatchingSpot(spot: RoomButton, diameter: number, roomWidth: number, roomHeight: number): RoomButton {
  const max = Math.min((1 - spot.x) * roomWidth, (1 - spot.y) * roomHeight);
  const min = Math.min(max, ROOM_BUTTON_MIN * Math.max(roomWidth, roomHeight));
  const size = Math.max(min, Math.min(max, diameter));
  return { ...spot, width: size / roomWidth, height: size / roomHeight };
}
export type HatcheryAssignment = { worldId: string; buildingId: string; spotId: string; inventoryId: string };
export const hatcheryPlayerKey = (userId: string) => "world-hatchery-player:" + userId;
export function parseHatcheryAssignments(value: unknown): HatcheryAssignment[] {
  if (!Array.isArray(value)) return [];
  const ids = new Set<string>(), spots = new Set<string>();
  return value.filter((a): a is HatcheryAssignment => {
    if (!a || !isWorldSceneId(a.worldId) || !validSceneId(a.buildingId) || !validSceneId(a.spotId) ||
        !isHatchingSpot(a.spotId) || !validSceneId(a.inventoryId)) return false;
    const spot = [a.worldId, a.buildingId, a.spotId].join(":");
    if (ids.has(a.inventoryId) || spots.has(spot)) return false;
    ids.add(a.inventoryId); spots.add(spot); return true;
  });
}
export type HatcheryEgg = { inventoryId: string; name: string; rarity: number | null; eggImageUrl: string | null; hatchedImageUrl: string | null; imageUrl: string | null; hatchStartedAt: string | null; hatchTime: number | null };
export type HatcheryPotion = { inventoryId: string; name: string; imageUrl: string | null; quantity: number; specialAmount: number };
export type HatcheryState = { eggs: HatcheryEgg[]; occupied: Record<string, HatcheryEgg>; potions: HatcheryPotion[]; serverNow: number };
export function hatcheryProgress(egg: Pick<HatcheryEgg, "hatchStartedAt" | "hatchTime">, now: number) {
  const start = egg.hatchStartedAt ? Date.parse(egg.hatchStartedAt) : NaN;
  const total = Math.max(0, (egg.hatchTime ?? 0) * 3600000);
  const elapsed = Number.isFinite(start) ? Math.max(0, now - start) : 0;
  const ready = Number.isFinite(start) && elapsed >= total;
  return { ready, remaining: Math.max(0, total - elapsed), fraction: ready ? 1 : total ? Math.min(1, elapsed / total) : 0 };
}
