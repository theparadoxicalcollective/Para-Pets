import { createHash } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { gameSettings } from "@shared/schema";
import { defaultHolidayEvent, holidayEventSchema, holidayEventKey, holidayEventStatus,
  holidayEntrance, type HolidayEvent, type HolidayEventView, type HolidayEntrance, type HolidayRewardView } from "@shared/worlds/holidayEvent";
import { attractionSceneId, parseAttractionSceneId } from "@shared/worlds/worldAttractions";
import { sceneShopItemArt } from "@shared/sceneShopCatalog";
import { catalogBanker } from "./worldBanks";
import { readLiveCatalogItems } from "./sceneShopCatalog";
import type { db as database } from "./db";

type Db = typeof database;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type ReadDb = Pick<Db, "select">;
export function parseHolidayEvent(value?: string): HolidayEvent {
  return value === undefined ? defaultHolidayEvent() : holidayEventSchema.parse(JSON.parse(value));
}
export async function readHolidayEvent(db: ReadDb, sceneId: string): Promise<HolidayEvent> {
  if (!parseAttractionSceneId(sceneId)) return defaultHolidayEvent();
  const [row] = await db.select({value: gameSettings.value}).from(gameSettings).where(eq(gameSettings.key, holidayEventKey(sceneId))).limit(1);
  return parseHolidayEvent(row?.value);
}
export async function loadHolidayEntrances(db: ReadDb, parent: string, ids: string[]): Promise<Map<string, HolidayEntrance>> {
  const keys = new Map(ids.flatMap(id => {
    const scene = attractionSceneId(parent, id);
    return scene ? [[holidayEventKey(scene), id] as const] : [];
  }));
  const result = new Map<string, HolidayEntrance>();
  if (!keys.size) return result;
  const rows = await db.select({key: gameSettings.key, value: gameSettings.value}).from(gameSettings).where(inArray(gameSettings.key, [...keys.keys()]));
  for (const row of rows) {
    try {
      const entrance = holidayEntrance(parseHolidayEvent(row.value));
      if (entrance) result.set(keys.get(row.key)!, entrance);
    } catch (error) {
      // One damaged event must not take down its parent world or open its gate.
      console.error("[holiday-event] invalid saved entrance", row.key, error);
      result.set(keys.get(row.key)!, {status:"locked",endsAt:null});
    }
  }
  return result;
}
export const holidayBalanceKey = (scene: string, run: string, user: string) =>
  "holiday-balance:" + createHash("sha256").update(JSON.stringify([scene, run, user])).digest("hex");
export async function readHolidayBalance(db: ReadDb, scene: string, run: string, user: string) {
  const [row] = await db.select({value: gameSettings.value}).from(gameSettings).where(eq(gameSettings.key, holidayBalanceKey(scene, run, user))).limit(1);
  const balance = row ? Number(row.value) : 0;
  if (!Number.isSafeInteger(balance) || balance < 0) throw new Error("Invalid event balance");
  return balance;
}
export async function changeHolidayBalance(tx: Tx, scene: string, run: string, user: string, delta: number, expiresAt: number) {
  // Shared lock for event spending and combat earnings; no client balance or price.
  const key = holidayBalanceKey(scene, run, user);
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${key}))`);
  const current = await readHolidayBalance(tx, scene, run, user);
  if (Date.now() >= expiresAt) return null;
  const next = current + delta;
  if (!Number.isSafeInteger(next) || next < 0) return null;
  await tx.insert(gameSettings).values({key, value: String(next)}).onConflictDoUpdate({target: gameSettings.key, set: {value: String(next)}});
  return next;
}
export async function holidayNpc(db: ReadDb, id: string | null) {
  return id ? catalogBanker(db,id) : null;
}
export async function holidayRewards(db: Pick<Db,"execute">, event: HolidayEvent): Promise<HolidayRewardView[]> {
  const items = await readLiveCatalogItems(db, event.rewards.flatMap(r => r ? [r.itemId] : []), "drop");
  return event.rewards.flatMap((reward, slot) => {
    const item = reward && items.find(i => i.id === reward.itemId && i.source === reward.source);
    return reward && item && sceneShopItemArt(item) ? [{...reward, slot, item}] : [];
  });
}
export async function holidayEventView(db: Pick<Db,"select"|"execute">, scene: string, event: HolidayEvent, user: string): Promise<HolidayEventView | null> {
  if (holidayEventStatus(event) !== "live" || !event.run || !event.currencyImage || !event.shopImage) return null;
  const [npc, rewards, balance] = await Promise.all([
    holidayNpc(db,event.npcId), holidayRewards(db,event), readHolidayBalance(db,scene,event.run.id,user),
  ]);
  // A deleted NPC must not strand the event or prevent already-earned rewards.
  return { runId: event.run.id, expiresAt: event.run.endsAt, serverNow: Date.now(), balance,
    currencyImage: event.currencyImage, shopImage: event.shopImage,
    npc: npc ?? {id:"",name:"Holiday Event",imageUrl:"",phases:{}}, rewards };
}
