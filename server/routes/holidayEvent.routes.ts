import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Express, RequestHandler } from "express";
import { gameSettings } from "@shared/schema";
import { parseAttractionSceneId } from "@shared/worlds/worldAttractions";
import { holidayEventDraftSchema, holidayEventKey, holidayEventStatus, startHolidayEvent, HOLIDAY_ENDED_MESSAGE } from "@shared/worlds/holidayEvent";
import { attractionSceneDenial } from "../attractionSceneAccess";
import { readHolidayEvent, holidayNpc, holidayRewards, holidayEventView, changeHolidayBalance, readHolidayBalance } from "../holidayEvent";
import { readLiveCatalogItems } from "../sceneShopCatalog";
import { CatalogItemAlreadyOwnedError, grantLiveCatalogItem } from "../liveCatalogGrants";
import type { db as database } from "../db";

type Viewer = {id:string;isAdmin?:boolean;isModerator?:boolean};
class EventError extends Error { constructor(readonly status:number,message:string){super(message);} }
const revision = z.number().int().nonnegative();
const adminRequest = z.discriminatedUnion("action", [
  z.object({action:z.literal("save"),revision,draft:holidayEventDraftSchema}).strict(),
  z.object({action:z.literal("image"),revision,field:z.enum(["currencyImage","shopImage"]),image:z.string().max(30*1024*1024).regex(/^data:image\/(png|jpeg|webp|gif);base64,/)}).strict(),
  z.object({action:z.literal("unlock"),revision}).strict(),
]);
const purchaseRequest = z.object({runId:z.string().uuid(),slot:z.number().int().min(0).max(11)}).strict();
export function registerHolidayEventRoutes(app:Express,{db,isAdmin,isAuthenticated,processWorldImage}:{
  db:typeof database; isAdmin:RequestHandler; isAuthenticated:RequestHandler; processWorldImage:(image:string,size:number)=>Promise<string>;
}) {
  const root="/api/worlds/:worldId/holiday-event";
  function fail(res:import("express").Response,error:unknown) {
    if(error instanceof EventError) return res.status(error.status).json({message:error.message});
    if(error instanceof CatalogItemAlreadyOwnedError) return res.status(409).json({message:error.message});
    console.error("[holiday-event]", error);
    return res.status(500).json({message:"Could not complete the holiday event request."});
  }
  app.get(root+"/admin",isAdmin,async(req,res)=>{
    try {
      const scene=String(req.params.worldId);
      if(!parseAttractionSceneId(scene))throw new EventError(404,"Attraction not found");
      const denial=await attractionSceneDenial(db,scene,undefined,true);
      if(denial)throw new EventError(denial.status,denial.message);
      const event=await readHolidayEvent(db,scene);
      res.set("Cache-Control","private, no-store");
      return res.json({event,rewards:await holidayRewards(db,event)});
    }catch(error){return fail(res,error);}
  });
  app.put(root+"/admin",isAdmin,async(req,res)=>{
    try {
      const scene=String(req.params.worldId), parsed=adminRequest.safeParse(req.body);
      if(!parseAttractionSceneId(scene))throw new EventError(404,"Attraction not found");
      if(!parsed.success)throw new EventError(400,"Invalid event settings");
      const action=parsed.data;
      const result=await db.transaction(async tx=>{
        const denial=await attractionSceneDenial(tx,scene,undefined,true);
        if(denial)throw new EventError(denial.status,denial.message);
        const key=holidayEventKey(scene);
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${key}))`);
        const old=await readHolidayEvent(tx,scene);
        if(old.revision!==action.revision)throw new EventError(409,"Event settings changed. Reload and try again.");
        if(holidayEventStatus(old)==="live")throw new EventError(409,"Event settings cannot change while the event is live.");
        let event={...old,revision:old.revision+1};
        if(action.action==="save") {
          event={...event,...action.draft,run:action.draft.enabled&&old.enabled?old.run:null};
          if(event.enabled&&event.npcId!==old.npcId&&event.npcId&&!await holidayNpc(tx,event.npcId))
            throw new EventError(400,"Choose an available event NPC.");
          if(event.enabled&&JSON.stringify(event.rewards)!==JSON.stringify(old.rewards)&&
              (await holidayRewards(tx,event)).length!==event.rewards.filter(Boolean).length)
            throw new EventError(400,"One or more rewards are no longer available.");
        } else if(action.action==="image"){
          if(!old.enabled)throw new EventError(409,"Make this a holiday event first.");
          try{event[action.field]=await processWorldImage(action.image,action.field==="currencyImage"?128:256);}
          catch{throw new EventError(400,"Could not upload this image.");}
        } else {
          if(!await holidayNpc(tx,old.npcId)||(await holidayRewards(tx,old)).length!==old.rewards.filter(Boolean).length)
            throw new EventError(400,"Choose an available NPC and rewards.");
          try{event=startHolidayEvent(old,randomUUID(),Date.now());}
          catch(error){throw new EventError(400,(error as Error).message);}
        }
        const value=JSON.stringify(event);
        await tx.insert(gameSettings).values({key,value}).onConflictDoUpdate({target:gameSettings.key,set:{value}});
        return {event,rewards:await holidayRewards(tx,event)};
      });
      return res.json(result);
    }catch(error){return fail(res,error);}
  });
  app.get(root,isAuthenticated,async(req,res)=>{
    try {
      const scene=String(req.params.worldId), viewer=req.user as Viewer;
      if(!parseAttractionSceneId(scene))throw new EventError(404,"Attraction not found");
      const denial=await attractionSceneDenial(db,scene,viewer);
      if(denial)throw new EventError(denial.status,denial.message);
      const event=await readHolidayEvent(db,scene);
      res.set("Cache-Control","private, no-store");
      return res.json(await holidayEventView(db,scene,event,viewer.id));
    }catch(error){return fail(res,error);}
  });
  app.get(root+"/balance",isAuthenticated,async(req,res)=>{
    try {
      const scene=String(req.params.worldId),viewer=req.user as Viewer;
      if(!parseAttractionSceneId(scene))throw new EventError(404,"Attraction not found");
      const denial=await attractionSceneDenial(db,scene,viewer);
      if(denial)throw new EventError(denial.status,denial.message);
      const event=await readHolidayEvent(db,scene);
      if(holidayEventStatus(event)!=="live"||!event.run)throw new EventError(409,HOLIDAY_ENDED_MESSAGE);
      res.set("Cache-Control","private, no-store");
      return res.json({balance:await readHolidayBalance(db,scene,event.run.id,viewer.id)});
    }catch(error){return fail(res,error);}
  });
  app.post(root+"/purchase",isAuthenticated,async(req,res)=>{
    try {
      const scene=String(req.params.worldId),viewer=req.user as Viewer, parsed=purchaseRequest.safeParse(req.body);
      if(!parseAttractionSceneId(scene)||!parsed.success)throw new EventError(400,"Invalid event reward");
      const data=parsed.data;
      const balance=await db.transaction(async tx=>{
        const denial=await attractionSceneDenial(tx,scene,viewer);
        if(denial)throw new EventError(denial.status,denial.message);
        const event=await readHolidayEvent(tx,scene);
        if(holidayEventStatus(event)!=="live"||event.run?.id!==data.runId)throw new EventError(409,HOLIDAY_ENDED_MESSAGE);
        const reward=event.rewards[data.slot];
        const item=reward&&(await readLiveCatalogItems(tx,[reward.itemId],"drop")).find(i=>i.source===reward.source&&i.id===reward.itemId);
        if(!reward||!item)throw new EventError(404,"This reward is no longer available.");
        const balance=await changeHolidayBalance(tx,scene,event.run.id,viewer.id,-reward.price,event.run.endsAt);
        if(balance===null)throw new EventError(409,Date.now()>=event.run.endsAt?HOLIDAY_ENDED_MESSAGE:"Not enough event currency.");
        await grantLiveCatalogItem(tx,viewer.id,item,1,true);
        return balance;
      });
      return res.json({balance});
    }catch(error){return fail(res,error);}
  });
}
