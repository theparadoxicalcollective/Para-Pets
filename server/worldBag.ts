import { createHash } from "node:crypto";
import { asc, eq, like, sql } from "drizzle-orm";
import { gameSettings } from "@shared/schema";
import { isWorldPickup, worldBagItems, type WorldPickup, type WorldOwnedItem } from "@shared/worlds/worldBag";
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

export async function readWorldPickupRecords(db: Pick<typeof database, "select">, userId: string, worldId: string) {
  const rows = await db.select({value:gameSettings.value}).from(gameSettings)
    .where(like(gameSettings.key, prefix(userId, worldId) + "%")).orderBy(asc(gameSettings.key));
  // Preserve collection order instead of reordering the trail by a random pickup ID.
  const pickups = rows.map(row => {
    const pickup: unknown = JSON.parse(row.value);
    if (!isWorldPickup(pickup)) throw new Error("Invalid stored world pickup");
    return pickup;
  });
  pickups.sort((a, b) => (a.collectedAt ?? 0) - (b.collectedAt ?? 0));
  return pickups;
}

const inventoryTables = {
  inventory:sql`user_inventory`, fish:sql`player_fish_inventory`, decor:sql`user_home_decor_inventory`, bundle:sql`user_house_bundles`,
};

/** Stored placements and current chest rewards refer to real ownership rows.
 * Bank custody, sales and consumption remove unavailable items from the bag;
 * a single shared quantity budget avoids counting the same stack twice. */
export async function availableWorldPickups(db: Pick<typeof database,"execute">,userId:string,pickups:readonly WorldPickup[]) {
  const remaining=new Map<string,number>();
  for(const table of Object.keys(inventoryTables) as WorldOwnedItem["table"][]){
    const ids=[...new Set(pickups.flatMap(entry=>entry.owned?.table===table?[entry.owned.id]:[]))];
    if(!ids.length)continue;
    const stack=table==="inventory"||table==="decor";
    const found=await db.execute(sql`SELECT id, ${stack?sql`quantity`:sql`1 AS quantity`} FROM ${inventoryTables[table]}
      WHERE user_id=${userId} AND id IN (${sql.join(ids.map(id=>sql`${id}`),sql`,`)})`);
    for(const row of found.rows)remaining.set(table+":"+row.id,Math.max(0,Number(row.quantity)));
  }
  return pickups.flatMap(entry=>{
    if(!entry.owned)return [entry];
    const key=entry.owned.table+":"+entry.owned.id, available=remaining.get(key)??0;
    const quantity=Math.min(entry.drops[0].quantity,available);
    if(quantity<=0)return [];
    remaining.set(key,available-quantity);
    return [{...entry,drops:[{...entry.drops[0],quantity}]}];
  });
}

export async function ownedWorldBag(db: Pick<typeof database,"execute">,userId:string,pickups:readonly WorldPickup[]) {
  return worldBagItems(await availableWorldPickups(db,userId,pickups));
}

/** Decrement the exact bag receipt, not an unrelated native stack. */
export async function takeWorldBagRecord(tx: Pick<typeof database,"select"|"update"|"delete">,userId:string,worldId:string,pickupId:string) {
  const key=prefix(userId,worldId)+pickupId;
  const [row]=await tx.select({value:gameSettings.value}).from(gameSettings).where(eq(gameSettings.key,key));
  if(!row)return false;
  const pickup:unknown=JSON.parse(row.value);
  if(!isWorldPickup(pickup)||!pickup.owned)throw new Error("Invalid owned world pickup");
  if(pickup.drops[0].quantity===1)await tx.delete(gameSettings).where(eq(gameSettings.key,key));
  else await tx.update(gameSettings).set({value:JSON.stringify({...pickup,drops:[{...pickup.drops[0],quantity:pickup.drops[0].quantity-1}]})}).where(eq(gameSettings.key,key));
  return true;
}

export async function readWorldBag(db: Pick<typeof database,"select"|"execute">,userId:string,worldId:string) {
  return ownedWorldBag(db,userId,await readWorldPickupRecords(db,userId,worldId));
}
