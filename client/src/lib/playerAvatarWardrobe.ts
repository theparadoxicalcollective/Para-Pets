import type { PlayerCharacterPart } from "@shared/playerCharacter";
import {
  PLAYER_CLOTHING_CATEGORIES,
  type PlayerClothingCategory,
  type PlayerClothingSegment,
  type PlayerClothingBodyVariants,
  clothingSegmentsForBody,
  playerClothingCanRecolor,
} from "@shared/playerCharacterClothing";

import { armorSegmentsForBody, type EquippedAvatarArmor } from "@shared/playerArmor";
import type { ClearingEquipmentSlot } from "@shared/clearingEquipment";

export const PLAYER_AVATAR_QUERY_KEY = ["/api/player-avatar"] as const;

/** All avatar UI (Home, walking and wardrobe) must cache owned artwork by
 * authenticated account, never at the unscoped endpoint prefix. Otherwise an
 * account switch can briefly display another player's cached outfit.
 * Keep the prefix for targeted invalidations without storing player data on it.
 */
export const playerAvatarQueryKey = (userId: string) =>
  [...PLAYER_AVATAR_QUERY_KEY, userId] as const;

/**
 * Shared authenticated, no-store read for the wardrobe and Home actor.
 * A failed or malformed read must never be confused with created:false:
 * otherwise Home would show Design Character for an existing player.
 */
export async function fetchPlayerAvatar(signal?: AbortSignal): Promise<PlayerAvatarState> {
  const response = await fetch("/api/player-avatar", {
    credentials: "include", signal, cache: "no-store",
  });
  if (!response.ok) throw new Error("Could not load your saved character");
  const data: unknown = await response.json();
  if (!data || typeof data !== "object" ||
      !("created" in data) || typeof data.created !== "boolean" ||
      !("equipped" in data) || !Array.isArray(data.equipped) ||
      !("ownedClothing" in data) || !Array.isArray(data.ownedClothing) ||
      !("unavailableEquipmentSlots" in data) || !Array.isArray(data.unavailableEquipmentSlots) ||
      ("availableBases" in data && !Array.isArray(data.availableBases)) ||
      ("equippedArmor" in data && !Array.isArray(data.equippedArmor)) ||
      !("base" in data) ||
      (data.base !== null && (
        !data.base || typeof data.base !== "object" ||
        !("parts" in data.base) || !Array.isArray(data.base.parts)
      ))) {
    throw new Error("Player avatar response was invalid");
  }
  return data as PlayerAvatarState;
}


export interface OwnedAvatarClothing {
  inventoryId: string;
  shopItemId: string;
  name: string;
  imageUrl: string | null;
  category: PlayerClothingCategory;
  quantity: number;
  isListed: boolean;
  compatible: boolean;
  free?: boolean;
  universal?: boolean;
  /** Original published clothing base; used to preview alternate bodies. */
  designBaseId?: string;
  designBasePublishedAt?: string | Date;
  colorPickerEnabled?: boolean;
  segments: PlayerClothingSegment[];
  bodyVariants?: PlayerClothingBodyVariants | null;
}

export interface EquippedAvatarClothing {
  category: PlayerClothingCategory;
  inventoryId: string;
  shopItemId: string;
  name: string;
  imageUrl: string | null;
  colorPickerEnabled?: boolean;
  colorTint?: string | null;
  segments: PlayerClothingSegment[];
  bodyVariants?: PlayerClothingBodyVariants | null;
}

export interface PlayerAvatarState {
  /** Two completed admin-saved body choices. Optional for old cached fixtures. */
  availableBases?: Array<{
    id: string;
    name: string;
    publishedAt: string;
    parts: PlayerCharacterPart[];
  }>;
  created: boolean;
  skinTone?: string | null;
  /** Saved per player, defaults to untucked for pre-existing avatars. */
  topTucked?: boolean;
  revision: number | null;
  base: {
    id: string;
    name: string;
    publishedAt: string;
    parts: PlayerCharacterPart[];
  } | null;
  ownedClothing: OwnedAvatarClothing[];
  equipped: EquippedAvatarClothing[];
  equippedArmor?: EquippedAvatarArmor[];
  unavailableEquipmentSlots: PlayerClothingCategory[];
}

/**
 * Clothing belongs to seven wardrobe categories, but each item contains up
 * to eight artwork segments attached to the independent animation rig.
 * Never merge by partType: a hat, hair and face may all follow the same head.
 */
export interface AvatarClothingLayer {
  category: PlayerClothingCategory;
  inventoryId: string;
  colorTint?: string | null;
  armorSlot?: ClearingEquipmentSlot;
  segments: readonly PlayerClothingSegment[];
}

export function wardrobeLayers(
  avatar: PlayerAvatarState,
  preview?: { category: PlayerClothingCategory; inventoryId: string } |
    readonly { category: PlayerClothingCategory; inventoryId: string }[] | null,
  clearEquipped = false,
  selectedBodyName: string | null | undefined = avatar.base?.name,
  canPreview?: (item: OwnedAvatarClothing) => boolean,
): AvatarClothingLayer[] {
  const unavailable = new Set(avatar.unavailableEquipmentSlots);
  const equipped: AvatarClothingLayer[] = clearEquipped ? [] : avatar.equipped
    .filter(item => !unavailable.has(item.category))
    .map(({ category, inventoryId, segments, bodyVariants, colorTint, colorPickerEnabled }) => ({
      category, inventoryId,
      colorTint: playerClothingCanRecolor(category, colorPickerEnabled) ? colorTint ?? null : null,
      segments: clothingSegmentsForBody(segments, bodyVariants, selectedBodyName),
    }));

  // Keep one unsaved preview per wardrobe category. A body toggle cannot
  // silently discard the other chosen hair/face/top/etc pieces.
  const previews = preview ? Array.isArray(preview) ? preview : [preview] : [];
  for (const candidate of previews) {
    const chosen = avatar.ownedClothing.find(item =>
      item.inventoryId === candidate.inventoryId &&
      item.category === candidate.category &&
      (canPreview ? canPreview(item) : item.compatible) &&
      !item.isListed && item.quantity > 0
    );
    if (!chosen) continue;
    const index = equipped.findIndex(item => item.category === chosen.category);
    if (index >= 0) equipped.splice(index, 1);
    equipped.push({
      category: chosen.category,
      inventoryId: chosen.inventoryId,
      colorTint: playerClothingCanRecolor(chosen.category, chosen.colorPickerEnabled)
        ? avatar.equipped.find(e => e.inventoryId === chosen.inventoryId)?.colorTint ?? null
        : null,
      segments: clothingSegmentsForBody(
        chosen.segments, chosen.bodyVariants, selectedBodyName),
    });
  }

  const armor: AvatarClothingLayer[] = clearEquipped ? [] : (avatar.equippedArmor ?? []).map<AvatarClothingLayer>(item => ({
    category: "accessories", inventoryId: item.inventoryId, armorSlot: item.slot,
    segments: armorSegmentsForBody(item.artwork, selectedBodyName),
  })).filter(item => item.segments.length > 0);
  return [...equipped.sort((a, b) =>
    PLAYER_CLOTHING_CATEGORIES.indexOf(a.category) -
    PLAYER_CLOTHING_CATEGORIES.indexOf(b.category)), ...armor];
}

export async function writePlayerAvatar(
  method: "POST" | "PUT" | "PATCH",
  path: string,
  body: unknown,
): Promise<PlayerAvatarState> {
  const response = await fetch(path, {
    method,
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
  });
  const value: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = value && typeof value === "object" && "message" in value &&
      typeof value.message === "string" ? value.message : "Could not save your character";
    const error = new Error(message) as Error & { status: number };
    error.status = response.status;
    throw error;
  }
  return value as PlayerAvatarState;
}

/** Walking scenes warm optional rear artwork once per equipped wardrobe,
 * keeping the renderer free of network work during direction changes. */
export function preloadRearClothing(layers: readonly AvatarClothingLayer[]) {
  for (const { segments } of layers) for (const segment of segments) {
    if (!segment.backImageUrl) continue;
    const image = new Image();
    image.src = segment.backImageUrl;
  }
}
