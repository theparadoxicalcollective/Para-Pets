import { isParkGroundLevel, parkExpandPoint } from "../petParkGround";

/** One saved ground contact point per world; no new schema or scene object. */
export type WorldEntryPoint = { xPct: number; yPct: number };
export const DEFAULT_WORLD_ENTRY_POINT: WorldEntryPoint = { xPct: .5, yPct: .5 };
export const worldEntryPointKey = (worldId: string) => `world-scene-entry:${worldId}`;

export function parseWorldEntryPoint(value: unknown): WorldEntryPoint | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { xPct, yPct } = value as Partial<WorldEntryPoint>;
  if (typeof xPct !== "number" || typeof yPct !== "number" ||
      !Number.isFinite(xPct) || !Number.isFinite(yPct) ||
      xPct < 0 || xPct > 1 || yPct < 0 || yPct > 1) return null;
  return { xPct, yPct };
}

/** Retain the point's authored ground offset when a world expands. Older
 * worlds and corrupt stored settings keep the original center spawn. */
export function savedWorldEntryPoint(value: string | undefined, groundLevel: number): WorldEntryPoint {
  if (!value) return DEFAULT_WORLD_ENTRY_POINT;
  try {
    const saved = JSON.parse(value);
    const point = parseWorldEntryPoint(saved);
    if (!point || !isParkGroundLevel(saved.groundLevel)) return DEFAULT_WORLD_ENTRY_POINT;
    const expanded = parkExpandPoint(point, saved.groundLevel, groundLevel);
    return { xPct: Math.max(0, Math.min(1, expanded.xPct)), yPct: Math.max(0, Math.min(1, expanded.yPct)) };
  } catch {
    return DEFAULT_WORLD_ENTRY_POINT;
  }
}
