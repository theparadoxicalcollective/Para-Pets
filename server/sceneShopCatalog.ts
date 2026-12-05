import { and, eq, gt, gte, ilike, inArray, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import { shopItems, playerClothingDrafts, homeDecorItems, houseBundles } from "@shared/schema";
import { AVATAR_CLOTHING_UNRELEASED_WORLD } from "@shared/playerClothingAdmin";
import { PLAYER_CLOTHING_CATEGORIES } from "@shared/playerCharacterClothing";
import {
  SCENE_SHOP_CATALOG_PAGE_SIZE, SCENE_SHOP_FILTERS, SCENE_SHOP_ITEM_GROUPS,
  type SceneShopFilter, type SceneShopCatalogPage, type SceneShopCatalogItem, type GameCatalogPurpose, type GameCatalogSource,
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

export type LiveCatalogItem = SceneShopCatalogItem & {
  source: GameCatalogSource; description: string | null; specialType: string | null;
  starRarity: number | null; clearingSlot: string | null; atkBoost: number | null; defBoost: number | null; healthBoost: number | null; homeEffect?:string|null; homeEffectX?:number; homeEffectY?:number; homeEffectSize?:number;
};
type Executor = Pick<typeof database, "execute">;
const questTypes = ["decor", "home_decor", "object", "home_object", "edibles", "edible", "costume", "adornment", "accessory", "gift"];
const homeSourceFor = (purpose: GameCatalogPurpose, filter: SceneShopFilter) => ({
  decor: filter === "all" || filter === "decor",
  bundle: purpose !== "quest" && (filter === "all" || filter === "home_bundle"),
});

/** Read the real item sources in one ordered union before paging. Home
 * products are not shop_items SKUs, and must keep their original IDs. */
function liveCatalogQuery(purpose: GameCatalogPurpose, filter: SceneShopFilter, search: string, ids?: string[]): SQL {
  const escaped = search.replace(/[\\%_]/g, char => "\\" + char);
  const term = "%" + escaped + "%";
  const shopFilter = purpose === "pickup" && filter === "all" ? sql`true` : purpose === "quest"
    ? and(inArray(shopItems.type, questTypes), merchandiseFilter(filter))
    : purpose === "drop" && filter === "all"
      ? or(merchandiseFilter("all"), eq(shopItems.type, "garden_fruit"))
      : merchandiseFilter(filter);
  const shopWhere = and(shopFilter, purpose === "shop" ? gte(shopItems.price, 0) : undefined,
    ids ? inArray(shopItems.id, ids) : undefined, search ? ilike(shopItems.name, term) : undefined);
  // Only pickup placement needs native Home lamp metadata. Keep the
  // established shop, quest and combat-drop projections independent of it.
  const pickupEffects = (table: typeof shopItems | typeof homeDecorItems) => purpose === "pickup"
    ? sql`, ${table.homeEffect} AS "homeEffect", ${table.homeEffectX} AS "homeEffectX", ${table.homeEffectY} AS "homeEffectY", ${table.homeEffectSize} AS "homeEffectSize"`
    : sql``;
  const noPickupEffects = purpose === "pickup"
    ? sql`, NULL::text AS "homeEffect", NULL::real AS "homeEffectX", NULL::real AS "homeEffectY", NULL::int AS "homeEffectSize"`
    : sql``;
  const queries = [sql`SELECT ${shopItems.id} AS id, ${shopItems.name} AS name,
      ${shopItems.type} AS type, ${shopItems.price} AS price, ${shopItems.fishingType} AS "fishingType",
      ${sceneShopImage} AS "imageUrl", ${shopItems.eggImageUrl} AS "eggImageUrl",
      ${shopItems.hatchedImageUrl} AS "hatchedImageUrl", ${shopItems.rarity} AS rarity, ${shopItems.description} AS description,
      ${shopItems.specialType} AS "specialType", ${shopItems.starRarity} AS "starRarity",
      ${shopItems.clearingSlot} AS "clearingSlot", ${shopItems.atkBoost} AS "atkBoost",
      ${shopItems.defBoost} AS "defBoost", ${shopItems.healthBoost} AS "healthBoost", 'shop'::text AS source${pickupEffects(shopItems)}
    FROM ${shopItems} LEFT JOIN ${playerClothingDrafts} ON ${playerClothingDrafts.shopItemId} = ${shopItems.id}
    WHERE ${shopWhere}`];
  const home = homeSourceFor(purpose, filter);
  if (home.decor) queries.push(sql`SELECT ${homeDecorItems.id} AS id, ${homeDecorItems.name} AS name,
      'home_decor'::text AS type, ${homeDecorItems.price} AS price, NULL::text AS "fishingType",
      ${homeDecorItems.imageUrl} AS "imageUrl", NULL::text AS "eggImageUrl", NULL::text AS "hatchedImageUrl", NULL::int AS rarity,
      NULL::text AS description, NULL::text AS "specialType", NULL::int AS "starRarity", NULL::text AS "clearingSlot",
      NULL::int AS "atkBoost", NULL::int AS "defBoost", NULL::int AS "healthBoost", 'home_decor'::text AS source${pickupEffects(homeDecorItems)}
    FROM ${homeDecorItems} WHERE ${and(sql`true`, purpose === "shop" ? gte(homeDecorItems.price, 0) : undefined,
      ids ? inArray(homeDecorItems.id, ids) : undefined, search ? ilike(homeDecorItems.name, term) : undefined)}`);
  if (home.bundle) queries.push(sql`SELECT ${houseBundles.id} AS id, ${houseBundles.name} AS name,
      'home_bundle'::text AS type, ${houseBundles.price} AS price, NULL::text AS "fishingType",
      coalesce(${houseBundles.shopImageUrl}, ${houseBundles.bgImageUrl}) AS "imageUrl",
      NULL::text AS "eggImageUrl", NULL::text AS "hatchedImageUrl", NULL::int AS rarity, NULL::text AS description,
      NULL::text AS "specialType", NULL::int AS "starRarity", NULL::text AS "clearingSlot",
      NULL::int AS "atkBoost", NULL::int AS "defBoost", NULL::int AS "healthBoost", 'home_bundle'::text AS source${noPickupEffects}
    FROM ${houseBundles} WHERE ${and(sql`true`, purpose === "shop" ? gte(houseBundles.price, 0) : undefined,
      ids ? inArray(houseBundles.id, ids) : undefined, search ? ilike(houseBundles.name, term) : undefined)}`);
  return sql.join(queries, sql` UNION ALL `);
}

export async function readLiveGameCatalog(db: Executor, query: { q?: unknown; type?: unknown; page?: unknown },
  purpose: GameCatalogPurpose = "shop"): Promise<SceneShopCatalogPage> {
  const { search, filter, page } = parseSceneShopCatalogQuery(query);
  const result = await db.execute(sql`SELECT * FROM (${liveCatalogQuery(purpose, filter, search)}) catalog
    ORDER BY name, id, source LIMIT ${SCENE_SHOP_CATALOG_PAGE_SIZE + 1} OFFSET ${page * SCENE_SHOP_CATALOG_PAGE_SIZE}`);
  const items = result.rows as unknown as LiveCatalogItem[];
  return { items: items.slice(0, SCENE_SHOP_CATALOG_PAGE_SIZE), hasMore: items.length > SCENE_SHOP_CATALOG_PAGE_SIZE };
}
export async function readSceneShopCatalog(db: Executor, query: { q?: unknown; type?: unknown; page?: unknown }): Promise<SceneShopCatalogPage> {
  return readLiveGameCatalog(db, query);
}
export async function readLiveCatalogItems(db: Executor, ids: string[], purpose: GameCatalogPurpose = "shop"): Promise<LiveCatalogItem[]> {
  if (!ids.length) return [];
  const result = await db.execute(sql`SELECT * FROM (${liveCatalogQuery(purpose, "all", "", ids)}) catalog`);
  return result.rows as unknown as LiveCatalogItem[];
}
