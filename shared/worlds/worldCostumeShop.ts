import { parseBankerPosition, type BankerPosition } from "./worldBanks";
import { WORLD_MEDIA_ID } from "./worldArtworkSize";
import { validSceneId } from "./worldSceneContent";
import { parseRoomButtons, type RoomButton } from "./worldRoomButtons";

export const SELECT_PET_BUTTON: RoomButton = {
  id: "c0000000-0000-4000-8000-000000000001", label: "Select Pet",
  x: .35, y: .58, width: .30, height: .12,
};
export const COSTUME_BAR_COLORS = ["green", "red", "purple", "blue"] as const;
export type CostumeBarColor = typeof COSTUME_BAR_COLORS[number];
export const COSTUME_BAR_MIN_SIZE = 60;
export const COSTUME_BAR_MAX_SIZE = 100;
export type CostumeBarPosition = { xPct: number; yPct: number };
export type CostumeBarConfig = { color: CostumeBarColor; size: number; position?: CostumeBarPosition };
export const DEFAULT_COSTUME_BAR_POSITION: CostumeBarPosition = { xPct: .5, yPct: 1 };

/** Anchor within the available viewport travel so resizing never pushes the
 * frame outside the viewport. Fractions are independent of room camera pan. */
export function moveCostumeBar(position: CostumeBarPosition, dx: number, dy: number, travelX: number, travelY: number): CostumeBarPosition {
  const clamp = (value:number) => Math.max(0, Math.min(1, value));
  return {
    xPct: travelX > 1 ? clamp(position.xPct + dx / travelX) : position.xPct,
    yPct: travelY > 1 ? clamp(position.yPct + dy / travelY) : position.yPct,
  };
}
export const DEFAULT_COSTUME_BAR: CostumeBarConfig = { color: "green", size: 95 };

/** The four supplied bars share a 2172×724 canvas. Measured from the inside
 * edges of their gold dividers (including the narrower center compartment).
 * Coordinates are source pixels, not equal-width columns or screen pixels. */
export const COSTUME_BAR_ARTWORK_SIZE = { width: 2172, height: 724 };
export const COSTUME_BAR_SLOT_RECTS = [
  { x: 80, y: 160, width: 390, height: 380 },
  { x: 500, y: 160, width: 384, height: 380 },
  { x: 912, y: 160, width: 351, height: 380 },
  { x: 1293, y: 160, width: 380, height: 380 },
  { x: 1705, y: 160, width: 382, height: 380 },
] as const;

export function parseCostumeBar(value: unknown): CostumeBarConfig | null {
  if (value === undefined) return { ...DEFAULT_COSTUME_BAR }; // older room settings
  if (!value || typeof value !== "object") return null;
  const bar = value as Partial<CostumeBarConfig>;
  if (!bar.color || !COSTUME_BAR_COLORS.includes(bar.color) ||
      typeof bar.size !== "number" || !Number.isFinite(bar.size) ||
      bar.size < COSTUME_BAR_MIN_SIZE || bar.size > COSTUME_BAR_MAX_SIZE) return null;
  if (bar.position !== undefined) {
    const p = bar.position;
    if (!p || typeof p !== "object" || ![p.xPct,p.yPct].every(n => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1)) return null;
    return { color: bar.color, size: bar.size, position: { xPct:p.xPct, yPct:p.yPct } };
  }
  return { color: bar.color, size: bar.size };
}
export type CostumeBedConfig = { imageUrl: string; position: BankerPosition };
export const DEFAULT_COSTUME_BED_POSITION: BankerPosition = { xPct: .23, yPct: .72, size: 170, flipped: false };
export function parseCostumeBed(value: unknown): CostumeBedConfig | null {
  if (!value || typeof value !== "object") return null;
  const bed = value as Partial<CostumeBedConfig>;
  const position = parseBankerPosition(bed.position);
  if (!position || typeof bed.imageUrl !== "string" || !bed.imageUrl.startsWith("/api/media/") ||
    !WORLD_MEDIA_ID.test(bed.imageUrl.slice("/api/media/".length))) return null;
  return { imageUrl: bed.imageUrl, position };
}
export type CostumeShopConfig = { ownerNpcId: string | null; ownerPosition: BankerPosition; bar: CostumeBarConfig; bed?: CostumeBedConfig };
export const DEFAULT_COSTUME_SHOP: CostumeShopConfig = {
  bar: DEFAULT_COSTUME_BAR, ownerNpcId: null, ownerPosition: { xPct: .7, yPct: .38, size: 180, flipped: false },
};
export type CostumeShopView = {
  button: RoomButton;
  owner: { id: string; name: string; imageUrl: string } | null;
  ownerPosition: BankerPosition;
  bar: CostumeBarConfig;
  bed?: CostumeBedConfig;
};
export function parseCostumeShop(value: unknown): CostumeShopConfig | null {
  if (!value || typeof value !== "object") return null;
  const config = value as Partial<CostumeShopConfig>;
  const position = parseBankerPosition(config.ownerPosition);
  const bar = parseCostumeBar(config.bar);
  if (!bar || !position || !(config.ownerNpcId === null || validSceneId(config.ownerNpcId))) return null;
  const bed = config.bed === undefined ? undefined : parseCostumeBed(config.bed);
  if (bed === null) return null;
  return { ownerNpcId: config.ownerNpcId, ownerPosition: position, bar, ...(bed ? {bed} : {}) };
}
export const isSelectPetButton = (id: string) => id === SELECT_PET_BUTTON.id;
export function costumeButtonsValid(buttons: RoomButton[], enabled: boolean) {
  const selected = buttons.find(b => isSelectPetButton(b.id));
  return enabled ? selected?.label === SELECT_PET_BUTTON.label : !selected;
}
export function installCostumeButton(buttons: RoomButton[]): RoomButton[] | null {
  const previous = buttons.find(b => isSelectPetButton(b.id))
    ?? buttons.find(b => b.label.trim().toLowerCase() === "select pet");
  return parseRoomButtons([
    ...buttons.filter(b => b !== previous),
    { ...(previous ?? SELECT_PET_BUTTON), id: SELECT_PET_BUTTON.id, label: SELECT_PET_BUTTON.label },
  ]);
}
