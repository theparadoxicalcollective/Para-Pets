import { isKnownWorldId, isWorldOpenToPlayers, WORLD_IDS } from "./worldRegistry";
import { bayouLinkedPageId } from "./elysianBayou";
import { sceneRootWorldId, type WorldSceneId } from "./worldAttractions";

/** Original maps that still contain gameplay. Keep their IDs and page handlers
 * intact, but don't make these alternate maps part of ordinary navigation. */
export function hasRetainedLegacyWorld(worldId: string): boolean {
  return worldId === WORLD_IDS.hauntedWoods || worldId === WORLD_IDS.volcanic;
}

export const worldLockKey = (worldId: WorldSceneId) => `world-locked:${sceneRootWorldId(worldId)}`;

export function defaultWorldLocked(worldId: string): boolean {
  // Haunted Woods has been public on the world map since its release.
  return worldId !== WORLD_IDS.hauntedWoods && !isWorldOpenToPlayers(worldId);
}

export function effectiveWorldLocked(worldId: string, savedValue?: string): boolean {
  const rootWorld = sceneRootWorldId(worldId);
  if (!rootWorld) return true;
  if (savedValue === "true") return true;
  if (savedValue === "false") return false;
  return defaultWorldLocked(rootWorld);
}

/** Moderators have player visibility; only game administrators preview locks. */
export function canPreviewLockedWorld(viewer?: { isAdmin?: boolean; isModerator?: boolean } | null): boolean {
  return viewer?.isAdmin === true;
}

export function worldLockedForPlayer(
  worldId: string, states: readonly { worldId: string; locked?: boolean }[],
): boolean {
  const rootWorld = sceneRootWorldId(worldId) ?? worldId;
  return states.find(state => state.worldId === rootWorld)?.locked ?? defaultWorldLocked(rootWorld);
}

// Old pages are deliberately reachable by a specific link or existing gameplay
// intent. Only administrators may deliberately open an entire original map.
export function shouldUseLegacyWorld(worldId: string, params: URLSearchParams, admin: boolean): boolean {
  if (!isKnownWorldId(worldId)) return admin; // preserve existing custom admin map entries
  // Bayou has no original map, including for administrators. Only explicit
  // destination pages may reuse legacy page handlers.
  if (worldId === WORLD_IDS.elysianBayou) return !!bayouLinkedPageId(params);
  if (!hasRetainedLegacyWorld(worldId)) return false;
  if (admin && params.get("legacyView") === "1") return true;
  return !!params.get("legacyLocationId") || !!params.get("questNpc") ||
    ["fishHint", "shopHint", "moltenHint", "openFishMarket", "jansonHint"].some(name => params.has(name));
}
