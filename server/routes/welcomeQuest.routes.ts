import type { Express, RequestHandler } from "express";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { db as database } from "../db";
import { gameSettings, shopItems, users, userInventory, userRewards, rewardBundles,
  playerAvatarProfiles, pvpBattleGroups, worldSceneAssets, worldScenePlacements, npcPhases } from "@shared/schema";
import { ELYSIAN_BAYOU_WORLD_ID } from "@shared/worlds/elysianBayou";
import { roomButtonKey, parseRoomButtons } from "@shared/worlds/worldRoomButtons";
import { hatcherySpots } from "@shared/worlds/worldHatchery";
import { effectiveWorldLocked, worldLockKey } from "@shared/worlds/worldAccess";
import { WELCOME_QUEST_CONFIG_KEY, welcomeQuestPlayerKey, parseWelcomeStarterIds,
  parseWelcomeQuestProgress, isWelcomeStarter, resumeWelcomeQuest,
  type WelcomeQuestView, type WelcomeQuestProgress } from "@shared/welcomeQuest";

type Store = typeof database;
type Tx = Parameters<Parameters<Store["transaction"]>[0]>[0];
type WelcomeConfig = { items: { name: string; qty: number }[] };
type Viewer = { id: string; emailVerified?: boolean; isAdmin?: boolean };
class QuestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}
const parse = (value: string | undefined): unknown => { try { return value ? JSON.parse(value) : null; } catch { return null; } };
const setting = async (db: Store | Tx, key: string) => {
  const [row] = await db.select({ value: gameSettings.value }).from(gameSettings).where(eq(gameSettings.key,key));
  return row?.value;
};
async function save(db: Tx | Store, key: string, value: unknown) {
  const encoded = JSON.stringify(value);
  await db.insert(gameSettings).values({key,value:encoded}).onConflictDoUpdate({target:gameSettings.key,set:{value:encoded}});
}
export async function loadWelcomeProgress(db: Store | Tx, userId: string) {
  const raw=await setting(db,welcomeQuestPlayerKey(userId));
  const progress=parseWelcomeQuestProgress(parse(raw));
  if(raw && !progress)throw new QuestError(409,"Your Welcome Quest record needs administrator assistance; your items are safe.");
  return progress;
}
export async function welcomeQuestBlocks(db: Store | Tx, userId: string) {
  const p = await loadWelcomeProgress(db,userId);
  return !!p && p.stage !== "complete";
}
const petFields = { id:shopItems.id, name:shopItems.name, type:shopItems.type,
  eggImageUrl:shopItems.eggImageUrl, hatchedImageUrl:shopItems.hatchedImageUrl,
  imageUrl:shopItems.imageUrl, rarity:shopItems.rarity, hatchTime:shopItems.hatchTime };
async function choicesFor(db: Store | Tx, ids: string[] | null) {
  if (!ids) return [];
  const rows = await db.select(petFields).from(shopItems).where(inArray(shopItems.id,ids));
  return ids.flatMap(id => { const row = rows.find(r => r.id === id); return row && isWelcomeStarter(row) ? [row] : []; });
}
async function configuredChoices(db: Store | Tx) {
  return choicesFor(db,parseWelcomeStarterIds(parse(await setting(db,WELCOME_QUEST_CONFIG_KEY))));
}
async function hatcheryId(db: Store | Tx) {
  const world = ELYSIAN_BAYOU_WORLD_ID;
  if (effectiveWorldLocked(world,await setting(db,worldLockKey(world)))) return null;
  const buildings = await db.select({id:worldScenePlacements.id,name:worldSceneAssets.name})
    .from(worldScenePlacements).innerJoin(worldSceneAssets,and(eq(worldScenePlacements.assetId,worldSceneAssets.id),eq(worldSceneAssets.worldId,world)))
    .where(and(eq(worldScenePlacements.worldId,world),eq(worldScenePlacements.kind,"building"),
      eq(worldScenePlacements.isShop,false),sql`${worldScenePlacements.legacyLocationId} IS NULL`,
      sql`COALESCE(${worldSceneAssets.interiorImageUrl}, '') <> ''`));
  if (!buildings.length) return null;
  const settings = await db.select({key:gameSettings.key,value:gameSettings.value}).from(gameSettings)
    .where(inArray(gameSettings.key,buildings.map(b=>roomButtonKey(world,b.id))));
  const valid = buildings.filter(b=>{
    const raw = parse(settings.find(s=>s.key===roomButtonKey(world,b.id))?.value) as {roomPurpose?:string;buttons?:unknown;costumeShop?:unknown}|null;
    const buttons = parseRoomButtons(raw?.buttons);
    return raw?.roomPurpose==="hatchery" && !raw.costumeShop && buttons &&
      hatcherySpots({revision:0,roomPurpose:"hatchery",buttons}).length>0;
  });
  return valid.find(b=>/elysian.*hatchery/i.test(b.name))?.id ?? (valid.length===1?valid[0].id:null);
}
async function watcher(db: Store | Tx) {
  const [npc] = await db.select({id:shopItems.id,name:shopItems.name,imageUrl:shopItems.imageUrl})
    .from(shopItems).where(and(eq(shopItems.type,"npc"),eq(shopItems.worldId,"__npc_catalog__"),
      sql`lower(${shopItems.name}) in ('veridian watcher','viridian watcher','the veridian watcher','the viridian watcher')`)).limit(1);
  if (!npc) return null;
  const [phase] = await db.select({imageUrl:npcPhases.imageUrl}).from(npcPhases)
    .where(and(eq(npcPhases.npcId,npc.id),eq(npcPhases.phase,"talking_casual"))).limit(1);
  return {name:npc.name,imageUrl:phase?.imageUrl || npc.imageUrl};
}
async function reward(db: Store | Tx, userId:string) {
  const rows = await db.select({id:userRewards.id,claimed:userRewards.claimed}).from(userRewards)
    .innerJoin(rewardBundles,eq(userRewards.bundleId,rewardBundles.id))
    .where(and(eq(userRewards.userId,userId),eq(rewardBundles.name,"Welcome to the Realm!")));
  const pending = rows.find(r=>!r.claimed);
  return {rewardId:pending?.id ?? null,rewardClaimed:!pending && rows.some(r=>r.claimed)};
}
async function avatarRevision(db: Store | Tx,userId:string) {
  const [row]=await db.select({revision:playerAvatarProfiles.revision}).from(playerAvatarProfiles).where(eq(playerAvatarProfiles.userId,userId));
  return row?.revision ?? null;
}
/** Use only the administrator's existing configured hatch potions, and only
 * top up a shortfall for the chosen starter. Old players may have spent the
 * original bundle; no second bundle/coins or unrelated items are granted. */
async function hatchPotionCatalog(tx:Store|Tx) {
  const catalog=await tx.select({id:shopItems.id,name:shopItems.name,amount:shopItems.specialAmount})
    .from(shopItems).where(and(eq(shopItems.type,"special"),eq(shopItems.specialType,"hatch_time")));
  return catalog.filter(p=>(p.amount??0)>0);
}
async function ensureStarterPotions(tx:Tx,userId:string,hatchHours:number,config:WelcomeConfig) {
  const valid=await hatchPotionCatalog(tx);
  if(!valid.length)return;
  const owned=await tx.select({id:userInventory.shopItemId,quantity:userInventory.quantity}).from(userInventory)
    .where(and(eq(userInventory.userId,userId),eq(userInventory.isListed,false),inArray(userInventory.shopItemId,valid.map(p=>p.id))));
  let missing=hatchHours*60-owned.reduce((sum,row)=>sum+Math.max(0,row.quantity)*(valid.find(p=>p.id===row.id)?.amount??0),0);
  for(const entry of Array.isArray(config.items)?config.items:[]){
    if(typeof entry?.name!=="string"||!Number.isFinite(entry.qty)||entry.qty<=0)continue;
    const item=valid.find(p=>p.name.toLowerCase()===entry.name.toLowerCase());
    if(!item || missing<=0)continue;
    const amount=Math.min(Math.max(0,Math.floor(entry.qty)),Math.ceil(missing/item.amount!));
    if(amount>0){
      await tx.execute(sql`INSERT INTO user_inventory (user_id,shop_item_id,quantity) VALUES (${userId},${item.id},${amount})`);
      missing-=amount*item.amount!;
    }
  }
}
export function registerWelcomeQuestRoutes(app:Express,{db,isAuthenticated,isAdmin,getWelcomeBundleConfig}:{
  db:Store;isAuthenticated:RequestHandler;isAdmin:RequestHandler;getWelcomeBundleConfig:()=>Promise<WelcomeConfig>;
}) {
  const fail=(res:import("express").Response,error:unknown)=>{
    if(error instanceof QuestError)return res.status(error.status).json({message:error.message});
    console.error("Welcome quest:",error);return res.status(500).json({message:"Could not update Welcome Quest. Please retry."});
  };
  app.get("/api/admin/starting-pets",isAdmin,async(_req,res)=>{
    try{
      const ids=parseWelcomeStarterIds(parse(await setting(db,WELCOME_QUEST_CONFIG_KEY)))??[];
      return res.json({ids,choices:await choicesFor(db,ids),hatcheryId:await hatcheryId(db)});
    }catch(e){return fail(res,e);}
  });
  app.put("/api/admin/starting-pets",isAdmin,async(req,res)=>{
    try{
      const ids=parseWelcomeStarterIds(req.body?.ids);
      const pets=await choicesFor(db,ids);
      if(!ids || pets.length!==3)throw new QuestError(422,"Choose three different pets with valid egg artwork and hatching times.");
      const config=await getWelcomeBundleConfig();
      const potions=await hatchPotionCatalog(db);
      const availableMinutes=(Array.isArray(config.items)?config.items:[]).reduce((sum,entry)=>{
        if(typeof entry?.name!=="string"||!Number.isFinite(entry.qty)||entry.qty<=0)return sum;
        return sum+Math.floor(entry.qty)*(potions.find(p=>p.name.toLowerCase()===entry.name.toLowerCase())?.amount??0);
      },0);
      const requiredMinutes=Math.max(...pets.map(p=>p.hatchTime!*60));
      if(availableMinutes<requiredMinutes)throw new QuestError(422,"The Welcome Bundle needs "+requiredMinutes+" minutes of hatching potions to hatch every starter. Add more potions before saving.");
      if(!await hatcheryId(db))throw new QuestError(422,"First configure an available Elysian Hatchery building with at least one hatching spot.");
      await save(db,WELCOME_QUEST_CONFIG_KEY,ids);
      return res.json({ids});
    }catch(e){return fail(res,e);}
  });
  const respond=async(req:import("express").Request,res:import("express").Response,action?:string)=>{
    const viewer=req.user as Viewer;
    if(!viewer.emailVerified)return res.status(403).json({message:"Verify your account before beginning your journey."});
    try{
      const bundleConfig=action==="choose"?await getWelcomeBundleConfig():null;
      const result=await db.transaction(async tx=>{
        const [account]=await tx.select({id:users.id,welcomeV2Sent:users.welcomeV2Sent,isBot:users.isBot,isAdmin:users.isAdmin})
          .from(users).where(eq(users.id,viewer.id)).for("update");
        if(!account)throw new QuestError(401,"Sign in first.");
        let progress=await loadWelcomeProgress(tx,viewer.id);
        if(progress?.stage==="complete")return {progress,choices:[],hatcheryId:null,rewardId:null,rewardClaimed:true,watcher:null} satisfies WelcomeQuestView;
        const choices=await configuredChoices(tx);
        const target=progress||choices.length===3?await hatcheryId(tx):null;
        // Do not activate until the admin has supplied all three eggs and a
        // reachable hatchery. Admin accounts are never forced out of admin tools.
        if(!progress && choices.length===3 && target && !account.isAdmin && !account.isBot){
          progress={stage:"welcome",starterInventoryId:null,avatarRevision:null};
          await save(tx,welcomeQuestPlayerKey(viewer.id),progress);
        }
        if(!progress)return {progress:null,choices:[],hatcheryId:null,rewardId:null,rewardClaimed:false,watcher:null} satisfies WelcomeQuestView;
        const claim=await reward(tx,viewer.id);
        // Some older accounts have a sent flag but no longer have their old
        // reward record. Never recreate a previous welcome grant.
        const claimed=claim.rewardClaimed || (!claim.rewardId && account.welcomeV2Sent);
        const currentRevision=await avatarRevision(tx,viewer.id);
        const [egg]=progress.starterInventoryId ? await tx.select({hatched:userInventory.isHatched}).from(userInventory)
          .where(and(eq(userInventory.id,progress.starterInventoryId),eq(userInventory.userId,viewer.id))) : [];
        const [team]=progress.stage==="equip" ? await tx.select({ids:pvpBattleGroups.petInventoryIds}).from(pvpBattleGroups)
          .where(eq(pvpBattleGroups.userId,viewer.id)) : [];
        const resumed=resumeWelcomeQuest(progress,{avatarRevision:currentRevision,hatched:!!egg?.hatched,
          equipped:!!progress.starterInventoryId && !!team?.ids.includes(progress.starterInventoryId)});
        if(resumed!==progress){progress=resumed;await save(tx,welcomeQuestPlayerKey(viewer.id),progress);}
        if(action==="welcome" && progress.stage==="welcome"){
          if(!claimed)throw new QuestError(409,"Claim your Welcome Rewards first.");
          progress={...progress,stage:"choose"};
        }else if(action==="choose" && progress.stage==="choose"){
          const pet=choices.find(p=>p.id===req.body?.petId);
          if(choices.length!==3 || !pet)throw new QuestError(409,"The starter choices changed. Refresh and choose again.");
          const inserted=await tx.execute(sql`INSERT INTO user_inventory (user_id,shop_item_id,is_hatched,hatch_started_at)
            VALUES (${viewer.id},${pet.id},false,NULL) RETURNING id`);
          const starterId=String(inserted.rows[0].id);
          await ensureStarterPotions(tx,viewer.id,pet.hatchTime!,bundleConfig!);
          progress={stage:"avatar",starterInventoryId:starterId,avatarRevision:currentRevision};
        }else if(action==="enter" && progress.stage==="travel"){
          if(!target || req.body?.buildingId!==target)throw new QuestError(409,"Visit the Elysian Hatchery first.");
          progress={...progress,stage:"hatchery"};
        }else if(action==="finish" && progress.stage==="farewell"){
          progress={...progress,stage:"complete"};
        }else if(action && !["welcome","choose","enter","finish"].includes(action)){
          throw new QuestError(400,"Unknown Welcome Quest action.");
        }
        if(action)await save(tx,welcomeQuestPlayerKey(viewer.id),progress);
        return {progress,choices:progress.stage==="choose"?choices:[],hatcheryId:target,
          rewardId:claim.rewardId,rewardClaimed:claimed,watcher:await watcher(tx)} satisfies WelcomeQuestView;
      });
      res.setHeader("Cache-Control","private, no-store");return res.json(result);
    }catch(e){return fail(res,e);}
  };
  app.get("/api/welcome-quest",isAuthenticated,(req,res)=>void respond(req,res));
  app.post("/api/welcome-quest/:action",isAuthenticated,(req,res)=>void respond(req,res,String(req.params.action)));
}
