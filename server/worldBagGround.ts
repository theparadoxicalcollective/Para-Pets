import { createHash, randomUUID } from "node:crypto";
import { eq, like, sql } from "drizzle-orm";
import { z } from "zod";
import { gameSettings, worldSceneDrafts } from "@shared/schema";
import { worldBagItems, canDropWorldPickup, isWorldPickup, type WorldPickup, type WorldOwnedItem } from "@shared/worlds/worldBag";
import { worldQuestItemKey, worldQuestItemReceipt, parseWorldQuestItems, worldQuestItemSchema, worldQuestItemView, pickupReachable, reprojectWorldQuestItem, type WorldQuestItemView } from "@shared/worlds/worldQuestItems";
import { defaultWorldSceneDraft } from "@shared/worlds/worldSceneDraft";
import { parkGroundSize } from "@shared/petParkGround";
import { isValidParkDecorEffects } from "@shared/petParkDecorEffects";
import type { WorldSceneId } from "@shared/worlds/worldAttractions";
import { availableWorldPickups, readWorldPickupRecords, recordWorldPickup, takeWorldBagRecord } from "./worldBag";
import { assertWorldCombatAccess, readWorldVisitPickups, returnWorldVisitPickup, takeWorldVisitPickup, worldCombatStateKey, WorldCombatError } from "./worldExplorationCombat";
import { secureItem } from "./worldBankLockBoxes";
import { readLiveCatalogItems } from "./sceneShopCatalog";
import type { db as database } from "./db";

type Store = typeof database;
type Tx = Parameters<Parameters<Store["transaction"]>[0]>[0];
type Viewer = {id:string;isAdmin?:boolean;isModerator?:boolean};
const point = z.object({x:z.number().finite().min(0).max(1),y:z.number().finite().min(0).max(1)}).strict();
export const groundRequestSchema=z.discriminatedUnion("action",[
  z.object({action:z.literal("place"),visitId:z.string().uuid(),key:z.string().min(1).max(500),actionId:z.string().uuid(),position:point}).strict(),
  z.object({action:z.literal("collect"),visitId:z.string().uuid(),id:z.string().uuid(),position:point}).strict(),
  z.object({action:z.literal("leave"),visitId:z.string().uuid()}).strict(),
]);
type Request=z.infer<typeof groundRequestSchema>;
const scope=(userId:string,worldId:string)=>"world-bag-ground:"+createHash("sha256").update(JSON.stringify([userId,worldId])).digest("hex")+":";
const keyFor=(userId:string,worldId:string,visitId:string)=>scope(userId,worldId)+visitId;
const custody=(id:string)=>"world-ground:"+id;
const tables={inventory:sql`user_inventory`,decor:sql`user_home_decor_inventory`,fish:sql`player_fish_inventory`};
const entrySchema=z.object({view:worldQuestItemSchema.extend({name:z.string(),imageUrl:z.string(),collectible:z.literal(true)}),
  pickup:z.custom<WorldPickup>(isWorldPickup),fromVisit:z.boolean(),owned:z.object({id:z.string().min(1),table:z.enum(["inventory","decor","fish"])})}).strict();
const visitSchema=z.object({expiresAt:z.number().finite(),entries:z.array(entrySchema).max(40),actions:z.record(z.boolean()),closed:z.boolean().optional()}).strict();
type GroundEntry=z.infer<typeof entrySchema>;
type GroundVisit=z.infer<typeof visitSchema>;
const ttl=12*60*60*1000;
const fresh=():GroundVisit=>({expiresAt:Date.now()+ttl,entries:[],actions:{}});
async function setting(tx:Pick<Store,"select">,key:string){
  const [row]=await tx.select({value:gameSettings.value}).from(gameSettings).where(eq(gameSettings.key,key));
  return row?.value;
}
async function savedVisit(tx:Pick<Store,"select">,key:string){
  const raw=await setting(tx,key);return raw===undefined?fresh():visitSchema.parse(JSON.parse(raw));
}
async function saveVisit(tx:Tx,key:string,state:GroundVisit){
  await tx.insert(gameSettings).values({key,value:JSON.stringify(state)}).onConflictDoUpdate({target:gameSettings.key,set:{value:JSON.stringify(state)}});
}
function visible(state:GroundVisit):WorldQuestItemView[]{
  return state.entries.map(e=>({...e.view,temporary:true}));
}
async function placements(tx:Pick<Store,"select">,worldId:WorldSceneId){
  const saved=parseWorldQuestItems(await setting(tx,worldQuestItemKey(worldId)));
  if(!saved)throw new WorldCombatError(409,"Saved pickups could not be read");
  return saved;
}
async function lock(tx:Tx,userId:string,worldId:WorldSceneId){
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${worldQuestItemKey(worldId)}))`);
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${worldCombatStateKey(userId,worldId)}))`);
  await tx.execute(sql`SELECT id FROM users WHERE id=${userId} FOR UPDATE`);
}

/** Old collect granted the Lantern immediately, but created no world bag row.
 * Link only an already-owned native copy, never mint a second one. This
 * repair is scoped to the Bayou and proven legacy Lantern claim receipts. */
export async function restoreLegacyLanternBag(db:Store,userId:string,worldId:WorldSceneId,visitId:string){
  if(worldId!=="swamp")return;
  const rows=(await placements(db,worldId)).filter(p=>p.source==="home_decor");
  if(!rows.length)return;
  const [stored,receipts]=await Promise.all([readWorldPickupRecords(db,userId,worldId),
    db.execute(sql`SELECT key FROM game_settings WHERE key IN (${sql.join(rows.map(r=>sql`${worldQuestItemReceipt(userId,r.id)}`),sql`,`)}) AND value='pickup'`)]);
  const ids=new Set(stored.map(row=>row.id));
  const candidates=rows.filter(p=>!ids.has(p.id)&&receipts.rows.some(r=>r.key===worldQuestItemReceipt(userId,p.id)));
  if(!candidates.length)return;
  await db.transaction(async tx=>{
    await lock(tx,userId,worldId);
    const current=await placements(tx,worldId);
    const saved=[...await readWorldPickupRecords(tx,userId,worldId),...await readWorldVisitPickups(tx,userId,worldId,visitId)];
    for(const p of current.filter(r=>candidates.some(c=>c.id===r.id)&&r.source==="home_decor"&&r.questKey===null)){
      if(saved.some(r=>r.id===p.id)||await setting(tx,worldQuestItemReceipt(userId,p.id))!=="pickup")continue;
      const result=await tx.execute(sql`SELECT i.id,i.quantity,d.name,d.image_url FROM user_home_decor_inventory i
        JOIN home_decor_items d ON d.id=i.decor_item_id WHERE i.user_id=${userId} AND i.decor_item_id=${p.itemId}
        AND lower(trim(d.name))='lantern' AND i.quantity>0 ORDER BY i.id FOR UPDATE OF i`);
      const row=result.rows.find(r=>Number(r.quantity)>saved.filter(s=>s.owned?.table==="decor"&&s.owned.id===r.id).reduce((n,s)=>n+s.drops[0].quantity,0));
      if(!row||typeof row.image_url!=="string"||!row.image_url)continue;
      const pickup:WorldPickup={id:p.id,owned:{table:"decor",id:String(row.id)},drops:[{kind:"item",assetId:p.itemId,name:String(row.name),imageUrl:row.image_url,quantity:1}]};
      if(await recordWorldPickup(tx,userId,worldId,pickup))saved.push(pickup);
    }
  });
}

async function release(tx:Tx,userId:string,entry:GroundEntry):Promise<WorldOwnedItem>{
  const {owned,view}=entry, owner=custody(view.id);
  // Keep the same native row for stateful equipment. Decor can share a
  // stack: merge only into a real row of this same account and catalog ID.
  if(owned.table==="decor"){
    const existing=await tx.execute(sql`SELECT id FROM user_home_decor_inventory WHERE user_id=${userId} AND decor_item_id=${view.itemId}
        ORDER BY id LIMIT 1 FOR UPDATE`);
    if(existing.rows.length){
      const removed=await tx.execute(sql`DELETE FROM user_home_decor_inventory WHERE id=${owned.id} AND user_id=${owner} RETURNING id`);
      if(removed.rows.length!==1)throw new WorldCombatError(409,"That dropped item is no longer available");
      const id=String(existing.rows[0].id);
      await tx.execute(sql`UPDATE user_home_decor_inventory SET quantity=quantity+1 WHERE id=${id}`);
      return {table:"decor",id};
    }
  }
  const moved=await tx.execute(sql`UPDATE ${tables[owned.table]} SET user_id=${userId}
    WHERE id=${owned.id} AND user_id=${owner} RETURNING id`);
  if(moved.rows.length!==1)throw new WorldCombatError(409,"That dropped item is no longer available");
  return owned;
}
async function closeVisit(tx:Tx,userId:string,key:string,state:GroundVisit){
  // Leaving clears the map and the visit's world-bag entry. The underlying
  // native item goes back to general inventory, so a navigation or connection
  // loss cannot destroy a player's paid or upgraded item.
  for(const entry of state.entries)await release(tx,userId,entry);
  await saveVisit(tx,key,{...fresh(),closed:true});
}
export async function readWorldGround(db:Store,viewer:Viewer,worldId:WorldSceneId,visitId:string){
  await assertWorldCombatAccess(db,viewer,worldId);
  const key=keyFor(viewer.id,worldId,visitId);
  const rows=await db.select({key:gameSettings.key,value:gameSettings.value}).from(gameSettings).where(like(gameSettings.key,scope(viewer.id,worldId)+"%"));
  const expired=rows.filter(r=>r.key!==key&&visitSchema.parse(JSON.parse(r.value)).expiresAt<=Date.now());
  if(expired.length)await db.transaction(async tx=>{
    await lock(tx,viewer.id,worldId);
    for(const row of expired){const current=await savedVisit(tx,row.key);if(current.expiresAt<=Date.now()){
      for(const entry of current.entries)await release(tx,viewer.id,entry);
      await tx.delete(gameSettings).where(eq(gameSettings.key,row.key));
    }}
  });
  return visible(await savedVisit(db,key));
}
export async function applyWorldGround(db:Store,viewer:Viewer,worldId:WorldSceneId,request:Request){
  return db.transaction(async tx=>{
    // Leave is allowed even after an admin locks the world.
    if(request.action!=="leave")await assertWorldCombatAccess(tx,viewer,worldId);
    await lock(tx,viewer.id,worldId);
    const key=keyFor(viewer.id,worldId,request.visitId),state=await savedVisit(tx,key);
    if(request.action==="leave"){
      await closeVisit(tx,viewer.id,key,state);
      return {ground:[],returned:false};
    }
    if(state.closed)throw new WorldCombatError(409,"This world visit ended");
    if(request.action==="place"&&Object.hasOwn(state.actions,request.actionId))return {ground:visible(state),returned:state.actions[request.actionId]};
    if(request.action==="place"&&Object.keys(state.actions).length>=1000)throw new WorldCombatError(409,"Return to the world to place more items");
    const [draft]=await tx.select({groundLevel:worldSceneDrafts.groundLevel}).from(worldSceneDrafts).where(eq(worldSceneDrafts.worldId,worldId)).limit(1);
    const ground=draft?.groundLevel??defaultWorldSceneDraft(worldId).groundLevel;
    if(request.action==="collect"){
      const i=state.entries.findIndex(e=>e.view.id===request.id);
      if(i<0)throw new WorldCombatError(404,"That dropped item is no longer available");
      const entry=state.entries[i];
      if(!pickupReachable(request.position,reprojectWorldQuestItem(entry.view,ground),parkGroundSize(ground)))throw new WorldCombatError(409,"Move closer to the item");
      const owned=await release(tx,viewer.id,entry);
      const pickup={...entry.pickup,id:entry.view.id,owned};
      if(!(entry.fromVisit?await returnWorldVisitPickup(tx,viewer.id,worldId,request.visitId,pickup):await recordWorldPickup(tx,viewer.id,worldId,pickup)))
        throw new WorldCombatError(409,"That item was already collected");
      state.entries.splice(i,1);
      state.expiresAt=Date.now()+ttl;await saveVisit(tx,key,state);
      return {ground:visible(state),returned:false};
    }
    const stored=await readWorldPickupRecords(tx,viewer.id,worldId);
    const visit=await readWorldVisitPickups(tx,viewer.id,worldId,request.visitId);
    const available=await availableWorldPickups(tx,viewer.id,[...stored,...visit]);
    const selected=available.find(p=>canDropWorldPickup(p)&&worldBagItems([p]).some(r=>r.key===request.key));
    if(!selected||!selected.owned||selected.owned.table==="bundle")throw new WorldCombatError(409,"That item is no longer in your world bag");
    const drop=selected.drops[0],source=selected.owned.table==="decor"?"home_decor":"shop";
    const catalog=(await readLiveCatalogItems(tx,[drop.assetId],"pickup")).find(row=>row.source===source);
    if(!catalog)throw new WorldCombatError(409,"This item is no longer available");
    const authored=(await placements(tx,worldId)).find(p=>p.id===selected.id&&p.source===source&&p.itemId===drop.assetId);
    const origin=authored&&await setting(tx,worldQuestItemReceipt(viewer.id,authored.id))!==undefined?authored:null;
    if(!origin&&state.entries.length>=40)throw new WorldCombatError(409,"Pick up some dropped items before placing more");
    const id=randomUUID(),ownedTable=selected.owned.table;
    const taken=await secureItem(tx,viewer.id,selected.owned.id,ownedTable,custody(id));
    const nativeId=taken.inventoryId??taken.fishId??taken.decorId;
    if(!nativeId)throw new Error("Native item custody failed");
    const fromVisit=!stored.some(s=>s.id===selected.id);
    if(!(!fromVisit?await takeWorldBagRecord(tx,viewer.id,worldId,selected.id):await takeWorldVisitPickup(tx,viewer.id,worldId,request.visitId,selected.id)))
      throw new WorldCombatError(409,"That item was already moved");
    if(origin){
      // The authored placement never moves. Atomically remove one native
      // copy and its claim; every other player's receipts are untouched.
      const removed=await tx.execute(sql`DELETE FROM ${tables[ownedTable]} WHERE id=${nativeId} AND user_id=${custody(id)} RETURNING id`);
      if(removed.rows.length!==1)throw new Error("Could not release original pickup");
      await tx.delete(gameSettings).where(eq(gameSettings.key,worldQuestItemReceipt(viewer.id,origin.id)));
      state.actions[request.actionId]=true;state.expiresAt=Date.now()+ttl;await saveVisit(tx,key,state);
      return {ground:visible(state),returned:true};
    }
    const effects=catalog.homeEffect==="lamp_light"?[{id:randomUUID(),type:"lamp_light" as const,x:catalog.homeEffectX??.5,y:catalog.homeEffectY??.5,size:catalog.homeEffectSize??40}]:[];
    const item=worldQuestItemSchema.parse({id,source,itemId:drop.assetId,questKey:null,pickup:true,xPct:request.position.x,yPct:request.position.y,
      size:90,flipped:false,groundLevel:ground,...(effects.length&&isValidParkDecorEffects(effects)?{decorEffects:effects}:{})});
    const view=worldQuestItemView(item,catalog);
    if(!view.imageUrl)throw new WorldCombatError(409,"This item has no artwork");
    state.actions[request.actionId]=false;
    state.entries.push(entrySchema.parse({view:{...view,collectible:true},pickup:{id,drops:[{...drop,quantity:1}]},fromVisit,owned:{table:ownedTable,id:nativeId}}));
    state.expiresAt=Date.now()+ttl;await saveVisit(tx,key,state);
    return {ground:visible(state),returned:false};
  });
}
