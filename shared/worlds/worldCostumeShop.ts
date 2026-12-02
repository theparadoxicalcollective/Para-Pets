import { parseBankerPosition, type BankerPosition } from "./worldBanks";
import { validSceneId } from "./worldSceneContent";
import { parseRoomButtons, type RoomButton } from "./worldRoomButtons";

export const SELECT_PET_BUTTON: RoomButton = {
  id: "c0000000-0000-4000-8000-000000000001", label: "Select Pet",
  x: .35, y: .58, width: .30, height: .12,
};
export type CostumeShopConfig = { ownerNpcId: string | null; ownerPosition: BankerPosition };
export const DEFAULT_COSTUME_SHOP: CostumeShopConfig = {
  ownerNpcId: null, ownerPosition: { xPct: .7, yPct: .38, size: 180, flipped: false },
};
export type CostumeShopView = {
  button: RoomButton;
  owner: { id: string; name: string; imageUrl: string } | null;
  ownerPosition: BankerPosition;
};
export function parseCostumeShop(value: unknown): CostumeShopConfig | null {
  if (!value || typeof value !== "object") return null;
  const config = value as Partial<CostumeShopConfig>;
  const position = parseBankerPosition(config.ownerPosition);
  if (!position || !(config.ownerNpcId === null || validSceneId(config.ownerNpcId))) return null;
  return { ownerNpcId: config.ownerNpcId, ownerPosition: position };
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
