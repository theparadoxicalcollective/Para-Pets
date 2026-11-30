import { createHash } from "node:crypto";
import { asc, like } from "drizzle-orm";
import { gameSettings } from "@shared/schema";
import { worldBagItems, type WorldPickup } from "@shared/worlds/worldBag";
import type { db as database } from "./db";

function prefix(userId: string, worldId: string) {
  return "world-bag:" + createHash("sha256").update(JSON.stringify([userId, worldId])).digest("hex") + ":";
}

// Call inside the authoritative monster pickup transaction. A stable pickup
// ID makes repeated collection attempts idempotent across devices.
export async function recordWorldPickup(tx: Pick<typeof database, "insert">, userId: string, worldId: string, pickup: WorldPickup) {
  if (!pickup.id || pickup.drops.some(drop => !Number.isSafeInteger(drop.quantity) || drop.quantity < 1))
    throw new Error("Invalid world pickup");
  await tx.insert(gameSettings).values({key:prefix(userId, worldId) + pickup.id, value:JSON.stringify({...pickup, collectedAt: Date.now()})}).onConflictDoNothing();
}

export async function readWorldBag(db: Pick<typeof database, "select">, userId: string, worldId: string) {
  const rows = await db.select({value:gameSettings.value}).from(gameSettings)
    .where(like(gameSettings.key, prefix(userId, worldId) + "%")).orderBy(asc(gameSettings.key));
  // Preserve collection order instead of reordering the trail by a random pickup ID.
  const pickups = rows.map(row => JSON.parse(row.value) as WorldPickup);
  pickups.sort((a, b) => (a.collectedAt ?? 0) - (b.collectedAt ?? 0));
  return worldBagItems(pickups);
}
