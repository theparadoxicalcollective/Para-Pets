import { and, asc, eq, gt, ilike, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { shopItems, playerClothingDrafts } from "@shared/schema";
import { AVATAR_CLOTHING_UNRELEASED_WORLD } from "@shared/playerClothingAdmin";
import { PLAYER_CLOTHING_CATEGORIES } from "@shared/playerCharacterClothing";
import {
  SCENE_SHOP_CATALOG_PAGE_SIZE, SCENE_SHOP_FILTERS, SCENE_SHOP_ITEM_GROUPS,
  type SceneShopFilter, type SceneShopCatalogPage,
} from "@shared/sceneShopCatalog";
import type { db as database } from "./db";

// Same main artwork preference used by the character wardrobe. Existing
// placed merchandise keeps its legacy image if it has no uploaded shop art.
export const sceneShopImage = sql<string | null>`case when ${shopItems.type} = 'clothing'
  then coalesce(nullif(btrim(${playerClothingDrafts.shopImageUrl}), ''), ${shopItems.imageUrl})
  else ${shopItems.imageUrl} end`;

const ordinaryTypes = Object.values(SCENE_SHOP_ITEM_GROUPS).flatMap(types => [...types]);
const fishingTypes = ["fish", "pole", "bait"];

function clothingMerchandise() {
  // Free clothing is already unlocked in character creation. Require the
  // complete published design and a dedicated whole-item shop/reward image,
  // never the fallback fitted segment stored on older catalog entries.
  return and(eq(shopItems.type, "clothing"),
    eq(shopItems.worldId, AVATAR_CLOTHING_UNRELEASED_WORLD),
    gt(shopItems.price, 0),
    eq(playerClothingDrafts.universal, true),
    isNull(playerClothingDrafts.deletedAt),
    isNotNull(playerClothingDrafts.publishedAt),
    inArray(playerClothingDrafts.publishedCategory, [...PLAYER_CLOTHING_CATEGORIES]),
    sql`case when jsonb_typeof(${playerClothingDrafts.publishedSegments}) = 'array'
      then jsonb_array_length(${playerClothingDrafts.publishedSegments}) > 0 else false end`,
    sql`nullif(btrim(${playerClothingDrafts.shopImageUrl}), '') is not null`);
}

export function merchandiseFilter(filter: SceneShopFilter) {
  if (filter === "clothing") return clothingMerchandise();
  if (filter === "fish" || filter === "pole" || filter === "bait") {
    return or(eq(shopItems.type, filter),
      and(eq(shopItems.type, "fishing"), eq(shopItems.fishingType, filter)));
  }
  if (filter === "all") return or(
    inArray(shopItems.type, [...ordinaryTypes, ...fishingTypes]),
    and(eq(shopItems.type, "fishing"), inArray(shopItems.fishingType, fishingTypes)),
    clothingMerchandise(),
  );
  return inArray(shopItems.type, [...SCENE_SHOP_ITEM_GROUPS[filter]]);
}

export function parseSceneShopCatalogQuery(query: { q?: unknown; type?: unknown; page?: unknown }) {
  const search = typeof query.q === "string" ? query.q.trim().slice(0, 75) : "";
  const filter = SCENE_SHOP_FILTERS.find(option => option.type === query.type)?.type ?? "all";
  const rawPage = typeof query.page === "string" && /^\d+$/.test(query.page) ? Number(query.page) : 0;
  const page = Number.isSafeInteger(rawPage) && rawPage <= 100_000 ? rawPage : 0;
  return { search, filter, page };
}

/** Filter before paging. Only send a small page of artwork while a shop
 * editor is open, with stable ordering even for duplicate item names. */
export async function readSceneShopCatalog(db: typeof database, query: {
  q?: unknown; type?: unknown; page?: unknown;
}): Promise<SceneShopCatalogPage> {
  const { search, filter, page } = parseSceneShopCatalogQuery(query);
  // Treat wildcard characters typed in a name as literal characters.
  const escaped = search.replace(/[\\%_]/g, char => "\\" + char);
  const items = await db.select({
    id: shopItems.id, name: shopItems.name, type: shopItems.type, fishingType: shopItems.fishingType,
    price: shopItems.price, imageUrl: sceneShopImage,
    eggImageUrl: shopItems.eggImageUrl, hatchedImageUrl: shopItems.hatchedImageUrl,
  }).from(shopItems).leftJoin(playerClothingDrafts, eq(playerClothingDrafts.shopItemId, shopItems.id))
    .where(and(merchandiseFilter(filter), search ? ilike(shopItems.name, "%" + escaped + "%") : undefined))
    .orderBy(asc(shopItems.name), asc(shopItems.id))
    .limit(SCENE_SHOP_CATALOG_PAGE_SIZE + 1).offset(page * SCENE_SHOP_CATALOG_PAGE_SIZE);
  return { items: items.slice(0, SCENE_SHOP_CATALOG_PAGE_SIZE), hasMore: items.length > SCENE_SHOP_CATALOG_PAGE_SIZE };
}
