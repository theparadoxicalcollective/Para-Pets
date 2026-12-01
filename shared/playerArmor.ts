import { z } from "zod";
import { playerCharacterPartTypeSchema } from "./playerCharacter";
import { canvasClothingFit, PLAYER_CLOTHING_FREE_SLOTS, playerClothingSegmentSchema, type PlayerClothingSegment } from "./playerCharacterClothing";
import type { ClearingEquipmentSlot } from "./clearingEquipment";

// Keep the historical catalog and inventory keys: existing armor, drops,
// market listings and saves continue to refer to the same item IDs.
export const ARMOR_ITEM_TYPES = ["clearing", "clearing_equipment"] as const;
export const isArmorItemType = (type: unknown): boolean =>
  (ARMOR_ITEM_TYPES as readonly unknown[]).includes(type);
export const ARMOR_SLOTS = ["helmet", "weapon", "armor", "boots", "charm"] as const;
export const armorSlotSchema = z.enum(ARMOR_SLOTS);
export const ARMOR_BODY_CHOICES = ["shared", "fem", "masc"] as const;
export const armorBodySchema = z.enum(ARMOR_BODY_CHOICES);
export type ArmorBody = z.infer<typeof armorBodySchema>;
export const armorArtworkKey = (itemId: string) => "avatar-armor-artwork:" + itemId;
const pieceKey = z.enum(PLAYER_CLOTHING_FREE_SLOTS);
const savedPiece = playerClothingSegmentSchema.refine(piece =>
  piece.canvasAligned === true && piece.renderPlane === "with_part" &&
  !!piece.slot && (PLAYER_CLOTHING_FREE_SLOTS as readonly string[]).includes(piece.slot) &&
  piece.shoesLayer === undefined, "Armor needs a canvas-aligned attachment");
const savedPieces = z.array(savedPiece).max(12).refine(pieces =>
  new Set(pieces.map(piece => piece.slot)).size === pieces.length, "Duplicate armor pieces");
export const armorArtworkSchema = z.object({
  revision: z.number().int().nonnegative(),
  shared: savedPieces, fem: savedPieces, masc: savedPieces,
}).strict();
export type ArmorArtwork = z.infer<typeof armorArtworkSchema>;
export const emptyArmorArtwork = (): ArmorArtwork => ({ revision: 0, shared: [], fem: [], masc: [] });
export function parseArmorArtwork(value: string | null | undefined): ArmorArtwork {
  try { return armorArtworkSchema.parse(JSON.parse(value ?? "null")); }
  catch { return emptyArmorArtwork(); }
}
const armorUploadData = z.string().max(8_000_000).regex(/^data:image\/(png|webp);base64,[A-Za-z0-9+/]+={0,2}$/);
export const armorArtworkWriteSchema = z.object({
  expectedRevision: z.number().int().nonnegative(),
  pieces: z.array(z.object({
    slot: pieceKey,
    partType: playerCharacterPartTypeSchema,
    sizePct: z.number().finite().min(10).max(150).optional(),
    imageData: armorUploadData.optional(),
    backImageData: armorUploadData.optional(),
    removeBackImage: z.boolean().optional(),
  }).strict()).max(12),
}).strict().refine(value =>
  new Set(value.pieces.map(piece => piece.slot)).size === value.pieces.length &&
  !value.pieces.some(piece => piece.backImageData && piece.removeBackImage) &&
  value.pieces.reduce((total, piece) => total + (piece.imageData?.length ?? 0) + (piece.backImageData?.length ?? 0), 0) <= 40_000_000,
"Duplicate pieces, conflicting rear artwork changes, or too much artwork");
export function armorSegment(slot: z.infer<typeof pieceKey>, partType: PlayerClothingSegment["partType"], imageUrl: string, sizePct = 100, backImageUrl?: string): PlayerClothingSegment {
  return savedPiece.parse({
    slot, partType, imageUrl, ...(backImageUrl ? { backImageUrl } : {}), canvasAligned: true, fit: { ...canvasClothingFit(), widthPct: sizePct }, renderPlane: "with_part",
  });
}
export function armorSegmentsForBody(artwork: ArmorArtwork, name?: string | null): readonly PlayerClothingSegment[] {
  const body = name?.trim().toLowerCase();
  return (body === "fem" || body === "masc") && artwork[body].length ? artwork[body] : artwork.shared;
}
// All armor sits over normal clothing, weapon and charm above the chest.
export const armorLayerDepth = (slot: ClearingEquipmentSlot): number =>
  ({ boots: 140, armor: 145, helmet: 150, charm: 155, weapon: 160 })[slot];

export interface EquippedAvatarArmor {
  inventoryId: string;
  shopItemId: string;
  name: string;
  slot: ClearingEquipmentSlot;
  artwork: ArmorArtwork;
}
export interface AdminArmorItem {
  id: string;
  name: string;
  imageUrl: string | null;
  slot: ClearingEquipmentSlot | null;
  artwork: ArmorArtwork;
}
