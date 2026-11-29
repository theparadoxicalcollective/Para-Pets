import { inArray } from "drizzle-orm";
import { gameSettings } from "@shared/schema";
import { readWorldRoomExit, worldRoomExitKey, type WorldRoomExit } from "@shared/worlds/worldRoomExit";
import type { db as database } from "./db";

/** Only current-world placed buildings may expose their saved Exit settings. */
export async function loadWorldSceneExits(db: typeof database, worldId: string,
  placements: readonly { id: string; kind: string }[]): Promise<WorldRoomExit[]> {
  const keys = new Map(placements.filter(p => p.kind === "building")
    .map(p => [worldRoomExitKey(worldId, p.id), p.id]));
  if (!keys.size) return [];
  const rows = await db.select({ key: gameSettings.key, value: gameSettings.value })
    .from(gameSettings).where(inArray(gameSettings.key, [...keys.keys()]));
  return rows.flatMap(row => {
    const id = keys.get(row.key);
    const exit = id ? readWorldRoomExit(row.value, id) : null;
    return exit ? [exit] : [];
  });
}
