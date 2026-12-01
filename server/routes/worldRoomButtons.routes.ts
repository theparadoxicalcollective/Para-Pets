import type {Express,RequestHandler} from "express";
import {and,eq} from "drizzle-orm";
import {gameSettings,worldScenePlacements} from "@shared/schema";
import {isEditableWorldSceneId} from "@shared/worlds/worldSceneDraft";
import {validSceneId} from "@shared/worlds/worldSceneContent";
import {EMPTY_ROOM_BUTTONS,parseRoomButtons,roomButtonKey,type RoomButtonScene} from "@shared/worlds/worldRoomButtons";
import { bankButtonsValid } from "@shared/worlds/worldBanks";
import { bankConfig } from "../worldBanks";
import type {db as database} from "../db";

export function registerWorldRoomButtonRoutes(app:Express,{db,isAdmin}:{db:typeof database;isAdmin:RequestHandler}) {
  // Admin-only geometry writes. Reserved bank actions are validated server-side.
  const path="/api/admin/world-editor/:worldId/buildings/:buildingId/buttons";
  app.get(path,isAdmin,async(req,res)=>{
    const {worldId,buildingId}=req.params;
    if(typeof worldId!=="string"||!isEditableWorldSceneId(worldId)||!validSceneId(buildingId))return res.sendStatus(404);
    try{
      const [building]=await db.select({id:worldScenePlacements.id}).from(worldScenePlacements).where(and(eq(worldScenePlacements.id,buildingId),eq(worldScenePlacements.worldId,worldId),eq(worldScenePlacements.kind,"building")));
      if(!building)return res.sendStatus(404);
      const [row]=await db.select({value:gameSettings.value}).from(gameSettings).where(eq(gameSettings.key,roomButtonKey(worldId,buildingId)));
      res.setHeader("Cache-Control","no-store");
      return res.json(row?JSON.parse(row.value):EMPTY_ROOM_BUTTONS);
    }catch(error){console.error("Load world room buttons:",error);return res.status(500).json({message:"Could not load room buttons."});}
  });
  app.put(path,isAdmin,async(req,res)=>{
    const {worldId,buildingId}=req.params;
    if(typeof worldId!=="string"||!isEditableWorldSceneId(worldId)||!validSceneId(buildingId))return res.sendStatus(404);
    const buttons=parseRoomButtons(req.body?.buttons),revision=req.body?.revision;
    if(!buttons||!Number.isSafeInteger(revision)||revision<0)return res.status(400).json({message:"Invalid room buttons."});
    try{
      const result=await db.transaction(async tx=>{
        // Lock the building even for the first save, so a concurrent writer
        // cannot overwrite another admin's edit or save to a deleted room.
        const [building]=await tx.select({id:worldScenePlacements.id}).from(worldScenePlacements).where(and(eq(worldScenePlacements.id,buildingId),eq(worldScenePlacements.worldId,worldId),eq(worldScenePlacements.kind,"building"))).for("update");
        if(!building)return {status:404 as const};
        const key=roomButtonKey(worldId,buildingId);
        const [old]=await tx.select({value:gameSettings.value}).from(gameSettings).where(eq(gameSettings.key,key));
        const current:RoomButtonScene=old?JSON.parse(old.value):EMPTY_ROOM_BUTTONS;
        if(current.revision!==revision)return {status:409 as const};
        const bank=await bankConfig(tx,worldId,buildingId);
        if(!bankButtonsValid(buttons,!!bank))return {status:422 as const};
        const next={revision:revision+1,buttons};
        const value=JSON.stringify(next);
        await tx.insert(gameSettings).values({key,value}).onConflictDoUpdate({target:gameSettings.key,set:{value}});
        return {status:200 as const,next};
      });
      if(result.status===404)return res.sendStatus(404);
      if(result.status===422)return res.status(400).json({message:"The three bank buttons must keep their assigned names. Move or resize them instead."});
      if(result.status===409)return res.status(409).json({message:"Room buttons changed in another editor. Reload and try again."});
      res.setHeader("Cache-Control","no-store");
      return res.json(result.next);
    }catch(error){console.error("Save world room buttons:",error);return res.status(500).json({message:"Could not save room buttons."});}
  });
}
