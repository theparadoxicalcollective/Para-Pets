import { z } from "zod";

export const ENEMY_DROP_LIMIT = 20;
export const ENEMY_BONUS_DROP_LIMIT = 5;
export const enemyDropSchema = z.object({
  itemId: z.string().min(1).max(100),
  source: z.enum(["shop", "home_decor", "home_bundle"]),
  rate: z.number().int().min(1).max(100),
}).strict();
export const enemyDropListSchema = z.array(enemyDropSchema).max(ENEMY_DROP_LIMIT)
  .refine(rows => new Set(rows.map(row => row.source + ":" + row.itemId)).size === rows.length,
    "Choose each drop item only once");
export type EnemyCatalogDrop = z.infer<typeof enemyDropSchema>;
export const ENEMY_DROP_PREFIX = "enemy-catalog-drops:";
export const enemyDropKey = (enemyId: string) => ENEMY_DROP_PREFIX + enemyId;
export function readEnemyCatalogDrops(raw?: string | null): EnemyCatalogDrop[] {
  try { return enemyDropListSchema.parse(JSON.parse(raw ?? "[]")); } catch { return []; }
}
export function rollEnemyCatalogDrops(drops: EnemyCatalogDrop[], random = Math.random, excluded = new Set<string>()) {
  return drops.filter(drop => !excluded.has(drop.itemId) && random() * 100 < drop.rate)
    .slice(0, ENEMY_BONUS_DROP_LIMIT);
}
