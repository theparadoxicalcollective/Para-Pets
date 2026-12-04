import { attractionSceneDenial } from "../attractionSceneAccess";
import type { Express, RequestHandler } from "express";
import { randomUUID } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { enemies, enemyParts, gameSettings, worldSceneDrafts } from "@shared/schema";
import { effectiveEnemyArtworkSql } from "../enemyArtwork";
import { enemyPartArtworkUrl, orderedEnemyArtworkParts, ENEMY_FACING_PREFIX, readEnemyFacing, type EnemyArtworkPart } from "@shared/enemyArtwork";
import { isEditableWorldSceneId, defaultWorldSceneDraft } from "@shared/worlds/worldSceneDraft";
import { WORLD_ENEMY_LIMIT, worldEnemyKey, readWorldEnemyPlacements, parseWorldEnemyPlacements, validWorldEnemyPlacement,
  reprojectWorldEnemy, type WorldEnemyScene, type WorldEnemyPlacement, type WorldEnemyCatalogEntry } from "@shared/worlds/worldEnemyPlacements";
import { ENEMY_COMBAT_STYLE_PREFIX, readEnemyCombatStyle } from "@shared/enemyCombatStyle";
import type { db as database } from "../db";

type Store = typeof database;
const fields = { id: enemies.id, name: enemies.name, imageUrl: effectiveEnemyArtworkSql(enemies.id, enemies.imageUrl),
  atk: enemies.atk, health: enemies.health, isBoss: enemies.isBoss,
  combatStyleRaw: sql<string | null>`(SELECT value FROM game_settings WHERE key = ${ENEMY_COMBAT_STYLE_PREFIX} || ${enemies.id})`,
  facingRaw: sql<string | null>`(SELECT value FROM game_settings WHERE key = ${ENEMY_FACING_PREFIX} || ${enemies.id})` };
async function referencedEnemies(db: Pick<Store, "select">, ids: string[]): Promise<WorldEnemyCatalogEntry[]> {
  if (!ids.length) return [];
  const rows = await db.select(fields).from(enemies).where(inArray(enemies.id, ids));
  return rows.flatMap(({combatStyleRaw,facingRaw,...row}) => {
    if (!row.imageUrl) return [];
    const combatStyle=readEnemyCombatStyle(combatStyleRaw),naturalFacing=readEnemyFacing(facingRaw);
    return [{...row,imageUrl:row.imageUrl,...(combatStyle?{combatStyle}:{}),...(naturalFacing?{naturalFacing}:{})}];
  });
}
export async function loadWorldEnemyScene(db: Pick<Store, "select">, worldId: string): Promise<WorldEnemyScene> {
  const [row] = await db.select({ value: gameSettings.value }).from(gameSettings).where(eq(gameSettings.key, worldEnemyKey(worldId))).limit(1);
  const enemyPlacements = readWorldEnemyPlacements(row?.value);
  const catalog = await referencedEnemies(db, [...new Set(enemyPlacements.map(p => p.enemyId))]);
  // Shared catalog rows, not copies per placement. Load only referenced part
  // geometry and small cache keys; individual PNGs are fetched as artwork.
  if (!catalog.length) return { enemyPlacements, enemies: catalog };
  const rows = await db.select({ id: enemyParts.id, enemyId: enemyParts.enemyId, partType: enemyParts.partType,
    posX: enemyParts.posX, posY: enemyParts.posY, width: enemyParts.width, height: enemyParts.height, zIndex: enemyParts.zIndex,
    revision: sql<string>`md5(${enemyParts.imageUrl})` }).from(enemyParts).where(inArray(enemyParts.enemyId,catalog.map(e=>e.id)));
  const layers = new Map<string,EnemyArtworkPart[]>();
  for(const {enemyId,revision,...part} of rows){
    const list=layers.get(enemyId)??[];
    list.push({...part,imageUrl:enemyPartArtworkUrl(enemyId,part.id)+`?v=${revision}`});
    layers.set(enemyId,list);
  }
  return { enemyPlacements, enemies: catalog.map(enemy=>{
    const parts=orderedEnemyArtworkParts(layers.get(enemy.id)??[]);
    return parts.length ? {...enemy,parts}:enemy;
  }) };
}

/** The existing world-scoped settings storage is also used by fish and room
 * exits. Persist only references and transforms, never duplicate artwork,
 * stats, inventory or combat state. Serialize edits to prevent lost updates. */
export function registerWorldEnemyPlacementRoutes(app: Express, { db, isAdmin }: { db: Store; isAdmin: RequestHandler }) {
  const root = "/api/admin/world-editor/:worldId/enemy-placements";
  for (const method of ["post", "patch", "delete"] as const) {
    app[method](root + (method === "post" ? "" : "/:placementId"), isAdmin, async (req, res) => {
      const worldId = req.params.worldId;
      if (typeof worldId !== "string" || !isEditableWorldSceneId(worldId)) return res.status(404).json({ message: "Unknown world" });
      const key = worldEnemyKey(worldId);
      try {
        const denial = await attractionSceneDenial(db, worldId, undefined, true);
        if (denial) return res.status(denial.status).json({ message: denial.message });
        const result = await db.transaction(async tx => {
          await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${key}))`);
          const [saved] = await tx.select({ value: gameSettings.value }).from(gameSettings).where(eq(gameSettings.key, key)).limit(1);
          const rows = parseWorldEnemyPlacements(saved?.value);
          if (!rows) return { status: 409, body: { message: "Saved enemy placements are invalid; refusing to overwrite them" } };
          const [draft] = await tx.select({ groundLevel: worldSceneDrafts.groundLevel }).from(worldSceneDrafts).where(eq(worldSceneDrafts.worldId, worldId)).limit(1);
          const groundLevel = draft?.groundLevel ?? defaultWorldSceneDraft(worldId).groundLevel;
          const body = req.body ?? {};
          const index = rows.findIndex(p => p.id === req.params.placementId);
          let changed: WorldEnemyPlacement;
          if (method === "post") {
            if (rows.length >= WORLD_ENEMY_LIMIT) return { status: 409, body: { message: "World enemy limit reached" } };
            changed = { id: randomUUID(), enemyId: body.enemyId, xPct: body.xPct, yPct: body.yPct,
              size: body.size, flipped: body.flipped, groundLevel };
            if (!validWorldEnemyPlacement(changed) || !(await referencedEnemies(tx, [changed.enemyId])).length)
              return { status: 400, body: { message: "Choose an enemy with artwork and a valid placement" } };
            rows.push(changed);
          } else {
            if (index < 0) return { status: 404, body: { message: "Enemy placement not found in this world" } };
            changed = reprojectWorldEnemy(rows[index], groundLevel);
            if (method === "delete") rows.splice(index, 1);
            else {
              if (!Object.keys(body).length || Object.keys(body).some(k => !["xPct", "yPct", "size", "flipped"].includes(k)))
                return { status: 400, body: { message: "Invalid enemy placement changes" } };
              changed = { ...changed, ...body };
              if (!validWorldEnemyPlacement(changed)) return { status: 400, body: { message: "Invalid enemy placement" } };
              rows[index] = changed;
            }
          }
          const value = JSON.stringify(rows);
          await tx.insert(gameSettings).values({key,value}).onConflictDoUpdate({target:gameSettings.key,set:{value}});
          return { status: method === "post" ? 201 : 200, body: method === "delete" ? { id: changed.id } : changed };
        });
        return res.status(result.status).json(result.body);
      } catch (error) {
        console.error("[world-enemies] placement update failed", error);
        return res.status(500).json({ message: "Could not save enemy placement" });
      }
    });
  }
}
