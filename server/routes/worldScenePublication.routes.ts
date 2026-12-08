import { parseWorldMiniGameActivity, type WorldSceneAction } from "@shared/worlds/worldSceneActions";
import { loadHolidayEntrances, readHolidayEvent } from "../holidayEvent";
import { holidayEventStatus } from "@shared/worlds/holidayEvent";
import { isWorldSceneId, parseAttractionSceneId } from "@shared/worlds/worldAttractions";
import { attractionSceneDenial, readAttractionDimmer } from "../attractionSceneAccess";
import { hatcherySpots, isRoomPurpose, parseHatcheryNpc, type HatcheryNpcView } from "@shared/worlds/worldHatchery";
import { isRetiredBayouLocationId, ELYSIAN_BAYOU_WORLD_ID } from "@shared/worlds/elysianBayou";
import { parseCostumeShop, isSelectPetButton, type CostumeShopView } from "@shared/worlds/worldCostumeShop";
import { roomButtonKey, parseRoomButtons } from "@shared/worlds/worldRoomButtons";
import { loadLonelleQuest } from "../lonelleQuest";
import { isLonelleNpc, lonelleShopId, lonelleShopAccess } from "@shared/worlds/lonelleQuest";
import { catalogBanker } from "../worldBanks";
import { loadWorldQuestItems } from "./worldQuestItems.routes";
import { withDecorSwimScenes } from "../decorSwimAreas";
import { isRetiredWorldNpc } from "../../shared/worlds/worldNpcNames";
import { loadWorldEnemyScene } from "./worldEnemyPlacements.routes";
import { resolvePlayerWorldShop, readPlayerWorldShopStock } from "../worldSceneShop";
import { loadWorldSwimScene } from "./worldSwimAreas.routes";
import { worldSceneMiniPetIds, decodeWorldInteriorItem } from "@shared/worlds/worldSceneContent";
import { loadSceneMiniPets } from "../sceneMiniPets";
import type { Express, RequestHandler } from "express";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import {
  worldScenePublications, worldSceneDrafts, worldSceneAssets,
  worldScenePlacements, worldSceneInteriorItems, shopItems, worldLocations, gameSettings, worldBanks,
} from "@shared/schema";
import {
  WORLD_DEFINITION_LIST, isKnownWorldId,
} from "@shared/worlds/worldRegistry";
import type { db as database } from "../db";
import { referencedWorldAssetFilter } from "../worldSceneAssetUsage";
import { WORLD_SCENE_MAX_ASSETS } from "@shared/worlds/worldSceneContent";
import { canPreviewLockedWorld, effectiveWorldLocked, worldLockKey } from "@shared/worlds/worldAccess";
import { savedWorldEntryPoint, worldEntryPointKey } from "@shared/worlds/worldEntryPoint";
import { worldBuildingTrailsKey, readSavedBuildingTrails, worldBuildingTrailsAtLevel } from "@shared/worlds/worldSceneBuildingTrails";
import { roamKey, type RoamPayload, type RoamScene } from "@shared/sceneRoam";
import type { AnimatedScenery } from "@shared/animatedInsects";
import { defaultWorldSceneDraft } from "@shared/worlds/worldSceneDraft";
import { auditWorldActivation, resolveLegacyNpcLocation, retiredLocationKey, effectiveRetiredLocations } from "@shared/worlds/worldScenePublication";

/** One batch for placed outdoor decor, then one batch for the creature
 * metadata they actually use. Never read the private upload catalog or the
 * image blobs, and never ask each visible decoration to query the server.
 * A missing or empty saved roam record means there is nothing to mount. */
export async function loadWorldDecorRoam(db: Pick<typeof database, "select">,
  placements: readonly {kind: string; assetId: string | null}[]): Promise<Map<string, RoamPayload>> {
  const keys = new Map(placements.flatMap(p => p.kind === "decor" && p.assetId
    ? [[roamKey("decor-world", p.assetId), p.assetId] as const] : []));
  const result = new Map<string, RoamPayload>();
  if (!keys.size) return result;
  const rows = await db.select({key: gameSettings.key, value: gameSettings.value})
    .from(gameSettings).where(inArray(gameSettings.key, [...keys.keys()]));
  const refsByAsset = new Map<string, Set<string>>();
  const refs = new Set<string>();
  for (const row of rows) {
    const assetId = keys.get(row.key);
    if (!assetId) continue;
    try {
      const scene = JSON.parse(row.value) as RoamScene;
      const used = new Set(scene.areas.flatMap(area => area.creatures.map(c => c.kind + ":" + c.assetId)));
      if (!used.size) continue;
      refsByAsset.set(assetId, used);
      for (const ref of used) refs.add(ref);
      result.set(assetId, {...scene, catalog: {}});
    } catch {
      // A damaged optional decoration configuration must not block world entry.
      console.warn("[world-publication] invalid decor roam record", row.key);
    }
  }
  if (!refs.size) return result;
  const catalogRows = await db.select({key: gameSettings.key, value: gameSettings.value})
    .from(gameSettings).where(inArray(gameSettings.key, [...refs].map(ref => "animated-" + ref)));
  const catalog = new Map<string, AnimatedScenery>();
  for (const row of catalogRows) {
    const ref = row.key.slice("animated-".length);
    if (!refs.has(ref)) continue;
    try { catalog.set(ref, JSON.parse(row.value) as AnimatedScenery); }
    catch { console.warn("[world-publication] invalid roam artwork metadata", row.key); }
  }
  for (const [assetId, payload] of result) {
    for (const ref of refsByAsset.get(assetId)!) {
      const art = catalog.get(ref);
      if (art) payload.catalog[ref] = art;
    }
    // Missing/deleted creature art has always been skipped by the renderer.
    if (!Object.keys(payload.catalog).length) result.delete(assetId);
  }
  return result;
}

/** The Bayou shop alone has a story gate; administrators retain preview access. */
export async function lonelleAdornmentShopLocked(db:Pick<typeof database,"select"|"execute">,worldId:string,
  viewer?:{id?:string;isAdmin?:boolean;isModerator?:boolean}){
  if(worldId!==ELYSIAN_BAYOU_WORLD_ID || canPreviewLockedWorld(viewer))return false;
  if(!viewer?.id)return true;
  const quest=await loadLonelleQuest(db,viewer.id);
  return !lonelleShopAccess(quest.stage,quest.hasScarf);
}

/**
 * Every registered world reads its saved new scene. World locks are independent
 * of scene data. Original gameplay locations and player progress stay intact.
 * The player scene is read-only; admin authoring routes stay private.
 */
export function registerWorldScenePublicationRoutes(app: Express, {
  db, isAuthenticated, isAdmin,
}: { db: typeof database; isAuthenticated: RequestHandler; isAdmin: RequestHandler }): void {
  app.get("/api/world-scene-publications", isAuthenticated, async (_req, res) => {
    try {
      const [rows, locks] = await Promise.all([
        db.select().from(worldScenePublications),
        db.select().from(gameSettings).where(inArray(gameSettings.key, WORLD_DEFINITION_LIST.map(world => worldLockKey(world.id)))),
      ]);
      const byId = new Map(rows.map(row => [row.worldId, row]));
      const byKey = new Map(locks.map(row => [row.key, row.value]));
      res.set("Cache-Control", "private, no-store");
      return res.json(WORLD_DEFINITION_LIST.map(world => {
        const saved = byId.get(world.id);
        return { worldId: world.id, active: true, hasBeenLive: true,
          locked: effectiveWorldLocked(world.id, byKey.get(worldLockKey(world.id))),
          firstEnabledAt: saved?.firstEnabledAt?.toISOString() ?? null,
          updatedAt: saved?.updatedAt?.toISOString() ?? null };
      }));
    } catch (error) {
      console.error("[world-publication] read failed", error);
      return res.status(500).json({ message: "Unable to read current world versions" });
    }
  });

  // The old publication endpoint is kept for cached older admin clients,
  // but it can no longer select the original map for players.
  app.put("/api/admin/world-editor/:worldId/publication", isAdmin, (req, res) => {
    const worldId = req.params.worldId;
    if (typeof worldId !== "string" || !isKnownWorldId(worldId))
      return res.status(404).json({ message: "Unknown world" });
    if (req.body?.active !== true) return res.status(409).json({
      message: "New worlds are the default. Manage player access in Admin Realm → Worlds.",
    });
    return res.json({ worldId, active: true, hasBeenLive: true, firstEnabledAt: null, updatedAt: null });
  });

  app.put("/api/admin/worlds/:worldId/lock", isAdmin, async (req, res) => {
    const worldId = req.params.worldId;
    if (typeof worldId !== "string" || !isKnownWorldId(worldId))
      return res.status(404).json({ message: "Unknown world" });
    if (typeof req.body?.locked !== "boolean")
      return res.status(400).json({ message: "locked must be a boolean" });
    try {
      const locked: boolean = req.body.locked;
      // Incomplete migration is fine. Still guard against actual broken scene
      // references and limits when opening a locked world.
      if (!locked) {
        const [placements, assets, npcs, locations, interiorItems] = await Promise.all([
          db.select({ id: worldScenePlacements.id, kind: worldScenePlacements.kind,
            assetId: worldScenePlacements.assetId, npcId: worldScenePlacements.npcId, miniPetId: worldScenePlacements.miniPetId,
            legacyLocationId: worldScenePlacements.legacyLocationId, isShop: worldScenePlacements.isShop })
            .from(worldScenePlacements).where(eq(worldScenePlacements.worldId, worldId)).limit(4501),
          db.select({ id: worldSceneAssets.id, kind: worldSceneAssets.kind, worldId: worldSceneAssets.worldId, name: worldSceneAssets.name,
            imageUrl: sql<string>`CASE WHEN length(${worldSceneAssets.imageUrl}) > 0 THEN 'ready' ELSE '' END` })
            .from(worldSceneAssets).where(referencedWorldAssetFilter(worldId)).limit(WORLD_SCENE_MAX_ASSETS + 1),
          db.select({ id: shopItems.id, name: shopItems.name,
            imageUrl: sql<string>`CASE WHEN length(${shopItems.imageUrl}) > 0 THEN 'ready' ELSE '' END` })
            .from(shopItems).where(and(eq(shopItems.type, "npc"), eq(shopItems.worldId, "__npc_catalog__"))),
          db.select({ id: worldLocations.id, worldId: worldLocations.worldId, name: worldLocations.name,
            type: worldLocations.type, isShop: worldLocations.isShop }).from(worldLocations),
          db.select({ kind: worldSceneInteriorItems.kind, assetId: worldSceneInteriorItems.assetId,
            buildingId: worldSceneInteriorItems.buildingId, effectType: worldSceneInteriorItems.effectType }).from(worldSceneInteriorItems)
            .where(eq(worldSceneInteriorItems.worldId, worldId)).limit(4501),
        ]);
        const blockers = auditWorldActivation(worldId, {
          hasGround: true, placements, assets, npcs, locations, interiorItems: interiorItems.map(decodeWorldInteriorItem),
          miniPets: await loadSceneMiniPets(db, worldSceneMiniPetIds(placements, interiorItems.map(decodeWorldInteriorItem))),
        });
        if (blockers.length) return res.status(409).json({
          message: "Resolve these scene errors before unlocking. " + blockers.join(" "), blockers,
        });
      }
      const key = worldLockKey(worldId);
      await db.insert(gameSettings).values({ key, value: String(locked) })
        .onConflictDoUpdate({ target: gameSettings.key, set: { value: String(locked) } });
      res.set("Cache-Control", "no-store");
      return res.json({ worldId, locked });
    } catch (error) {
      console.error("[world-access] lock update failed", error);
      return res.status(500).json({ message: "Could not update world access" });
    }
  });

  // Retire only the old map hotspot, never its ID, art, shop or quest data.
  // The preference is tied to the exact live building; removing the link
  // automatically restores the original hotspot in the retained admin map.
  app.get("/api/worlds/:worldId/retired-locations", isAuthenticated, async (req, res) => {
    const worldId = req.params.worldId;
    if (typeof worldId !== "string" || !isKnownWorldId(worldId))
      return res.status(404).json({ message: "Unknown world" });
    try {
      const links = await db.select({
        id: worldScenePlacements.id, kind: worldScenePlacements.kind,
        legacyLocationId: worldScenePlacements.legacyLocationId, legacyWorldId: worldLocations.worldId,
      }).from(worldScenePlacements)
        .innerJoin(worldLocations, eq(worldScenePlacements.legacyLocationId, worldLocations.id))
        .where(and(eq(worldScenePlacements.worldId, worldId), eq(worldLocations.worldId, worldId),
          eq(worldScenePlacements.kind, "building")));
      const keys = links.flatMap(link => link.legacyLocationId
        ? [retiredLocationKey(worldId, link.legacyLocationId)] : []);
      const settings = keys.length ? await db.select().from(gameSettings)
        .where(inArray(gameSettings.key, keys)) : [];
      res.set("Cache-Control", "private, no-store");
      return res.json(effectiveRetiredLocations(worldId, true, links, settings));
    } catch (error) {
      console.error("[world-publication] retired locations read failed", error);
      return res.status(500).json({ message: "Could not load retired locations" });
    }
  });

  app.put("/api/admin/world-editor/:worldId/placements/:placementId/retirement", isAdmin, async (req, res) => {
    const { worldId, placementId } = req.params;
    if (worldId === ELYSIAN_BAYOU_WORLD_ID)
      return res.status(410).json({ message: "The original Elysian Bayou map is retired." });
    if (typeof worldId !== "string" || !isKnownWorldId(worldId) || typeof placementId !== "string")
      return res.status(404).json({ message: "Unknown world or building" });
    if (typeof req.body?.retired !== "boolean")
      return res.status(400).json({ message: "Choose whether to retire the original hotspot" });
    try {
      const [linked] = await db.select({ locationId: worldLocations.id, locationType: worldLocations.type })
        .from(worldScenePlacements)
        .innerJoin(worldLocations, eq(worldScenePlacements.legacyLocationId, worldLocations.id))
        .where(and(eq(worldScenePlacements.id, placementId), eq(worldScenePlacements.worldId, worldId),
          eq(worldScenePlacements.kind, "building"), eq(worldLocations.worldId, worldId))).limit(1);
      if (!linked || linked.locationType === "npc") return res.status(409).json({
        message: "Retirement requires a building linked to an original location in this same world.",
      });
      const key = retiredLocationKey(worldId, linked.locationId);
      if (req.body.retired) {
        await db.insert(gameSettings).values({ key, value: placementId })
          .onConflictDoUpdate({ target: gameSettings.key, set: { value: placementId } });
      } else {
        await db.delete(gameSettings).where(and(eq(gameSettings.key, key), eq(gameSettings.value, placementId)));
      }
      return res.json({ retired: req.body.retired, locationId: linked.locationId });
    } catch (error) {
      console.error("[world-publication] retirement failed", error);
      return res.status(500).json({ message: "Could not update original hotspot visibility" });
    }
  });

  // Load only the entered shop's stock, not catalog artwork on every outdoor
  // scene refresh. The editor's read/write endpoints remain admin-only.
  app.get("/api/worlds/:worldId/buildings/:buildingId/shop-items", isAuthenticated, async (req, res) => {
    try {
      const shop = await resolvePlayerWorldShop(db, req.params.worldId, req.params.buildingId,
        req.user as { isAdmin?: boolean; isModerator?: boolean });
      if (!shop.ok) return res.status(shop.status).json({ message: shop.message });
      res.set("Cache-Control", "private, no-cache");
      return res.json(await readPlayerWorldShopStock(db, shop.ids));
    } catch (error) {
      console.error("[world-publication] shop stock read failed", error);
      return res.status(500).json({ message: "Could not load shop merchandise" });
    }
  });

  app.get("/api/worlds/:worldId/player-scene", isAuthenticated, async (req, res) => {
    const worldId = req.params.worldId;
    if (typeof worldId !== "string" || !isWorldSceneId(worldId))
      return res.status(404).json({ message: "Unknown world" });
    const viewer = req.user as { id?: string; isAdmin?: boolean; isModerator?: boolean } | undefined;
    try {
      const denial = await attractionSceneDenial(db, worldId, viewer);
      if (denial) return res.status(denial.status).json({ message: denial.message });
      if (!canPreviewLockedWorld(viewer)) {
        const [lock] = await db.select().from(gameSettings).where(eq(gameSettings.key, worldLockKey(worldId))).limit(1);
        if (effectiveWorldLocked(worldId, lock?.value))
          return res.status(403).json({ message: "Coming Soon" });
      }
      const [draft, assets, placements, interiorItems, entry, banks] = await Promise.all([
        db.select().from(worldSceneDrafts).where(eq(worldSceneDrafts.worldId, worldId)).limit(1),
        db.select().from(worldSceneAssets).where(referencedWorldAssetFilter(worldId))
          .orderBy(asc(worldSceneAssets.createdAt)).limit(WORLD_SCENE_MAX_ASSETS + 1),
        db.select().from(worldScenePlacements).where(eq(worldScenePlacements.worldId, worldId))
          .orderBy(asc(worldScenePlacements.createdAt)).limit(4501),
        db.select().from(worldSceneInteriorItems).where(eq(worldSceneInteriorItems.worldId, worldId))
          .orderBy(asc(worldSceneInteriorItems.createdAt)).limit(4501),
        db.select().from(gameSettings).where(inArray(gameSettings.key, [worldEntryPointKey(worldId), worldBuildingTrailsKey(worldId)])),
        db.select({ buildingId: worldBanks.buildingId }).from(worldBanks).where(eq(worldBanks.worldId, worldId)),
      ]);
      if (assets.length > WORLD_SCENE_MAX_ASSETS || placements.length > 4500 ||
          interiorItems.length > 4500)
        return res.status(409).json({ message: "This world is not ready for players" });
      const linkedIds = [...new Set(placements.map(p => p.legacyLocationId).filter((id): id is string => !!id))];
      const npcIds = [...new Set(placements.map(p => p.npcId).filter((id): id is string => !!id))];
      const [buildingLinks, npcs, localNpcLocations] = await Promise.all([
        linkedIds.length ? db.select({
          id: worldLocations.id, worldId: worldLocations.worldId, name: worldLocations.name,
          type: worldLocations.type, bgUrl: worldLocations.bgUrl, isShop: worldLocations.isShop,
        }).from(worldLocations).where(inArray(worldLocations.id, linkedIds)) : Promise.resolve([]),
        npcIds.length ? db.select({
          id: shopItems.id, name: shopItems.name, imageUrl: shopItems.imageUrl,
          specialSkill: shopItems.specialSkill,
        }).from(shopItems).where(and(inArray(shopItems.id, npcIds),
          eq(shopItems.type, "npc"), eq(shopItems.worldId, "__npc_catalog__"))) : Promise.resolve([]),
        db.select({ id: worldLocations.id, worldId: worldLocations.worldId, name: worldLocations.name,
          type: worldLocations.type, isShop: worldLocations.isShop })
          .from(worldLocations).where(and(eq(worldLocations.worldId, worldId), eq(worldLocations.type, "npc"))),
      ]);
      const retiredIds = new Set(npcs.filter(npc => isRetiredWorldNpc(npc.name)).map(npc => npc.id));
      const bankIds = new Set(banks.map(bank => bank.buildingId));
      const eligibleBuildings = placements.filter(p => p.kind === "building" && !p.isShop && !p.legacyLocationId && !bankIds.has(p.id));
      const roomKeys = new Map(eligibleBuildings.map(p => [roomButtonKey(worldId, p.id), p.id]));
      const roomSettings = roomKeys.size ? await db.select({key: gameSettings.key, value: gameSettings.value})
        .from(gameSettings).where(inArray(gameSettings.key, [...roomKeys.keys()])) : [];
      const costumeViews = new Map<string, CostumeShopView>();
      const specialRooms = new Map<string, {roomPurpose: import("@shared/worlds/worldHatchery").RoomPurpose; hatchingSpots: import("@shared/worlds/worldRoomButtons").RoomButton[]; miniGameActivity?: WorldSceneAction; hatcheryNpc?: HatcheryNpcView}>();
      for (const row of roomSettings) {
        let saved;
        try { saved = JSON.parse(row.value); } catch { continue; }
        const buttons = parseRoomButtons(saved?.buttons);
        if (isRoomPurpose(saved?.roomPurpose) && buttons && !saved.costumeShop) {
          const config = saved.roomPurpose === "hatchery" ? parseHatcheryNpc(saved.hatcheryNpc) : null;
          const npc = config ? await catalogBanker(db, config.npcId) : null;
          const [metadata] = npc ? await db.select({specialSkill:shopItems.specialSkill}).from(shopItems).where(eq(shopItems.id,npc.id)) : [];
          const miniGameActivity = saved.roomPurpose === "mini_game" ? parseWorldMiniGameActivity(worldId, saved.miniGameActivity) : null;
          specialRooms.set(roomKeys.get(row.key)!, {
            roomPurpose: saved.roomPurpose, hatchingSpots: hatcherySpots({...saved, buttons}),
            ...(miniGameActivity ? {miniGameActivity} : {}),
            ...(config && npc ? {hatcheryNpc:{npc,position:config.position,specialSkill:metadata?.specialSkill ?? null}} : {}),
          });
          continue;
        }
        const config = parseCostumeShop(saved?.costumeShop);
        const button = parseRoomButtons(saved?.buttons)?.find(b => isSelectPetButton(b.id) && b.label === "Select Pet");
        if (!config || !button) continue;
        const npc = config.ownerNpcId ? await catalogBanker(db, config.ownerNpcId) : null;
        costumeViews.set(roomKeys.get(row.key)!, { button, owner: npc ? {id: npc.id, name: npc.name, imageUrl: npc.imageUrl} : null, ownerPosition: config.ownerPosition, bar: config.bar, ...(config.bed ? {bed:config.bed} : {}) });
      }
      const questShopId = worldId===ELYSIAN_BAYOU_WORLD_ID ? lonelleShopId(placements.filter(p=>costumeViews.has(p.id)).map(p=>({
        id:p.id,name:assets.find(a=>a.id===p.assetId)?.name??"",ownerName:costumeViews.get(p.id)?.owner?.name,
      }))) : null;
      const guideNpc=npcs.find(n=>isLonelleNpc(n.name));
      const lonelleQuest=worldId===ELYSIAN_BAYOU_WORLD_ID&&viewer?.id
        ?await loadLonelleQuest(db,viewer.id,guideNpc?await catalogBanker(db,guideNpc.id):null):null;
      const lockedId=questShopId&&!canPreviewLockedWorld(viewer)&&(!lonelleQuest||!lonelleShopAccess(lonelleQuest.stage,lonelleQuest.hasScarf))?questShopId:null;
      const holidayEntrances = await loadHolidayEntrances(db, worldId, [...specialRooms].filter(([,room])=>room.roomPurpose==="attraction").map(([id])=>id));
      const ownEvent = await readHolidayEvent(db, worldId);
      const visiblePlacements = placements.filter(p => p.kind !== "npc" || !retiredIds.has(p.npcId ?? ""))
        .map(p => p.kind === "building" && bankIds.has(p.id) ? { ...p, isBank: true }
          : costumeViews.has(p.id) ? {...p,lonelleQuestShop:p.id===questShopId,
            ...(p.id===lockedId?{costumeShopLocked:true}:{costumeShop:costumeViews.get(p.id)})} : specialRooms.has(p.id) ? {...p,...specialRooms.get(p.id)!, ...(holidayEntrances.has(p.id)?{holidayEntrance:holidayEntrances.get(p.id)}:{})} : p);
      const connectedNpcs = npcs.filter(npc => !retiredIds.has(npc.id)).map(npc => ({
        ...npc, legacyLocationId: resolveLegacyNpcLocation(worldId, npc.name, localNpcLocations)?.id ?? null,
      }));
      const npcLocationIds = new Set(connectedNpcs.map(npc => npc.legacyLocationId));
      const linkedPages = [...buildingLinks.filter(page => !isRetiredBayouLocationId(page.id)), ...localNpcLocations
        .filter(loc => npcLocationIds.has(loc.id) && !buildingLinks.some(page => page.id === loc.id))
        .map(loc => ({ ...loc, bgUrl: null }))];
      // No editor permissions or private catalog endpoints are exposed.
      // Every saved scene edit is read directly from the live source tables
      // (there is no separate published snapshot to become stale).
      const decodedInterior = interiorItems.map(decodeWorldInteriorItem);
      const [decorAssets, swimScene, miniPets, enemyScene, questItems, attractionDimmer, decorRoam] = await Promise.all([
        withDecorSwimScenes(db, "world", assets, a => a.kind === "decor" ? a.id : null),
        loadWorldSwimScene(db, worldId, placements),
        loadSceneMiniPets(db, worldSceneMiniPetIds(placements, decodedInterior)),
        loadWorldEnemyScene(db, worldId),
        loadWorldQuestItems(db, worldId, viewer ?? {}),
        readAttractionDimmer(db, worldId),
        loadWorldDecorRoam(db, visiblePlacements).catch(error => {
          // Preserve the existing per-decor read as a compatibility fallback
          // if this optional batch fails; the world itself remains playable.
          console.error("[world-publication] decor roam batch failed", error);
          return undefined;
        }),
      ]);
      res.set("Cache-Control", "private, no-store");
      const ground = draft[0] ?? defaultWorldSceneDraft(worldId);
      return res.json({
        worldId, groundLevel: ground.groundLevel, groundTheme: ground.groundTheme,
        entryPoint: savedWorldEntryPoint(entry.find(row => row.key === worldEntryPointKey(worldId))?.value, ground.groundLevel),
        buildingTrails: worldBuildingTrailsAtLevel(readSavedBuildingTrails(entry.find(row => row.key === worldBuildingTrailsKey(worldId))?.value), ground.groundLevel)
          .filter(trail => visiblePlacements.some(placement => placement.kind === "building" && placement.id === trail.buildingId)),
        assets: decorRoam ? decorAssets.map(asset => asset.kind === "decor"
          ? {...asset, decorRoam: decorRoam.get(asset.id) ?? null} : asset) : decorAssets,
        placements: visiblePlacements, interiorItems: decodedInterior.filter(item=>item.buildingId!==lockedId), linkedPages, npcs: connectedNpcs,
        ...(lonelleQuest?{lonelleQuest}:{}),
        ...(ownEvent.enabled?{holidayEvent:holidayEventStatus(ownEvent)}:{}),
        ...(parseAttractionSceneId(worldId)?{attractionDimmer}:{}),
        ...swimScene, miniPets, ...enemyScene, ...questItems,
      });
    } catch (error) {
      console.error("[world-publication] player scene read failed", error);
      return res.status(500).json({ message: "Could not load the active world" });
    }
  });
}
