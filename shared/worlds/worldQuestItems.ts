import { z } from "zod";
import { isParkGroundLevel, parkGroundSize, parkExpandedCoordinate } from "../petParkGround";
import type { WorldScenePlacement } from "./worldSceneContent";
import { sceneShopItemArt, type SceneShopCatalogItem } from "../sceneShopCatalog";
import { isValidParkDecorEffects, type ParkDecorEffect } from "../petParkDecorEffects";
import { playerCharacterPartTypeSchema } from "../playerCharacter";
import { worldDistance } from "./worldExplorationCombat";

const pickupRotationSchema = z.number().finite().min(-180).max(180);
const pickupPositionSchema = z.object({
  xPct: z.number().finite().min(0).max(100),
  yPct: z.number().finite().min(0).max(100),
});
export const pickupFitSchema = pickupPositionSchema.extend({
  partType: playerCharacterPartTypeSchema,
  widthPct: z.number().finite().min(2).max(150),
  rotationDeg: pickupRotationSchema.optional(),
  holdOut: z.boolean().optional(),
  // In the held-out pose, coordinates refer to the already-posed character
  // canvas (before the shared body squash). Old fits keep their arm-relative
  // position until an admin explicitly adjusts this pose.
  carryPose: pickupPositionSchema.extend({rotationDeg: pickupRotationSchema}).strict().optional(),
}).strict();
export type PickupFit = z.infer<typeof pickupFitSchema>;
export const DEFAULT_PICKUP_FIT: PickupFit = {partType:"right_arm",xPct:72,yPct:67,widthPct:24};
export const pickupFitKey = (source: string, id: string) => "world-pickup-fit:" + source + ":" + id;
export const WORLD_PICKUP_RADIUS = 75;
export type CarriedPickup = {imageUrl:string|null; name:string; fit:PickupFit; decorEffects?:ParkDecorEffect[]; flipped?:boolean};
export type PickupFitOption = CarriedPickup & {itemId:string;source:WorldQuestItem["source"];worldIds:string[]};
export function pickupHoldingArm(pickup?: CarriedPickup | null) {
  if (!pickup) return null;
  if (pickup.decorEffects?.some(effect=>effect.type==="lamp_light"))
    return pickup.fit.partType==="left_arm" ? "left_arm" : "right_arm";
  return pickup.fit.holdOut && (pickup.fit.partType==="left_arm" || pickup.fit.partType==="right_arm")
    ? pickup.fit.partType : null;
}
export function pickupReachable(point:{x:number;y:number}, item: Pick<WorldQuestItem,"xPct"|"yPct"|"size">, size:{width:number;height:number}) {
  return worldDistance(point, {x:item.xPct,y:item.yPct}, size) <= WORLD_PICKUP_RADIUS + Math.min(60,item.size*.25);
}
export function nearestWorldPickup<T extends WorldQuestItemView>(point:{x:number;y:number}, items:readonly T[], size:{width:number;height:number}) {
  let nearest:T|undefined, best=Infinity;
  for(const item of items) {
    if(!item.collectible)continue;
    const distance=worldDistance(point,{x:item.xPct,y:item.yPct},size);
    if(distance<best&&distance<=WORLD_PICKUP_RADIUS+Math.min(60,item.size*.25)){
      nearest=item;best=distance;
    }
  }
  return nearest;
}


export const WORLD_QUEST_ITEM_LIMIT = 80;
export const worldQuestItemKey = (worldId: string) => "world-quest-items:" + worldId;
export const worldQuestItemReceipt = (userId: string, id: string) => "world-quest-item-claim:" + userId + ":" + id;
export const worldQuestItemSchema = z.object({
  id: z.string().uuid(), itemId: z.string().min(1).max(100), source: z.enum(["shop", "home_decor", "home_bundle"]),
  questKey: z.string().min(1).max(100).nullable(),
  pickup: z.literal(true).optional(),
  decorEffects: z.custom<ParkDecorEffect[]>(isValidParkDecorEffects).optional(),
  xPct: z.number().min(0).max(1), yPct: z.number().min(0).max(1),
  size: z.number().int().min(1).max(1000), flipped: z.boolean(),
  groundLevel: z.number().refine(isParkGroundLevel),
}).strict();
export type WorldQuestItem = z.infer<typeof worldQuestItemSchema>;
export type WorldQuestItemView = WorldQuestItem & { name: string; imageUrl: string | null; collectible?: boolean; temporary?: boolean; fit?: PickupFit };
export const heldWorldPickupSchema = worldQuestItemSchema.extend({
  holdId: z.string().uuid(), name:z.string(), imageUrl:z.string().nullable(), fit:pickupFitSchema,
});
export type WorldHeldPickup = z.infer<typeof heldWorldPickupSchema>;
export type WorldQuestItemScene = { questItems: WorldQuestItemView[]; carriedPickup?: WorldHeldPickup | null };
export const worldHeldPickupKey = (userId:string,worldId:string) => "world-held-pickup:"+userId+":"+worldId;
export type WorldQuestOption = { key: string; title: string };
export function parseWorldQuestItems(raw?: string | null): WorldQuestItem[] | null {
  try {
    const rows = z.array(worldQuestItemSchema).max(WORLD_QUEST_ITEM_LIMIT).parse(JSON.parse(raw ?? "[]"));
    return new Set(rows.map(row => row.id)).size === rows.length ? rows : null;
  } catch { return null; }
}
export function visibleWorldQuestItems<T extends WorldQuestItem>(items: T[], active: ReadonlySet<string>, claimed: ReadonlySet<string>) {
  return items.filter(item => (item.questKey !== null ? active.has(item.questKey) : item.pickup === true) && !claimed.has(item.id));
}
export function worldQuestItemView(item: WorldQuestItem, catalog: SceneShopCatalogItem): WorldQuestItemView {
  return {...item, name: catalog.name, imageUrl: sceneShopItemArt(catalog)};
}
export function reprojectWorldQuestItem<T extends WorldQuestItem>(item: T, groundLevel: number): T {
  if (item.groundLevel === groundLevel) return item;
  const before = parkGroundSize(item.groundLevel), after = parkGroundSize(groundLevel);
  return {...item, xPct: Math.max(0,Math.min(1,parkExpandedCoordinate(item.xPct, before.width, after.width))),
    yPct: Math.max(0,Math.min(1,parkExpandedCoordinate(item.yPct, before.height, after.height))), groundLevel};
}
export function worldQuestItemPlacementView(item: WorldQuestItemView, worldId: string, groundLevel: number): WorldScenePlacement {
  const p = reprojectWorldQuestItem(item, groundLevel);
  return { id:p.id, worldId, kind:"quest_item", questItem:p, xPct:p.xPct, yPct:p.yPct, size:p.size, flipped:p.flipped,
    npcId:null, assetId:null, effectType:null, effectColor:null, terrainKey:null, layer:0,
    interiorDarkness:35, interiorNightDarkness:null, decorEffects:p.decorEffects ?? [], isWaterSource:false,
    decorSurface:"ground", isShop:false, legacyLocationId:null, shopItemIds:[], shopItemPlacements:[] };
}
