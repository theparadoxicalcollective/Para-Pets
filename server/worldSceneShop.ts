import { and, eq, gte, inArray } from "drizzle-orm";
import { gameSettings, playerClothingDrafts, shopItems, worldLocations, worldSceneAssets, worldScenePlacements } from "@shared/schema";
import { isKnownWorldId } from "@shared/worlds/worldRegistry";
import { canPreviewLockedWorld, effectiveWorldLocked, worldLockKey } from "@shared/worlds/worldAccess";
import { validSceneId, validShopIds } from "@shared/worlds/worldSceneContent";
import { merchandiseFilter, sceneShopImage } from "./sceneShopCatalog";
import { withSceneShopMiniPets } from "./sceneMiniPets";
import type { db as database } from "./db";

type Store = typeof database;
type Viewer = { isAdmin?: boolean; isModerator?: boolean };
type ShopResult = { ok: true; ids: string[] } |
  { ok: false; status: 400 | 403 | 404; message: string };

/** Both preview and checkout resolve exactly the same live, enterable shop.
 * World locks and the building's authored stock are server-owned. */
export async function resolvePlayerWorldShop(db: Store, worldId: unknown, buildingId: unknown, viewer?: Viewer): Promise<ShopResult> {
  if (typeof worldId !== "string" || !isKnownWorldId(worldId) || !validSceneId(buildingId))
    return { ok: false, status: 400, message: "Choose a world shop" };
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

// Match the editor's allowed merchandise categories, exclude unpublished
// clothing and non-merchandise, and never allow a negative coin price.
const stockFilter = (ids: string[]) =>
  and(inArray(shopItems.id, ids), merchandiseFilter("all"), gte(shopItems.price, 0));

export async function readPlayerWorldShopStock(db: Store, ids: string[]) {
  if (!ids.length) return [];
  const rows = await db.select({
    id: shopItems.id, name: shopItems.name, type: shopItems.type,
    imageUrl: sceneShopImage, eggImageUrl: shopItems.eggImageUrl,
    hatchedImageUrl: shopItems.hatchedImageUrl, price: shopItems.price,
    description: shopItems.description, specialType: shopItems.specialType,
  }).from(shopItems).leftJoin(playerClothingDrafts, eq(playerClothingDrafts.shopItemId, shopItems.id))
    .where(stockFilter(ids));
  const byId = new Map(rows.map(row => [row.id, row]));
  return withSceneShopMiniPets(db, ids.flatMap(id => byId.has(id) ? [byId.get(id)!] : []));
}

export async function playerWorldShopSells(db: Store, ids: string[], itemId: string) {
  if (!ids.includes(itemId)) return false;
  const [item] = await db.select({ id: shopItems.id }).from(shopItems)
    .leftJoin(playerClothingDrafts, eq(playerClothingDrafts.shopItemId, shopItems.id))
    .where(stockFilter([itemId])).limit(1);
  return !!item;
}
