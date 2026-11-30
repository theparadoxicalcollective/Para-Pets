import type { Express, RequestHandler } from "express";
import { randomUUID } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { gameSettings, worldSceneDrafts } from "@shared/schema";
import { defaultWorldSceneDraft, isEditableWorldSceneId } from "@shared/worlds/worldSceneDraft";
import { isKnownWorldId } from "@shared/worlds/worldRegistry";
import { canPreviewLockedWorld, effectiveWorldLocked, worldLockKey } from "@shared/worlds/worldAccess";
import { WORLD_QUEST_ITEM_LIMIT, worldQuestItemSchema, worldQuestItemKey, worldQuestItemReceipt,
  parseWorldQuestItems, visibleWorldQuestItems, worldQuestItemView, reprojectWorldQuestItem,
  type WorldQuestItem, type WorldQuestOption, type WorldQuestItemScene } from "@shared/worlds/worldQuestItems";
import { readLiveCatalogItems } from "../sceneShopCatalog";
import { grantLiveCatalogItem } from "../liveCatalogGrants";
import { jansonQuestDate } from "../jansonQuestRules";
import type { db as database } from "../db";

type Store = typeof database;
type Executor = Pick<Store, "execute">;

async function questOptions(db: Executor): Promise<WorldQuestOption[]> {
  const result = await db.execute(sql`SELECT quest_key AS key, title FROM daily_quests
    WHERE is_active=true OR quest_key IN ('catch_fish','sell_fish') ORDER BY title,quest_key`);
  return [...result.rows.map(row => ({key:String(row.key),title:String(row.title)})),
    {key:"daily_catch_fish",title:"Janson · Daily Gone Fishing"},
    {key:"ginny-mini-pet",title:"Ginny · Mini Pet"}];
}

/** NPC quests require acceptance; ordinary daily quests are automatically
 * available according to their own existing rules. No client-provided quest
 * state is trusted. A retired or deleted quest never authorizes a pickup. */
async function activeQuestKeys(db: Executor, userId: string): Promise<Set<string>> {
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
  return new Set(result.rows.map(row => String(row.key)));
}
async function storedItems(db: Executor, worldId: string) {
  const result = await db.execute(sql`SELECT value FROM game_settings WHERE key=${worldQuestItemKey(worldId)}`);
  return parseWorldQuestItems(result.rows[0]?.value as string | undefined);
}

export async function loadWorldQuestItems(db: Store, worldId: string, viewer?: { id?: string; isAdmin?: boolean }): Promise<WorldQuestItemScene> {
  const rows = await storedItems(db, worldId) ?? [];
  if (!rows.length) return {questItems:[]};
  let visible = rows;
  let collectible = new Set<string>();
  // The admin editor omits viewer, but the player-scene call always supplies
  // an authenticated viewer. Never return private geometry or artwork to
  // ordinary players; even moderators use their own active quest state.
  if (viewer) {
    if (!viewer.id) return {questItems:[]};
    const receipts = rows.map(item => worldQuestItemReceipt(viewer.id!, item.id));
    const [keys, claims] = await Promise.all([activeQuestKeys(db, viewer.id),
      db.select({key:gameSettings.key}).from(gameSettings).where(inArray(gameSettings.key, receipts))]);
    const claimed = new Set(rows.filter(item => claims.some(row => row.key === worldQuestItemReceipt(viewer.id!, item.id))).map(item => item.id));
    const available=visibleWorldQuestItems(rows, keys, claimed);
    collectible=new Set(available.map(item=>item.id));
    if(!viewer.isAdmin)visible=available;
  }
  const catalog = await readLiveCatalogItems(db, visible.map(row => row.itemId), "quest");
  return {questItems:visible.flatMap(row => {
    const item = catalog.find(item => item.id === row.itemId && item.source === row.source);
    return item ? [{...worldQuestItemView(row, item),...(viewer?{collectible:collectible.has(row.id)}:{})}] : [];
  })};
}

export function registerWorldQuestItemRoutes(app: Express, {db, isAdmin, isAuthenticated}: {
  db: Store; isAdmin: RequestHandler; isAuthenticated: RequestHandler;
}) {
  const root = "/api/admin/world-editor/:worldId/quest-items";
  app.get(root + "/quests", isAdmin, async (_req,res) => {
    try { return res.json(await questOptions(db)); } catch { return res.status(500).json({message:"Could not load quests"}); }
  });
  for (const method of ["post","patch","delete"] as const) {
    app[method](root + (method === "post" ? "" : "/:placementId"), isAdmin, async (req,res) => {
      const worldId = req.params.worldId;
      if (typeof worldId !== "string" || !isEditableWorldSceneId(worldId)) return res.status(404).json({message:"Unknown world"});
      const key = worldQuestItemKey(worldId);
      try {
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
              id:randomUUID(), itemId:body.itemId, source:body.source, questKey:null,
              xPct:body.xPct, yPct:body.yPct, size:body.size, flipped:body.flipped, groundLevel,
            });
            if (!parsed.success) return {status:400,body:{message:"Choose a valid quest item and position"}};
            changed=parsed.data;
            if (!(await readLiveCatalogItems(tx,[changed.itemId],"quest")).some(item=>item.source===changed.source))
              return {status:400,body:{message:"Catalog item is not eligible for quest placement"}};
            rows.push(changed);
          } else {
            if (index < 0) return {status:404,body:{message:"Quest item not found in this world"}};
            changed=reprojectWorldQuestItem(rows[index],groundLevel);
            if (method === "delete") rows.splice(index,1);
            else {
              if (!Object.keys(body).length || Object.keys(body).some(key=>!["xPct","yPct","size","flipped","questKey"].includes(key)))
                return {status:400,body:{message:"Invalid quest item changes"}};
              const parsed=worldQuestItemSchema.safeParse({...changed,...body});
              if (!parsed.success) return {status:400,body:{message:"Invalid quest item changes"}};
              changed=parsed.data;
              if (body.questKey !== undefined && changed.questKey !== null &&
                  !(await questOptions(tx)).some(q=>q.key===changed.questKey))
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
  app.post("/api/worlds/:worldId/quest-items/:placementId/collect", isAuthenticated, async(req,res)=>{
    const worldId=req.params.worldId, placementId=req.params.placementId;
    const viewer=req.user as {id:string;isAdmin?:boolean;isModerator?:boolean};
    if (typeof worldId!=="string"||!isKnownWorldId(worldId)||typeof placementId!=="string")
      return res.status(404).json({message:"Unknown world or quest item"});
    try {
      const result=await db.transaction(async tx=>{
        if (!canPreviewLockedWorld(viewer)) {
          const [lock]=await tx.select({value:gameSettings.value}).from(gameSettings).where(eq(gameSettings.key,worldLockKey(worldId))).limit(1);
          if (effectiveWorldLocked(worldId,lock?.value)) return {status:403,body:{message:"Coming Soon"}};
        }
        const key=worldQuestItemKey(worldId);
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${key}))`);
        const item=(await storedItems(tx,worldId))?.find(row=>row.id===placementId);
        if (!item || !item.questKey || !(await activeQuestKeys(tx,viewer.id)).has(item.questKey))
          return {status:404,body:{message:"Quest item is not available for your active quests"}};
        const catalog=(await readLiveCatalogItems(tx,[item.itemId],"quest")).find(row=>row.source===item.source);
        if (!catalog) return {status:409,body:{message:"Quest item is no longer available"}};
        const reserved=await tx.insert(gameSettings).values({key:worldQuestItemReceipt(viewer.id,item.id),value:item.questKey})
          .onConflictDoNothing().returning({key:gameSettings.key});
        if (!reserved.length) return {status:409,body:{message:"You already collected this quest item"}};
        await grantLiveCatalogItem(tx,viewer.id,catalog);
        return {status:200,body:{id:item.id,name:catalog.name}};
      });
      return res.status(result.status).json(result.body);
    } catch(error) {
      console.error("[quest-items] collect failed",error);
      return res.status(500).json({message:"Could not collect quest item"});
    }
  });
}
