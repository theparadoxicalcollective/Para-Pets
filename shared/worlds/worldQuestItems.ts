import { z } from "zod";
import { isParkGroundLevel, parkGroundSize, parkExpandedCoordinate } from "../petParkGround";
import type { WorldScenePlacement } from "./worldSceneContent";
import type { SceneShopCatalogItem } from "../sceneShopCatalog";

export const WORLD_QUEST_ITEM_LIMIT = 80;
export const worldQuestItemKey = (worldId: string) => "world-quest-items:" + worldId;
export const worldQuestItemReceipt = (userId: string, id: string) => "world-quest-item-claim:" + userId + ":" + id;
export const worldQuestItemSchema = z.object({
  id: z.string().uuid(), itemId: z.string().min(1).max(100), source: z.enum(["shop", "home_decor"]),
  questKey: z.string().min(1).max(100).nullable(),
  xPct: z.number().min(0).max(1), yPct: z.number().min(0).max(1),
  size: z.number().int().min(1).max(1000), flipped: z.boolean(),
  groundLevel: z.number().refine(isParkGroundLevel),
}).strict();
export type WorldQuestItem = z.infer<typeof worldQuestItemSchema>;
export type WorldQuestItemView = WorldQuestItem & { name: string; imageUrl: string | null; collectible?: boolean };
export type WorldQuestItemScene = { questItems: WorldQuestItemView[] };
export type WorldQuestOption = { key: string; title: string };
export function parseWorldQuestItems(raw?: string | null): WorldQuestItem[] | null {
  try {
    const rows = z.array(worldQuestItemSchema).max(WORLD_QUEST_ITEM_LIMIT).parse(JSON.parse(raw ?? "[]"));
    return new Set(rows.map(row => row.id)).size === rows.length ? rows : null;
  } catch { return null; }
}
export function visibleWorldQuestItems<T extends WorldQuestItem>(items: T[], active: ReadonlySet<string>, claimed: ReadonlySet<string>) {
  return items.filter(item => item.questKey !== null && active.has(item.questKey) && !claimed.has(item.id));
}
export function worldQuestItemView(item: WorldQuestItem, catalog: SceneShopCatalogItem): WorldQuestItemView {
  return {...item, name: catalog.name, imageUrl: catalog.imageUrl};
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
    interiorDarkness:35, interiorNightDarkness:null, decorEffects:[], isWaterSource:false,
    decorSurface:"ground", isShop:false, legacyLocationId:null, shopItemIds:[], shopItemPlacements:[] };
}
