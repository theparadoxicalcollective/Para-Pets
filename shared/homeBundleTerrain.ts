import { isParkConnectedPath, type ParkConnectedPathType } from "./petParkTerrainDetails";
import { worldTerrainCell } from "./worlds/worldSceneContent";

/** Home terrain is bundle art, stored independently of inventory and garden
 * plots. World units are proportional to the background artwork's height. */
export const HOME_TERRAIN_HEIGHT = 1000;
export const HOME_TERRAIN_LIMIT = 1800;
export const homeTerrainSettingKey = (bundleId: string) => "home-bundle-terrain:" + bundleId;
export type HomeTerrainTile = {
  key: string; effectType: ParkConnectedPathType; xPct: number; yPct: number; size: number;
};
export function homeTerrainWorldWidth(imgWidth: number, imgHeight: number) {
  return Math.round(imgWidth / imgHeight * HOME_TERRAIN_HEIGHT);
}
export function parseHomeTerrain(value?: string): HomeTerrainTile[] {
  if (!value) return [];
  try {
    const rows: unknown = JSON.parse(value);
    if (!Array.isArray(rows)) return [];
    return rows.slice(0, HOME_TERRAIN_LIMIT).filter((tile): tile is HomeTerrainTile =>
      !!tile && typeof tile.key === "string" && isParkConnectedPath(tile.effectType) &&
      Number.isFinite(tile.xPct) && tile.xPct >= 0 && tile.xPct <= 1 &&
      Number.isFinite(tile.yPct) && tile.yPct >= 0 && tile.yPct <= 1 &&
      (tile.size === 150 || tile.size === 300));
  } catch { return []; }
}
export function homeTerrainStroke(body: unknown): HomeTerrainTile[] | null {
  if (!body || typeof body !== "object") return null;
  const { type, size, points, worldWidth } = body as Record<string, unknown>;
  if (typeof type !== "string" || !isParkConnectedPath(type) || (size !== 150 && size !== 300) ||
      typeof worldWidth !== "number" || !Number.isSafeInteger(worldWidth) || worldWidth < 150 || worldWidth > 20000 ||
      !Array.isArray(points) || points.length < 1 || points.length > 60) return null;
  const cells = new Map<string, HomeTerrainTile>();
  for (const point of points) {
    if (!point || typeof point.xPct !== "number" || typeof point.yPct !== "number") return null;
    const cell = worldTerrainCell(point, { width: worldWidth, height: HOME_TERRAIN_HEIGHT }, type, size);
    if (!cell) return null;
    cells.set(cell.key, { ...cell, effectType: type, size });
  }
  return [...cells.values()];
}
export function applyHomeTerrainStroke(current: readonly HomeTerrainTile[], stroke: readonly HomeTerrainTile[], erase: boolean) {
  const next = new Map(current.map(tile => [tile.key, tile]));
  if (erase) {
    for (const tile of stroke) next.delete(tile.key);
  } else {
    for (const tile of stroke) {
      // Like the other editors, different materials can share a location.
      // Repeat painting of the same material/cell is idempotent.
      next.set(tile.key, tile);
    }
  }
  return [...next.values()];
}
