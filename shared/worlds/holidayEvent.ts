import { z } from "zod";
import type { SceneShopCatalogItem } from "../sceneShopCatalog";

export const HOLIDAY_REWARD_SLOTS = 12;
export const HOLIDAY_DAY_MS = 86_400_000;
export const HOLIDAY_ENDED_MESSAGE = "This event has ended";
export const holidayEventKey = (sceneId: string) => "holiday-event:" + sceneId;
const reference = z.object({
  itemId: z.string().min(1).max(128),
  source: z.enum(["shop", "home_decor", "home_bundle"]),
  price: z.number().int().min(1).max(1_000_000_000),
}).strict();
export const holidayEventDraftSchema = z.object({
  enabled: z.boolean(),
  days: z.number().int().min(1).max(365),
  npcId: z.string().min(1).max(128).nullable(),
  rewards: z.array(reference.nullable()).length(HOLIDAY_REWARD_SLOTS),
}).strict();
export const holidayEventSchema = holidayEventDraftSchema.extend({
  revision: z.number().int().nonnegative(),
  currencyImage: z.string().nullable(),
  shopImage: z.string().nullable(),
  run: z.object({ id: z.string().uuid(), startedAt: z.number().int().nonnegative(), endsAt: z.number().int().positive() }).nullable(),
});
export type HolidayEventDraft = z.infer<typeof holidayEventDraftSchema>;
export type HolidayEvent = z.infer<typeof holidayEventSchema>;
export type HolidayReward = z.infer<typeof reference>;
export type HolidayEventStatus = "locked" | "live" | "ended";
export type HolidayEntrance = { status: HolidayEventStatus; endsAt: number | null };
export type HolidayRewardView = HolidayReward & { slot: number; item: SceneShopCatalogItem };
export type HolidayEventView = {
  runId: string; expiresAt: number; serverNow: number; balance: number;
  currencyImage: string; shopImage: string;
  npc: import("./worldBanks").Banker;
  rewards: HolidayRewardView[];
};
export const defaultHolidayEvent = (): HolidayEvent => ({
  enabled: false, days: 7, npcId: null, rewards: Array.from({length: HOLIDAY_REWARD_SLOTS}, () => null),
  currencyImage: null, shopImage: null, revision: 0, run: null,
});
export function holidayEventStatus(event: HolidayEvent, now = Date.now()): HolidayEventStatus | null {
  if (!event.enabled) return null;
  if (!event.run) return "locked";
  return now >= event.run.endsAt ? "ended" : "live";
}
export function holidayEntrance(event: HolidayEvent, now = Date.now()): HolidayEntrance | undefined {
  const status = holidayEventStatus(event, now);
  return status ? { status, endsAt: event.run?.endsAt ?? null } : undefined;
}
export function entranceStatus(entrance: HolidayEntrance | undefined, now = Date.now()): HolidayEventStatus | null {
  if (!entrance) return null;
  return entrance.status === "live" && entrance.endsAt !== null && now >= entrance.endsAt ? "ended" : entrance.status;
}
export function startHolidayEvent(event: HolidayEvent, id: string, now: number): HolidayEvent {
  if (!event.enabled || holidayEventStatus(event, now) === "live" || !event.currencyImage || !event.shopImage ||
      !event.npcId || !event.rewards.some(Boolean)) throw new Error("Set the event artwork, NPC, days and at least one reward before unlocking.");
  return { ...event, revision: event.revision + 1, run: { id, startedAt: now, endsAt: now + event.days * HOLIDAY_DAY_MS } };
}
