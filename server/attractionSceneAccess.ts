import { parseWorldMiniGameActivity, type WorldSceneAction } from "@shared/worlds/worldSceneActions";
import { readHolidayEvent } from "./holidayEvent";
import { holidayEventStatus, HOLIDAY_ENDED_MESSAGE } from "@shared/worlds/holidayEvent";
import { and, eq, inArray } from "drizzle-orm";
import { gameSettings, worldScenePlacements } from "@shared/schema";
import { parseAttractionSceneId, attractionLightingKey, parseAttractionDimmer } from "@shared/worlds/worldAttractions";
import { roomButtonKey, parseRoomButtons } from "@shared/worlds/worldRoomButtons";
import { canPreviewLockedWorld, effectiveWorldLocked, worldLockKey } from "@shared/worlds/worldAccess";
import type { db as database } from "./db";

type ReadDb = Pick<typeof database, "select">;
type Viewer = { isAdmin?: boolean; isModerator?: boolean } | null;
type Denial = { status: 403 | 404; message: string };

function savedAttraction(value?: string): boolean {
  if (!value) return false;
  try {
    const saved = JSON.parse(value);
    return saved?.roomPurpose === "attraction" && !saved.costumeShop && !!parseRoomButtons(saved.buttons);
  } catch { return false; }
}

/** Resolve the real parent placement and its current type before touching
 * any child scene. Changes/deletions close access immediately without deleting
 * authored scenery or player-owned inventory. Registered worlds are unchanged. */
export async function attractionSceneDenial(db: ReadDb, sceneId: string, viewer?: Viewer, adminEditor = false): Promise<Denial | null> {
  const attraction = parseAttractionSceneId(sceneId);
  if (!attraction) return null;
  const { parentWorldId, buildingId } = attraction;
  const [building] = await db.select({ id: worldScenePlacements.id, isShop: worldScenePlacements.isShop,
    legacyLocationId: worldScenePlacements.legacyLocationId }).from(worldScenePlacements).where(and(
    eq(worldScenePlacements.id, buildingId), eq(worldScenePlacements.worldId, parentWorldId),
    eq(worldScenePlacements.kind, "building"))).limit(1);
  if (!building || building.isShop || building.legacyLocationId) return { status: 404, message: "Attraction not found" };
  const [settings] = await db.select({ value: gameSettings.value }).from(gameSettings)
    .where(eq(gameSettings.key, roomButtonKey(parentWorldId, buildingId))).limit(1);
  if (!savedAttraction(settings?.value)) return { status: 404, message: "Attraction not found" };
  if (!adminEditor && !canPreviewLockedWorld(viewer)) {
    const [lock] = await db.select({ value: gameSettings.value }).from(gameSettings)
      .where(eq(gameSettings.key, worldLockKey(parentWorldId))).limit(1);
    if (effectiveWorldLocked(parentWorldId, lock?.value)) return { status: 403, message: "Coming Soon" };
  }
  if (!adminEditor && !viewer?.isAdmin) {
    const status = holidayEventStatus(await readHolidayEvent(db, sceneId));
    if (status === "locked") return { status: 403, message: "This event is not open yet" };
    if (status === "ended") return { status: 403, message: HOLIDAY_ENDED_MESSAGE };
  }
  return null;
}

/** Batch the room type metadata for the editor; no extra query when there are
 * no eligible buildings, and no unrelated room configuration is exposed. */
type BuildingRef = { id: string; kind: string; isShop: boolean; legacyLocationId: string | null };
type BuildingTypeMetadata = { roomPurpose: "attraction" } | { roomPurpose: "mini_game"; miniGameActivity?: WorldSceneAction };

export async function loadBuildingTypeMetadata(db: ReadDb, worldId: string, placements: readonly BuildingRef[]): Promise<Map<string, BuildingTypeMetadata>> {
  const keys = new Map(placements.filter(p => p.kind === "building" && !p.isShop && !p.legacyLocationId)
    .map(p => [roomButtonKey(worldId, p.id), p.id]));
  const types = new Map<string, BuildingTypeMetadata>();
  if (!keys.size) return types;
  const settings = await db.select({ key: gameSettings.key, value: gameSettings.value }).from(gameSettings)
    .where(inArray(gameSettings.key, [...keys.keys()]));
  for (const row of settings) {
    const id = keys.get(row.key);
    if (!id) continue;
    if (savedAttraction(row.value)) { types.set(id, { roomPurpose: "attraction" }); continue; }
    try {
      const saved = JSON.parse(row.value);
      if (saved?.roomPurpose !== "mini_game" || saved.costumeShop || !parseRoomButtons(saved.buttons)) continue;
      const miniGameActivity = parseWorldMiniGameActivity(worldId, saved.miniGameActivity);
      types.set(id, { roomPurpose: "mini_game", ...(miniGameActivity ? { miniGameActivity } : {}) });
    } catch { /* Malformed settings must not create an entrance. */ }
  }
  return types;
}

export async function loadAttractionBuildingIds(db: ReadDb, worldId: string, placements: readonly BuildingRef[]): Promise<Set<string>> {
  const types = await loadBuildingTypeMetadata(db, worldId, placements);
  return new Set([...types].filter(([, type]) => type.roomPurpose === "attraction").map(([id]) => id));
}

/** Only attractions carry authored ambient darkness; ordinary worlds need no extra query. */
export async function readAttractionDimmer(db: ReadDb, sceneId: string): Promise<number | undefined> {
  if (!parseAttractionSceneId(sceneId)) return undefined;
  const [row] = await db.select({value:gameSettings.value}).from(gameSettings)
    .where(eq(gameSettings.key, attractionLightingKey(sceneId))).limit(1);
  return row ? parseAttractionDimmer(Number(row.value)) ?? 0 : 0;
}
