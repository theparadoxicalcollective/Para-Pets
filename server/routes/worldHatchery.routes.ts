import { attractionSceneDenial } from "../attractionSceneAccess";
import type { Express, RequestHandler } from "express";
import { and, eq, inArray, gt } from "drizzle-orm";
import { gameSettings, shopItems, userInventory, users, worldSceneAssets, worldScenePlacements } from "@shared/schema";
import { canPreviewLockedWorld, effectiveWorldLocked, worldLockKey } from "@shared/worlds/worldAccess";
import { isWorldSceneId } from "@shared/worlds/worldAttractions";
import { validSceneId } from "@shared/worlds/worldSceneContent";
import { parseRoomButtons, roomButtonKey, type RoomButtonScene } from "@shared/worlds/worldRoomButtons";
import { hatcheryPlayerKey, hatcheryProgress, hatcherySpots, isHatchingSpot, parseHatcheryAssignments,
  type HatcheryAssignment, type HatcheryEgg, type HatcheryPotion, type HatcheryState } from "@shared/worlds/worldHatchery";
import { tryConsumeOneFromInventory } from "../inventoryConsumption";
import type { db as database } from "../db";

type Store = typeof database;
type Tx = Parameters<Parameters<Store["transaction"]>[0]>[0];
type Viewer = { id: string; isAdmin?: boolean; isModerator?: boolean };
class HatcheryError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}
const parseJson = (value: string | undefined): unknown => {
  try { return value ? JSON.parse(value) : undefined; } catch { return undefined; }
};
function roomScene(value: unknown): RoomButtonScene | null {
  const scene = value as RoomButtonScene | undefined;
  const buttons = parseRoomButtons(scene?.buttons);
  return scene?.roomPurpose === "hatchery" && !scene.costumeShop && buttons ? { ...scene, buttons } : null;
}
async function resolveHatchery(tx: Store | Tx, viewer: Viewer, worldId: string, buildingId: string, lock: boolean) {
  if (!isWorldSceneId(worldId) || !validSceneId(buildingId)) throw new HatcheryError(404, "Hatchery not found.");
  const denial = await attractionSceneDenial(tx, worldId, viewer);
  if (denial) throw new HatcheryError(denial.status, denial.message);
  if (!canPreviewLockedWorld(viewer)) {
    const [row] = await tx.select({value:gameSettings.value}).from(gameSettings).where(eq(gameSettings.key,worldLockKey(worldId)));
    if (effectiveWorldLocked(worldId,row?.value)) throw new HatcheryError(403,"Coming Soon");
  }
  const query = tx.select({assetId:worldScenePlacements.assetId,isShop:worldScenePlacements.isShop,legacyLocationId:worldScenePlacements.legacyLocationId}).from(worldScenePlacements).where(and(eq(worldScenePlacements.id,buildingId),
    eq(worldScenePlacements.worldId,worldId),eq(worldScenePlacements.kind,"building")));
  const [building] = await (lock ? query.for("update") : query);
  if (!building || building.isShop || building.legacyLocationId || !building.assetId) throw new HatcheryError(404,"Hatchery not found.");
  const [art] = await tx.select({interior:worldSceneAssets.interiorImageUrl}).from(worldSceneAssets)
    .where(and(eq(worldSceneAssets.worldId,worldId),eq(worldSceneAssets.id,building.assetId)));
  const [row] = await tx.select({value:gameSettings.value}).from(gameSettings).where(eq(gameSettings.key,roomButtonKey(worldId,buildingId)));
  const scene = roomScene(parseJson(row?.value));
  if (!scene || !art?.interior) throw new HatcheryError(404,"Hatchery is not ready.");
  return hatcherySpots(scene);
}
const inventoryFields={id:userInventory.id,shopItemId:userInventory.shopItemId,isHatched:userInventory.isHatched,petLevel:userInventory.petLevel,
  petNickname:userInventory.petNickname,hatchStartedAt:userInventory.hatchStartedAt,quantity:userInventory.quantity};
const catalogFields={type:shopItems.type,name:shopItems.name,rarity:shopItems.rarity,imageUrl:shopItems.imageUrl,
  eggImageUrl:shopItems.eggImageUrl,hatchedImageUrl:shopItems.hatchedImageUrl,hatchTime:shopItems.hatchTime,
  specialType:shopItems.specialType,specialAmount:shopItems.specialAmount};
async function playerInventory(tx: Store | Tx, userId: string) {
  return tx.select({inventory:inventoryFields,item:catalogFields}).from(userInventory).innerJoin(shopItems,eq(userInventory.shopItemId,shopItems.id))
    .where(and(eq(userInventory.userId,userId),eq(userInventory.isListed,false),gt(userInventory.quantity,0),inArray(shopItems.type,["pet","special"])));
}
const eggView = (row: Awaited<ReturnType<typeof playerInventory>>[number]): HatcheryEgg => ({
  inventoryId:row.inventory.id,name:row.inventory.petNickname||row.item.name,rarity:row.item.rarity,
  eggImageUrl:row.item.eggImageUrl,hatchedImageUrl:row.item.hatchedImageUrl,imageUrl:row.item.imageUrl,
  hatchTime:row.item.hatchTime,hatchStartedAt:row.inventory.hatchStartedAt?.toISOString()??null,
});
/** Filter old assignments if an admin removed a spot/building, or the egg was
 * hatched or transferred through another existing inventory route. The egg
 * remains in the owned inventory throughout placement, so no recovery grant
 * or duplicate inventory row is ever needed. */
async function liveAssignments(tx: Store | Tx,userId:string,eggIds:Set<string>):Promise<HatcheryAssignment[]> {
  const [row]=await tx.select({value:gameSettings.value}).from(gameSettings).where(eq(gameSettings.key,hatcheryPlayerKey(userId)));
  const assignments=parseHatcheryAssignments(parseJson(row?.value)).filter(a=>eggIds.has(a.inventoryId));
  if(!assignments.length)return [];
  const keys=[...new Set(assignments.map(a=>roomButtonKey(a.worldId,a.buildingId)))];
  const [settings,buildings]=await Promise.all([
    tx.select({key:gameSettings.key,value:gameSettings.value}).from(gameSettings).where(inArray(gameSettings.key,keys)),
    tx.select({id:worldScenePlacements.id,worldId:worldScenePlacements.worldId,isShop:worldScenePlacements.isShop,legacyLocationId:worldScenePlacements.legacyLocationId,interior:worldSceneAssets.interiorImageUrl})
      .from(worldScenePlacements).innerJoin(worldSceneAssets,and(eq(worldScenePlacements.assetId,worldSceneAssets.id),eq(worldScenePlacements.worldId,worldSceneAssets.worldId))).where(and(eq(worldScenePlacements.kind,"building"),inArray(worldScenePlacements.id,[...new Set(assignments.map(a=>a.buildingId))]))),
  ]);
  const spots=new Map(settings.map(r=>[r.key,hatcherySpots(roomScene(parseJson(r.value))??{revision:0,buttons:[]})]));
  return assignments.filter(a=>buildings.some(b=>b.id===a.buildingId&&b.worldId===a.worldId&&!b.isShop&&!b.legacyLocationId&&!!b.interior)
    &&spots.get(roomButtonKey(a.worldId,a.buildingId))?.some(s=>s.id===a.spotId));
}
async function snapshot(tx:Store|Tx, userId:string, worldId:string,buildingId:string):Promise<{state:HatcheryState;assignments:HatcheryAssignment[]}> {
  const inventory=await playerInventory(tx,userId);
  const eggs=inventory.filter(r=>r.item.type==="pet"&&!r.inventory.isHatched).map(eggView);
  const assignments=await liveAssignments(tx,userId,new Set(eggs.map(e=>e.inventoryId)));
  const assigned=new Set(assignments.map(a=>a.inventoryId));
  const occupied:Record<string,HatcheryEgg>={};
  for(const a of assignments)if(a.worldId===worldId&&a.buildingId===buildingId){
    const egg=eggs.find(e=>e.inventoryId===a.inventoryId);if(egg)occupied[a.spotId]=egg;
  }
  const potions:HatcheryPotion[]=inventory.filter(r=>r.item.type==="special"&&r.item.specialType==="hatch_time"&&(r.item.specialAmount??0)>0)
    .map(r=>({inventoryId:r.inventory.id,name:r.item.name,imageUrl:r.item.imageUrl,quantity:r.inventory.quantity,specialAmount:r.item.specialAmount!}));
  return {state:{eggs:eggs.filter(e=>!assigned.has(e.inventoryId)),occupied,potions,serverNow:Date.now()},assignments};
}
async function saveAssignments(tx:Tx,userId:string,assignments:HatcheryAssignment[]) {
  const key=hatcheryPlayerKey(userId),value=JSON.stringify(assignments);
  await tx.insert(gameSettings).values({key,value}).onConflictDoUpdate({target:gameSettings.key,set:{value}});
}
export function registerWorldHatcheryRoutes(app:Express,{db,isAuthenticated}:{db:Store;isAuthenticated:RequestHandler}) {
  const path="/api/worlds/:worldId/buildings/:buildingId/hatchery";
  const fail=(res:import("express").Response,error:unknown)=>{
    if(error instanceof HatcheryError)return res.status(error.status).json({message:error.message});
    console.error("Hatchery:",error);return res.status(500).json({message:"Could not update the hatchery."});
  };
  app.get(path,isAuthenticated,async(req,res)=>{
    const viewer=req.user as Viewer,worldId=String(req.params.worldId),buildingId=String(req.params.buildingId);
    try{
      await resolveHatchery(db,viewer,worldId,buildingId,false);
      const {state}=await snapshot(db,viewer.id,worldId,buildingId);
      res.setHeader("Cache-Control","no-store");return res.json(state);
    }catch(error){return fail(res,error);}
  });
  app.post(path,isAuthenticated,async(req,res)=>{
    const viewer=req.user as Viewer,worldId=String(req.params.worldId),buildingId=String(req.params.buildingId);
    const {action,spotId,inventoryId,potionId}=req.body??{};
    if(!["place","remove","potion","hatch"].includes(action)||!validSceneId(spotId)||!isHatchingSpot(spotId)||!validSceneId(inventoryId)
      ||(action==="potion"&&!validSceneId(potionId)))return res.status(400).json({message:"Invalid hatchery action."});
    try{
      const result=await db.transaction(async tx=>{
        const spots=await resolveHatchery(tx,viewer,worldId,buildingId,true);
        if(!spots.some(s=>s.id===spotId))throw new HatcheryError(404,"Hatching spot no longer exists.");
        // One player row lock serializes placements across all rooms, even if
        // no assignment settings row has been created yet.
        const [user]=await tx.select({id:users.id}).from(users).where(eq(users.id,viewer.id)).for("update");
        if(!user)throw new HatcheryError(401,"Sign in to use the hatchery.");
        const {state,assignments}=await snapshot(tx,viewer.id,worldId,buildingId);
        const occupied=state.occupied[spotId];
        const assignment={worldId,buildingId,spotId,inventoryId};
        let next=assignments, hatched:HatcheryEgg|null=null;
        if(action==="place"){
          if(occupied||!state.eggs.some(e=>e.inventoryId===inventoryId))throw new HatcheryError(409,"Choose an available egg and empty spot.");
        }else if(occupied?.inventoryId!==inventoryId)throw new HatcheryError(409,"That egg is no longer in this spot.");
        // Lock the actual owned inventory row. Never create a second egg or
        // mutate an item on behalf of a different player.
        const [egg]=await tx.select(inventoryFields).from(userInventory).where(and(eq(userInventory.id,inventoryId),
          eq(userInventory.userId,viewer.id),eq(userInventory.isHatched,false),eq(userInventory.isListed,false),gt(userInventory.quantity,0))).for("update");
        if(!egg)throw new HatcheryError(409,"That egg is no longer available.");
        const [catalog]=await tx.select(catalogFields).from(shopItems).where(and(eq(shopItems.id,egg.shopItemId),eq(shopItems.type,"pet")));
        if(!catalog)throw new HatcheryError(409,"That egg is no longer available.");
        const view=eggView({inventory:egg,item:catalog});
        const now=Date.now();
        if(action==="place"){
          if(!egg.hatchStartedAt)await tx.update(userInventory).set({hatchStartedAt:new Date(now)}).where(eq(userInventory.id,egg.id));
          next=[...assignments,assignment];
        }else if(action==="remove"){
          next=assignments.filter(a=>a.inventoryId!==inventoryId);
        }else if(action==="potion"){
          if(hatcheryProgress(view,now).ready)throw new HatcheryError(409,"Your egg is ready to hatch.");
          const potion=state.potions.find(p=>p.inventoryId===potionId);
          if(!potion)throw new HatcheryError(409,"That hatching potion is not available.");
          const {consumed}=await tryConsumeOneFromInventory(tx,viewer.id,potion.inventoryId);
          if(!consumed)throw new HatcheryError(409,"That hatching potion is not available.");
          const start=egg.hatchStartedAt?.getTime()??now;
          await tx.update(userInventory).set({hatchStartedAt:new Date(start-potion.specialAmount*60000)}).where(eq(userInventory.id,egg.id));
        }else {
          if(!hatcheryProgress(view,now).ready)throw new HatcheryError(409,"This egg is still hatching.");
          await tx.update(userInventory).set({isHatched:true,petLevel:Math.max(1,egg.petLevel||0)}).where(eq(userInventory.id,egg.id));
          next=assignments.filter(a=>a.inventoryId!==inventoryId);hatched=view;
        }
        await saveAssignments(tx,viewer.id,next);
        return {...(await snapshot(tx,viewer.id,worldId,buildingId)).state,hatched};
      });
      res.setHeader("Cache-Control","no-store");return res.json(result);
    }catch(error){return fail(res,error);}
  });
}
