import { isRetiredBayouLocationId } from "@shared/worlds/elysianBayou";
import { parseAttractionSceneId, type WorldSceneId } from "@shared/worlds/worldAttractions";
import { attractionSceneDenial, loadBuildingTypeMetadata } from "../attractionSceneAccess";
import { isRoomPurpose } from "@shared/worlds/worldHatchery";
import { MIN_WORLD_DOOR_SIZE, worldDoorReference, worldDoorTarget, attachedWorldDoorReference, isAttachedWorldDoor, validAttachedWorldDoorFit, buildingWorldDoorFit, isRoomDoor, roomDoorReference } from "@shared/worlds/worldDoors";
import { DEFAULT_COSTUME_SHOP, SELECT_PET_BUTTON } from "@shared/worlds/worldCostumeShop";
import { bankConfig, BankError, hasBankMembers, loadButtons, saveButtons, saveBankConfigInTransaction } from "../worldBanks";
import {roomButtonKey} from "@shared/worlds/worldRoomButtons";
import {registerWorldRoomButtonRoutes} from "./worldRoomButtons.routes";
import { loadWorldQuestItems } from "./worldQuestItems.routes";
import { DecorSwimInputError, prepareDecorSwimAreas, saveDecorSwimAreas, withDecorSwimScenes } from "../decorSwimAreas";
import { isRetiredWorldNpc } from "../../shared/worlds/worldNpcNames";
import { loadWorldEnemyScene, registerWorldEnemyPlacementRoutes } from "./worldEnemyPlacements.routes";
import { readSceneShopCatalog, readLiveCatalogItems } from "../sceneShopCatalog";
import { worldRoomExitKey } from "@shared/worlds/worldRoomExit";
import { loadWorldSwimScene } from "./worldSwimAreas.routes";
import { worldSceneMiniPetIds, decodeWorldInteriorItem, roomMiniPetEffectReference } from "@shared/worlds/worldSceneContent";
import { loadSceneMiniPets, withSceneShopMiniPets } from "../sceneMiniPets";
import { isMiniPetAnimation, sceneIdleAnimation } from "@shared/miniPet";
import type { Express, Request, RequestHandler } from "express";
import { and, asc, count, eq, inArray, isNotNull, ne } from "drizzle-orm";
import {
  gameSettings, shopItems, playerClothingDrafts, worldLocations, worldSceneAssets, worldSceneDrafts, worldScenePlacements, worldSceneInteriorItems, worldBanks,
} from "@shared/schema";
import { defaultWorldSceneDraft, isEditableWorldSceneId } from "@shared/worlds/worldSceneDraft";
import {
  worldArtworkError, worldArtworkRequestFits, WORLD_SCENE_MAX_ASSETS, validPosition, validSize, validLayer, validSceneId,
  validDecorEffects, validEffect, validInteriorEffectColor, validPlacementTransform, validShopIds,
  validWorldSceneRotation, canRotateWorldSceneKind,
  isWorldTerrainType, WORLD_TERRAIN_BRUSH_SIZES, worldTerrainCell,
} from "@shared/worlds/worldSceneContent";
import { parkGroundSize } from "@shared/petParkGround";
import { isValidParkLightColor } from "@shared/petParkEffects";
import { isWorldDecorSurface } from "@shared/decorSurface";
import { HOUSE_INTERIOR_DARKNESS_MIN, HOUSE_INTERIOR_DARKNESS_MAX } from "@shared/housing";
import { validParkShopPlacements, type ParkShopPlacement } from "@shared/petParkShopPlacements";
import { WORLD_DEFINITION_LIST } from "@shared/worlds/worldRegistry";
import type { db as database } from "../db";
import { referencedWorldAssetFilter, worldAssetCapacityAvailable } from "../worldSceneAssetUsage";

type Store = typeof database;
type Asset = typeof worldSceneAssets.$inferSelect;
type Placement = typeof worldScenePlacements.$inferSelect;
const MAX_ASSETS = WORLD_SCENE_MAX_ASSETS;
const MAX_OBJECTS = 4500;
const MAX_INTERIOR = 120;

async function worldFrom(req: Request, db: Store): Promise<WorldSceneId | null> {
  const id = req.params.worldId;
  if (typeof id !== "string" || !isEditableWorldSceneId(id)) return null;
  try { return await attractionSceneDenial(db, id, undefined, true) ? null : id; }
  catch (error) { console.error("[attraction] parent check failed", error); return null; }
}
function validName(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= 80;
}
function assetKind(value: unknown): value is "decor" | "building" {
  return value === "decor" || value === "building";
}
async function findAsset(db: Store, worldId: string, id: unknown): Promise<Asset | undefined> {
  if (!validSceneId(id)) return undefined;
  const [asset] = await db.select().from(worldSceneAssets).where(
    and(eq(worldSceneAssets.worldId, worldId), eq(worldSceneAssets.id, id)));
  return asset;
}
async function findPlacement(db: Store, worldId: string, id: unknown): Promise<Placement | undefined> {
  if (!validSceneId(id)) return undefined;
  const [item] = await db.select().from(worldScenePlacements).where(
    and(eq(worldScenePlacements.worldId, worldId), eq(worldScenePlacements.id, id)));
  return item;
}
/** Lock the destination while creating or retargeting a door, so deletion
 * cannot leave a newly created reference dangling. */
async function validDoorDestination(db: Pick<Store, "select">, worldId: string, id: unknown): Promise<boolean> {
  if (!validSceneId(id)) return false;
  const [building] = await db.select().from(worldScenePlacements).where(and(
    eq(worldScenePlacements.worldId, worldId), eq(worldScenePlacements.id, id),
    eq(worldScenePlacements.kind, "building"))).for("update");
  if (!building) return false;
  const [asset] = await db.select({ interior: worldSceneAssets.interiorImageUrl }).from(worldSceneAssets)
    .where(and(eq(worldSceneAssets.worldId, worldId), eq(worldSceneAssets.id, building.assetId!)));
  if (asset?.interior) return true;
  const type = (await loadBuildingTypeMetadata(db, worldId, [building])).get(building.id);
  if (type?.roomPurpose === "attraction" || (type?.roomPurpose === "mini_game" && type.miniGameActivity)) return true;
  if (!building.legacyLocationId) return false;
  const [legacy] = await db.select({ id: worldLocations.id }).from(worldLocations).where(and(
    eq(worldLocations.id, building.legacyLocationId), isNotNull(worldLocations.bgUrl), ne(worldLocations.bgUrl, "")));
  return !!legacy;
}
async function validGlobalCatalogItems(db: Store, ids: string[]): Promise<boolean> {
  if (!ids.length) return true;
  const existing = await readLiveCatalogItems(db, ids);
  return existing.length === ids.length && new Set(existing.map(item => item.id)).size === ids.length;
}
async function validLegacyLocationPage(db: Store, id: unknown): Promise<boolean> {
  if (id === null) return true;
  if (!validSceneId(id) || isRetiredBayouLocationId(id)) return false;
  const [page] = await db.select({ id: worldLocations.id }).from(worldLocations)
    .where(and(eq(worldLocations.id, id),
      inArray(worldLocations.worldId, WORLD_DEFINITION_LIST.map(world => world.id)),
      isNotNull(worldLocations.bgUrl), ne(worldLocations.bgUrl, ""))).limit(1);
  return !!page;
}
async function validCatalogNpc(db: Store, id: unknown): Promise<boolean> {
  if (!validSceneId(id)) return false;
  const [npc] = await db.select({ id: shopItems.id, name: shopItems.name }).from(shopItems).where(and(
    eq(shopItems.id, id), eq(shopItems.type, "npc"),
    eq(shopItems.worldId, "__npc_catalog__"),
    isNotNull(shopItems.imageUrl), ne(shopItems.imageUrl, ""),
  )).limit(1);
  return !!npc && !isRetiredWorldNpc(npc.name);
}
async function withinPlacementLimit(db: Store, worldId: string) {
  const [row] = await db.select({ total: count() }).from(worldScenePlacements)
    .where(eq(worldScenePlacements.worldId, worldId));
  return row.total < MAX_OBJECTS;
}
const artworkInputs = [
  ["imageData", "Artwork"],
  ["tapImageData", "Alternate tap artwork"],
  ["interiorImageData", "Daytime interior artwork"],
  ["nightInteriorImageData", "Nighttime interior artwork"],
] as const;
function artworkValidationMessage(value: unknown, label: string) {
  const error = worldArtworkError(value);
  if (error === "size") return { status: 413, message: `${label} is too large (maximum 22.5 MiB per image). Try a smaller image.` };
  if (error === "format") return { status: 400, message: `${label} must be a valid PNG, JPEG, WebP or GIF upload.` };
  return null;
}
export function registerWorldSceneContentRoutes(app: Express, {
  db, isAdmin, processWorldImage,
}: { db: Store; isAdmin: RequestHandler; processWorldImage: (data: string, size: number) => Promise<string> }): void {
  registerWorldEnemyPlacementRoutes(app, { db, isAdmin });
  registerWorldRoomButtonRoutes(app, {db,isAdmin,processWorldImage});
  // All scene reads and writes are private; no publication switch or Pet Park endpoint.
  app.get("/api/admin/world-editor/:worldId/scene", isAdmin, async (req, res) => {
    const worldId = await worldFrom(req, db);
    if (!worldId) return res.status(404).json({ message: "Unknown world" });
    try {
      const [assets, placements, interiorItems] = await Promise.all([
        db.select().from(worldSceneAssets).where(referencedWorldAssetFilter(worldId))
          .orderBy(asc(worldSceneAssets.createdAt)).limit(MAX_ASSETS + 1),
        db.select().from(worldScenePlacements).where(eq(worldScenePlacements.worldId, worldId))
          .orderBy(asc(worldScenePlacements.createdAt)).limit(MAX_OBJECTS + 1),
        db.select().from(worldSceneInteriorItems).where(eq(worldSceneInteriorItems.worldId, worldId))
          .orderBy(asc(worldSceneInteriorItems.createdAt)).limit(MAX_OBJECTS + 1),
      ]);
      if (assets.length > MAX_ASSETS || placements.length > MAX_OBJECTS || interiorItems.length > MAX_OBJECTS) {
        return res.status(409).json({ message: "World draft exceeds supported scene limits" });
      }
      const buildingTypes = await loadBuildingTypeMetadata(db, worldId, placements);
      const editorPlacements = placements.map(placement => ({ ...placement, ...buildingTypes.get(placement.id) }));
      return res.json({ assets: await withDecorSwimScenes(db, "world", assets, a => a.kind === "decor" ? a.id : null), placements: editorPlacements, interiorItems: interiorItems.map(decodeWorldInteriorItem), ...await loadWorldSwimScene(db, worldId, placements), miniPets: await loadSceneMiniPets(db, worldSceneMiniPetIds(placements, interiorItems.map(decodeWorldInteriorItem))), ...await loadWorldEnemyScene(db, worldId), ...await loadWorldQuestItems(db, worldId) });
    } catch (error) {
      console.error("[world-editor] scene read failed", error);
      return res.status(500).json({ message: "Could not read private world scene" });
    }
  });

  // List live legacy location pages (with backgrounds) across registered
  // worlds. New draft buildings reference these IDs; original pages, images,
  // inventory, quests and links remain unchanged.
  app.get("/api/admin/world-editor/:worldId/legacy-pages", isAdmin, async (req, res) => {
    const worldId = await worldFrom(req, db);
    if (!worldId) return res.status(404).json({ message: "Unknown world" });
    try {
      const pages = await db.select({
        id: worldLocations.id, worldId: worldLocations.worldId,
        name: worldLocations.name, type: worldLocations.type,
        bgUrl: worldLocations.bgUrl, isShop: worldLocations.isShop,
      }).from(worldLocations).where(and(
        inArray(worldLocations.worldId, WORLD_DEFINITION_LIST.map(world => world.id)),
        isNotNull(worldLocations.bgUrl), ne(worldLocations.bgUrl, ""),
      )).orderBy(asc(worldLocations.worldId), asc(worldLocations.name));
      const names = new Map<string, string>(WORLD_DEFINITION_LIST.map(world => [world.id, world.defaultName]));
      return res.json(pages.filter(page => !isRetiredBayouLocationId(page.id)).map(page => ({
        ...page, worldName: names.get(page.worldId) ?? page.worldId,
      })));
    } catch (error) {
      console.error("[world-editor] legacy page list failed", error);
      return res.status(500).json({ message: "Could not load old world pages" });
    }
  });

  app.post("/api/admin/world-editor/:worldId/assets", isAdmin, async (req, res) => {
    const worldId = await worldFrom(req, db);
    if (!worldId) return res.status(404).json({ message: "Unknown world" });
    const { kind, name, imageData, tapImageData = null, interiorImageData = null, nightInteriorImageData = null } = req.body ?? {};
    if (!assetKind(kind)) return res.status(400).json({ message: "Choose building or decoration artwork." });
    if (!validName(name)) return res.status(400).json({ message: "Enter an artwork name of 1–80 characters." });
    if (kind !== "building" && (interiorImageData !== null || nightInteriorImageData !== null))
      return res.status(400).json({ message: "Interior backgrounds are only available for buildings." });
    const images = [imageData, tapImageData, interiorImageData, nightInteriorImageData];
    for (const [index, [, label]] of artworkInputs.entries()) {
      if (index !== 0 && images[index] === null) continue;
      const error = artworkValidationMessage(images[index], label);
      if (error) return res.status(error.status).json({ message: error.message });
    }
    if (!worldArtworkRequestFits(images)) return res.status(413).json({
      message: "Combined artwork is too large. Add the main artwork first, then upload additional images using Edit.",
    });
    try {
      if (!(await worldAssetCapacityAvailable(db, worldId)))
        return res.status(409).json({ message: "World has reached its 300 distinct placed artwork limit. Remove all placed copies of an artwork or duplicate existing artwork." });
      if (kind !== "decor" && req.body.swimAreas !== undefined) return res.status(400).json({message: "Only decorations support attached swim areas"});
      const swimAreas = await prepareDecorSwimAreas(db, req.body.swimAreas);
      const imageUrl = await processWorldImage(imageData, 2000);
      const tapImageUrl = tapImageData ? await processWorldImage(tapImageData, 2000) : null;
      const interiorImageUrl = interiorImageData ? await processWorldImage(interiorImageData, 2400) : null;
      const nightInteriorImageUrl = nightInteriorImageData ? await processWorldImage(nightInteriorImageData, 2400) : null;
      const createAsset = async (tx: Pick<Store, "insert" | "select" | "delete">) => {
        const [created] = await tx.insert(worldSceneAssets).values({
          worldId, kind, name: name.trim(), imageUrl, tapImageUrl, interiorImageUrl, nightInteriorImageUrl,
        }).returning();
        if (swimAreas?.length) await saveDecorSwimAreas(tx, "world", created.id, swimAreas);
        return created;
      };
      const asset = swimAreas?.length ? await db.transaction(createAsset) : await createAsset(db);
      return res.status(201).json(asset);
    } catch (error) {
      if (error instanceof DecorSwimInputError) return res.status(400).json({message: error.message});
      console.error("[world-editor] asset create failed", error);
      return res.status(500).json({ message: "Could not process or store world artwork. Check that the image opens normally and retry." });
    }
  });

  app.patch("/api/admin/world-editor/:worldId/assets/:assetId", isAdmin, async (req, res) => {
    const worldId = await worldFrom(req, db);
    if (!worldId) return res.status(404).json({ message: "Unknown world" });
    try {
      const asset = await findAsset(db, worldId, req.params.assetId);
      if (!asset) return res.status(404).json({ message: "Asset not found in this world" });
      const body = req.body ?? {};
      if (asset.kind !== "decor" && body.swimAreas !== undefined) return res.status(400).json({message: "Only decorations support attached swim areas"});
      const swimAreas = await prepareDecorSwimAreas(db, body.swimAreas);
      const changes: Partial<typeof worldSceneAssets.$inferInsert> = {};
      if ("name" in body) {
        if (!validName(body.name)) return res.status(400).json({ message: "Invalid asset name" });
        changes.name = body.name.trim();
      }
      if (!worldArtworkRequestFits(artworkInputs.map(([key]) => body[key]))) return res.status(413).json({
        message: "Combined artwork is too large. Upload each replacement separately.",
      });
      for (const [input, field, size] of [
        ["imageData", "imageUrl", 2000],
        ["tapImageData", "tapImageUrl", 2000],
        ["interiorImageData", "interiorImageUrl", 2400],
        ["nightInteriorImageData", "nightInteriorImageUrl", 2400],
      ] as const) {
        if (!(input in body)) continue;
        if ((input === "interiorImageData" || input === "nightInteriorImageData") && asset.kind !== "building")
          return res.status(400).json({ message: "Only buildings have interiors" });
        if (body[input] === null && field !== "imageUrl") changes[field] = null;
        else {
          const error = artworkValidationMessage(body[input], artworkInputs.find(([key]) => key === input)?.[1] ?? "Artwork");
          if (error) return res.status(error.status).json({ message: error.message });
          changes[field] = await processWorldImage(body[input], size);
        }
      }
      if (!Object.keys(changes).length && swimAreas === undefined) return res.status(400).json({ message: "No changes supplied" });
      const updateAsset = async (tx: Pick<Store, "update" | "insert" | "select" | "delete">) => {
        if (changes.interiorImageUrl === null) {
          // Serialize with bank enablement on this same artwork row.
          await tx.select({ id: worldSceneAssets.id }).from(worldSceneAssets)
            .where(and(eq(worldSceneAssets.id, asset.id), eq(worldSceneAssets.worldId, worldId))).for("update");
          const [bank] = await tx.select({ id: worldBanks.buildingId }).from(worldBanks)
            .innerJoin(worldScenePlacements, eq(worldBanks.buildingId, worldScenePlacements.id))
            .where(and(eq(worldScenePlacements.assetId, asset.id), eq(worldBanks.worldId, worldId))).limit(1);
          if (bank) throw new BankError(409, "Replace the bank's interior artwork instead of removing it.");
        }
        const [row] = Object.keys(changes).length ? await tx.update(worldSceneAssets).set(changes).where(
          and(eq(worldSceneAssets.id, asset.id), eq(worldSceneAssets.worldId, worldId))).returning() : [asset];
        await saveDecorSwimAreas(tx, "world", asset.id, swimAreas);
        return row;
      };
      const updated = swimAreas === undefined && changes.interiorImageUrl !== null ? await updateAsset(db) : await db.transaction(updateAsset);
      return res.json(updated);
    } catch (error) {
      if (error instanceof DecorSwimInputError) return res.status(400).json({message: error.message});
      if (error instanceof BankError) return res.status(error.status).json({message: error.message});
      console.error("[world-editor] asset update failed", error);
      return res.status(500).json({ message: "Could not update artwork. Check that the image opens normally and retry." });
    }
  });

  app.delete("/api/admin/world-editor/:worldId/assets/:assetId", isAdmin, async (req, res) => {
    const worldId = await worldFrom(req, db);
    if (!worldId) return res.status(404).json({ message: "Unknown world" });
    try {
      const asset = await findAsset(db, worldId, req.params.assetId);
      if (!asset) return res.status(404).json({ message: "Asset not found" });
      const [outdoor, indoor] = await Promise.all([
        db.select({ id: worldScenePlacements.id }).from(worldScenePlacements).where(
          and(eq(worldScenePlacements.worldId, worldId), eq(worldScenePlacements.assetId, asset.id))).limit(1),
        db.select({ id: worldSceneInteriorItems.id }).from(worldSceneInteriorItems).where(
          and(eq(worldSceneInteriorItems.worldId, worldId), eq(worldSceneInteriorItems.assetId, asset.id))).limit(1),
      ]);
      if (outdoor.length || indoor.length) return res.status(409).json({
        message: "Remove every placed copy before deleting its artwork",
      });
      await db.transaction(async tx => {
        await tx.delete(worldSceneAssets).where(and(eq(worldSceneAssets.worldId, worldId), eq(worldSceneAssets.id, asset.id)));
        if (asset.kind === "decor") await saveDecorSwimAreas(tx, "world", asset.id, []);
      });
      return res.json({ deleted: true });
    } catch (error) {
      console.error("[world-editor] asset delete failed", error);
      return res.status(500).json({ message: "Could not delete world asset" });
    }
  });

  // Player inventory and shop item identities remain global and shared.
  // Only the building's placement and selected stock IDs belong to a world.
  app.get("/api/admin/world-editor/:worldId/shop-catalog", isAdmin, async (req, res) => {
    const worldId = await worldFrom(req, db);
    if (!worldId) return res.status(404).json({ message: "Unknown world" });
    try {
      return res.json(await readSceneShopCatalog(db, req.query));
    } catch (error) {
      console.error("[world-editor] catalog read failed", error);
      return res.status(500).json({ message: "Could not load catalog" });
    }
  });

  app.get("/api/admin/world-editor/:worldId/buildings/:buildingId/shop-stock", isAdmin, async (req, res) => {
    const worldId = await worldFrom(req, db);
    if (!worldId) return res.status(404).json({ message: "Unknown world" });
    try {
      const building = await findPlacement(db, worldId, req.params.buildingId);
      if (!building || building.kind !== "building")
        return res.status(404).json({ message: "World building not found" });
      if (!building.shopItemIds.length) return res.json([]);
      const items = await readLiveCatalogItems(db, building.shopItemIds);
      return res.json(await withSceneShopMiniPets(db, items));
    } catch (error) {
      console.error("[world-editor] shop stock read failed", error);
      return res.status(500).json({ message: "Could not load shop merchandise" });
    }
  });

  app.post("/api/admin/world-editor/:worldId/placements", isAdmin, async (req, res) => {
    const worldId = await worldFrom(req, db);
    if (!worldId) return res.status(404).json({ message: "Unknown world" });
    const body = req.body ?? {};
    const { kind, assetId, effectType = null, effectColor = null, decorEffects = [],
      isWaterSource = false, decorSurface = "barrier", isShop = false, isBank = false, isCostumeShop = false, roomPurpose = null, legacyLocationId = null, shopItemIds = [], npcId = null, miniPetId = null, idleAnimation = null } = body;
    if (roomPurpose === "attraction" && parseAttractionSceneId(worldId))
      return res.status(400).json({ message: "Attractions cannot contain another attraction." });
    const doorBuildingId = body.doorBuildingId;
    const isDoor = doorBuildingId !== undefined;
    const attached = body.attachedDoor === true;
    if (("attachedDoor" in body && (!isDoor || body.attachedDoor !== true)) ||
        (attached && !validAttachedWorldDoorFit(body)))
      return res.status(400).json({ message: "Door must fit inside its building artwork" });
    if ((isDoor && (kind !== "effect" || !validSceneId(doorBuildingId) || effectType !== null || body.size < MIN_WORLD_DOOR_SIZE)) ||
      !["decor", "building", "effect", "npc", "mini_pet"].includes(kind) ||
      !validPlacementTransform(body) || !validDecorEffects(decorEffects) ||
      (!canRotateWorldSceneKind(kind) && (body.rotation ?? 0) !== 0) ||
      typeof isWaterSource !== "boolean" || !isWorldDecorSurface(decorSurface) || typeof isShop !== "boolean" || typeof isBank !== "boolean" || typeof isCostumeShop !== "boolean" ||
      (roomPurpose !== null && !isRoomPurpose(roomPurpose)) || Number(isShop) + Number(isBank) + Number(isCostumeShop) + Number(roomPurpose !== null) > 1 ||
      ((isBank || isCostumeShop || roomPurpose) && legacyLocationId !== null) || !validShopIds(shopItemIds)) {
      return res.status(400).json({ message: "Invalid placement details" });
    }
    if (kind === "effect" && effectType === "colored_light"
      ? !isValidParkLightColor(effectColor)
      : kind === "effect" && effectType === "lamp_light"
        ? effectColor != null && !isValidParkLightColor(effectColor)
        : effectColor != null)
      return res.status(400).json({ message: "Invalid colored light orb color" });
    if (((kind !== "decor" && (isWaterSource || (decorSurface !== "barrier" &&
        !(kind === "building" && decorSurface === "archway")))) ||
      (isWaterSource && decorSurface !== "barrier") ||
      (kind !== "decor" && kind !== "building" && decorEffects.length)) ||
      (kind !== "building" && (isShop || isBank || isCostumeShop || roomPurpose || shopItemIds.length)) ||
      (idleAnimation != null && ((kind !== "npc" && kind !== "mini_pet") || !isMiniPetAnimation(idleAnimation))) ||
      (kind === "mini_pet" ? !validSceneId(miniPetId) || assetId != null || effectType != null : miniPetId != null) ||
      (kind === "npc"
        ? assetId != null || effectType != null || !validSceneId(npcId)
        : npcId != null || (kind === "effect"
          ? (!isDoor && !validEffect(effectType)) || assetId != null : effectType != null))) {
      return res.status(400).json({ message: "Invalid object-specific settings" });
    }
    try {
      if (kind === "decor" || kind === "building") {
        const asset = await findAsset(db, worldId, assetId);
        if (!asset || asset.kind !== kind) return res.status(400).json({
          message: "Select a matching asset from this world's library",
        });
        if (!(await worldAssetCapacityAvailable(db, worldId, asset.id)))
          return res.status(409).json({ message: "World has reached its 300 distinct placed artwork limit." });
      }
      if (kind === "npc" && !(await validCatalogNpc(db, npcId)))
        return res.status(400).json({ message: "Choose an existing NPC from Admin NPCs" });
      const miniPet = kind === "mini_pet" ? (await loadSceneMiniPets(db, [miniPetId]))[0] : undefined;
      if (kind === "mini_pet" && !miniPet)
        return res.status(400).json({ message: "Choose an existing Mini Pet from the catalog" });
      if (legacyLocationId !== null &&
          (kind !== "building" || !(await validLegacyLocationPage(db, legacyLocationId))))
        return res.status(400).json({ message: "Select an existing old-world page with a background" });
      if (!(await validGlobalCatalogItems(db, shopItemIds))) return res.status(400).json({
        message: "Select existing shared inventory items for the shop",
      });
      if (!(await withinPlacementLimit(db, worldId)))
        return res.status(409).json({ message: "World placement limit reached" });
      // A world asset is the decor type. Copying/placing that asset must
      // inherit the existing type behavior even when an older client sends
      // default fields. Do not let a new placement silently reclassify it.
      const [sameType] = kind === "decor" ? await db.select({
        isWaterSource: worldScenePlacements.isWaterSource,
        decorSurface: worldScenePlacements.decorSurface,
      }).from(worldScenePlacements).where(and(
        eq(worldScenePlacements.worldId, worldId),
        eq(worldScenePlacements.kind, "decor"),
        eq(worldScenePlacements.assetId, assetId),
      )).orderBy(asc(worldScenePlacements.createdAt)).limit(1) : [];
      const placed = await db.transaction(async tx => {
      if (isDoor && !(await validDoorDestination(tx, worldId, doorBuildingId)))
        throw new BankError(400, "Choose a building in this world with an interior, an attraction, or a linked Mini Game activity.");
      const [placed] = await tx.insert(worldScenePlacements).values({
        worldId, kind, assetId: kind === "effect" || kind === "npc" || kind === "mini_pet" ? null : assetId,
        npcId: kind === "npc" ? npcId : null, effectType: isDoor ? (attached ? attachedWorldDoorReference(doorBuildingId) : worldDoorReference(doorBuildingId)) : effectType,
        miniPetId: kind === "mini_pet" ? miniPetId : null,
        idleAnimation: kind === "npc" || kind === "mini_pet" ? sceneIdleAnimation(idleAnimation, miniPet?.animationStyle) : null,
        effectColor: kind === "effect" && (effectType === "colored_light" || effectType === "lamp_light") ? effectColor : null,
        xPct: body.xPct, yPct: body.yPct, size: body.size,
        flipped: body.flipped, rotation: body.rotation ?? 0, layer: body.layer,
        decorEffects, isWaterSource: sameType?.isWaterSource ?? isWaterSource,
        decorSurface: sameType?.decorSurface ?? decorSurface,
        isShop, legacyLocationId, shopItemIds, shopItemPlacements: [],
      }).returning();
      if (isBank) await saveBankConfigInTransaction(tx, worldId, placed.id, true, 0);
      if (roomPurpose) await saveButtons(tx, worldId, placed.id, { revision: 1, buttons: [], roomPurpose });
      if (isCostumeShop) await saveButtons(tx, worldId, placed.id, { revision: 1, buttons: [SELECT_PET_BUTTON], costumeShop: DEFAULT_COSTUME_SHOP });
      return placed;
      });
      return res.status(201).json(roomPurpose === "attraction" || roomPurpose === "mini_game" ? { ...placed, roomPurpose } : placed);
    } catch (error) {
      if (error instanceof BankError) return res.status(error.status).json({message: error.message});
      console.error("[world-editor] placement create failed", error);
      return res.status(500).json({ message: "Could not place object" });
    }
  });

  app.patch("/api/admin/world-editor/:worldId/placements/:placementId", isAdmin, async (req, res) => {
    const worldId = await worldFrom(req, db);
    if (!worldId) return res.status(404).json({ message: "Unknown world" });
    try {
      const saved = await findPlacement(db, worldId, req.params.placementId);
      if (!saved) return res.status(404).json({ message: "Object not found in this world" });
      const body = req.body ?? {};
      const changes: Partial<typeof worldScenePlacements.$inferInsert> = {};
      for (const key of ["xPct", "yPct"] as const) if (key in body) {
        if (!validPosition(body[key])) return res.status(400).json({ message: "Invalid position" });
        changes[key] = body[key];
      }
      if ("size" in body) {
        if (!validSize(body.size) || (worldDoorTarget(saved) && body.size < MIN_WORLD_DOOR_SIZE)) return res.status(400).json({ message: "Invalid size" });
        changes.size = body.size;
      }
      if ("flipped" in body) {
        if (typeof body.flipped !== "boolean") return res.status(400).json({ message: "Invalid flip setting" });
        changes.flipped = body.flipped;
      }
      if ("idleAnimation" in body) {
        if ((saved.kind !== "npc" && saved.kind !== "mini_pet") || !isMiniPetAnimation(body.idleAnimation))
          return res.status(400).json({ message: "Choose Breathing or Float for this character" });
        changes.idleAnimation = body.idleAnimation;
      }
      if ("rotation" in body) {
        if (!canRotateWorldSceneKind(saved.kind) || !validWorldSceneRotation(body.rotation))
          return res.status(400).json({ message: "Invalid artwork rotation" });
        changes.rotation = body.rotation;
      }
      if ("layer" in body) {
        if (!validLayer(body.layer)) return res.status(400).json({ message: "Invalid layer" });
        changes.layer = body.layer;
      }
      const savedDoorTarget = worldDoorTarget(saved);
      const attaching = body.attachedDoor === true;
      const attached = isAttachedWorldDoor(saved) || attaching;
      if ("attachedDoor" in body && (!attaching || !savedDoorTarget ||
          !["xPct", "yPct", "size"].every(key => key in body)))
        return res.status(400).json({ message: "Supply a complete building door fit" });
      if (isAttachedWorldDoor(saved) && !attaching)
        return res.status(400).json({ message: "Edit the door from its building" });
      if (attached && !validAttachedWorldDoorFit({ ...saved, ...changes }))
        return res.status(400).json({ message: "Door must fit inside its building artwork" });
      if (attaching && savedDoorTarget) changes.effectType = attachedWorldDoorReference(savedDoorTarget);
      if ("doorBuildingId" in body) {
        if (attached || !worldDoorTarget(saved) || !validSceneId(body.doorBuildingId))
          return res.status(400).json({ message: "Invalid door destination" });
        changes.effectType = worldDoorReference(body.doorBuildingId);
      }
      if ("effectColor" in body) {
        if (saved.kind !== "effect" || (saved.effectType !== "colored_light" && saved.effectType !== "lamp_light") ||
          !isValidParkLightColor(body.effectColor))
          return res.status(400).json({ message: "Invalid colored light orb color" });
        changes.effectColor = body.effectColor;
      }
      if ("interiorDarkness" in body) {
        if (saved.kind !== "building" || !Number.isInteger(body.interiorDarkness) ||
            body.interiorDarkness < HOUSE_INTERIOR_DARKNESS_MIN ||
            body.interiorDarkness > HOUSE_INTERIOR_DARKNESS_MAX)
          return res.status(400).json({ message: "Interior darkness must be from 0 to 90%" });
        changes.interiorDarkness = body.interiorDarkness;
      }
      if ("interiorNightDarkness" in body) {
        if (saved.kind !== "building" || !Number.isInteger(body.interiorNightDarkness) ||
            body.interiorNightDarkness < HOUSE_INTERIOR_DARKNESS_MIN ||
            body.interiorNightDarkness > HOUSE_INTERIOR_DARKNESS_MAX)
          return res.status(400).json({ message: "Peak night darkness must be from 0 to 90%" });
        changes.interiorNightDarkness = body.interiorNightDarkness;
      }
      if ("decorEffects" in body) {
        if ((saved.kind !== "decor" && saved.kind !== "building") || !validDecorEffects(body.decorEffects))
          return res.status(400).json({ message: "Invalid attached effects" });
        changes.decorEffects = body.decorEffects;
      }
      if ("decorSurface" in body) {
        if (!isWorldDecorSurface(body.decorSurface) ||
            (saved.kind !== "decor" && !(saved.kind === "building" &&
              (body.decorSurface === "barrier" || body.decorSurface === "archway"))))
          return res.status(400).json({ message: "Invalid decoration or building behavior" });
        changes.decorSurface = body.decorSurface;
      }
      if ("isWaterSource" in body) {
        if (saved.kind !== "decor" || typeof body.isWaterSource !== "boolean")
          return res.status(400).json({ message: "Invalid water source" });
        changes.isWaterSource = body.isWaterSource;
      }
      // Existing water-source calls remain compatible. New editor calls send
      // both fields so one scene placement cannot be both water and walkable.
      const effectiveWater = changes.isWaterSource ?? saved.isWaterSource;
      const effectiveSurface = changes.decorSurface ?? saved.decorSurface;
      if (effectiveWater && effectiveSurface !== "barrier") {
        if (changes.isWaterSource === true && !("decorSurface" in body)) {
          changes.decorSurface = "barrier";
        } else if (changes.decorSurface && !("isWaterSource" in body)) {
          changes.isWaterSource = false;
        } else {
          return res.status(400).json({ message: "Water Source must be selected on its own" });
        }
      }
      if ("legacyLocationId" in body) {
        if (saved.kind !== "building" || !(await validLegacyLocationPage(db, body.legacyLocationId)))
          return res.status(400).json({ message: "Invalid old-world page link" });
        changes.legacyLocationId = body.legacyLocationId;
      }
      if ("isShop" in body) {
        if (saved.kind !== "building" || typeof body.isShop !== "boolean")
          return res.status(400).json({ message: "Invalid shop setting" });
        changes.isShop = body.isShop;
      }
      if ("shopItemIds" in body) {
        if (saved.kind !== "building" || !validShopIds(body.shopItemIds) ||
          !(await validGlobalCatalogItems(db, body.shopItemIds)))
          return res.status(400).json({ message: "Invalid shop stock" });
        changes.shopItemIds = body.shopItemIds;
        changes.shopItemPlacements = saved.shopItemPlacements.filter(p => body.shopItemIds.includes(p.itemId));
      }
      if ("shopItemPlacements" in body) {
        const activeStock = changes.shopItemIds ?? saved.shopItemIds;
        if (saved.kind !== "building" || !validParkShopPlacements(body.shopItemPlacements) ||
          body.shopItemPlacements.some((p: ParkShopPlacement) => !activeStock.includes(p.itemId))) {
          return res.status(400).json({ message: "Invalid shop merchandise layout" });
        }
        changes.shopItemPlacements = body.shopItemPlacements;
      }
      if (!Object.keys(changes).length) return res.status(400).json({ message: "No changes supplied" });
      const updated = await db.transaction(async tx => {
        if (attaching) {
          await tx.select({ worldId: worldSceneDrafts.worldId }).from(worldSceneDrafts)
            .where(eq(worldSceneDrafts.worldId, worldId)).for("update");
          if (!(await validDoorDestination(tx, worldId, savedDoorTarget)))
            throw new BankError(400, "Choose a building in this world with an interior, an attraction, or a linked Mini Game activity.");
          const [current] = await tx.select().from(worldScenePlacements).where(and(
            eq(worldScenePlacements.worldId, worldId), eq(worldScenePlacements.id, saved.id))).for("update");
          if (worldDoorTarget(current) !== savedDoorTarget)
            throw new BankError(409, "This doorway has changed. Reopen the building editor.");
        }
        // A legacy world-space marker becomes building-local when the admin
        // moves/resizes/flips its owner. Lock the ground before the building,
        // matching the expansion transaction's lock order.
        if (saved.kind === "building" && ["xPct", "yPct", "size", "flipped", "rotation"].some(key => key in changes)) {
          const [draft] = await tx.select().from(worldSceneDrafts).where(eq(worldSceneDrafts.worldId, worldId)).for("update");
          const [building] = await tx.select().from(worldScenePlacements).where(and(
            eq(worldScenePlacements.worldId, worldId), eq(worldScenePlacements.id, saved.id))).for("update");
          if (building) {
            const legacyDoors = await tx.select().from(worldScenePlacements).where(and(
              eq(worldScenePlacements.worldId, worldId), eq(worldScenePlacements.kind, "effect"),
              eq(worldScenePlacements.effectType, worldDoorReference(saved.id)))).for("update");
            const world = parkGroundSize(draft?.groundLevel ?? defaultWorldSceneDraft(worldId).groundLevel);
            for (const door of legacyDoors) {
              await tx.update(worldScenePlacements).set({
                ...buildingWorldDoorFit(door, building, world), effectType: attachedWorldDoorReference(saved.id),
              }).where(and(eq(worldScenePlacements.worldId, worldId), eq(worldScenePlacements.id, door.id)));
            }
          }
        }
        if ("doorBuildingId" in body && !(await validDoorDestination(tx, worldId, body.doorBuildingId)))
          throw new BankError(400, "Choose a building in this world with an interior, an attraction, or a linked Mini Game activity.");
        if (changes.isShop === true || changes.legacyLocationId) {
          await tx.select({ id: worldScenePlacements.id }).from(worldScenePlacements)
            .where(and(eq(worldScenePlacements.worldId, worldId), eq(worldScenePlacements.id, saved.id))).for("update");
          if (await bankConfig(tx, worldId, saved.id))
            throw new BankError(409, "Turn off Bank before changing this building into a shop or linking an old-world page.");
          const settings = await loadButtons(tx, worldId, saved.id);
          if (settings.roomPurpose) throw new BankError(409, "Turn off the other building type before changing this building into a shop or linking an old-world page.");
          if (settings.costumeShop)
            throw new BankError(409, "Turn off Costume Shop before changing this building into a shop or linking an old-world page.");
        }
        const [placed] = await tx.update(worldScenePlacements).set(changes).where(
          and(eq(worldScenePlacements.worldId, worldId), eq(worldScenePlacements.id, saved.id))).returning();
        // An asset is the decor type: synchronize role, water-source status
        // and linked visual effects for all copies within THIS world, but not
        // placement transforms, NPCs, buildings, or neighboring world assets.
        if (placed && saved.kind === "decor" && saved.assetId &&
            ("decorEffects" in changes || "decorSurface" in changes || "isWaterSource" in changes)) {
          await tx.update(worldScenePlacements)
            .set({
              ...("decorEffects" in changes ? { decorEffects: placed.decorEffects } : {}),
              ...( "decorSurface" in changes || "isWaterSource" in changes
                ? { decorSurface: placed.decorSurface, isWaterSource: placed.isWaterSource } : {}),
            })
            .where(and(
              eq(worldScenePlacements.worldId, worldId),
              eq(worldScenePlacements.kind, "decor"),
              eq(worldScenePlacements.assetId, saved.assetId),
            ));
        }
        return placed;
      });
      return res.json(updated);
    } catch (error) {
      if (error instanceof BankError) return res.status(error.status).json({message: error.message});
      console.error("[world-editor] placement update failed", error);
      return res.status(500).json({ message: "Could not update placement" });
    }
  });

  app.delete("/api/admin/world-editor/:worldId/placements/:placementId", isAdmin, async (req, res) => {
    const worldId = await worldFrom(req, db);
    if (!worldId) return res.status(404).json({ message: "Unknown world" });
    const id = req.params.placementId;
    if (!validSceneId(id)) return res.status(404).json({ message: "Object not found" });
    try {
      const deleted = await db.transaction(async tx => {
        const [placement] = await tx.select({ kind: worldScenePlacements.kind }).from(worldScenePlacements)
          .where(and(eq(worldScenePlacements.worldId, worldId), eq(worldScenePlacements.id, id))).for("update");
        if (placement?.kind === "building" && await hasBankMembers(tx, id))
          throw new BankError(409, "This bank has members and cannot be removed.");
        const removed = await tx.delete(worldScenePlacements).where(
          and(eq(worldScenePlacements.worldId, worldId), eq(worldScenePlacements.id, id)))
          .returning({ id: worldScenePlacements.id, kind: worldScenePlacements.kind });
        if (removed[0]?.kind === "building") {
          await tx.delete(worldScenePlacements).where(and(eq(worldScenePlacements.worldId, worldId),
            eq(worldScenePlacements.kind, "effect"), inArray(worldScenePlacements.effectType, [worldDoorReference(id), attachedWorldDoorReference(id)])));
          await tx.delete(gameSettings).where(eq(gameSettings.key, worldRoomExitKey(worldId, id)));
          await tx.delete(gameSettings).where(eq(gameSettings.key, roomButtonKey(worldId,id)));
        }
        return removed;
      });
      return deleted.length ? res.json({ deleted: true }) : res.status(404).json({ message: "Object not found" });
    } catch (error) {
      if (error instanceof BankError) return res.status(error.status).json({message: error.message});
      console.error("[world-editor] placement delete failed", error);
      return res.status(500).json({ message: "Could not delete placement" });
    }
  });

  // Private-draft equivalent of Pet Park's one-tap Clear terrain control.
  // Restrict deletion to this world's terrain placements; other scene content,
  // Pet Park and existing player worlds remain untouched.
  app.delete("/api/admin/world-editor/:worldId/terrain", isAdmin, async (req, res) => {
    const worldId = await worldFrom(req, db);
    if (!worldId) return res.status(404).json({ message: "Unknown world" });
    try {
      const deleted = await db.delete(worldScenePlacements).where(and(
        eq(worldScenePlacements.worldId, worldId),
        eq(worldScenePlacements.kind, "terrain"),
      )).returning({ id: worldScenePlacements.id });
      return res.json({ deleted: deleted.length });
    } catch (error) {
      console.error("[world-editor] clearing terrain failed", error);
      return res.status(500).json({ message: "Could not clear world terrain" });
    }
  });

  // The same centered isometric grid as Pet Park, but no Pet Park table writes.
  app.post("/api/admin/world-editor/:worldId/terrain-strokes", isAdmin, async (req, res) => {
    const worldId = await worldFrom(req, db);
    if (!worldId) return res.status(404).json({ message: "Unknown world" });
    const { type, size, points } = req.body ?? {};
    if (!isWorldTerrainType(type) || !WORLD_TERRAIN_BRUSH_SIZES.includes(size) ||
      !Array.isArray(points) || points.length < 1 || points.length > 60 ||
      !points.every(p => p && validPosition(p.xPct) && validPosition(p.yPct))) {
      return res.status(400).json({ message: "Invalid terrain stroke" });
    }
    try {
      const [saved] = await db.select({ groundLevel: worldSceneDrafts.groundLevel })
        .from(worldSceneDrafts).where(eq(worldSceneDrafts.worldId, worldId));
      const level = saved?.groundLevel ?? defaultWorldSceneDraft(worldId).groundLevel;
      const dimensions = parkGroundSize(level);
      const cells = new Map<string, { xPct: number; yPct: number; key: string }>();
      for (const point of points) {
        const cell = worldTerrainCell(point, dimensions, type, size);
        if (!cell) return res.status(400).json({ message: "Terrain stroke is outside the ground" });
        cells.set(cell.key, cell);
      }
      const [countRow] = await db.select({ total: count() }).from(worldScenePlacements)
        .where(eq(worldScenePlacements.worldId, worldId));
      if (countRow.total + cells.size > MAX_OBJECTS)
        return res.status(409).json({ message: "World terrain is full" });
      const created = await db.insert(worldScenePlacements).values([...cells.values()].map(cell => ({
        worldId, kind: "terrain", effectType: type, terrainKey: cell.key,
        xPct: cell.xPct, yPct: cell.yPct, size,
        flipped: false, layer: 0,
      }))).onConflictDoNothing().returning();
      return res.status(201).json({ items: created });
    } catch (error) {
      console.error("[world-editor] terrain stroke failed", error);
      return res.status(500).json({ message: "Could not paint terrain" });
    }
  });

  // One direct erase stroke; only tiles of the chosen material in this world.
  // No confirmation dialog, and never touches Pet Park or another realm.
  app.post("/api/admin/world-editor/:worldId/terrain-erase", isAdmin, async (req, res) => {
    const worldId = await worldFrom(req, db);
    if (!worldId) return res.status(404).json({ message: "Unknown world" });
    const { type, size, points } = req.body ?? {};
    if (!isWorldTerrainType(type) || !WORLD_TERRAIN_BRUSH_SIZES.includes(size) ||
      !Array.isArray(points) || points.length < 1 || points.length > 60 ||
      !points.every(p => p && validPosition(p.xPct) && validPosition(p.yPct))) {
      return res.status(400).json({ message: "Invalid terrain erase stroke" });
    }
    try {
      const [saved] = await db.select({ groundLevel: worldSceneDrafts.groundLevel })
        .from(worldSceneDrafts).where(eq(worldSceneDrafts.worldId, worldId));
      const dimensions = parkGroundSize(saved?.groundLevel ?? defaultWorldSceneDraft(worldId).groundLevel);
      const keys = new Set<string>();
      for (const point of points) {
        const cell = worldTerrainCell(point, dimensions, type, size);
        if (cell) keys.add(cell.key);
      }
      if (!keys.size) return res.json({ deleted: 0 });
      const deleted = await db.delete(worldScenePlacements).where(and(
        eq(worldScenePlacements.worldId, worldId),
        eq(worldScenePlacements.kind, "terrain"),
        inArray(worldScenePlacements.terrainKey, [...keys]),
      )).returning({ id: worldScenePlacements.id });
      return res.json({ deleted: deleted.length });
    } catch (error) {
      console.error("[world-editor] terrain erase failed", error);
      return res.status(500).json({ message: "Could not erase terrain" });
    }
  });

  app.post("/api/admin/world-editor/:worldId/interior-items", isAdmin, async (req, res) => {
    const worldId = await worldFrom(req, db);
    if (!worldId) return res.status(404).json({ message: "Unknown world" });
    const body = req.body ?? {};
    const roomDoor = body.roomDoor === true;
    if (("roomDoor" in body && (!roomDoor || body.kind !== "effect" || body.effectType != null || body.size < MIN_WORLD_DOOR_SIZE)) ||
        !validSceneId(body.buildingId) || !["decor", "effect", "mini_pet"].includes(body.kind) ||
        !validPosition(body.xPct) || !validPosition(body.yPct) ||
        !validSize(body.size) || typeof body.flipped !== "boolean" ||
        (body.rotation !== undefined && !validWorldSceneRotation(body.rotation)) ||
        (body.kind !== "decor" && (body.rotation ?? 0) !== 0)) {
      return res.status(400).json({ message: "Invalid interior item" });
    }
    try {
      const building = await findPlacement(db, worldId, body.buildingId);
      if (!building || building.kind !== "building")
        return res.status(400).json({ message: "Select a building from this world" });
      if (body.kind === "decor") {
        const asset = await findAsset(db, worldId, body.assetId);
        if (!asset || asset.kind !== "decor" || body.effectType != null)
          return res.status(400).json({ message: "Select an interior decoration from this world" });
        if (!(await worldAssetCapacityAvailable(db, worldId, asset.id)))
          return res.status(409).json({ message: "World has reached its 300 distinct placed artwork limit." });
      } else if (body.kind === "mini_pet") {
        if (!validSceneId(body.assetId) || body.effectType != null || !(await loadSceneMiniPets(db, [body.assetId]))[0])
          return res.status(400).json({ message: "Select a Mini Pet from the shared catalog" });
      } else if ((!roomDoor && !validEffect(body.effectType)) || body.assetId != null) {
        return res.status(400).json({ message: "Invalid interior effect" });
      }
      if (body.effectColor != null && !validInteriorEffectColor(body.kind, body.effectType, body.effectColor))
        return res.status(400).json({ message: "Invalid interior lamp light color" });
      const [row] = await db.select({ total: count() }).from(worldSceneInteriorItems).where(
        and(eq(worldSceneInteriorItems.worldId, worldId), eq(worldSceneInteriorItems.buildingId, building.id)));
      if (row.total >= MAX_INTERIOR) return res.status(409).json({ message: "Interior item limit reached" });
      const [created] = await db.insert(worldSceneInteriorItems).values({
        worldId, buildingId: building.id, kind: body.kind === "mini_pet" ? "effect" : body.kind,
        assetId: body.kind === "decor" ? body.assetId : null,
        effectType: roomDoor ? roomDoorReference() : body.kind === "mini_pet" ? roomMiniPetEffectReference(body.assetId) : body.kind === "effect" ? body.effectType : null,
        effectColor: body.effectColor ?? null,
        xPct: body.xPct, yPct: body.yPct, size: body.size, flipped: body.flipped, rotation: body.rotation ?? 0,
      }).returning();
      return res.status(201).json(decodeWorldInteriorItem(created));
    } catch (error) {
      console.error("[world-editor] interior create failed", error);
      return res.status(500).json({ message: "Could not add interior object" });
    }
  });

  app.patch("/api/admin/world-editor/:worldId/interior-items/:itemId", isAdmin, async (req, res) => {
    const worldId = await worldFrom(req, db);
    if (!worldId) return res.status(404).json({ message: "Unknown world" });
    const id = req.params.itemId;
    if (!validSceneId(id)) return res.status(404).json({ message: "Interior item not found" });
    try {
      const [saved] = await db.select().from(worldSceneInteriorItems).where(
        and(eq(worldSceneInteriorItems.worldId, worldId), eq(worldSceneInteriorItems.id, id)));
      if (!saved) return res.status(404).json({ message: "Interior item not found" });
      const body = req.body ?? {};
      const changes: Partial<typeof worldSceneInteriorItems.$inferInsert> = {};
      if ("roomImageData" in body) {
        if (!isRoomDoor(saved)) return res.status(400).json({message: "Select a room door first"});
        const error = artworkValidationMessage(body.roomImageData, "Room artwork");
        if (error) return res.status(error.status).json({message: error.message});
        changes.effectType = roomDoorReference(await processWorldImage(body.roomImageData, 2400));
      }
      if ("effectColor" in body) {
        if (!validInteriorEffectColor(saved.kind, saved.effectType, body.effectColor))
          return res.status(400).json({ message: "Invalid interior lamp light color" });
        changes.effectColor = body.effectColor;
      }
      for (const key of ["xPct", "yPct"] as const) if (key in body) {
        if (!validPosition(body[key])) return res.status(400).json({ message: "Invalid position" });
        changes[key] = body[key];
      }
      if ("size" in body) {
        if (!validSize(body.size) || (isRoomDoor(saved) && body.size < MIN_WORLD_DOOR_SIZE)) return res.status(400).json({ message: "Invalid size" });
        changes.size = body.size;
      }
      if ("flipped" in body) {
        if (typeof body.flipped !== "boolean") return res.status(400).json({ message: "Invalid flip" });
        changes.flipped = body.flipped;
      }
      if ("rotation" in body) {
        if (saved.kind !== "decor" || !validWorldSceneRotation(body.rotation))
          return res.status(400).json({ message: "Invalid interior artwork rotation" });
        changes.rotation = body.rotation;
      }
      if (!Object.keys(changes).length) return res.status(400).json({ message: "No changes supplied" });
      const [updated] = await db.update(worldSceneInteriorItems).set(changes).where(
        and(eq(worldSceneInteriorItems.worldId, worldId), eq(worldSceneInteriorItems.id, id))).returning();
      return res.json(decodeWorldInteriorItem(updated));
    } catch (error) {
      console.error("[world-editor] interior update failed", error);
      return res.status(500).json({ message: "Could not update interior item" });
    }
  });

  app.delete("/api/admin/world-editor/:worldId/interior-items/:itemId", isAdmin, async (req, res) => {
    const worldId = await worldFrom(req, db);
    if (!worldId) return res.status(404).json({ message: "Unknown world" });
    const id = req.params.itemId;
    if (!validSceneId(id)) return res.status(404).json({ message: "Interior item not found" });
    try {
      const deleted = await db.delete(worldSceneInteriorItems).where(
        and(eq(worldSceneInteriorItems.worldId, worldId), eq(worldSceneInteriorItems.id, id)))
        .returning({ id: worldSceneInteriorItems.id });
      return deleted.length ? res.json({ deleted: true }) : res.status(404).json({ message: "Interior item not found" });
    } catch (error) {
      console.error("[world-editor] interior delete failed", error);
      return res.status(500).json({ message: "Could not delete interior item" });
    }
  });
}
