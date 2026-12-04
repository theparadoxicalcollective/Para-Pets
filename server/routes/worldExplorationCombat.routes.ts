import type { Express, RequestHandler } from "express";
import { isWorldSceneId } from "@shared/worlds/worldAttractions";
import type { db as database } from "../db";
import { applyWorldCombatCommand, readWorldCombat, WorldCombatError, worldCombatRequestSchema } from "../worldExplorationCombat";

export function registerWorldExplorationCombatRoutes(app:Express,{db,isAuthenticated}:{
  db:typeof database;isAuthenticated:RequestHandler;
}) {
  const root="/api/worlds/:worldId/exploration-combat";
  for(const method of ["get","post"] as const) app[method](root,isAuthenticated,async(req,res)=>{
    const worldId=req.params.worldId;
    if(typeof worldId!=="string"||!isWorldSceneId(worldId))return res.status(404).json({message:"Unknown world"});
    const viewer=req.user as {id:string;isAdmin?:boolean;isModerator?:boolean};
    res.set("Cache-Control","private, no-store");
    try {
      if(method==="get")return res.json(await readWorldCombat(db,viewer,worldId));
      const parsed=worldCombatRequestSchema.safeParse(req.body);
      if(!parsed.success)return res.status(400).json({message:"Invalid exploration action"});
      return res.json(await applyWorldCombatCommand(db,viewer,worldId,parsed.data));
    }catch(error){
      if(error instanceof WorldCombatError)return res.status(error.status).json({message:error.message});
      console.error("[world-combat] action failed",error);
      return res.status(500).json({message:"Could not complete exploration action"});
    }
  });
}
