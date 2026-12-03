import { and, eq, sql } from "drizzle-orm";
import { gameSettings, shopItems, userInventory } from "@shared/schema";
import { ELYSIAN_BAYOU_WORLD_ID as WORLD } from "@shared/worlds/elysianBayou";
import { LONELLE_ADORNMENT_SHOP_QUEST_KEY as QUEST, isLonelleScarf, isFireflyCluster,
  lonelleProgressSchema, lonelleQuestSetting, type LonelleProgress, type LonelleQuestView } from "@shared/worlds/lonelleQuest";
import { heldWorldPickupSchema, worldHeldPickupKey, worldQuestItemKey, worldQuestItemReceipt, parseWorldQuestItems, type WorldQuestItem } from "@shared/worlds/worldQuestItems";
import { readWorldPickupRecords, availableWorldPickups, takeWorldBagRecord } from "./worldBag";
import { readLiveCatalogItems } from "./sceneShopCatalog";
import { grantLiveCatalogItem } from "./liveCatalogGrants";
import { assertWorldCombatAccess } from "./worldExplorationCombat";
import type { db as database } from "./db";
import type { Banker } from "@shared/worlds/worldBanks";
import { sceneShopItemArt } from "@shared/sceneShopCatalog";

type Store=typeof database;
type Tx=Parameters<Parameters<Store["transaction"]>[0]>[0];
type Reader=Pick<Store,"select"|"execute">;
export type LonelleAction="start"|"give"|"continue"|"equip"|"finish";
export class LonelleError extends Error {constructor(public status:number,message:string){super(message);}}

export async function readLonelleProgress(db:Reader,userId:string):Promise<LonelleProgress|null>{
  const [row]=await db.select({value:gameSettings.value}).from(gameSettings).where(eq(gameSettings.key,lonelleQuestSetting(userId))).limit(1);
  return row?lonelleProgressSchema.parse(JSON.parse(row.value)):null;
}
/** Adopt the existing authored Bayou scarf by its real costume catalog ID,
 * without editing production placements or creating another item. */
export async function bindLonellePickups(db:Pick<Store,"execute">,worldId:string,rows:WorldQuestItem[]):Promise<WorldQuestItem[]>{
  if(worldId!==WORLD)return rows;
  const candidates=rows.filter(p=>p.source==="shop"&&p.pickup&&(!p.questKey||p.questKey===QUEST));
  if(!candidates.length)return rows;
  const matches=await db.execute(sql`SELECT id,name FROM shop_items
    WHERE type='costume' AND id IN (${sql.join(candidates.map(p=>sql`${p.itemId}`),sql`,`)})`);
  const ids=new Set(matches.rows.filter(r=>isLonelleScarf(String(r.name))).map(r=>String(r.id)));
  return rows.map(p=>candidates.includes(p)&&ids.has(p.itemId)?{...p,questKey:QUEST}:p);
}
async function scarfPlacements(db:Reader){
  const [saved]=await db.select({value:gameSettings.value}).from(gameSettings).where(eq(gameSettings.key,worldQuestItemKey(WORLD))).limit(1);
  const rows=await bindLonellePickups(db,WORLD,parseWorldQuestItems(saved?.value)??[]);
  const candidates=rows.filter(p=>p.source==="shop"&&p.questKey===QUEST);
  const catalog=await readLiveCatalogItems(db,candidates.map(p=>p.itemId),"pickup");
  return candidates.flatMap(p=>{
    const item=catalog.find(i=>i.id===p.itemId&&i.source==="shop"&&i.type==="costume"&&isLonelleScarf(i.name));
    return item?[{placement:p,item}]:[];
  });
}
async function scarfProof(db:Reader,userId:string){
  const scarves=await scarfPlacements(db);
  const [carry]=await db.select({value:gameSettings.value}).from(gameSettings).where(eq(gameSettings.key,worldHeldPickupKey(userId,WORLD))).limit(1);
  const held=carry?heldWorldPickupSchema.parse(JSON.parse(carry.value)):null;
  const matching=held&&scarves.find(s=>s.placement.id===held.id&&s.item.id===held.itemId&&held.source==="shop");
  if(matching)return {scarf:matching,held,stored:null};
  const records=await availableWorldPickups(db,userId,await readWorldPickupRecords(db,userId,WORLD));
  const stored=records.find(p=>p.owned?.table==="inventory"&&scarves.some(s=>s.placement.id===p.id&&s.item.id===p.drops[0]?.assetId));
  if(stored){
    const scarf=scarves.find(s=>s.placement.id===stored.id)!;
    // Verify the native row refers to this exact authored catalog item.
    const [owned]=await db.select({id:userInventory.id}).from(userInventory).where(and(eq(userInventory.id,stored.owned!.id),eq(userInventory.userId,userId),eq(userInventory.shopItemId,scarf.item.id))).limit(1);
    if(owned)return {scarf,held:null,stored};
  }
  return {scarf:scarves[0]??null,held:null,stored:null};
}
export async function loadLonelleQuest(db:Reader,userId:string,guide:Banker|null=null):Promise<LonelleQuestView>{
  const progress=await readLonelleProgress(db,userId);
  const stage=progress?.stage??"available";
  const proof=stage==="available"||stage==="finding"?await scarfProof(db,userId):null;
  let reward:LonelleQuestView["reward"]=null;
  if(progress&&progress.stage!=="finding"){
    const [item]=await db.select({id:shopItems.id,name:shopItems.name,imageUrl:shopItems.imageUrl}).from(shopItems).where(eq(shopItems.id,progress.rewardItemId)).limit(1);
    reward={id:progress.rewardItemId,name:item?.name??"Firefly Cluster",imageUrl:item?.imageUrl??null,inventoryId:progress.rewardInventoryId};
  }
  return {stage,hasScarf:stage==="finding"&&!!(proof?.held||proof?.stored),scarf:proof?.scarf?{
    id:proof.scarf.item.id,name:proof.scarf.item.name,imageUrl:sceneShopItemArt(proof.scarf.item),
  }:null,reward,guide,...(progress&&progress.stage!=="finding"?{petInventoryId:progress.petInventoryId}:{})};
}
async function save(tx:Tx,userId:string,progress:LonelleProgress){
  const key=lonelleQuestSetting(userId),value=JSON.stringify(progress);
  await tx.insert(gameSettings).values({key,value}).onConflictDoUpdate({target:gameSettings.key,set:{value}});
}
/** Server owns progression, the real placement, reward choice and exact native
 * inventory row; retrying a completed action cannot grant a second reward. */
export async function advanceLonelleQuest(db:Store,viewer:{id:string;isAdmin?:boolean;isModerator?:boolean},action:LonelleAction,petId?:string){
  await db.transaction(async tx=>{
    await assertWorldCombatAccess(tx,viewer,WORLD);
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${worldQuestItemKey(WORLD)}))`);
    await tx.execute(sql`SELECT id FROM users WHERE id=${viewer.id} FOR UPDATE`);
    const state=await readLonelleProgress(tx,viewer.id);
    if(action==="start"){
      if(!state)await save(tx,viewer.id,{stage:"finding"});
      return;
    }
    if(!state)throw new LonelleError(409,"Speak to Lonelle to begin Lost Scarf.");
    if(action==="give"){
      if(state.stage!=="finding")return;
      const proof=await scarfProof(tx,viewer.id);
      if(!proof.scarf||(!proof.held&&!proof.stored))throw new LonelleError(409,"Bring Lonelle's scarf in your hand or world bag.");
      const candidates=await tx.select({id:shopItems.id,name:shopItems.name}).from(shopItems).where(and(eq(shopItems.type,"costume"),sql`lower(trim(${shopItems.name}))='firefly cluster'`));
      const matches=candidates.filter(i=>isFireflyCluster(i.name));
      if(matches.length!==1)throw new LonelleError(409,"Lonelle's Firefly Cluster reward is not configured. Please try again later.");
      const reward=(await readLiveCatalogItems(tx,[matches[0].id],"pickup")).find(i=>i.source==="shop"&&i.id===matches[0].id);
      if(!reward||!sceneShopItemArt(reward))throw new LonelleError(409,"Lonelle's reward artwork is not available yet.");
      if(proof.held){
        await tx.delete(gameSettings).where(eq(gameSettings.key,worldHeldPickupKey(viewer.id,WORLD)));
      }else if(proof.stored?.owned){
        // Lock the receipt-linked costume row, reject listed/equipped copies.
        // No unrelated native inventory or legacy reward is removed.
        const id=proof.stored.owned.id;
        const [owned]=await tx.select({id:userInventory.id,quantity:userInventory.quantity,isListed:userInventory.isListed}).from(userInventory)
          .where(and(eq(userInventory.id,id),eq(userInventory.userId,viewer.id),eq(userInventory.shopItemId,proof.scarf.item.id))).for("update");
        const equipped=await tx.execute(sql`SELECT id FROM pet_equipped_costumes WHERE costume_inventory_id=${id}`);
        if(!owned||owned.isListed||owned.quantity<1||equipped.rows.length)throw new LonelleError(409,"Return the scarf to your bag and unequip it before giving it to Lonelle.");
        if(owned.quantity>1)await tx.update(userInventory).set({quantity:sql`${userInventory.quantity}-1`}).where(eq(userInventory.id,id));
        else await tx.delete(userInventory).where(eq(userInventory.id,id));
        if(!await takeWorldBagRecord(tx,viewer.id,WORLD,proof.stored.id))throw new LonelleError(409,"The scarf is no longer in your world bag.");
      }
      await tx.insert(gameSettings).values({key:worldQuestItemReceipt(viewer.id,proof.scarf.placement.id),value:QUEST}).onConflictDoNothing();
      const received=await grantLiveCatalogItem(tx,viewer.id,reward);
      if(typeof received.id!=="string")throw new Error("Reward grant failed");
      await save(tx,viewer.id,{stage:"reward",rewardInventoryId:received.id,rewardItemId:reward.id});
      return;
    }
    if(state.stage==="finding")throw new LonelleError(409,"Return the scarf first.");
    if(action==="continue"){
      if(state.stage==="reward")await save(tx,viewer.id,{...state,stage:"tour"});
      return;
    }
    if(action==="equip"){
      if(state.stage==="equipped"||state.stage==="complete")return;
      if(state.stage!=="tour"||!petId)throw new LonelleError(409,"Continue the shop tour first.");
      const result=await tx.execute(sql`SELECT e.id FROM pet_equipped_costumes e
        JOIN user_inventory p ON p.id=e.pet_inventory_id AND p.user_id=${viewer.id}
        JOIN user_inventory c ON c.id=e.costume_inventory_id AND c.user_id=${viewer.id}
        WHERE e.pet_inventory_id=${petId} AND e.slot=3 AND e.costume_inventory_id=${state.rewardInventoryId}
          AND c.shop_item_id=${state.rewardItemId}`);
      if(!result.rows.length)throw new LonelleError(409,"Equip your Firefly Cluster in the right-hand space first.");
      await save(tx,viewer.id,{...state,stage:"equipped",petInventoryId:petId});
      return;
    }
    if(action==="finish"){
      if(state.stage==="complete")return;
      if(state.stage!=="equipped")throw new LonelleError(409,"Finish the adornment lesson first.");
      await save(tx,viewer.id,{...state,stage:"complete"});
    }
  });
  return loadLonelleQuest(db,viewer.id);
}
