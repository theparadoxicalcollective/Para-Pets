import type { Express, RequestHandler } from "express";
import { isKnownWorldId } from "@shared/worlds/worldRegistry";
import type { db as database } from "../db";
import { readWorldBag } from "../worldBag";
import { readWorldVisitBag, worldCombatVisitSchema } from "../worldExplorationCombat";

/** Read-only bag; only trusted chest pickup transactions grant rewards. */
export function registerWorldBagRoutes(app: Express, {
  db, isAuthenticated,
}: { db: Pick<typeof database, "select" | "execute">; isAuthenticated: RequestHandler }): void {
  app.get("/api/worlds/:worldId/exploration-bag", isAuthenticated, async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    const worldId = req.params.worldId;
    if (typeof worldId !== "string" || !isKnownWorldId(worldId))
      return res.status(404).json({ message: "Unknown world" });
    try {
      const userId=(req.user as {id:string}).id;
      if(req.query.visit!==undefined){
        const visit=worldCombatVisitSchema.safeParse(req.query.visit);
        if(!visit.success)return res.status(400).json({message:"Invalid world visit"});
        return res.json(await readWorldVisitBag(db,userId,worldId,visit.data));
      }
      return res.json(await readWorldBag(db,userId,worldId));
    } catch (error) {
      console.error("[world-bag] read failed", error);
      return res.status(500).json({ message: "Could not load world rewards" });
    }
  });
}
