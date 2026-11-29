import { eq, inArray } from "drizzle-orm";
import { gameSettings } from "@shared/schema";
import { decorSwimKey, readDecorSwimAreas, validDecorSwimAreas, type DecorSwimScope, type DecorSwimScene } from "@shared/decorSwimAreas";
import type { WorldSwimArea } from "@shared/worlds/worldSwimAreas";
import { fishIds, referencedFish } from "./routes/worldSwimAreas.routes";
import type { db } from "./db";

type Reader = Pick<typeof db, "select">;
type Writer = Reader & Pick<typeof db, "insert" | "delete">;
export class DecorSwimInputError extends Error {}

/** undefined leaves existing settings alone; [] intentionally removes the layout. */
export async function prepareDecorSwimAreas(db: Reader, raw: unknown): Promise<WorldSwimArea[] | undefined> {
  if (raw === undefined) return undefined;
  if (!validDecorSwimAreas(raw)) throw new DecorSwimInputError("Invalid decor swim areas or fish limit exceeded");
  const areas = raw.map(({id, x, y, width, height, corners, fish}) => ({
    id, buildingId: null, groundLevel: 1, x, y, width, height,
    ...(corners && {corners: corners.map(({x,y})=>({x,y})) as WorldSwimArea["corners"]}),
    fish: fish.map(({id, fishId, x, y}) => ({id, fishId, x, y})),
  }));
  if ((await referencedFish(db, areas)).length !== fishIds(areas).length)
    throw new DecorSwimInputError("Unknown or unavailable fish");
  return areas;
}

export async function saveDecorSwimAreas(db: Writer, scope: DecorSwimScope, id: string, areas: WorldSwimArea[] | undefined) {
  if (areas === undefined) return;
  const key = decorSwimKey(scope, id);
  if (!areas.length) {
    await db.delete(gameSettings).where(eq(gameSettings.key, key));
    return;
  }
  const value = JSON.stringify(areas);
  await db.insert(gameSettings).values({key, value}).onConflictDoUpdate({target: gameSettings.key, set: {value}});
}

/** Fetch once per scene, not once per placement. Only load referenced fish artwork. */
export async function loadDecorSwimScenes(db: Reader, scope: DecorSwimScope, ids: readonly string[]) {
  const keys = [...new Set(ids)].map(id => decorSwimKey(scope, id));
  const result = new Map<string, DecorSwimScene>();
  if (!keys.length) return result;
  const rows = await db.select({key: gameSettings.key, value: gameSettings.value}).from(gameSettings).where(inArray(gameSettings.key, keys));
  const layouts = rows.map(row => ({key: row.key, areas: readDecorSwimAreas(row.value)})).filter(row => row.areas.length);
  const catalog = await referencedFish(db, layouts.flatMap(row => row.areas));
  const byId = new Map(catalog.map(f => [f.id, f]));
  for (const {key, areas} of layouts) {
    result.set(key, {
      swimAreas: areas.map(a => ({...a, fish: a.fish.filter(f => byId.has(f.fishId))})),
      swimFish: fishIds(areas).flatMap(id => byId.has(id) ? [byId.get(id)!] : []),
    });
  }
  return result;
}
export async function withDecorSwimScenes<T>(db: Reader, scope: DecorSwimScope, items: T[], keyOf: (item: T) => string | null) {
  const scenes = await loadDecorSwimScenes(db, scope, items.flatMap(item => keyOf(item) ?? []));
  return items.map(item => {
    const id = keyOf(item);
    const decorSwim = id && scenes.get(decorSwimKey(scope, id));
    return decorSwim ? {...item, decorSwim} : item;
  });
}
