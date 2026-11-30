import { enemyDropListSchema } from "@shared/enemyDropCatalog";
import type { Express, RequestHandler } from "express";
import sharp from "sharp";
import { enemyCombatStyleSchema, enemyStatSchema } from "@shared/enemyCombatStyle";
import { enemyPartCreateSchema, enemyPartUpdateSchema, enemyFacingSchema, ENEMY_PART_LIMIT } from "@shared/enemyArtwork";
import { cachedEnemyArtwork, enemyImageBytes } from "../enemyArtwork";

export interface EnemyAdminRouteDependencies {
  storage: typeof import("../storage").storage;
  isAdmin: RequestHandler;
}

/**
 * Enemy Database and Enemy Parts admin routes extracted from the legacy route
 * registry. Enemy parts are authored once, with a reusable read-only artwork
 * representation for every game surface that consumes an enemy image URL.
 */
export function registerEnemyAdminRoutes(
  app: Express,
  { storage, isAdmin }: EnemyAdminRouteDependencies,
): void {
  // ── Enemy Database Routes ─────────────────────────────────────────────────
  app.get("/api/admin/enemies", isAdmin, async (_req, res) => {
    try {
      const all = await storage.getAllEnemies();
      return res.json(all);
    } catch (err: any) {
      return res.status(err?.code === "INVALID_ENEMY_DROPS" ? 400 : 500).json({ message: err.message });
    }
  });

  app.get("/api/admin/enemies/:id/drop-items", isAdmin, async (req,res)=>{
    try {
      const items=await storage.getEnemyDropItems(req.params.id as string);
      return items===null?res.status(404).json({message:"Enemy not found"}):res.json(items);
    }catch{return res.status(500).json({message:"Could not load drop items"});}
  });

  app.post("/api/admin/enemies", isAdmin, async (req, res) => {
    try {
      const { name, atk, health, isBoss, special1, special2, special3, imageData, combatStyle, drops, naturalFacing } = req.body ?? {};
      if ((atk !== undefined && !enemyStatSchema.safeParse(atk).success) || (health !== undefined && !enemyStatSchema.safeParse(health).success))
        return res.status(400).json({ message: "Attack power and health must be whole numbers from 1 to 1,000,000" });
      const facing=naturalFacing===undefined?undefined:enemyFacingSchema.safeParse(naturalFacing);
      if(facing&&!facing.success)return res.status(400).json({message:"Choose left or right artwork direction"});
      const parsedDrops = drops === undefined ? undefined : enemyDropListSchema.safeParse(drops);
      if (parsedDrops && !parsedDrops.success)
        return res.status(400).json({ message: "Choose valid catalog drop items and whole-number chances from 1 to 100%" });
      const style = combatStyle === undefined ? undefined : enemyCombatStyleSchema.safeParse(combatStyle);
      if (style && !style.success) return res.status(400).json({ message: "Invalid attack effect or color" });
      if (typeof name !== "string" || !name.trim()) return res.status(400).json({ message: "Name is required" });
      let imageUrl: string | undefined = undefined;
      if (imageData) {
        const base64Data = imageData.replace(/^data:image\/\w+;base64,/, "");
        const imageBuffer = Buffer.from(base64Data, "base64");
        const resized = await sharp(imageBuffer)
          .resize(400, 400, { fit: "inside", withoutEnlargement: true })
          .png()
          .toBuffer();
        imageUrl = `data:image/png;base64,${resized.toString("base64")}`;
      }
      const enemy = await storage.createEnemy({
        name: name.trim(),
        imageUrl: imageUrl ?? null,
        atk: atk ?? 10,
        health: health ?? 100,
        isBoss: isBoss ?? false,
        special1: special1 ?? null,
        special2: special2 ?? null,
        special3: special3 ?? null,
      }, style?.data, parsedDrops?.data, facing?.data);
      return res.json(enemy);
    } catch (err: any) {
      return res.status(err?.code === "INVALID_ENEMY_DROPS" ? 400 : 500).json({ message: err.message });
    }
  });

  app.patch("/api/admin/enemies/:id", isAdmin, async (req, res) => {
    try {
      const { name, atk, health, isBoss, special1, special2, special3, imageData, combatStyle, drops, naturalFacing } = req.body ?? {};
      if ((atk !== undefined && !enemyStatSchema.safeParse(atk).success) || (health !== undefined && !enemyStatSchema.safeParse(health).success))
        return res.status(400).json({ message: "Attack power and health must be whole numbers from 1 to 1,000,000" });
      const facing=naturalFacing===undefined?undefined:enemyFacingSchema.safeParse(naturalFacing);
      if(facing&&!facing.success)return res.status(400).json({message:"Choose left or right artwork direction"});
      const parsedDrops = drops === undefined ? undefined : enemyDropListSchema.safeParse(drops);
      if (parsedDrops && !parsedDrops.success)
        return res.status(400).json({ message: "Choose valid catalog drop items and whole-number chances from 1 to 100%" });
      const style = combatStyle === undefined ? undefined : enemyCombatStyleSchema.safeParse(combatStyle);
      if (style && !style.success) return res.status(400).json({ message: "Invalid attack effect or color" });
      const updates: any = {};
      if (name !== undefined) {
        if (typeof name !== "string" || !name.trim()) return res.status(400).json({ message: "Name is required" });
        updates.name = name.trim();
      }
      if (atk !== undefined) updates.atk = atk;
      if (health !== undefined) updates.health = health;
      if (isBoss !== undefined) updates.isBoss = isBoss;
      if (special1 !== undefined) updates.special1 = special1;
      if (special2 !== undefined) updates.special2 = special2;
      if (special3 !== undefined) updates.special3 = special3;
      if (imageData) {
        const base64Data = imageData.replace(/^data:image\/\w+;base64,/, "");
        const imageBuffer = Buffer.from(base64Data, "base64");
        const resized = await sharp(imageBuffer)
          .resize(400, 400, { fit: "inside", withoutEnlargement: true })
          .png()
          .toBuffer();
        updates.imageUrl = `data:image/png;base64,${resized.toString("base64")}`;
      }
      const enemy = await storage.updateEnemy((req.params.id as string), updates, style?.data, parsedDrops?.data, facing?.data);
      if (!enemy) return res.status(404).json({message:"Enemy not found"});
      return res.json(enemy);
    } catch (err: any) {
      return res.status(err?.code === "INVALID_ENEMY_DROPS" ? 400 : 500).json({ message: err.message });
    }
  });

  app.delete("/api/admin/enemies/:id", isAdmin, async (req, res) => {
    try {
      await storage.deleteEnemy((req.params.id as string));
      return res.json({ ok: true });
    } catch (err: any) {
      return res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/admin/enemy-parts/:enemyId", isAdmin, async (req, res) => {
    try {
      const parts = await storage.getEnemyParts((req.params.enemyId as string));
      return res.json(parts);
    } catch (err: any) {
      return res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/admin/enemy-parts/:enemyId", isAdmin, async (req, res) => {
    try {
      const parsed = enemyPartCreateSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: "Invalid enemy part or placement" });
      const { partType, imageData, posX, posY, width, height, zIndex } = parsed.data;
      const id = String(req.params.enemyId);
      if (!await storage.getEnemy(id)) return res.status(404).json({ message: "Enemy not found" });
      if ((await storage.getEnemyParts(id)).length >= ENEMY_PART_LIMIT) return res.status(409).json({ message: "Enemy part limit reached" });
      const base64Data = imageData.replace(/^data:image\/\w+;base64,/, "");
      const imageBuffer = Buffer.from(base64Data, "base64");
      const resized = await sharp(imageBuffer)
        .resize(600, 600, { fit: "inside", withoutEnlargement: true })
        .png()
        .toBuffer();
      const imageUrl = `data:image/png;base64,${resized.toString("base64")}`;
      const part = await storage.createEnemyPart({
        enemyId: (req.params.enemyId as string),
        partType,
        imageUrl,
        posX: posX ?? 100,
        posY: posY ?? 100,
        width: width ?? 200,
        height: height ?? 200,
        zIndex: zIndex ?? 1,
      });
      return res.json(part);
    } catch (err: any) {
      return res.status(500).json({ message: err.message });
    }
  });

  app.patch("/api/admin/enemy-parts/:partId", isAdmin, async (req, res) => {
    try {
      const parsed = enemyPartUpdateSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: "Invalid enemy part changes" });
      const { imageData, ...updates } = parsed.data;
      const imageUrl = imageData ? `data:image/png;base64,${(await sharp(enemyImageBytes(imageData)!.bytes)
        .resize(600, 600, { fit: "inside", withoutEnlargement: true }).png().toBuffer()).toString("base64")}` : undefined;
      const part = await storage.updateEnemyPart((req.params.partId as string), { ...updates, ...(imageUrl ? {imageUrl} : {}) });
      if (!part) return res.status(404).json({ message: "Enemy part not found" });
      return res.json(part);
    } catch (err: any) {
      return res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/admin/enemy-parts/:partId", isAdmin, async (req, res) => {
    try {
      await storage.deleteEnemyPart((req.params.partId as string));
      return res.json({ ok: true });
    } catch (err: any) {
      return res.status(500).json({ message: err.message });
    }
  });
  registerEnemyArtworkRoutes(app, { storage });
}

/** Public game artwork, like the existing pet-template image endpoint. It
 * never returns catalog administration data or grants editing access. */
export function registerEnemyArtworkRoutes(app: Express, { storage }: Pick<EnemyAdminRouteDependencies, "storage">): void {
  app.get("/api/enemy-artwork/:enemyId", async (req,res) => {
    const id=String(req.params.enemyId);
    try {
      const enemy=await storage.getEnemy(id);
      if(!enemy)return res.status(404).end();
      const parts=await storage.getEnemyParts(id);
      const composite=await cachedEnemyArtwork(id,parts).catch(()=>undefined);
      // A legacy reference remains valid after the last part is removed.
      const fallback=enemyImageBytes(enemy.imageUrl);
      res.setHeader("Cache-Control","public, no-cache");
      if(composite)return res.type("image/png").send(composite);
      if(fallback)return res.type(fallback.mime).send(fallback.bytes);
      if(enemy.imageUrl && /^\/[a-zA-Z0-9_-][a-zA-Z0-9_./% -]*$/.test(enemy.imageUrl) && !enemy.imageUrl.startsWith("/api/enemy-artwork/"))return res.redirect(enemy.imageUrl);
      return res.status(404).end();
    }catch{return res.status(500).end();}
  });
  app.get("/api/enemy-artwork/:enemyId/parts/:partId", async (req,res) => {
    try {
      const part=await storage.getEnemyPart(String(req.params.enemyId),String(req.params.partId));
      const image=enemyImageBytes(part?.imageUrl);
      if(!image)return res.status(404).end();
      res.setHeader("Cache-Control","public, no-cache");
      return res.type(image.mime).send(image.bytes);
    }catch{return res.status(500).end();}
  });
}
