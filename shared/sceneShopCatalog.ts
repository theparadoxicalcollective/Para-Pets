import type { SceneMiniPet } from "./miniPet";

// The same merchandise groups are used by both building stock pickers.
// Only actual game catalog types belong here, never character/NPC assets.
export const SCENE_SHOP_FILTERS = [
  { name: "All", type: "all" },
  { name: "Pets", type: "pet" },
  { name: "Mini Pets", type: "mini_pet" },
  { name: "Items", type: "item" },
  { name: "Edibles", type: "edible" },
  { name: "Gifts", type: "gift" },
  { name: "Fish", type: "fish" },
  { name: "Poles", type: "pole" },
  { name: "Bait", type: "bait" },
  { name: "Clothing", type: "clothing" },
  { name: "Adornments", type: "costume" },
  { name: "Accessories", type: "accessory" },
  { name: "Home Decor", type: "decor" },
  { name: "Home Bundles", type: "home_bundle" },
  { name: "Seeds", type: "garden_seed" },
  { name: "Tools", type: "garden_tool" },
] as const;

export type SceneShopFilter = typeof SCENE_SHOP_FILTERS[number]["type"];

/** Legacy item type aliases are also used by the existing item taxonomy. */
export const SCENE_SHOP_ITEM_GROUPS = {
  pet: ["pet", "pet_egg"],
  mini_pet: ["mini_pet"],
  item: ["item", "potion", "power_up", "special", "edibles", "edible", "gift", "ingredient", "recipe", "clearing", "clearing_equipment"],
  edible: ["edible", "edibles"],
  gift: ["gift"],
  costume: ["costume", "adornment"],
  accessory: ["accessory"],
  decor: ["decor", "object", "home_decor", "home_object"],
  home_bundle: ["home_bundle", "house_bundle", "home", "house"],
  garden_seed: ["garden_seed"],
  garden_tool: ["garden_tool"],
} as const;

export const SCENE_SHOP_CATALOG_PAGE_SIZE = 24;

export type GameCatalogSource = "shop" | "home_decor" | "home_bundle";
export type GameCatalogPurpose = "shop" | "drop" | "quest" | "pickup";
export type SceneShopCatalogItem = {
  source?: GameCatalogSource;
  id: string; name: string; type: string; price: number;
  fishingType: string | null; rarity?: number | null;
  imageUrl: string | null; eggImageUrl: string | null; hatchedImageUrl: string | null;
};
/** Only placed merchandise needs layered Mini Pet artwork; paged search
 * results continue to use their single catalog thumbnail. */
export type SceneShopStockArtwork = Pick<SceneShopCatalogItem,
  "id" | "name" | "type" | "imageUrl" | "eggImageUrl" | "hatchedImageUrl" | "rarity"> & {
  miniPet?: SceneMiniPet;
};

export function sceneShopItemArt(item: SceneShopStockArtwork) {
  return item.type === "pet" || item.type === "pet_egg"
    ? item.eggImageUrl || item.imageUrl || item.hatchedImageUrl
    : item.imageUrl || item.eggImageUrl || item.hatchedImageUrl;
}

/** Never shake a known hatched-pet fallback or ordinary merchandise. Older
 * egg records use imageUrl rather than a dedicated eggImageUrl. */
export function sceneShopArtworkMotion(item: SceneShopStockArtwork): "egg" | "mini_pet" | "none" {
  const art = sceneShopItemArt(item);
  if (item.type === "mini_pet") return item.miniPet || art ? "mini_pet" : "none";
  if (item.type !== "pet" && item.type !== "pet_egg") return "none";
  return art && (art === item.eggImageUrl || (art === item.imageUrl && art !== item.hatchedImageUrl))
    ? "egg" : "none";
}

export type SceneShopCatalogPage = {
  items: SceneShopCatalogItem[];
  hasMore: boolean;
};

export function sceneShopItemLabel(item: Pick<SceneShopCatalogItem, "type" | "fishingType">): string {
  if (item.type === "fishing" && item.fishingType)
    return item.fishingType.charAt(0).toUpperCase() + item.fishingType.slice(1);
  return item.type.replace(/[_-]+/g, " ").replace(/\b\w/g, letter => letter.toUpperCase());
}
