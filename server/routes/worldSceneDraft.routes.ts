import { readHolidayEvent } from "../holidayEvent";
import { worldSceneMaxGroundLevel, parseAttractionSceneId, attractionLightingKey, parseAttractionDimmer } from "@shared/worlds/worldAttractions";
import { attractionSceneDenial, readAttractionDimmer } from "../attractionSceneAccess";
import { ATTACHED_WORLD_DOOR_PREFIX } from "@shared/worlds/worldDoors";
import type { Express, RequestHandler } from "express";
import { and, eq, inArray, sql } from "drizzle-orm";
import { gameSettings, worldSceneDrafts, worldScenePlacements } from "@shared/schema";
import { parseWorldEntryPoint, savedWorldEntryPoint, worldEntryPointKey } from "@shared/worlds/worldEntryPoint";
import { parseBuildingTrail, readSavedBuildingTrails, worldBuildingTrailsAtLevel, worldBuildingTrailsKey, WORLD_BUILDING_TRAIL_MAX_ROUTES } from "@shared/worlds/worldSceneBuildingTrails";
import { validSceneId } from "@shared/worlds/worldSceneContent";
import { parkGroundSize } from "@shared/petParkGround";
import { defaultWorldSceneDraft, isEditableWorldSceneId, parseWorldSceneDraftSettings } from "@shared/worlds/worldSceneDraft";
import type { db as database } from "../db";

/**
 * Admin-only draft endpoints. No public read route or publishing side effects.
 * The path's stable world ID scopes every query and upsert.
 */
export function registerWorldSceneDraftRoutes(
  app: Express,
  { db, isAdmin }: { db: typeof database; isAdmin: RequestHandler },
): void {
  app.get("/api/admin/world-editor/:worldId/draft", isAdmin, async (req, res) => {
    const worldId = req.params.worldId;
    if (typeof worldId !== "string" || !isEditableWorldSceneId(worldId)) {
      return res.status(404).json({ message: "Unknown world" });
    }
    try {
      const denial = await attractionSceneDenial(db, worldId, undefined, true);
      if (denial) return res.status(denial.status).json({ message: denial.message });
      const [saved] = await db.select().from(worldSceneDrafts)
        .where(eq(worldSceneDrafts.worldId, worldId)).limit(1);
      const sceneSettings = await db.select().from(gameSettings).where(inArray(gameSettings.key, [worldEntryPointKey(worldId), worldBuildingTrailsKey(worldId)]));
      const entry = sceneSettings.find(row => row.key === worldEntryPointKey(worldId));
      const trails = readSavedBuildingTrails(sceneSettings.find(row => row.key === worldBuildingTrailsKey(worldId))?.value);
      const entryPoint = savedWorldEntryPoint(entry?.value, saved?.groundLevel ?? 1);
      const buildingTrails = worldBuildingTrailsAtLevel(trails, saved?.groundLevel ?? 1);
      const attractionSettings = parseAttractionSceneId(worldId) ? {
        attractionDimmer: await readAttractionDimmer(db,worldId),
        holidayEventEnabled: (await readHolidayEvent(db,worldId)).enabled,
      } : {};
      return res.json(saved
        ? {
          entryPoint, buildingTrails, ...attractionSettings,
          worldId,
          groundLevel: saved.groundLevel,
          groundTheme: saved.groundTheme,
          updatedAt: saved.updatedAt.toISOString(),
          hasSavedDraft: true,
        }
        : { ...defaultWorldSceneDraft(worldId), entryPoint, buildingTrails, ...attractionSettings });
    } catch (error) {
      console.error("[world-editor] draft read failed", error);
      return res.status(500).json({ message: "Unable to load world draft" });
    }
  });

  // The dimmer is a small independent write: no scene assets, ground geometry,
  // or holiday reward config are rewritten, and it can be adjusted while live.
  app.put("/api/admin/world-editor/:worldId/lighting", isAdmin, async (req,res)=>{
    const worldId=String(req.params.worldId), dimmer=parseAttractionDimmer(req.body?.dimmer);
    if(!parseAttractionSceneId(worldId))return res.status(404).json({message:"Attraction not found"});
    if(dimmer===null)return res.status(400).json({message:"Invalid scene dimmer"});
    try {
      const denial=await attractionSceneDenial(db,worldId,undefined,true);
      if(denial)return res.status(denial.status).json({message:denial.message});
      const key=attractionLightingKey(worldId),value=String(dimmer);
      await db.insert(gameSettings).values({key,value}).onConflictDoUpdate({target:gameSettings.key,set:{value}});
      return res.json({attractionDimmer:dimmer});
    } catch(error) {
      console.error("[world-editor] attraction lighting save failed",error);
      return res.status(500).json({message:"Could not save scene lighting"});
    }
  });

  // A dedicated admin write changes only this world's one entry setting.
  app.put("/api/admin/world-editor/:worldId/entry-point", isAdmin, async (req, res) => {
    const worldId = req.params.worldId;
    if (typeof worldId !== "string" || !isEditableWorldSceneId(worldId))
      return res.status(404).json({ message: "Unknown world" });
    const point = parseWorldEntryPoint(req.body);
    if (!point) return res.status(400).json({ message: "Invalid entry point" });
    try {
      const denial = await attractionSceneDenial(db, worldId, undefined, true);
      if (denial) return res.status(denial.status).json({ message: denial.message });
      const [draft] = await db.select().from(worldSceneDrafts).where(eq(worldSceneDrafts.worldId, worldId)).limit(1);
      const groundLevel = draft?.groundLevel ?? 1;
      if (req.body.groundLevel !== groundLevel)
        return res.status(409).json({ message: "Ground size changed. Reload the world before moving its entry." });
      const key = worldEntryPointKey(worldId);
      const value = JSON.stringify({ ...point, groundLevel });
      await db.insert(gameSettings).values({ key, value })
        .onConflictDoUpdate({ target: gameSettings.key, set: { value } });
      return res.json({ entryPoint: point });
    } catch (error) {
      console.error("[world-editor] entry point save failed", error);
      return res.status(500).json({ message: "Unable to save world entry point" });
    }
  });

  // Save only the selected building's trail, keeping other saved trails intact.
  // The admin-only endpoint shares the existing settings store and verifies the
  // placed building belongs to this world (not merely a catalog asset).
  app.put("/api/admin/world-editor/:worldId/building-trail", isAdmin, async (req, res) => {
    const worldId = req.params.worldId;
    if (typeof worldId !== "string" || !isEditableWorldSceneId(worldId))
      return res.status(404).json({ message: "Unknown world" });
    const { buildingId, points, groundLevel } = req.body ?? {};
    const removing = points === null;
    const trail = removing ? null : parseBuildingTrail({ buildingId, points, groundLevel });
    if (!validSceneId(buildingId) || (!removing && !trail))
      return res.status(400).json({ message: "Choose a building and at least two valid trail points." });
    try {
      const denial = await attractionSceneDenial(db, worldId, undefined, true);
      if (denial) return res.status(denial.status).json({ message: denial.message });
      const result = await db.transaction(async tx => {
        const [draft] = await tx.select().from(worldSceneDrafts).where(eq(worldSceneDrafts.worldId, worldId)).for("update");
        const currentLevel = draft?.groundLevel ?? 1;
        if (groundLevel !== currentLevel) return { error: "Ground size changed. Reload before saving a trail.", status: 409 } as const;
        const buildings = await tx.select({ id: worldScenePlacements.id }).from(worldScenePlacements)
          .where(and(eq(worldScenePlacements.worldId, worldId), eq(worldScenePlacements.kind, "building")));
        const ids = new Set(buildings.map(building => building.id));
        if (!ids.has(buildingId)) return { error: "Building not found in this world.", status: 404 } as const;
        const key = worldBuildingTrailsKey(worldId);
        await tx.insert(gameSettings).values({ key, value: "[]" }).onConflictDoNothing();
        const [saved] = await tx.select().from(gameSettings).where(eq(gameSettings.key, key)).for("update");
        const next = readSavedBuildingTrails(saved?.value).filter(item => ids.has(item.buildingId) && item.buildingId !== buildingId);
        if (trail) next.push(trail);
        if (next.length > WORLD_BUILDING_TRAIL_MAX_ROUTES)
          return { error: "Too many saved trails. Remove one before adding another.", status: 409 } as const;
        await tx.update(gameSettings).set({ value: JSON.stringify(next) }).where(eq(gameSettings.key, key));
        return { buildingTrails: worldBuildingTrailsAtLevel(next, currentLevel) };
      });
      if ("error" in result) return res.status(result.status!).json({ message: result.error });
      return res.json(result);
    } catch (error) {
      console.error("[world-editor] building trail save failed", error);
      return res.status(500).json({ message: "Unable to save building trail" });
    }
  });

  app.put("/api/admin/world-editor/:worldId/draft", isAdmin, async (req, res) => {
    const worldId = req.params.worldId;
    if (typeof worldId !== "string" || !isEditableWorldSceneId(worldId)) {
      return res.status(404).json({ message: "Unknown world" });
    }
    const settings = parseWorldSceneDraftSettings(req.body);
    if (!settings || settings.groundLevel > worldSceneMaxGroundLevel(worldId)) {
      return res.status(400).json({ message: "Invalid ground settings" });
    }
    try {
      const denial = await attractionSceneDenial(db, worldId, undefined, true);
      if (denial) return res.status(denial.status).json({ message: denial.message });
      // Keep authored world-space positions fixed when expanding the scene.
      // This transaction never touches Pet Park or the original world.
      const saved = await db.transaction(async (tx) => {
        const defaults = defaultWorldSceneDraft(worldId);
        await tx.insert(worldSceneDrafts)
          .values({ worldId, groundLevel: defaults.groundLevel, groundTheme: defaults.groundTheme })
          .onConflictDoNothing();
        const [previous] = await tx.select().from(worldSceneDrafts)
          .where(eq(worldSceneDrafts.worldId, worldId)).for("update");
        if (previous.groundLevel !== settings.groundLevel) {
          const oldSize = parkGroundSize(previous.groundLevel);
          const newSize = parkGroundSize(settings.groundLevel);
          const xRatio = oldSize.width / newSize.width;
          const yRatio = oldSize.height / newSize.height;
          // Refuse a shrink that would move authored scenery beyond the new
          // ground rather than clipping or silently changing its geometry.
          const outside = await tx.execute(sql`
            SELECT id FROM world_scene_placements
            WHERE world_id = ${worldId}
            AND NOT (kind = 'effect' AND starts_with(COALESCE(effect_type, ''), ${ATTACHED_WORLD_DOOR_PREFIX}))
            AND (0.5 + (x_pct - 0.5) * ${xRatio} NOT BETWEEN 0 AND 1
              OR 0.5 + (y_pct - 0.5) * ${yRatio} NOT BETWEEN 0 AND 1)
            LIMIT 1
          `);
          if (outside.rows.length) throw new RangeError("Ground cannot shrink around placed objects");
          await tx.execute(sql`
            UPDATE world_scene_placements SET
              x_pct = 0.5 + (x_pct - 0.5) * ${xRatio},
              y_pct = 0.5 + (y_pct - 0.5) * ${yRatio}
            WHERE world_id = ${worldId}
            AND NOT (kind = 'effect' AND starts_with(COALESCE(effect_type, ''), ${ATTACHED_WORLD_DOOR_PREFIX}))
          `);
        }
        const [updated] = await tx.update(worldSceneDrafts)
          .set({ ...settings, updatedAt: new Date() })
          .where(eq(worldSceneDrafts.worldId, worldId)).returning();
        return updated;
      });
      const sceneSettings = await db.select().from(gameSettings).where(inArray(gameSettings.key, [worldEntryPointKey(worldId), worldBuildingTrailsKey(worldId)]));
      const entry = sceneSettings.find(row => row.key === worldEntryPointKey(worldId));
      return res.json({
        buildingTrails: worldBuildingTrailsAtLevel(readSavedBuildingTrails(sceneSettings.find(row => row.key === worldBuildingTrailsKey(worldId))?.value), saved.groundLevel),
        entryPoint: savedWorldEntryPoint(entry?.value, saved.groundLevel),
        ...(parseAttractionSceneId(worldId) ? {
          attractionDimmer: await readAttractionDimmer(db,worldId),
          holidayEventEnabled: (await readHolidayEvent(db,worldId)).enabled,
        } : {}),
        worldId, groundLevel: saved.groundLevel, groundTheme: saved.groundTheme,
        updatedAt: saved.updatedAt.toISOString(), hasSavedDraft: true,
      });
    } catch (error) {
      if (error instanceof RangeError) return res.status(409).json({ message: error.message });
      console.error("[world-editor] draft save failed", error);
      return res.status(500).json({ message: "Unable to save world draft" });
    }
  });
}
