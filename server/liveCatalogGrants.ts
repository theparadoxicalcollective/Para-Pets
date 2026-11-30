import { baseGardenToolKind } from "@shared/garden";
import { sql } from "drizzle-orm";
import type { db as database } from "./db";
export class CatalogItemAlreadyOwnedError extends Error {}
import type { LiveCatalogItem } from "./sceneShopCatalog";

type Tx = Parameters<Parameters<typeof database.transaction>[0]>[0];

/** Catalog references must be resolved on the server before calling this
 * function. Deliver to the native ownership table, never a fake shop SKU. */
export async function grantLiveCatalogItem(tx: Tx, userId: string, item: LiveCatalogItem, quantity = 1,
  rejectOwnedBundle = false) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) throw new Error("Invalid item quantity");
  // Same account lock as checkout/home grants: keep one-per-kind equipment
  // and native inventory operations serialized with other acquisition paths.
  await tx.execute(sql`SELECT id FROM users WHERE id=${userId} FOR UPDATE`);
  if (item.source === "home_bundle") {
    if (quantity !== 1) throw new Error("Homes are awarded individually");
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${userId}), hashtext(${item.id}))`);
    const owned = await tx.execute(sql`SELECT id FROM user_house_bundles WHERE user_id=${userId} AND bundle_id=${item.id} LIMIT 1`);
    if (owned.rows.length) {
      if (rejectOwnedBundle) throw new CatalogItemAlreadyOwnedError("You already own this home bundle");
      return owned.rows[0];
    }
    const inserted = await tx.execute(sql`INSERT INTO user_house_bundles(user_id,bundle_id)
      SELECT ${userId},id FROM house_bundles WHERE id=${item.id} RETURNING *`);
    if (!inserted.rows.length) throw new Error("Home bundle is no longer available");
    const {grantHouseBundleIncludedItemsInTransaction} = await import("./housing/bundleContents");
    await grantHouseBundleIncludedItemsInTransaction(tx, userId, item.id);
    return inserted.rows[0];
  }
  if (item.source === "home_decor") {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${userId}), hashtext(${item.id}))`);
    const existing = await tx.execute(sql`SELECT id FROM user_home_decor_inventory
      WHERE user_id=${userId} AND decor_item_id=${item.id} ORDER BY id LIMIT 1 FOR UPDATE`);
    const result = existing.rows.length
      ? await tx.execute(sql`UPDATE user_home_decor_inventory SET quantity=quantity+${quantity}
          WHERE id=${String(existing.rows[0].id)} RETURNING *`)
      : await tx.execute(sql`INSERT INTO user_home_decor_inventory(user_id,decor_item_id,quantity)
          SELECT ${userId},id,${quantity} FROM home_decor_items WHERE id=${item.id} RETURNING *`);
    if (!result.rows.length) throw new Error("Home decor is no longer available");
    return result.rows[0];
  }
  if (item.type === "fish" || item.fishingType === "fish") {
    const result = await tx.execute(sql`INSERT INTO player_fish_inventory(user_id,shop_item_id)
      SELECT ${userId},id FROM shop_items, generate_series(1,${quantity}::int) WHERE id=${item.id} RETURNING *`);
    if (!result.rows.length) throw new Error("Fish is no longer available");
    return result.rows[0];
  }
  const baseTool=baseGardenToolKind(item);
  if(baseTool){
    const existing=await tx.execute(sql`SELECT i.* FROM user_inventory i JOIN shop_items s ON s.id=i.shop_item_id
      WHERE i.user_id=${userId} AND i.quantity>0 AND s.type='garden_tool' AND s.special_type=${baseTool} LIMIT 1`);
    if(existing.rows.length)return existing.rows[0];
  }
  const result = await tx.execute(sql`INSERT INTO user_inventory(user_id,shop_item_id,quantity,hatch_started_at,pole_uses_left,garden_water_left)
    SELECT ${userId},id,CASE WHEN type IN ('pet','pet_egg') OR fishing_type='pole' THEN 1 ELSE ${quantity} END,
      CASE WHEN type IN ('pet','pet_egg') THEN now() ELSE NULL END,
      CASE WHEN fishing_type='pole' THEN pole_max_uses ELSE NULL END,
      CASE WHEN special_type='watering_pail' OR is_refillable THEN 100 ELSE NULL END
    FROM shop_items WHERE id=${item.id} RETURNING *`);
  if (!result.rows.length) throw new Error("Item is no longer available");
  return result.rows[0];
}
