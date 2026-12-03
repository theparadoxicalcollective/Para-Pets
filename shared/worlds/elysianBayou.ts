import { WORLD_IDS } from "./worldRegistry";

export const ELYSIAN_BAYOU_WORLD_ID = WORLD_IDS.elysianBayou;

export const ELYSIAN_BAYOU_LOCATION_IDS = {
  murkCave: "a1b2c3d4-0001-4000-8000-000000000001",
  bayousHeart: "8e211716-0448-496e-8582-6ce1025ac4e4",
  clearing: "a1b2c3d4-0011-4000-8000-000000000011",
} as const;

/** The original Mixing Tree gameplay location and the published-world fishing entry. */
export const ELYSIAN_MIXING_TREE_HREF = `/world/${ELYSIAN_BAYOU_WORLD_ID}?legacyLocationId=${ELYSIAN_BAYOU_LOCATION_IDS.bayousHeart}&returnWorld=${ELYSIAN_BAYOU_WORLD_ID}`;
export const ELYSIAN_FISHING_ENTRY_HREF = `/world/${ELYSIAN_BAYOU_WORLD_ID}?focusNpc=janson`;


// Reserved for the upcoming Lonelle story quest. The old scarf quest never
// satisfies this gate, and an absent quest/completion keeps the shop closed.
export const LONELLE_ADORNMENT_SHOP_QUEST_KEY = "lonelle_adornment_shop";
export const LONELLE_ADORNMENT_SHOP_LOCK_MESSAGE = "Complete Lonelle’s new quest to enter the adornment shop.";
