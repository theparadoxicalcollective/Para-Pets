import { isParkGroundLevel, parkExpandPoint } from "../petParkGround";
import { parseWorldEntryPoint, type WorldEntryPoint } from "./worldEntryPoint";
import { validSceneId } from "./worldSceneContent";

/** One authored route per placed building. Reuses game settings (no new schema). */
export const WORLD_BUILDING_TRAIL_MAX_POINTS = 128;
export const WORLD_BUILDING_TRAIL_MAX_ROUTES = 64;
export type WorldBuildingTrail = { buildingId: string; points: WorldEntryPoint[] };
export type SavedWorldBuildingTrail = WorldBuildingTrail & { groundLevel: number };
export const worldBuildingTrailsKey = (worldId: string) => `world-scene-trails:${worldId}`;

export function parseBuildingTrail(value: unknown): SavedWorldBuildingTrail | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { buildingId, points, groundLevel } = value as Partial<SavedWorldBuildingTrail>;
  if (!validSceneId(buildingId) || !isParkGroundLevel(groundLevel) || !Array.isArray(points) ||
      points.length < 2 || points.length > WORLD_BUILDING_TRAIL_MAX_POINTS) return null;
  const parsed: WorldEntryPoint[] = [];
  for (const raw of points) {
    const point = parseWorldEntryPoint(raw);
    if (!point) return null;
    const previous = parsed.at(-1);
    if (previous && previous.xPct === point.xPct && previous.yPct === point.yPct) return null;
    parsed.push(point);
  }
  return { buildingId, points: parsed, groundLevel };
}

export function readSavedBuildingTrails(value: string | undefined): SavedWorldBuildingTrail[] {
  if (!value) return [];
  try {
    const rows: unknown = JSON.parse(value);
    if (!Array.isArray(rows) || rows.length > WORLD_BUILDING_TRAIL_MAX_ROUTES) return [];
    const trails = new Map<string, SavedWorldBuildingTrail>();
    for (const row of rows) {
      const trail = parseBuildingTrail(row);
      if (trail) trails.set(trail.buildingId, trail);
    }
    return [...trails.values()];
  } catch { return []; }
}

/** Preserve ground-relative positions through scene expansions. Never clamp
 * a cut-off route to a fake path if a scene has been shrunk. */
export function worldBuildingTrailsAtLevel(trails: readonly SavedWorldBuildingTrail[], groundLevel: number): WorldBuildingTrail[] {
  return trails.flatMap(trail => {
    const points = trail.groundLevel === groundLevel ? trail.points : trail.points.map(point => parkExpandPoint(point, trail.groundLevel, groundLevel));
    return points.every(point => parseWorldEntryPoint(point)) ? [{ buildingId: trail.buildingId, points }] : [];
  });
}
