import type { Express, RequestHandler } from "express";
import { isKnownWorldId } from "@shared/worlds/worldRegistry";
import type { db as database } from "../db";
import { readWorldBag } from "../worldBag";

/** Read-only player exploration bag. Only trusted server transactions may
 * write pickups; no client-facing grant, deposit or sale endpoint exists. */
export function registerWorldBagRoutes(app: Express, {
  db, isAuthenticated,
}: { db: Pick<typeof database, "select">; isAuthenticated: RequestHandler }): void {
  app.get("/api/worlds/:worldId/exploration-bag", isAuthenticated, async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    const worldId = req.params.worldId;
    if (typeof worldId !== "string" || !isKnownWorldId(worldId))
      return res.status(404).json({ message: "Unknown world" });
    try {
      return res.json(await readWorldBag(db, (req.user as { id: string }).id, worldId));
    } catch (error) {
      console.error("[world-bag] read failed", error);
      return res.status(500).json({ message: "Could not load world rewards" });
    }
  });
}
