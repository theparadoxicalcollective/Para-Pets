import { isWorldSceneId } from "@shared/worlds/worldAttractions";
import { attractionSceneDenial } from "../attractionSceneAccess";
import { bindLonellePickups, readLonelleProgress } from "../lonelleQuest";
import { LONELLE_ADORNMENT_SHOP_QUEST_KEY, LONELLE_QUEST_TITLE } from "@shared/worlds/lonelleQuest";
import { ELYSIAN_BAYOU_WORLD_ID } from "@shared/worlds/elysianBayou";
import type { Express, RequestHandler } from "express";
import { randomUUID } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { gameSettings, worldSceneDrafts } from "@shared/schema";
import { defaultWorldSceneDraft, isEditableWorldSceneId } from "@shared/worlds/worldSceneDraft";
import { canPreviewLockedWorld, effectiveWorldLocked, worldLockKey } from "@shared/worlds/worldAccess";
import { WORLD_QUEST_ITEM_LIMIT, worldQuestItemSchema, worldQuestItemKey, worldQuestItemReceipt,
  parseWorldQuestItems, visibleWorldQuestItems, worldQuestItemView, reprojectWorldQuestItem,
  pickupFitSchema, pickupFitKey, DEFAULT_PICKUP_FIT, pickupReachable, heldWorldPickupSchema, worldHeldPickupKey,
  type PickupFitOption, type WorldQuestItem, type WorldQuestOption, type WorldQuestItemScene } from "@shared/worlds/worldQuestItems";
import { isValidParkDecorEffects, type ParkDecorEffect } from "@shared/petParkDecorEffects";
import { parkGroundSize } from "@shared/petParkGround";
import { readLiveCatalogItems } from "../sceneShopCatalog";
import { grantLiveCatalogItem } from "../liveCatalogGrants";
import { catalogKind, ownershipTable } from "../worldExplorationCombat";
import { recordWorldPickup } from "../worldBag";
import { sceneShopItemArt } from "@shared/sceneShopCatalog";
import { jansonQuestDate } from "../jansonQuestRules";
import type { db as database } from "../db";

type Store = typeof database;
type Executor = Pick<Store, "execute">;
type Tx = Parameters<Parameters<Store["transaction"]>[0]>[0];

async function questOptions(db: Executor,worldId:string): Promise<WorldQuestOption[]> {
  const result = await db.execute(sql`SELECT quest_key AS key, title FROM daily_quests
    WHERE is_active=true OR quest_key IN ('catch_fish','sell_fish') ORDER BY title,quest_key`);
  return [...result.rows.filter(row=>row.key!==LONELLE_ADORNMENT_SHOP_QUEST_KEY).map(row => ({key:String(row.key),title:String(row.title)})),
    {key:"daily_catch_fish",title:"Janson · Daily Gone Fishing"},
    {key:"ginny-mini-pet",title:"Ginny · Mini Pet"},
    ...(worldId===ELYSIAN_BAYOU_WORLD_ID?[{key:LONELLE_ADORNMENT_SHOP_QUEST_KEY,title:"Lonelle · "+LONELLE_QUEST_TITLE}]:[])];
}

/** NPC quests require acceptance; ordinary daily quests are automatically
 * available according to their own existing rules. No client-provided quest
 * state is trusted. A retired or deleted quest never authorizes a pickup. */
async function activeQuestKeys(db: Pick<Store,"execute"|"select">, userId: string,worldId:string): Promise<Set<string>> {
  const day = jansonQuestDate();
  const result = await db.execute(sql`
    SELECT q.quest_key AS key FROM daily_quests q
      LEFT JOIN user_daily_quest_progress p ON p.quest_key=q.quest_key AND p.user_id=${userId}
        AND p.quest_date=${day}
      WHERE q.is_active=true AND q.quest_key NOT IN ('catch_fish','sell_fish')
        AND coalesce(p.completed,false)=false
    UNION ALL SELECT quest_key AS key FROM user_janson_quests
      WHERE user_id=${userId} AND accepted_at IS NOT NULL AND completed_at IS NULL AND reward_claimed_at IS NULL
      AND quest_key IN ('catch_fish','sell_fish')
      AND EXISTS (SELECT 1 FROM daily_quests q WHERE q.quest_key=user_janson_quests.quest_key)
    UNION ALL SELECT 'daily_catch_fish' AS key FROM user_janson_daily_quests
      WHERE user_id=${userId} AND quest_day=${day}::date AND accepted_at IS NOT NULL AND completed_at IS NULL AND reward_claimed_at IS NULL
      AND EXISTS (SELECT 1 FROM daily_quests q WHERE q.quest_key='catch_fish')
    UNION ALL SELECT 'ginny-mini-pet' AS key FROM user_ginny_mini_pet_quests
      WHERE user_id=${userId} AND accepted_at IS NOT NULL AND completed_at IS NULL AND reward_claimed_at IS NULL
  `);
  const keys=new Set(result.rows.map(row => String(row.key)));
  keys.delete(LONELLE_ADORNMENT_SHOP_QUEST_KEY);
  if(worldId===ELYSIAN_BAYOU_WORLD_ID&&(await readLonelleProgress(db,userId))?.stage==="finding")keys.add(LONELLE_ADORNMENT_SHOP_QUEST_KEY);
  return keys;
}
async function storedItems(db: Executor, worldId: string) {
  const result = await db.execute(sql`SELECT value FROM game_settings WHERE key=${worldQuestItemKey(worldId)}`);
  const rows=parseWorldQuestItems(result.rows[0]?.value as string | undefined);
  return rows?bindLonellePickups(db,worldId,rows):null;
}

async function heldPickup(db: Pick<Store,"select">,userId:string,worldId:string) {
  const [row]=await db.select({value:gameSettings.value}).from(gameSettings)
    .where(eq(gameSettings.key,worldHeldPickupKey(userId,worldId))).limit(1);
  return row ? heldWorldPickupSchema.parse(JSON.parse(row.value)) : null;
}

export async function loadWorldQuestItems(db: Store | Tx, worldId: string, viewer?: { id?: string; isAdmin?: boolean }): Promise<WorldQuestItemScene> {
  const rows = await storedItems(db, worldId) ?? [];
  const carriedPickup=viewer?.id ? await heldPickup(db,viewer.id,worldId):null;
  if (!rows.length) return {questItems:[], ...(viewer?{carriedPickup}:{})};
  let visible = rows;
  let collectible = new Set<string>();
  // The admin editor omits viewer, but the player-scene call always supplies
  // an authenticated viewer. Never return private geometry or artwork to
  // ordinary players; even moderators use their own active quest state.
  if (viewer) {
    if (!viewer.id) return {questItems:[]};
    const receipts = rows.map(item => worldQuestItemReceipt(viewer.id!, item.id));
    const [keys, claims] = await Promise.all([activeQuestKeys(db, viewer.id,worldId),
      db.select({key:gameSettings.key}).from(gameSettings).where(inArray(gameSettings.key, receipts))]);
    const claimed = new Set(rows.filter(item => claims.some(row => row.key === worldQuestItemReceipt(viewer.id!, item.id))).map(item => item.id));
    if(carriedPickup) claimed.add(carriedPickup.id);
    const available=visibleWorldQuestItems(rows, keys, claimed);
    collectible=new Set(available.map(item=>item.id));
    if(!viewer.isAdmin)visible=available;
    else visible=visible.filter(item=>!claimed.has(item.id));
  }
  const fitKeys = [...new Set([...visible, ...(carriedPickup ? [carriedPickup] : [])]
    .map(row=>pickupFitKey(row.source,row.itemId)))];
  const [catalog,fits] = await Promise.all([
    readLiveCatalogItems(db, visible.map(row => row.itemId), "pickup"),
    fitKeys.length ? db.select().from(gameSettings).where(inArray(gameSettings.key,fitKeys)) : Promise.resolve([]),
  ]);
  const liveCarryFit = carriedPickup && fits.find(f=>f.key===pickupFitKey(carriedPickup.source,carriedPickup.itemId));
  const carryView = carriedPickup && liveCarryFit ? {...carriedPickup,fit:parseFit(liveCarryFit.value)} : carriedPickup;
  return {...(viewer?{carriedPickup:carryView}:{}),questItems:visible.flatMap(row => {
    const item = catalog.find(item => item.id === row.itemId && item.source === row.source);
    const fit = parseFit(fits.find(f=>f.key===pickupFitKey(row.source,row.itemId))?.value);
    return item ? [{...worldQuestItemView(row, item),fit,...(viewer?{collectible:collectible.has(row.id)}:{})}] : [];
  })};

}

function parseFit(raw?:string|null) {
  try { return pickupFitSchema.parse(JSON.parse(raw ?? "null")); }
  catch { return DEFAULT_PICKUP_FIT; }
}

/** The avatar editor lists actual placements, deduplicated by native catalog
 * source and ID. No second item database or avatar inventory is created. */
async function pickupFitOptions(db:Store):Promise<PickupFitOption[]> {
  const settings = await db.select().from(gameSettings).where(sql`${gameSettings.key} LIKE 'world-quest-items:%'`);
  const grouped = new Map<string,{item:WorldQuestItem;worldIds:string[]}>();
  for(const row of settings) {
    const worldId=row.key.slice("world-quest-items:".length);
    if(!isWorldSceneId(worldId))continue;
    for(const item of parseWorldQuestItems(row.value) ?? []) {
      const key=pickupFitKey(item.source,item.itemId), previous=grouped.get(key);
      if (previous) {
        if(!previous.worldIds.includes(worldId))previous.worldIds.push(worldId);
        if(item.decorEffects?.some(e=>e.type==="lamp_light"))previous.item=item;
      } else grouped.set(key,{item,worldIds:[worldId]});
    }
  }
  if(!grouped.size)return [];
  const [catalog,fits]=await Promise.all([
    readLiveCatalogItems(db,[...new Set([...grouped.values()].map(v=>v.item.itemId))],"pickup"),
    db.select().from(gameSettings).where(inArray(gameSettings.key,[...grouped.keys()])),
  ]);
  return [...grouped.entries()].flatMap(([key,{item,worldIds}])=>{
    const entry=catalog.find(c=>c.source===item.source&&c.id===item.itemId);
    if(!entry)return [];
    const view=worldQuestItemView(item,entry);
    return [{itemId:item.itemId,source:item.source,worldIds,name:view.name,imageUrl:view.imageUrl,
      decorEffects:item.decorEffects,flipped:item.flipped,fit:parseFit(fits.find(f=>f.key===key)?.value)}];
  }).sort((a,b)=>a.name.localeCompare(b.name));
}

export function registerWorldQuestItemRoutes(app: Express, {db, isAdmin, isAuthenticated}: {
  db: Store; isAdmin: RequestHandler; isAuthenticated: RequestHandler;
}) {
  app.get("/api/admin/player-character/pickups",isAdmin,async(_req,res)=>{
    try { return res.json(await pickupFitOptions(db)); }
    catch { return res.status(500).json({message:"Could not load world pickups"}); }
  });
  app.put("/api/admin/player-character/pickups/:source/:itemId",isAdmin,async(req,res)=>{
    const parsed=pickupFitSchema.safeParse(req.body);
    if(!parsed.success)return res.status(400).json({message:"Invalid avatar pickup fit"});
    try {
      const choices=await pickupFitOptions(db);
      const choice=choices.find(c=>c.source===req.params.source&&c.itemId===req.params.itemId);
      if(!choice)return res.status(404).json({message:"Pickup is not placed in any world"});
      if((choice.decorEffects?.some(e=>e.type==="lamp_light") || parsed.data.holdOut)
          && !["left_arm","right_arm"].includes(parsed.data.partType))
        return res.status(400).json({message:"Choose an arm for a held-out pickup"});
      const key=pickupFitKey(choice.source,choice.itemId),value=JSON.stringify(parsed.data);
      await db.insert(gameSettings).values({key,value}).onConflictDoUpdate({target:gameSettings.key,set:{value}});
      return res.json(parsed.data);
    } catch { return res.status(500).json({message:"Could not save pickup fit"}); }
  });
  const root = "/api/admin/world-editor/:worldId/quest-items";
  app.get(root + "/quests", isAdmin, async (req,res) => {
    try {
      const worldId = String(req.params.worldId);
      if (!isWorldSceneId(worldId)) return res.status(404).json({message:"Unknown world"});
      const denial = await attractionSceneDenial(db, worldId, undefined, true);
      if (denial) return res.status(denial.status).json({message:denial.message});
      return res.json(await questOptions(db,worldId));
    } catch { return res.status(500).json({message:"Could not load quests"}); }
  });
  for (const method of ["post","patch","delete"] as const) {
    app[method](root + (method === "post" ? "" : "/:placementId"), isAdmin, async (req,res) => {
      const worldId = req.params.worldId;
      if (typeof worldId !== "string" || !isEditableWorldSceneId(worldId)) return res.status(404).json({message:"Unknown world"});
      const key = worldQuestItemKey(worldId);
      try {
        const denial = await attractionSceneDenial(db, worldId, undefined, true);
        if (denial) return res.status(denial.status).json({message:denial.message});
        const result = await db.transaction(async tx => {
          await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${key}))`);
          const rows = await storedItems(tx, worldId);
          if (!rows) return {status:409,body:{message:"Saved quest items are invalid; refusing to overwrite them"}};
          const [draft] = await tx.select({groundLevel:worldSceneDrafts.groundLevel}).from(worldSceneDrafts)
            .where(eq(worldSceneDrafts.worldId, worldId)).limit(1);
          const groundLevel = draft?.groundLevel ?? defaultWorldSceneDraft(worldId).groundLevel;
          const body = req.body ?? {};
          const index = rows.findIndex(item => item.id === req.params.placementId);
          let changed: WorldQuestItem;
          if (method === "post") {
            if (rows.length >= WORLD_QUEST_ITEM_LIMIT) return {status:409,body:{message:"World quest item limit reached"}};
            const parsed = worldQuestItemSchema.safeParse({
              id:randomUUID(), itemId:body.itemId, source:body.source, questKey:null, pickup:true,
              xPct:body.xPct, yPct:body.yPct, size:body.size, flipped:body.flipped, groundLevel,
            });
            if (!parsed.success) return {status:400,body:{message:"Choose a valid quest item and position"}};
            changed=parsed.data;
            const catalog=(await readLiveCatalogItems(tx,[changed.itemId],"pickup")).find(item=>item.source===changed.source);
            if(!catalog)return {status:400,body:{message:"Catalog item is not eligible for pickup placement"}};
            // A lamp already authored in Home keeps its light when placed in
            // a world. The scene editor may still adjust or remove the copy.
            if(catalog.homeEffect==="lamp_light") {
              const effects:ParkDecorEffect[]=[{id:randomUUID(),type:"lamp_light",
                x:catalog.homeEffectX??.5,y:catalog.homeEffectY??.5,size:catalog.homeEffectSize??40}];
              if(isValidParkDecorEffects(effects))changed={...changed,decorEffects:effects};
            }
            rows.push(changed);
          } else {
            if (index < 0) return {status:404,body:{message:"Quest item not found in this world"}};
            changed=reprojectWorldQuestItem(rows[index],groundLevel);
            if (method === "delete") rows.splice(index,1);
            else {
              if (!Object.keys(body).length || Object.keys(body).some(key=>!["xPct","yPct","size","flipped","questKey","pickup","decorEffects"].includes(key)))
                return {status:400,body:{message:"Invalid quest item changes"}};
              const parsed=worldQuestItemSchema.safeParse({...changed,...body});
              if (!parsed.success) return {status:400,body:{message:"Invalid quest item changes"}};
              changed=parsed.data;
              if (body.questKey !== undefined && changed.questKey !== null &&
                  !(await questOptions(tx,worldId)).some(q=>q.key===changed.questKey))
                return {status:400,body:{message:"Select an existing quest"}};
              rows[index]=changed;
            }
          }
          const value=JSON.stringify(rows);
          await tx.insert(gameSettings).values({key,value}).onConflictDoUpdate({target:gameSettings.key,set:{value}});
          return {status:method==="post"?201:200,body:changed};
        });
        return res.status(result.status).json(result.body);
      } catch (error) {
        console.error("[quest-items] admin edit failed",error);
        return res.status(500).json({message:"Could not save quest item"});
      }
    });
  }
  // Holding is a private reservation, not ownership. All three actions use
  // the existing world placement lock, and only Store writes a claim receipt
  // and native inventory grant. Drop clears the reservation, so the original
  // authored placement (not the player's feet) becomes available again.
  app.post("/api/worlds/:worldId/quest-items/:placementId/:action", isAuthenticated, async(req,res)=>{
    const worldId=req.params.worldId, placementId=req.params.placementId, action=req.params.action;
    const viewer=req.user as {id:string;isAdmin?:boolean;isModerator?:boolean};
    if (typeof worldId!=="string"||!isWorldSceneId(worldId)||typeof placementId!=="string"||
        !["collect","store","drop"].includes(String(action)))
      return res.status(404).json({message:"Unknown world or pickup action"});
    try {
      const result=await db.transaction(async tx=>{
        const denial = await attractionSceneDenial(tx, worldId, viewer);
        if (denial) return {status:denial.status,body:{message:denial.message}};
        if (!canPreviewLockedWorld(viewer)) {
          const [lock]=await tx.select({value:gameSettings.value}).from(gameSettings).where(eq(gameSettings.key,worldLockKey(worldId))).limit(1);
          if (effectiveWorldLocked(worldId,lock?.value)) return {status:403,body:{message:"Coming Soon"}};
        }
        const key=worldQuestItemKey(worldId), carryKey=worldHeldPickupKey(viewer.id,worldId);
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${key}))`);
        const held=await heldPickup(tx,viewer.id,worldId);
        if(action!=="collect"){
          // An older request cannot drop/store a later reservation of the same item.
          if(!held || held.id!==placementId || req.body?.holdId!==held.holdId)
            return {status:409,body:{message:"You are no longer holding this pickup"}};
          if(action==="store"){
            const catalog=(await readLiveCatalogItems(tx,[held.itemId],"pickup")).find(row=>row.source===held.source);
            const imageUrl=catalog && sceneShopItemArt(catalog);
            if(!catalog || !imageUrl)return {status:409,body:{message:"This item is no longer available. You can drop it instead."}};
            const authored=(await storedItems(tx,worldId))?.find(p=>p.id===held.id);
            const reserved=await tx.insert(gameSettings).values({key:worldQuestItemReceipt(viewer.id,held.id),value:authored?.questKey??held.questKey??"pickup"})
              .onConflictDoNothing().returning({key:gameSettings.key});
            if(!reserved.length)return {status:409,body:{message:"You already stored this pickup"}};
            const row=await grantLiveCatalogItem(tx,viewer.id,catalog);
            if(typeof row?.id!=="string")throw new Error("Pickup grant did not return an ownership ID");
            const recorded=await recordWorldPickup(tx,viewer.id,worldId,{id:held.id,
              owned:{id:row.id,table:ownershipTable(catalog)},drops:[{kind:catalogKind(catalog),assetId:catalog.id,name:catalog.name,imageUrl,quantity:1}]});
            if(!recorded)throw new Error("Pickup is already recorded in the world bag");
          }
          await tx.delete(gameSettings).where(eq(gameSettings.key,carryKey));
          return {status:200,body:await loadWorldQuestItems(tx,worldId,viewer)};
        }
        if(held){
          if(held.id===placementId)return {status:200,body:await loadWorldQuestItems(tx,worldId,viewer)};
          return {status:409,body:{message:"Store or drop the item you are holding first"}};
        }
        const item=(await storedItems(tx,worldId))?.find(row=>row.id===placementId);
        if (!item || !(item.questKey ? (await activeQuestKeys(tx,viewer.id,worldId)).has(item.questKey) : item.pickup))
          return {status:404,body:{message:"Quest item is not available for your active quests"}};
        const [claim]=await tx.select({key:gameSettings.key}).from(gameSettings)
          .where(eq(gameSettings.key,worldQuestItemReceipt(viewer.id,item.id))).limit(1);
        if(claim)return {status:409,body:{message:"You already collected this pickup"}};
        const position=req.body?.position;
        const [draft]=await tx.select({groundLevel:worldSceneDrafts.groundLevel}).from(worldSceneDrafts)
          .where(eq(worldSceneDrafts.worldId,worldId)).limit(1);
        const groundLevel=draft?.groundLevel??defaultWorldSceneDraft(worldId).groundLevel;
        if(!position || !Number.isFinite(position.x) || !Number.isFinite(position.y) ||
           position.x<0 || position.x>1 || position.y<0 || position.y>1 ||
           !pickupReachable(position,reprojectWorldQuestItem(item,groundLevel),parkGroundSize(groundLevel)))
          return {status:400,body:{message:"Move closer to the pickup"}};
        const catalog=(await readLiveCatalogItems(tx,[item.itemId],"pickup")).find(row=>row.source===item.source);
        if (!catalog || !sceneShopItemArt(catalog)) return {status:409,body:{message:"Quest item is no longer available"}};
        const fitRow=await tx.select({value:gameSettings.value}).from(gameSettings)
          .where(eq(gameSettings.key,pickupFitKey(item.source,item.itemId))).limit(1);
        const carry=heldWorldPickupSchema.parse({...worldQuestItemView(item,catalog),fit:parseFit(fitRow[0]?.value),holdId:randomUUID()});
        await tx.insert(gameSettings).values({key:carryKey,value:JSON.stringify(carry)});
        return {status:200,body:await loadWorldQuestItems(tx,worldId,viewer)};
      });
      return res.status(result.status).json(result.body);
    } catch(error) {
      console.error("[quest-items] pickup action failed",error);
      return res.status(500).json({message:"Could not update pickup"});
    }
  });
}
