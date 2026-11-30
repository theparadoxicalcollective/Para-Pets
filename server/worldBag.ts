import { createHash } from "node:crypto";
import { asc, like } from "drizzle-orm";
import { gameSettings } from "@shared/schema";
import { isWorldPickup, worldBagItems, type WorldPickup } from "@shared/worlds/worldBag";
import type { db as database } from "./db";

function prefix(userId: string, worldId: string) {
  return "world-bag:" + createHash("sha256").update(JSON.stringify([userId, worldId])).digest("hex") + ":";
}

// Staged for a trusted, authoritative pickup transaction. A stable pickup
// ID makes repeated collection attempts idempotent across devices. The
// caller can distinguish a newly recorded pickup from a duplicate.
export async function recordWorldPickup(tx: Pick<typeof database, "insert">, userId: string, worldId: string, pickup: WorldPickup): Promise<boolean> {
  if (!isWorldPickup(pickup)) throw new Error("Invalid world pickup");
  const inserted = await tx.insert(gameSettings).values({
    key: prefix(userId, worldId) + pickup.id,
    value: JSON.stringify({ ...pickup, collectedAt: Date.now() }),
  }).onConflictDoNothing().returning({ key: gameSettings.key });
  return inserted.length > 0;
}

export async function readWorldBag(db: Pick<typeof database, "select">, userId: string, worldId: string) {
  const rows = await db.select({value:gameSettings.value}).from(gameSettings)
    .where(like(gameSettings.key, prefix(userId, worldId) + "%")).orderBy(asc(gameSettings.key));
  // Preserve collection order instead of reordering the trail by a random pickup ID.
  const pickups = rows.map(row => {
    const pickup: unknown = JSON.parse(row.value);
    if (!isWorldPickup(pickup)) throw new Error("Invalid stored world pickup");
    return pickup;
  });
  pickups.sort((a, b) => (a.collectedAt ?? 0) - (b.collectedAt ?? 0));
  return worldBagItems(pickups);
}
