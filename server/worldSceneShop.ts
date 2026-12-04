import { attractionSceneDenial } from "./attractionSceneAccess";
import { and, eq } from "drizzle-orm";
import { gameSettings, worldLocations, worldSceneAssets, worldScenePlacements } from "@shared/schema";
import { isWorldSceneId } from "@shared/worlds/worldAttractions";
import { canPreviewLockedWorld, effectiveWorldLocked, worldLockKey } from "@shared/worlds/worldAccess";
import { validSceneId, validShopIds } from "@shared/worlds/worldSceneContent";
import { readLiveCatalogItems } from "./sceneShopCatalog";
import { withSceneShopMiniPets } from "./sceneMiniPets";
import type { db as database } from "./db";

type Store = typeof database;
type Viewer = { isAdmin?: boolean; isModerator?: boolean };
type ShopResult = { ok: true; ids: string[] } |
  { ok: false; status: 400 | 403 | 404; message: string };

/** Both preview and checkout resolve exactly the same live, enterable shop.
 * World locks and the building's authored stock are server-owned. */
export async function resolvePlayerWorldShop(db: Store, worldId: unknown, buildingId: unknown, viewer?: Viewer): Promise<ShopResult> {
  if (typeof worldId !== "string" || !isWorldSceneId(worldId) || !validSceneId(buildingId))
    return { ok: false, status: 400, message: "Choose a world shop" };
  const denial = await attractionSceneDenial(db, worldId, viewer);
  if (denial) return {ok:false,...denial};
  if (!canPreviewLockedWorld(viewer)) {
    const [lock] = await db.select({ value: gameSettings.value }).from(gameSettings)
      .where(eq(gameSettings.key, worldLockKey(worldId))).limit(1);
    if (effectiveWorldLocked(worldId, lock?.value))
      return { ok: false, status: 403, message: "Coming Soon" };
  }
  const [building] = await db.select({
    ids: worldScenePlacements.shopItemIds,
    interior: worldSceneAssets.interiorImageUrl,
    linkedInterior: worldLocations.bgUrl,
  }).from(worldScenePlacements)
    .leftJoin(worldSceneAssets, eq(worldSceneAssets.id, worldScenePlacements.assetId))
    .leftJoin(worldLocations, eq(worldLocations.id, worldScenePlacements.legacyLocationId))
    .where(and(eq(worldScenePlacements.id, buildingId), eq(worldScenePlacements.worldId, worldId),
      eq(worldScenePlacements.kind, "building"), eq(worldScenePlacements.isShop, true))).limit(1);
  if (!building || !(building.interior || building.linkedInterior) || !validShopIds(building.ids))
    return { ok: false, status: 404, message: "Shop building not found" };
  return { ok: true, ids: building.ids };
}

// The same catalog serves the editor, storefront and checkout, including
// the separate home decor and bundle tables.
export async function readPlayerWorldShopStock(db: Store, ids: string[]) {
  const rows = await readLiveCatalogItems(db, ids);
  const byId = new Map(rows.map(row => [row.id, row]));
  return withSceneShopMiniPets(db, ids.flatMap(id => byId.has(id) ? [byId.get(id)!] : []));
}

export async function playerWorldShopSells(db: Store, ids: string[], itemId: string) {
  return ids.includes(itemId) && (await readLiveCatalogItems(db, [itemId])).length === 1;
}
