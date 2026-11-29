import type { Express, RequestHandler } from "express";
import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { enemies, gameSettings, worldSceneDrafts } from "@shared/schema";
import { isEditableWorldSceneId, defaultWorldSceneDraft } from "@shared/worlds/worldSceneDraft";
import { WORLD_ENEMY_LIMIT, worldEnemyKey, readWorldEnemyPlacements, parseWorldEnemyPlacements, validWorldEnemyPlacement,
  reprojectWorldEnemy, type WorldEnemyScene, type WorldEnemyPlacement, type WorldEnemyCatalogEntry } from "@shared/worlds/worldEnemyPlacements";
import type { db as database } from "../db";

type Store = typeof database;
const fields = { id: enemies.id, name: enemies.name, imageUrl: enemies.imageUrl,
  atk: enemies.atk, health: enemies.health, isBoss: enemies.isBoss };
async function referencedEnemies(db: Pick<Store, "select">, ids: string[]): Promise<WorldEnemyCatalogEntry[]> {
  if (!ids.length) return [];
  const rows = await db.select(fields).from(enemies).where(and(inArray(enemies.id, ids),
    isNotNull(enemies.imageUrl), ne(enemies.imageUrl, "")));
  return rows.filter((row): row is WorldEnemyCatalogEntry => !!row.imageUrl);
}
export async function loadWorldEnemyScene(db: Pick<Store, "select">, worldId: string): Promise<WorldEnemyScene> {
  const [row] = await db.select({ value: gameSettings.value }).from(gameSettings).where(eq(gameSettings.key, worldEnemyKey(worldId))).limit(1);
  const enemyPlacements = readWorldEnemyPlacements(row?.value);
  const catalog = await referencedEnemies(db, [...new Set(enemyPlacements.map(p => p.enemyId))]);
  return { enemyPlacements, enemies: catalog };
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
