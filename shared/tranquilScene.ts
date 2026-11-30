import type { SceneMiniPet } from "./miniPet";
import { isParkEffect, isValidParkLightColor, type ParkEffectType } from "./petParkEffects";
import { HOUSE_INTERIOR_DARKNESS_MAX, HOUSE_INTERIOR_DARKNESS_MIN } from "./housing";
import { validPosition, validSize, validWorldSceneRotation } from "./worlds/worldSceneContent";
import { validSwimAreas, type WorldSwimArea, type WorldSwimScene } from "./worlds/worldSwimAreas";

export const TRANQUIL_SCENE_LIMIT = 24;
export const TRANQUIL_ITEM_LIMIT = 120;
export const TRANQUIL_GROUND_LEVEL = 1;
export const tranquilId = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);
export const tranquilName = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0 && value.trim().length <= 80;

type Transform = { id: string; xPct: number; yPct: number; size: number; rotation: number; flipped: boolean };
export type TranquilItem = Transform & (
  | { kind: "decor"; name: string; assetId: null; effectType: null; effectColor: null }
  | { kind: "mini_pet"; name: string; assetId: string; effectType: null; effectColor: null }
  | { kind: "effect"; name: string; assetId: null; effectType: ParkEffectType; effectColor: string | null }
);
export type TranquilSceneRecord = {
  id: string; name: string; aspect: number; revision: number; updatedAt: string;
  darkness: number; items: TranquilItem[]; swimAreas: WorldSwimArea[];
};
export type TranquilScene = TranquilSceneRecord & WorldSwimScene & { miniPets: SceneMiniPet[] };
export type TranquilSummary = Pick<TranquilSceneRecord, "id" | "name" | "aspect" | "updatedAt">;
export const TRANQUIL_ROOT = "/api/admin/tranquil/scenes";
export const tranquilArtworkUrl = (id: string, artwork: string = "background") => `${TRANQUIL_ROOT}/${id}/artwork/${artwork}`;

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
export function parseTranquilItems(value: unknown): TranquilItem[] | null {
  if (!Array.isArray(value) || value.length > TRANQUIL_ITEM_LIMIT) return null;
  const items: TranquilItem[] = [], ids = new Set<string>();
  for (const item of value) {
    if (!record(item) || !tranquilId(item.id) || ids.has(item.id) || !tranquilName(item.name) ||
      !validPosition(item.xPct) || !validPosition(item.yPct) || !validSize(item.size) ||
      !validWorldSceneRotation(item.rotation) || typeof item.flipped !== "boolean") return null;
    const base = {id:item.id, name:item.name.trim(), xPct:item.xPct, yPct:item.yPct, size:item.size, rotation:item.rotation, flipped:item.flipped};
    if (item.kind === "effect" && item.assetId === null && isParkEffect(item.effectType) &&
      (item.effectColor === null || ((item.effectType === "lamp_light" || item.effectType === "colored_light") && isValidParkLightColor(item.effectColor)))) {
      items.push({...base, kind:"effect", assetId:null, effectType:item.effectType, effectColor:item.effectColor});
    } else if (item.kind === "mini_pet" && tranquilId(item.assetId) && item.effectType === null && item.effectColor === null) {
      items.push({...base, kind:"mini_pet", assetId:item.assetId, effectType:null, effectColor:null});
    } else if (item.kind === "decor" && item.assetId === null && item.effectType === null && item.effectColor === null) {
      items.push({...base, kind:"decor", assetId:null, effectType:null, effectColor:null});
    } else return null;
    ids.add(item.id);
  }
  return items;
}
export function validTranquilDarkness(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= HOUSE_INTERIOR_DARKNESS_MIN && value <= HOUSE_INTERIOR_DARKNESS_MAX;
}
export function parseTranquilAreas(value: unknown): WorldSwimArea[] | null {
  if (!validSwimAreas(value) || value.some(a => a.buildingId !== null || a.groundLevel !== TRANQUIL_GROUND_LEVEL)) return null;
  return value.map(({id,buildingId,groundLevel,x,y,width,height,corners,fish}) => ({
    id,buildingId,groundLevel,x,y,width,height,
    ...(corners && {corners:corners.map(({x,y})=>({x,y})) as WorldSwimArea["corners"]}),
    fish:fish.map(({id,fishId,x,y})=>({id,fishId,x,y})),
  }));
}
/** Private decor can only be added by the upload endpoint, never by referencing
 * another scene's IDs. Existing immutable artwork IDs may move or be removed. */
export function tranquilDecorChangesValid(before: readonly TranquilItem[], after: readonly TranquilItem[]) {
  const old = new Map(before.map(i => [i.id,i.kind]));
  return after.every(i => i.kind === "decor" ? old.get(i.id) === "decor" : old.get(i.id) !== "decor");
}
