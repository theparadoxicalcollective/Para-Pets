import type {Express,RequestHandler} from "express";
import {and,eq} from "drizzle-orm";
import {gameSettings,worldScenePlacements} from "@shared/schema";
import {isEditableWorldSceneId} from "@shared/worlds/worldSceneDraft";
import {validSceneId} from "@shared/worlds/worldSceneContent";
import {EMPTY_ROOM_BUTTONS,parseRoomButtons,roomButtonKey,type RoomButtonScene} from "@shared/worlds/worldRoomButtons";
import { bankButtonsValid } from "@shared/worlds/worldBanks";
import { bankConfig, catalogBanker } from "../worldBanks";
import { costumeButtonsValid, installCostumeButton, isSelectPetButton, parseCostumeShop } from "@shared/worlds/worldCostumeShop";
import { randomUUID } from "node:crypto";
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
      const scene: RoomButtonScene = row ? JSON.parse(row.value) : EMPTY_ROOM_BUTTONS;
      const costumeShop = parseCostumeShop(scene.costumeShop);
      return res.json(costumeShop ? {...scene,costumeShop} : scene);
    }catch(error){console.error("Load world room buttons:",error);return res.status(500).json({message:"Could not load room buttons."});}
  });
  app.put(path,isAdmin,async(req,res)=>{
    const {worldId,buildingId}=req.params;
    if(typeof worldId!=="string"||!isEditableWorldSceneId(worldId)||!validSceneId(buildingId))return res.sendStatus(404);
    const buttons=parseRoomButtons(req.body?.buttons);
    const revision=req.body?.revision;
    const updateCostume = Object.prototype.hasOwnProperty.call(req.body ?? {}, "costumeShop");
    const costume = updateCostume && req.body.costumeShop !== null ? parseCostumeShop(req.body.costumeShop) : null;
    if(updateCostume && req.body.costumeShop !== null && !costume) return res.status(400).json({message:"Invalid costume shop settings."});
    if(!buttons||!Number.isSafeInteger(revision)||revision<0)return res.status(400).json({message:"Invalid room buttons."});
    try{
      const result=await db.transaction(async tx=>{
        // Lock the building even for the first save, so a concurrent writer
        // cannot overwrite another admin's edit or save to a deleted room.
        const [building]=await tx.select({id:worldScenePlacements.id,isShop:worldScenePlacements.isShop,legacyLocationId:worldScenePlacements.legacyLocationId}).from(worldScenePlacements).where(and(eq(worldScenePlacements.id,buildingId),eq(worldScenePlacements.worldId,worldId),eq(worldScenePlacements.kind,"building"))).for("update");
        if(!building)return {status:404 as const};
        const key=roomButtonKey(worldId,buildingId);
        const [old]=await tx.select({value:gameSettings.value}).from(gameSettings).where(eq(gameSettings.key,key));
        const current:RoomButtonScene=old?JSON.parse(old.value):EMPTY_ROOM_BUTTONS;
        if(current.revision!==revision)return {status:409 as const};
        const bank=await bankConfig(tx,worldId,buildingId);
        let nextButtons = buttons!;
        const nextCostume = updateCostume ? costume : (parseCostumeShop(current.costumeShop) ?? current.costumeShop);
        if(updateCostume && costume) {
          if(bank || building.isShop || building.legacyLocationId) return {status:423 as const};
          if(costume.ownerNpcId && !await catalogBanker(tx,costume.ownerNpcId)) return {status:424 as const};
          const installed=installCostumeButton(nextButtons);
          if(!installed) return {status:425 as const};
          nextButtons=installed;
        } else if(updateCostume && current.costumeShop) {
          // Preserve the authored geometry as an inert admin-only button, as banks do.
          nextButtons=nextButtons.map(b=>isSelectPetButton(b.id)?{...b,id:randomUUID()}:b);
        }
        if(!bankButtonsValid(nextButtons,!!bank)||!costumeButtonsValid(nextButtons,!!nextCostume))return {status:422 as const};
        const next:RoomButtonScene={revision:revision+1,buttons:nextButtons,...(nextCostume?{costumeShop:nextCostume}:{})};
        const value=JSON.stringify(next);
        await tx.insert(gameSettings).values({key,value}).onConflictDoUpdate({target:gameSettings.key,set:{value}});
        return {status:200 as const,next};
      });
      if(result.status===404)return res.sendStatus(404);
      if(result.status===422)return res.status(400).json({message:"Reserved room buttons must keep their assigned names. Move or resize them instead."});
      if(result.status===423)return res.status(409).json({message:"Turn off Shop or Bank and unlink the old-world page first."});
      if(result.status===424)return res.status(400).json({message:"Choose an existing NPC with artwork."});
      if(result.status===425)return res.status(409).json({message:"Remove an unused room button to make space for Select Pet."});
      if(result.status===409)return res.status(409).json({message:"Room buttons changed in another editor. Reload and try again."});
      res.setHeader("Cache-Control","no-store");
      return res.json(result.next);
    }catch(error){console.error("Save world room buttons:",error);return res.status(500).json({message:"Could not save room buttons."});}
  });
}
