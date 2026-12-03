import { z } from "zod";
import type { Banker } from "./worldBanks";

export { LONELLE_ADORNMENT_SHOP_QUEST_KEY, LONELLE_ADORNMENT_SHOP_LOCK_MESSAGE as LONELLE_LOCK_MESSAGE } from "./elysianBayou";
export const LONELLE_QUEST_TITLE = "Lost Scarf";
export const LONELLE_STAGES = ["available", "finding", "reward", "tour", "equipped", "complete"] as const;
export type LonelleStage = typeof LONELLE_STAGES[number];
/** An absent or unexpected quest response must not create a quest-log entry. */
export function isLonelleQuestActive(stage: unknown): stage is "finding" | "reward" | "tour" | "equipped" {
  return stage === "finding" || stage === "reward" || stage === "tour" || stage === "equipped";
}
export const lonelleProgressSchema = z.union([
  z.object({stage:z.literal("finding")}).strict(),
  z.object({stage:z.enum(["reward","tour","equipped","complete"]),rewardInventoryId:z.string().min(1),rewardItemId:z.string().min(1),petInventoryId:z.string().min(1).optional()}).strict(),
]);
export type LonelleProgress = z.infer<typeof lonelleProgressSchema>;
export type LonelleItem = {id:string; name:string; imageUrl:string|null};
export type LonelleQuestView = {
  stage:LonelleStage; hasScarf:boolean; scarf:LonelleItem|null;
  reward: (LonelleItem & {inventoryId:string})|null;
  guide:Banker|null; petInventoryId?:string;
};
export function lonelleQuestSetting(userId:string) {return "quest:lonelle-lost-scarf:"+userId;}
export function isLonelleNpc(name:unknown) {
  return typeof name==="string" && name.trim().toLowerCase().split(/\s+/)[0]==="lonelle";
}
export function isLonelleScarf(name:string) {
  return name.trim().toLowerCase().replace(/[’‘]/g,"'")==="lonelle's scarf";
}
export function isFireflyCluster(name:string) {return name.trim().toLowerCase()==="firefly cluster";}
export function lonelleShopAccess(stage:LonelleStage,hasScarf:boolean) {
  return stage!=="available" && (stage!=="finding" || hasScarf);
}
/** Only the authored Bayou adornment shop is the destination. Prefer its
 * configured Lonelle owner; otherwise require the uniquely named shop. */
export function lonelleShopId(shops:readonly {id:string;name:string;ownerName?:string|null}[]):string|null {
  const owned=shops.filter(shop=>isLonelleNpc(shop.ownerName));
  if(owned.length===1)return owned[0].id;
  const named=shops.filter(shop=>/\badornment\s+shop\b/i.test(shop.name));
  return named.length===1?named[0].id:null;
}
