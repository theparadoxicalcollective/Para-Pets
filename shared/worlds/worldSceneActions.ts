import { BEAU_PRIZE_WHEEL_WORLD_ID, HAUNTED_SPIN_DECOR_ART } from "../beauPrizeWheel";
import { VOLCANIC_WORLD_ID } from "./volcanic";
import { HAUNTED_WOODS_WORLD_ID } from "./hauntedWoods";
import { ELYSIAN_BAYOU_LOCATION_IDS, ELYSIAN_BAYOU_WORLD_ID } from "./elysianBayou";

/** Code-owned gameplay connections for authored world objects. No arbitrary
 * route names or gameplay configuration come from artwork or player input. */
export type WorldSceneFishingAction = "fishing-leaderboard" | "fishing-spot";
export type WorldSceneAction = "beau-prize-wheel" | "mixing-tree" | WorldSceneFishingAction | "molten-blocks" | "lava-crawl";

// Only existing, world-owned gameplay connections are selectable. In
// particular, an activity link cannot bypass another world's access gate.
export function worldMiniGameActivities(worldId: string): readonly { id: WorldSceneAction; label: string }[] {
  if (worldId === ELYSIAN_BAYOU_WORLD_ID) return [
    { id: "mixing-tree", label: "Mixing Tree" },
    { id: "fishing-spot", label: "Fishing" },
    { id: "fishing-leaderboard", label: "Fishing Leaderboard" },
  ];
  if (worldId === HAUNTED_WOODS_WORLD_ID) return [
    { id: "beau-prize-wheel", label: "Haunted Spin" },
    { id: "fishing-spot", label: "Fishing" },
    { id: "fishing-leaderboard", label: "Fishing Leaderboard" },
  ];
  if (worldId === VOLCANIC_WORLD_ID) return [
    { id: "molten-blocks", label: "Molten Blocks" },
    { id: "lava-crawl", label: "Lava Crawl" },
  ];
  return [];
}

export function parseWorldMiniGameActivity(worldId: string, value: unknown): WorldSceneAction | null {
  return worldMiniGameActivities(worldId).find(activity => activity.id === value)?.id ?? null;
}

export function buildingMiniGameActivity(worldId: string, building: {
  kind: string; roomPurpose?: string | null; miniGameActivity?: unknown;
}): WorldSceneAction | null {
  return building.kind === "building" && building.roomPurpose === "mini_game"
    ? parseWorldMiniGameActivity(worldId, building.miniGameActivity) : null;
}
export const HAUNTED_SPIN_DECOR_NAME = "Haunted Spin";
export const HAUNTED_FISH_LEADERBOARD_DECOR_NAME = "Fish Leaderboard";
// The asset can be renamed by an admin; recognize the original name and
// the exact fishing leaderboard labels used by the editor, not arbitrary signs.
const HAUNTED_FISH_LEADERBOARD_NAMES = new Set([
  HAUNTED_FISH_LEADERBOARD_DECOR_NAME.toLowerCase(),
  "fishing leaderboard",
  "haunted fishing leaderboard",
  "haunted forest fishing leaderboard",
  "haunted woods fishing leaderboard",
]);

/** Connections are world-scoped and apply only to outdoor placements. The
 * Mixing Tree can be authored as a building or decoration; other actions
 * still require their own exact decoration names, artwork or ripple effects. */
export function resolveWorldSceneAction(
  worldId: string, placementKind: string,
  asset: { worldId: string; kind: string; name: string; imageUrl?: string | null } | null | undefined,
  effectType?: string | null,
  legacyLocationId?: string | null,
): WorldSceneAction | null {
  if (worldId === ELYSIAN_BAYOU_WORLD_ID) {
    if (placementKind === "effect" && effectType === "water_ripple") return "fishing-spot";
    // An explicitly linked original Mixing Tree entrance remains valid even
    // if the admin renames its exterior artwork.
    if (placementKind === "building" && legacyLocationId === ELYSIAN_BAYOU_LOCATION_IDS.bayousHeart) return "mixing-tree";
    if ((placementKind === "decor" || placementKind === "building") &&
        asset?.worldId === worldId && asset.kind === placementKind) {
      const name = asset.name.trim().toLowerCase();
      const treeName = name.replace(/[_\s-]+/g, " ");
      if (treeName === "the mixing tree" || treeName === "mixing tree") return "mixing-tree";
      if (placementKind === "decor" && name === "elysian fishing leaderboard") return "fishing-leaderboard";
    }
  }
  if (worldId === HAUNTED_WOODS_WORLD_ID) {
    if (placementKind === "effect" && effectType === "water_ripple") return "fishing-spot";
    if (placementKind === "decor" && asset?.worldId === worldId && asset.kind === "decor" &&
        HAUNTED_FISH_LEADERBOARD_NAMES.has(asset.name.trim().toLowerCase())) {
      return "fishing-leaderboard";
    }
  }
  if (worldId === BEAU_PRIZE_WHEEL_WORLD_ID && placementKind === "decor" &&
      asset?.worldId === worldId && asset.kind === "decor" &&
      (asset.name.trim().toLowerCase() === HAUNTED_SPIN_DECOR_NAME.toLowerCase() ||
       asset.imageUrl === HAUNTED_SPIN_DECOR_ART)) {
    return "beau-prize-wheel";
  }
  return null;
}

/** The new Soul Exchange stays inside the authored Haunted Woods room. */
export const HAUNTED_SOUL_EXCHANGE_STONE_NAME = "The Soul Exchange Stone";
// Uploaded decorations can be named manually or inherit the upload filename.
// Recognize the deliberate stone/slab/altar labels, not other room props.
const HAUNTED_SOUL_EXCHANGE_STONE_NAMES = new Set([
  "the soul exchange stone", "soul exchange stone",
  "the soul exchange slab", "soul exchange slab",
  "the soul exchange altar", "soul exchange altar",
]);

export function resolveWorldSceneInteriorAction(
  worldId: string, itemKind: string,
  asset: { worldId: string; kind: string; name: string } | null | undefined,
): "soul-exchange" | null {
  return worldId === HAUNTED_WOODS_WORLD_ID && itemKind === "decor" &&
    asset?.worldId === worldId && asset.kind === "decor" &&
    HAUNTED_SOUL_EXCHANGE_STONE_NAMES.has(asset.name.trim().toLowerCase().replace(/[_\s-]+/g, " "))
    ? "soul-exchange" : null;
}
