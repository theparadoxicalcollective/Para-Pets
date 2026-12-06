import type { WorldBuildingTrail } from "./worldSceneBuildingTrails";
import type { WorldEntryPoint } from "./worldEntryPoint";
import { isParkGroundLevel } from "../petParkGround";
import { isWorldGroundTheme, type WorldGroundTheme } from "./worldGroundTheme";
import type { WorldId } from "./worldRegistry";
import { isWorldSceneId, sceneRootWorldId, type WorldSceneId } from "./worldAttractions";

/**
 * The World Editor is a private authoring system, distinct from Pet Park.
 * This is draft metadata only; it never selects a player-facing world.
 */
export type WorldSceneDraftSettings = {
  groundLevel: number;
  groundTheme: WorldGroundTheme;
};

export type WorldSceneDraft = WorldSceneDraftSettings & {
  worldId: WorldSceneId;
  entryPoint?: WorldEntryPoint;
  buildingTrails?: WorldBuildingTrail[];
  attractionDimmer?: number;
  holidayEventEnabled?: boolean;
  hasSavedDraft: boolean;
  updatedAt: string | null;
};

const THEMES_BY_WORLD: Partial<Record<WorldId, WorldGroundTheme>> = {
  snowy_mountain: "snow",
  haunted_woods: "haunted",
  swamp: "swamp",
  volcanic: "volcanic",
};

export function defaultWorldSceneDraft(worldId: WorldSceneId): WorldSceneDraft {
  return {
    worldId,
    groundLevel: 1,
    groundTheme: THEMES_BY_WORLD[sceneRootWorldId(worldId)!] ?? "grass",
    hasSavedDraft: false,
    updatedAt: null,
  };
}

/** Refuse unknown worlds, malformed data and implicit string-to-number coercion. */
export function parseWorldSceneDraftSettings(value: unknown): WorldSceneDraftSettings | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  if (!isParkGroundLevel(input.groundLevel) || !isWorldGroundTheme(input.groundTheme)) return null;
  return { groundLevel: input.groundLevel, groundTheme: input.groundTheme };
}

export function isEditableWorldSceneId(worldId: string): worldId is WorldSceneId {
  return isWorldSceneId(worldId);
}
