import { attractionSceneDenial } from "../attractionSceneAccess";
import type { Express, RequestHandler } from "express";
import { isWorldSceneId } from "@shared/worlds/worldAttractions";
import type { db as database } from "../db";
import { readWorldBag, readWorldPickupRecords, ownedWorldBag } from "../worldBag";
import { readWorldVisitPickups, worldCombatVisitSchema, WorldCombatError } from "../worldExplorationCombat";

import { BankError } from "../worldBanks";
import { applyWorldGround, groundRequestSchema, readWorldGround, restoreLegacyLanternBag } from "../worldBagGround";

/** Bag reads and authenticated moves use native ownership; no client grants. */
export function registerWorldBagRoutes(app: Express, {
  db, isAuthenticated,
}: { db: typeof database; isAuthenticated: RequestHandler }): void {
  app.get("/api/worlds/:worldId/exploration-bag", isAuthenticated, async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    const worldId = req.params.worldId;
    if (typeof worldId !== "string" || !isWorldSceneId(worldId))
      return res.status(404).json({ message: "Unknown world" });
    try {
      const denial=await attractionSceneDenial(db,worldId,req.user as {isAdmin?:boolean});
      if (denial) return res.status(denial.status).json({message:denial.message});
      const userId=(req.user as {id:string}).id;
      if(req.query.visit!==undefined){
        const visit=worldCombatVisitSchema.safeParse(req.query.visit);
        if(!visit.success)return res.status(400).json({message:"Invalid world visit"});
        await restoreLegacyLanternBag(db,userId,worldId,visit.data);
        const [stored,visitRewards]=await Promise.all([readWorldPickupRecords(db,userId,worldId),readWorldVisitPickups(db,userId,worldId,visit.data)]);
        return res.json(await ownedWorldBag(db,userId,[...stored,...visitRewards]));
      }
      return res.json(await readWorldBag(db,userId,worldId));
    } catch (error) {
      console.error("[world-bag] read failed", error);
      return res.status(500).json({ message: "Could not load world rewards" });
    }
  });
  const root="/api/worlds/:worldId/exploration-bag/ground";
  app.get(root,isAuthenticated,async(req,res)=>{
    res.set("Cache-Control","private, no-store");
    const worldId=req.params.worldId,visit=worldCombatVisitSchema.safeParse(req.query.visit);
    if(typeof worldId!=="string"||!isWorldSceneId(worldId)||!visit.success)return res.status(400).json({message:"Invalid world visit"});
    try{return res.json(await readWorldGround(db,req.user as {id:string},worldId,visit.data));}
    catch(error){return res.status(error instanceof WorldCombatError?error.status:500).json({message:error instanceof WorldCombatError?error.message:"Could not load dropped items"});}
  });
  app.post(root,isAuthenticated,async(req,res)=>{
    const worldId=req.params.worldId,parsed=groundRequestSchema.safeParse(req.body);
    if(typeof worldId!=="string"||!isWorldSceneId(worldId)||!parsed.success)return res.status(400).json({message:"Invalid item placement"});
    try{return res.json(await applyWorldGround(db,req.user as {id:string},worldId,parsed.data));}
    catch(error){
      const known=error instanceof WorldCombatError||error instanceof BankError;
      if(!known)console.error("[world-bag] ground move failed",error);
      return res.status(known?Number((error as WorldCombatError).status)||409:500).json({message:known?(error as Error).message:"Could not move item"});
    }
  });
}
