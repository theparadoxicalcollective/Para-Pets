import { isParkGroundLevel, parkGroundSize, parkExpandedCoordinate } from "../petParkGround";
import type { WorldScenePlacement } from "./worldSceneContent";
import type { EnemyCombatStyle } from "../enemyCombatStyle";
import type { EnemyArtworkPart, EnemyFacing } from "../enemyArtwork";

export type WorldEnemyCatalogEntry = { id: string; name: string; imageUrl: string; atk: number; health: number; isBoss: boolean; combatStyle?: EnemyCombatStyle; naturalFacing?: EnemyFacing; parts?: EnemyArtworkPart[] };
export type WorldEnemyPlacement = {
  id: string; enemyId: string; xPct: number; yPct: number;
  size: number; flipped: boolean; groundLevel: number;
};
export type WorldEnemyScene = {
  enemyPlacements: WorldEnemyPlacement[];
  enemies: WorldEnemyCatalogEntry[];
};
export const WORLD_ENEMY_LIMIT = 80;
export const worldEnemyKey = (worldId: string) => `world-enemy-placements:${worldId}`;
const uuid = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const fraction = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1;
export function validWorldEnemyPlacement(value: unknown): value is WorldEnemyPlacement {
  if (!value || typeof value !== "object") return false;
  const p = value as Record<string, unknown>;
  return uuid(p.id) && uuid(p.enemyId) && fraction(p.xPct) && fraction(p.yPct) &&
    typeof p.size === "number" && Number.isInteger(p.size) && p.size >= 1 && p.size <= 1000 &&
    typeof p.flipped === "boolean" && isParkGroundLevel(p.groundLevel);
}
export function parseWorldEnemyPlacements(value?: string): WorldEnemyPlacement[] | null {
  try {
    const rows: unknown = JSON.parse(value ?? "[]");
    if (!Array.isArray(rows) || rows.length > WORLD_ENEMY_LIMIT || !rows.every(validWorldEnemyPlacement) ||
        new Set(rows.map(p => p.id)).size !== rows.length) return null;
    return rows.map(({id,enemyId,xPct,yPct,size,flipped,groundLevel}) => ({id,enemyId,xPct,yPct,size,flipped,groundLevel}));
  } catch { return null; }
}
export function readWorldEnemyPlacements(value?: string): WorldEnemyPlacement[] {
  return parseWorldEnemyPlacements(value) ?? [];
}
/** Same centered ground expansion as existing world art and fish. A saved
 * enemy's anchor stays at the same world pixel when the map is expanded. */
export function reprojectWorldEnemy(p: WorldEnemyPlacement, groundLevel: number): WorldEnemyPlacement {
  if (p.groundLevel === groundLevel) return p;
  const before = parkGroundSize(p.groundLevel), after = parkGroundSize(groundLevel);
  return { ...p, groundLevel,
    xPct: Math.max(0, Math.min(1, parkExpandedCoordinate(p.xPct, before.width, after.width))),
    yPct: Math.max(0, Math.min(1, parkExpandedCoordinate(p.yPct, before.height, after.height))) };
}
export function worldEnemyPlacementView(p: WorldEnemyPlacement, worldId: string, groundLevel: number): WorldScenePlacement {
  const anchor = reprojectWorldEnemy(p, groundLevel);
  return {
    id: p.id, enemyId: p.enemyId, worldId, kind: "enemy",
    xPct: anchor.xPct, yPct: anchor.yPct, size: p.size, flipped: p.flipped,
    npcId: null, assetId: null, effectType: null, effectColor: null, terrainKey: null,
    interiorDarkness: 35, interiorNightDarkness: null, layer: 0, decorEffects: [],
    isWaterSource: false, decorSurface: "ground", isShop: false, legacyLocationId: null,
    shopItemIds: [], shopItemPlacements: [],
  };
}
