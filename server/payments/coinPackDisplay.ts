import { and, eq, inArray, or } from "drizzle-orm";
import { shopItems } from "@shared/schema";
import type { db } from "../db";
import { COIN_PACKAGES, type CoinPackage } from "./config";

export type CoinRewardCatalogItem = {
  id: string;
  name: string;
  type: string;
  eggImageUrl: string | null;
  imageUrl: string | null;
  rarity?: number|null;
};

// Match the paid fulfillment lookup: an existing pet ID wins; otherwise
// only one exact pet name is safe. Do not advertise an unrelated egg.
export function coinPackDisplay(pack: CoinPackage, catalog: readonly CoinRewardCatalogItem[]) {
  if (!pack.eggBonus) return pack;
  const bonus = pack.eggBonus;
  const pets = catalog.filter(item => item.type === "pet");
  const byId = bonus.shopItemId ? pets.filter(item => item.id === bonus.shopItemId) : [];
  const byName = bonus.shopItemName ? pets.filter(item => item.name === bonus.shopItemName) : [];
  const item = byId.length === 1 ? byId[0] : byId.length === 0 && byName.length === 1 ? byName[0] : undefined;
  return {
    ...pack,
    eggBonus: {
      ...bonus,
      catalogItemId: item?.id ?? null,
      itemImageUrl: item?.eggImageUrl || item?.imageUrl || null,
      ...(item?.rarity != null ? { rarity:item.rarity } : {}),
    },
  };
}

export async function loadCoinPackDisplays(database: typeof db) {
  const bonuses = COIN_PACKAGES.flatMap(pack => pack.eggBonus ? [pack.eggBonus] : []);
  const ids = bonuses.flatMap(bonus => bonus.shopItemId ? [bonus.shopItemId] : []);
  const names = bonuses.flatMap(bonus => bonus.shopItemName ? [bonus.shopItemName] : []);
  // Query only the two authored reward pets, never the entire catalog.
  const catalog = await database.select({
    id: shopItems.id,
    name: shopItems.name,
    type: shopItems.type,
    eggImageUrl: shopItems.eggImageUrl,
    imageUrl: shopItems.imageUrl,
    rarity: shopItems.rarity,
  }).from(shopItems).where(and(eq(shopItems.type, "pet"), or(inArray(shopItems.id, ids), inArray(shopItems.name, names))));
  return COIN_PACKAGES.map(pack => coinPackDisplay(pack, catalog));
}
