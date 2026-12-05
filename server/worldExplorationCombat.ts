import { readHolidayEvent, changeHolidayBalance } from "./holidayEvent";
import { holidayEventStatus, HOLIDAY_ENDED_MESSAGE, type HolidayEvent } from "@shared/worlds/holidayEvent";
import { attractionSceneDenial } from "./attractionSceneAccess";
import { createHash, randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { enemies, gameSettings, worldSceneDrafts, pvpBattleGroups, userInventory, shopItems } from "@shared/schema";
import { enemyDropKey, readEnemyCatalogDrops, rollEnemyCatalogDrops } from "@shared/enemyDropCatalog";
import { sceneShopItemArt } from "@shared/sceneShopCatalog";
import { parkGroundSize } from "@shared/petParkGround";
import { defaultWorldSceneDraft } from "@shared/worlds/worldSceneDraft";
import { readWorldEnemyPlacements, reprojectWorldEnemy, worldEnemyKey } from "@shared/worlds/worldEnemyPlacements";
import { isWorldDrop, type WorldPickup, type WorldDrop, type WorldDropKind } from "@shared/worlds/worldBag";
import { WORLD_ATTACK_COOLDOWN_MS, WORLD_WEAPON_REQUIRED_MESSAGE, WORLD_CHEST_OPEN_RADIUS, WORLD_ENEMY_RESPAWN_MS, WORLD_LOOT_JUMP_MS,
  WORLD_LOOT_LIFETIME_MS, WORLD_LOOT_PICKUP_RADIUS, worldDistance, worldEnemyFeet, worldEnemyInReach,
  worldLootLanding, type WorldCombatView, type WorldPoint } from "@shared/worlds/worldExplorationCombat";
import { canPreviewLockedWorld, effectiveWorldLocked, worldLockKey } from "@shared/worlds/worldAccess";
import type { WorldSceneId } from "@shared/worlds/worldAttractions";
import type { db as database } from "./db";
import { getClearingLoadout } from "./clearingEquipment";
import { buildClearingLoot } from "./clearingLoot";
import { readLiveCatalogItems, type LiveCatalogItem } from "./sceneShopCatalog";
import { grantLiveCatalogItem } from "./liveCatalogGrants";
import { ownedWorldBag } from "./worldBag";
import { resolvePetTeam } from "./petTeam";
import { CLEARING_BALANCE } from "@shared/clearingConfig";
import { PLAYER_XP_REWARDS } from "@shared/playerProgression";
import { applyPetXp } from "@shared/petLevelXp";
import { awardPlayerXpInTransaction } from "./playerProgressionStorage";

type Database = typeof database;
type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type ReadDb = Pick<Database,"select"|"execute">;
type Viewer = { id:string; isAdmin?:boolean; isModerator?:boolean };
const pointSchema = z.object({x:z.number().finite().min(0).max(1),y:z.number().finite().min(0).max(1)}).strict();
const idSchema = z.string().uuid();
export const worldCombatVisitSchema = idSchema;
export const worldCombatRequestSchema = z.discriminatedUnion("action",[
  z.object({action:z.literal("attack"),placementId:idSchema,position:pointSchema,visitId:idSchema}).strict(),
  z.object({action:z.literal("open"),chestId:idSchema,position:pointSchema,visitId:idSchema}).strict(),
  z.object({action:z.literal("pickup"),chestId:idSchema,dropId:idSchema,position:pointSchema,visitId:idSchema}).strict(),
]);
type Request = z.infer<typeof worldCombatRequestSchema>;
const lootSchema = z.object({
  id:idSchema, position:pointSchema, drop:z.custom<WorldDrop>(isWorldDrop),
  source:z.enum(["shop","home_decor","home_bundle"]).optional(), claimed:z.boolean(),
});
const chestSchema = z.object({
  id:idSchema, position:pointSchema, createdAt:z.number().int().nonnegative(),
  openedAt:z.number().int().nonnegative().nullable(), loot:z.array(lootSchema).max(7),
});
const encounterSchema = z.object({
  enemyId:idSchema, health:z.number().int().nonnegative(), chest:chestSchema.optional(),
  participants:z.array(z.string().min(1).max(128)).optional(),
});
const ownedSchema = z.object({id:z.string().min(1),table:z.enum(["inventory","fish","decor","bundle"])});
const bagEntrySchema = z.object({id:idSchema,drop:z.custom<WorldDrop>(isWorldDrop),owned:ownedSchema.optional()});
const stateSchema = z.object({
  version:z.literal(1), eventRunId:idSchema.nullable().optional(), lastAttackAt:z.number().int().nonnegative(),
  encounters:z.record(encounterSchema), visitId:idSchema.nullable(), bag:z.array(bagEntrySchema),
});
type State = z.infer<typeof stateSchema>;
type Encounter = z.infer<typeof encounterSchema>;
type Loot = z.infer<typeof lootSchema>;
type Owned = z.infer<typeof ownedSchema>;

export const worldCombatStateKey = (userId:string,worldId:string) =>
  "world-exploration-combat:" + createHash("sha256").update(JSON.stringify([userId,worldId])).digest("hex");
const freshState = ():State => ({version:1,lastAttackAt:0,encounters:{},visitId:null,bag:[]});
export class WorldCombatError extends Error {
  constructor(public status:number,message:string) {super(message);}
}

export function worldEncounterExpired(encounter: Encounter, now:number) {
  const chest=encounter.chest;
  if (!chest) return false;
  return chest.createdAt + WORLD_LOOT_LIFETIME_MS <= now ||
    (chest.openedAt!==null && chest.loot.every(drop=>drop.claimed) && chest.createdAt + WORLD_ENEMY_RESPAWN_MS <= now);
}
function prune(state: State,now:number) {
  for (const [id,encounter] of Object.entries(state.encounters))
    if (worldEncounterExpired(encounter,now)) delete state.encounters[id];
}
export function worldCombatView(state: State,now:number):WorldCombatView {
  const visible=Object.entries(state.encounters).filter(([,e])=>!worldEncounterExpired(e,now));
  return {
    enemies:Object.fromEntries(visible.map(([id,e])=>[id,{health:e.health,defeated:!!e.chest}])),
    chests:visible.flatMap(([,e])=>{
      const chest=e.chest;
      if (!chest || (chest.openedAt!==null && chest.loot.every(drop=>drop.claimed))) return [];
      return [{id:chest.id,position:chest.position,openedAt:chest.openedAt,
        drops:chest.openedAt===null?[]:chest.loot.filter(x=>!x.claimed).map(x=>({...x.drop,id:x.id,position:x.position}))}];
    }),
  };
}

async function readSetting(db: Pick<Database,"select">,key:string) {
  const [row]=await db.select({value:gameSettings.value}).from(gameSettings).where(eq(gameSettings.key,key)).limit(1);
  return row?.value;
}
async function readState(db:ReadDb,userId:string,worldId:string,event?:HolidayEvent):Promise<State> {
  const value=await readSetting(db,worldCombatStateKey(userId,worldId));
  // Never silently reset a damaged state: it could award an already-collected chest again.
  const state=value===undefined?freshState():stateSchema.parse(JSON.parse(value));
  const config=event??await readHolidayEvent(db,worldId);
  const run=config.enabled?config.run?.id??null:null;
  return (state.eventRunId??null)===run ? state : {...freshState(),eventRunId:run};
}
export async function assertWorldCombatAccess(db:ReadDb,viewer:Viewer,worldId:WorldSceneId) {
  const denial=await attractionSceneDenial(db,worldId,viewer);
  if (denial) throw new WorldCombatError(denial.status,denial.message);
  if (!canPreviewLockedWorld(viewer) && effectiveWorldLocked(worldId,await readSetting(db,worldLockKey(worldId))))
    throw new WorldCombatError(403,"Coming Soon");
}
export async function readWorldCombat(db:ReadDb,viewer:Viewer,worldId:WorldSceneId) {
  await assertWorldCombatAccess(db,viewer,worldId);
  const event=await readHolidayEvent(db,worldId);
  if(event.enabled&&holidayEventStatus(event)!=="live")return worldCombatView(freshState(),Date.now());
  return worldCombatView(await readState(db,viewer.id,worldId,event),Date.now());
}

export function catalogKind(item:LiveCatalogItem):WorldDropKind {
  if(item.type==="pet"||item.type==="pet_egg") return "egg";
  if(item.type==="mini_pet") return "miniPet";
  if(item.type==="potion") return "potion";
  if(item.type==="clothing") return "clothing";
  if(item.type==="costume"||item.type==="adornment") return "adornment";
  return "item";
}
const COIN_ART="/world-assets/uploads/MainGameCoinImage.PNG";
const ESSENCE_ART="/world-assets/Photoroom_20260709_23958_PM_1783626016795.png";
async function rollChest(tx:Tx,enemy:{id:string;isBoss:boolean},position:WorldPoint,world:ReturnType<typeof parkGroundSize>,now:number,event:HolidayEvent) {
  // Existing Clearing currency scale; only the selected monster's authored
  // catalog drop chances are used for additional exploration merchandise.
  const currency=buildClearingLoot([],enemy.isBoss);
  const rewards:Array<{drop:WorldDrop;source?:Loot["source"]}>=[];
  if(currency.coins>0) rewards.push({drop:event.enabled&&event.run&&event.currencyImage ? {kind:"eventCurrency",assetId:event.run.id,name:"Event Currency",imageUrl:event.currencyImage,quantity:currency.coins} : {kind:"coin",assetId:"coin",name:"Coins",imageUrl:COIN_ART,quantity:currency.coins}});
  if(currency.essence>0) rewards.push({drop:{kind:"essence",assetId:"essence",name:"Essence",imageUrl:ESSENCE_ART,quantity:currency.essence}});
  const configured=rollEnemyCatalogDrops(readEnemyCatalogDrops(await readSetting(tx,enemyDropKey(enemy.id))));
  const catalog=await readLiveCatalogItems(tx,configured.map(x=>x.itemId),"drop");
  for(const ref of configured){
    const item=catalog.find(row=>row.id===ref.itemId&&row.source===ref.source);
    if(!item)continue;
    const imageUrl=sceneShopItemArt(item);
    if(!imageUrl)continue;
    rewards.push({source:item.source,drop:{kind:catalogKind(item),assetId:item.id,name:item.name,imageUrl,quantity:1}});
  }
  return {id:randomUUID(),position,createdAt:now,openedAt:null,loot:rewards.map((reward,i)=>({
    ...reward,id:randomUUID(),position:worldLootLanding(position,i,rewards.length,world),claimed:false,
  }))};
}
export function ownershipTable(item:LiveCatalogItem):Owned["table"] {
  return item.source==="home_bundle"?"bundle":item.source==="home_decor"?"decor":
    item.type==="fish"||item.fishingType==="fish"?"fish":"inventory";
}
async function grantDrop(tx:Tx,userId:string,loot:Loot,worldId:string,event:HolidayEvent):Promise<Owned|undefined> {
  const drop=loot.drop;
  if(drop.kind==="eventCurrency"){
    if(!event.run||holidayEventStatus(event)!=="live"||event.run.id!==drop.assetId)throw new WorldCombatError(409,HOLIDAY_ENDED_MESSAGE);
    if(await changeHolidayBalance(tx,worldId,event.run.id,userId,drop.quantity,event.run.endsAt)===null)throw new WorldCombatError(409,Date.now()>=event.run.endsAt?HOLIDAY_ENDED_MESSAGE:"Event balance limit reached");
    return undefined;
  }
  if(drop.kind==="coin"||drop.kind==="essence"){
    // The quantity and currency are fixed by the server's saved chest.
    if(drop.kind==="coin") await tx.execute(sql`UPDATE users SET coins=coins+${drop.quantity},total_coins_earned=total_coins_earned+${drop.quantity} WHERE id=${userId}`);
    else await tx.execute(sql`UPDATE users SET essence=essence+${drop.quantity} WHERE id=${userId}`);
    return undefined;
  }
  const item=(await readLiveCatalogItems(tx,[drop.assetId],"drop")).find(row=>row.source===loot.source);
  if(!item)throw new WorldCombatError(409,"This reward is no longer available");
  const row=await grantLiveCatalogItem(tx,userId,item,drop.quantity);
  if(typeof row?.id!=="string")throw new Error("Reward grant did not return an ownership ID");
  return {id:row.id,table:ownershipTable(item)};
}

/** Team membership comes from the exact saved Home/PvP/Raid roster.
 * Reconcile against live native inventory, and recheck eligibility on defeat. */
async function eligibleWorldPets(tx:Tx,userId:string,ids:readonly string[],lock=false) {
  if(!ids.length)return [];
  const query=tx.select({id:userInventory.id,userId:userInventory.userId,type:shopItems.type,
    isHatched:userInventory.isHatched,isListed:userInventory.isListed,petAtk:userInventory.petAtk,
    petDef:userInventory.petDef,petLevel:userInventory.petLevel,petLevelPoints:userInventory.petLevelPoints,
    xpBoostUntil:userInventory.xpBoostUntil,xpBoostPct:userInventory.xpBoostPct})
    .from(userInventory).innerJoin(shopItems,eq(userInventory.shopItemId,shopItems.id))
    .where(and(eq(userInventory.userId,userId),inArray(userInventory.id,[...ids])))
    .orderBy(userInventory.id);
  return lock ? query.for("update",{of:userInventory}) : query;
}
async function selectedWorldPetIds(tx:Tx,userId:string) {
  const [team]=await tx.select({ids:pvpBattleGroups.petInventoryIds}).from(pvpBattleGroups).where(eq(pvpBattleGroups.userId,userId));
  const ids=team?.ids??[];
  return resolvePetTeam(ids,userId,await eligibleWorldPets(tx,userId,ids)).petInventoryIds;
}
async function grantWorldDefeatXp(tx:Tx,userId:string,participants:readonly string[],boss:boolean,eventId:string,now:number){
  // Each participant gets the established clearing XP amount (not a divided
  // share). Only a still-owned, hatched, unlisted pet can receive it.
  const pets=await eligibleWorldPets(tx,userId,participants,true);
  for(const pet of pets){
    if(pet.type!=="pet"||!pet.isHatched||pet.isListed)continue;
    const base=boss?CLEARING_BALANCE.bossExp:CLEARING_BALANCE.regularExp;
    const amount=pet.xpBoostUntil && new Date(pet.xpBoostUntil).getTime()>now
      ? Math.round(base*(1+Number(pet.xpBoostPct??0)/100)):base;
    const xp=applyPetXp(pet.petLevel??1,pet.petLevelPoints??0,amount);
    await tx.update(userInventory).set({petLevel:xp.newLevel,petLevelPoints:xp.newPoints})
      .where(and(eq(userInventory.id,pet.id),eq(userInventory.userId,userId)));
  }
  await awardPlayerXpInTransaction(tx,userId,{source:"clearing_victory",eventId,
    amount:boss?PLAYER_XP_REWARDS.clearingBoss:PLAYER_XP_REWARDS.clearingVictory});
}

/** One row per player and world, with an advisory transaction lock. Enemy HP,
 * cooldown, chest opening and individual grants commit together. No client
 * reward contents, damage, balances, landing coordinates or quantities enter
 * the transaction. The current world supplies the authored placement. */
export async function applyWorldCombatCommand(db:Database,viewer:Viewer,worldId:WorldSceneId,request:Request,now=Date.now()) {
  return db.transaction(async tx=>{
    await assertWorldCombatAccess(tx,viewer,worldId);
    const key=worldCombatStateKey(viewer.id,worldId);
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${key}))`);
    const event=await readHolidayEvent(tx,worldId);
    if(event.enabled&&holidayEventStatus(event)!=="live")throw new WorldCombatError(403,holidayEventStatus(event)==="ended"?HOLIDAY_ENDED_MESSAGE:"This event is not open yet");
    const state=await readState(tx,viewer.id,worldId,event);
    state.eventRunId=event.enabled?event.run?.id??null:null;
    prune(state,now);
    const [draft]=await tx.select({groundLevel:worldSceneDrafts.groundLevel}).from(worldSceneDrafts)
      .where(eq(worldSceneDrafts.worldId,worldId)).limit(1);
    const ground=draft?.groundLevel??defaultWorldSceneDraft(worldId).groundLevel;
    const world=parkGroundSize(ground);
    if(request.action==="attack"){
      if(now-state.lastAttackAt<WORLD_ATTACK_COOLDOWN_MS)throw new WorldCombatError(429,"Your attack is recovering");
      const placements=readWorldEnemyPlacements(await readSetting(tx,worldEnemyKey(worldId)));
      const placement=placements.find(p=>p.id===request.placementId);
      if(!placement)throw new WorldCombatError(404,"Monster is not in this world");
      for(const [id,encounter] of Object.entries(state.encounters))
        if(!encounter.chest&&!placements.some(p=>p.id===id&&p.enemyId===encounter.enemyId))delete state.encounters[id];
      const p=reprojectWorldEnemy(placement,ground);
      if(!worldEnemyInReach(request.position,p,world))throw new WorldCombatError(409,"Move closer to the monster");
      const [enemy]=await tx.select({id:enemies.id,health:enemies.health,isBoss:enemies.isBoss})
        .from(enemies).where(eq(enemies.id,p.enemyId)).limit(1);
      if(!enemy)throw new WorldCombatError(404,"Monster is not available");
      const prior=state.encounters[p.id];
      if(prior?.chest)throw new WorldCombatError(409,"This monster has already been defeated");
      const loadout=await getClearingLoadout(tx,viewer.id);
      if(!loadout.weapon)throw new WorldCombatError(409,WORLD_WEAPON_REQUIRED_MESSAGE);
      const damage=Math.max(1,Math.floor(10+loadout.totals.atk));
      const health=Math.max(0,Math.min(enemy.health,prior?.enemyId===enemy.id?prior.health:enemy.health)-damage);
      state.lastAttackAt=now;
      const participants=[...new Set([...(prior?.enemyId===enemy.id?prior.participants??[]:[]),
        ...await selectedWorldPetIds(tx,viewer.id)])];
      const chest=health===0?await rollChest(tx,enemy,worldEnemyFeet(p,world),world,now,event):undefined;
      if(chest)await grantWorldDefeatXp(tx,viewer.id,participants,enemy.isBoss,chest.id,now);
      state.encounters[p.id]={enemyId:enemy.id,health,participants,...(chest?{chest}:{})};
    }else{
      const chest=Object.values(state.encounters).find(e=>e.chest?.id===request.chestId)?.chest;
      if(!chest)throw new WorldCombatError(404,"Treasure is no longer available");
      if(request.action==="open"){
        if(worldDistance(request.position,chest.position,world)>WORLD_CHEST_OPEN_RADIUS)
          throw new WorldCombatError(409,"Walk closer to the treasure chest");
        chest.openedAt??=now;
      }else{
        const loot=chest.loot.find(x=>x.id===request.dropId);
        if(!loot)throw new WorldCombatError(404,"Reward was not found");
        // Repeated requests return the same state; never grant a second copy.
        if(!loot.claimed){
          if(chest.openedAt===null||now<chest.openedAt+WORLD_LOOT_JUMP_MS)
            throw new WorldCombatError(409,"Wait for the treasure to land");
          if(worldDistance(request.position,loot.position,world)>WORLD_LOOT_PICKUP_RADIUS)
            throw new WorldCombatError(409,"Walk over the reward to collect it");
          const owned=await grantDrop(tx,viewer.id,loot,worldId,event);
          loot.claimed=true;
          if(state.visitId!==request.visitId){state.visitId=request.visitId;state.bag=[];}
          state.bag.push({id:loot.id,drop:loot.drop,...(owned?{owned}:{})});
        }
      }
    }
    const value=JSON.stringify(state);
    await tx.insert(gameSettings).values({key,value}).onConflictDoUpdate({target:gameSettings.key,set:{value}});
    return worldCombatView(state,now);
  });
}

/** Visit-only chest rewards retain their established lifetime. */
export async function readWorldVisitPickups(db:ReadDb,userId:string,worldId:WorldSceneId,visitId:string):Promise<WorldPickup[]> {
  const state=await readState(db,userId,worldId);
  if(state.visitId!==visitId)return [];
  return state.bag.map(entry=>({id:entry.id,drops:[entry.drop],owned:entry.owned}));
}
export async function readWorldVisitBag(db:ReadDb,userId:string,worldId:WorldSceneId,visitId:string) {
  return ownedWorldBag(db,userId,await readWorldVisitPickups(db,userId,worldId,visitId));
}

/** Caller owns the same combat-state advisory lock as a chest pickup. */
export async function takeWorldVisitPickup(tx:Tx,userId:string,worldId:WorldSceneId,visitId:string,pickupId:string) {
  const state=await readState(tx,userId,worldId);
  if(state.visitId!==visitId)return false;
  const index=state.bag.findIndex(entry=>entry.id===pickupId&&entry.owned);
  if(index<0)return false;
  const entry=state.bag[index];
  if(entry.drop.quantity===1)state.bag.splice(index,1);
  else entry.drop.quantity--;
  await tx.update(gameSettings).set({value:JSON.stringify(state)}).where(eq(gameSettings.key,worldCombatStateKey(userId,worldId)));
  return true;
}

/** Recollect a temporarily placed chest item without promoting it to a
 * permanent bag receipt or granting the native item again. */
export async function returnWorldVisitPickup(tx:Tx,userId:string,worldId:WorldSceneId,visitId:string,pickup:WorldPickup) {
  const state=await readState(tx,userId,worldId);
  if(!pickup.owned||pickup.drops.length!==1)throw new Error("Invalid world visit reward");
  if(state.visitId!==visitId){state.visitId=visitId;state.bag=[];}
  if(state.bag.some(entry=>entry.id===pickup.id))return false;
  state.bag.push({id:pickup.id,drop:pickup.drops[0],owned:pickup.owned});
  const key=worldCombatStateKey(userId,worldId),value=JSON.stringify(state);
  await tx.insert(gameSettings).values({key,value}).onConflictDoUpdate({target:gameSettings.key,set:{value}});
  return true;
}
