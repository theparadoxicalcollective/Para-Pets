import { welcomeQuestBlocks } from "./welcomeQuest.routes";
import { worldNpcQuestAvailableAt, WORLD_NPC_AWAY_MESSAGE } from "@shared/worlds/worldNpcAvailability";
import type {Express,RequestHandler} from "express";
import type {db as database} from "../db";
import {advanceLonelleQuest, loadLonelleQuest, type LonelleAction} from "../lonelleQuest";

export function registerLonelleLostScarfRoutes(app:Express,{db,isAuthenticated}:{db:typeof database;isAuthenticated:RequestHandler}){
  app.get("/api/quests/lonelle-lost-scarf",isAuthenticated,async(req,res)=>{
    try{res.set("Cache-Control","private, no-store");return res.json(await loadLonelleQuest(db,(req.user as {id:string}).id));}
    catch(error){console.error("[lost-scarf] load",error);return res.status(500).json({message:"Could not load Lost Scarf"});}
  });
  app.post("/api/quests/lonelle-lost-scarf/:action",isAuthenticated,async(req,res)=>{
    if (!worldNpcQuestAvailableAt(new Date(), (req.user as {timeZone?:unknown})?.timeZone, req.body?.npcTimeZone))
      return res.status(409).json({message:WORLD_NPC_AWAY_MESSAGE});
    const action=String(req.params.action) as LonelleAction;
    if(!["start","give","continue","equip","finish"].includes(action))return res.status(404).json({message:"Unknown quest action"});
    try{
      if(action==="start" && await welcomeQuestBlocks(db,(req.user as {id:string}).id))return res.status(409).json({message:"Complete the Welcome Quest first."});
      return res.json(await advanceLonelleQuest(db,req.user as {id:string;isAdmin?:boolean;isModerator?:boolean},action,
      typeof req.body?.petInventoryId==="string"?req.body.petInventoryId:undefined));}
    catch(error){
      const status=Number((error as {status?:number})?.status)||500;
      if(status>=500)console.error("[lost-scarf] action",error);
      return res.status(status).json({message:status>=500?"Lonelle could not finish that action. Try again.":(error as Error).message});
    }
  });
}
