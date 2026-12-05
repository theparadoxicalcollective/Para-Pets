import type { WorldSceneDraft } from "@shared/worlds/worldSceneDraft";
import { useState, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import AdminLiveItemPicker from "@/components/AdminLiveItemPicker";
import ViewportModalPortal from "@/components/ViewportModalPortal";
import WorldBankPanel from "@/components/world/WorldBankPanel";
import { useWorldNpcCatalog } from "./WorldNpcCatalog";
import { isRetiredWorldNpc } from "@shared/worlds/worldNpcNames";
import { holidayEventStatus, HOLIDAY_REWARD_SLOTS, type HolidayEvent, type HolidayEventDraft, type HolidayRewardView } from "@shared/worlds/holidayEvent";
import { sceneShopItemArt, type SceneShopCatalogItem } from "@shared/sceneShopCatalog";
import { parseAttractionSceneId } from "@shared/worlds/worldAttractions";

type AdminView = {event: HolidayEvent; rewards: HolidayRewardView[]};
type Panel = "settings" | "rewards" | "npc" | "days";
const button = "pointer-events-auto rounded-lg border border-amber-600/70 bg-[#153523] px-3 py-2 text-sm font-semibold text-amber-100 disabled:opacity-50";
const input = "w-full rounded border border-[#a78342] bg-[#fff5db] p-2 text-[#533311]";
function errorMessage(error:unknown,fallback:string){
  if(!(error instanceof Error))return fallback;
  try{return JSON.parse(error.message.replace(/^\d+: /,"")).message??fallback;}catch{return error.message;}
}
function draftOf(e:HolidayEvent):HolidayEventDraft {return {enabled:e.enabled,days:e.days,npcId:e.npcId,rewards:e.rewards};}
function readImage(file:File):Promise<string> {
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>typeof reader.result==="string"?resolve(reader.result):reject(new Error("Invalid image"));
    reader.onerror=()=>reject(new Error("Could not read image"));
    reader.readAsDataURL(file);
  });
}

export default function HolidayEventAdminControls({worldId}:{worldId:string}) {
  const endpoint="/api/worlds/"+encodeURIComponent(worldId)+"/holiday-event/admin";
  const cache=useQueryClient();
  const query=useQuery<AdminView>({queryKey:[endpoint],queryFn:async()=>(await apiRequest("GET",endpoint)).json(),staleTime:0});
  const [panel,setPanel]=useState<Panel|null>(null);
  const [draft,setDraft]=useState<HolidayEventDraft|null>(null);
  const [items,setItems]=useState<Record<number,SceneShopCatalogItem>>({});
  const [slot,setSlot]=useState<number|null>(null);
  const [busy,setBusy]=useState(false), [error,setError]=useState("");
  const sending=useRef(false);
  const currencyInput=useRef<HTMLInputElement>(null),shopInput=useRef<HTMLInputElement>(null);
  const catalog=useWorldNpcCatalog(panel==="npc");
  const event=query.data?.event;
  const live=!!event&&holidayEventStatus(event)==="live";
  const rewardNames=Object.fromEntries((query.data?.rewards??[]).map(r=>[r.slot,r.item]));
  async function send(action:Record<string,unknown>) {
    if(!event||sending.current)return false;
    sending.current=true;setBusy(true);setError("");
    try{
      const result:AdminView=await(await apiRequest("PUT",endpoint,{...action,revision:event.revision})).json();
      cache.setQueryData([endpoint],result);
      cache.setQueryData<WorldSceneDraft>(["/api/admin/world-editor",worldId,"draft"],old=>old?{...old,holidayEventEnabled:result.event.enabled}:old);
      const parent=parseAttractionSceneId(worldId)?.parentWorldId;
      void cache.invalidateQueries({queryKey:["/api/worlds",worldId,"player-scene"]});
      if(parent)void cache.invalidateQueries({queryKey:["/api/worlds",parent,"player-scene"]});
      return true;
    }catch(e){setError(errorMessage(e,"Could not save event settings."));void query.refetch();return false;}
    finally{sending.current=false;setBusy(false);}
  }
  function open(next:Panel) {
    if(!event)return;
    setDraft(draftOf(event));setItems(rewardNames);setSlot(null);setError("");setPanel(next);
  }
  async function upload(field:"currencyImage"|"shopImage",file:File|undefined) {
    if(!file)return;
    if(file.size>22*1024*1024){setError("Choose an image smaller than 22 MB.");return;}
    try{await send({action:"image",field,image:await readImage(file)});}
    catch(e){setError(e instanceof Error?e.message:"Could not read image");}
  }
  const saveDraft=async()=>{
    if(draft&&await send({action:"save",draft}))setPanel("settings");
  };
  if(query.isError&&!event)return <button className={button} onClick={()=>void query.refetch()}>Retry event settings</button>;
  if(!event)return <span className="rounded-full bg-black/75 px-3 py-2 text-xs text-amber-200">Loading event settings…</span>;
  return <>
    <button type="button" className={button} aria-pressed={event.enabled} data-testid="make-holiday-event" disabled={busy}
      onClick={async()=>{if(event.enabled){open("settings");return;}if(await send({action:"save",draft:{...draftOf(event),enabled:true}}))setPanel("settings");}}>
      {event.enabled?"Holiday Event · Settings":"Make Holiday Event"}
    </button>
    {error&&!panel&&<span role="alert" className="pointer-events-auto rounded bg-[#3c2418] p-2 text-xs text-amber-100">{error}</span>}
    {panel&&<ViewportModalPortal><WorldBankPanel title={panel==="settings"?"Holiday Event":panel==="rewards"?"Set Event Rewards":panel==="npc"?"Set Event NPC":"Set Event Days"}
      busy={busy} closeLabel="Close event settings" onClose={()=>setPanel(null)}>
      <div className="space-y-3 pt-3 text-sm">
        {panel==="settings"&&<>
          <p>{live?"Event is live. You can keep editing the attraction scenery. Event settings unlock again when the countdown ends.":holidayEventStatus(event)==="ended"?"This event has ended. Update the settings and unlock again to start a fresh event.":"Players cannot enter until you unlock the event."}</p>
          {live&&event.run&&<p className="font-semibold">Ends {new Date(event.run.endsAt).toLocaleString()}</p>}
          <button className={button+" w-full"} data-testid="unlock-holiday-event" disabled={busy||live||!event.currencyImage||!event.shopImage||!event.npcId||!event.rewards.some(Boolean)}
            onClick={()=>void send({action:"unlock"})}>{live?"Event Unlocked":"Unlock for Players"}</button>
          {!live&&<p className="text-xs">Set the artwork, NPC, duration and at least one reward before unlocking. A new event starts with new currency balances.</p>}
          <input ref={currencyInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" aria-label="Event currency image file"
            onChange={e=>{void upload("currencyImage",e.target.files?.[0]);e.target.value="";}}/>
          <button className={button+" flex w-full items-center justify-between gap-2"} disabled={busy||live} onClick={()=>currencyInput.current?.click()}>
            Event Currency Image {event.currencyImage&&<img src={event.currencyImage} alt="" className="h-9 w-9 object-contain"/>}
          </button>
          <input ref={shopInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" aria-label="Event reward shop image file"
            onChange={e=>{void upload("shopImage",e.target.files?.[0]);e.target.value="";}}/>
          <button className={button+" flex w-full items-center justify-between gap-2"} disabled={busy||live} onClick={()=>shopInput.current?.click()}>
            Set Reward Shop Image {event.shopImage&&<img src={event.shopImage} alt="" className="h-9 w-9 object-contain"/>}
          </button>
          <button className={button+" w-full"} disabled={busy||live} onClick={()=>open("rewards")}>Set Event Rewards ({event.rewards.filter(Boolean).length}/{HOLIDAY_REWARD_SLOTS})</button>
          <button className={button+" w-full"} disabled={busy||live} onClick={()=>open("npc")}>Set Event NPC {event.npcId?"✓":""}</button>
          <button className={button+" w-full"} disabled={busy||live} onClick={()=>open("days")}>Set Event Days ({event.days})</button>
          <button className="w-full rounded-lg border border-[#a78342] py-2 text-[#653a23] disabled:opacity-50" disabled={busy||live}
            onClick={async()=>{if(await send({action:"save",draft:{...draftOf(event),enabled:false}}))setPanel(null);}}>Make Regular Attraction</button>
        </>}
        {panel==="rewards"&&draft&&<>
          <p>Choose up to 12 game items. Prices are charged in event currency, not coins.</p>
          <div className="grid grid-cols-3 gap-2">
            {draft.rewards.map((reward,index)=>{
              const item=items[index], art=item&&sceneShopItemArt(item);
              return <button type="button" key={index} data-testid={`holiday-reward-slot-${index}`} aria-pressed={slot===index} onClick={()=>setSlot(index)}
                className={"min-h-20 rounded-lg border p-1 text-center text-xs "+(slot===index?"border-[#8d6825] bg-[#efc873]":"border-[#b69860] bg-[#fff1d0]/75")}>
                {art&&<img src={art} alt="" loading="lazy" className="mx-auto h-10 w-10 object-contain"/>}
                <span className="block truncate">{item?.name??(reward?"Unavailable item":`+ Slot ${index+1}`)}</span>
                {reward&&<span>{reward.price.toLocaleString()}</span>}
              </button>;
            })}
          </div>
          {slot!==null&&<>
            <p className="font-semibold">Slot {slot+1}</p>
            {draft.rewards[slot]&&<>
              <label className="block">Event currency price<input className={input} aria-label="Reward price" type="number" min={1} max={1_000_000_000} step={1}
                value={draft.rewards[slot]!.price} onChange={e=>{const price=Number(e.target.value);setDraft({...draft,rewards:draft.rewards.map((r,i)=>i===slot&&r?{...r,price}:r)});}}/></label>
              <button className={button} onClick={()=>{setDraft({...draft,rewards:draft.rewards.map((r,i)=>i===slot?null:r)});setItems(old=>{const next={...old};delete next[slot];return next;});}}>Clear slot</button>
            </>}
            <AdminLiveItemPicker purpose="drop" disabled={busy} onChoose={item=>{
              const price=draft.rewards[slot]?.price??1;
              setDraft({...draft,rewards:draft.rewards.map((r,i)=>i===slot?{itemId:item.id,source:item.source??"shop",price}:r)});
              setItems(old=>({...old,[slot]:item}));
            }}/>
          </>}
          <button className={button+" w-full"} disabled={busy||draft.rewards.some(r=>r&&(!Number.isInteger(r.price)||r.price<1||r.price>1_000_000_000))} onClick={()=>void saveDraft()}>Save Event Rewards</button>
        </>}
        {panel==="npc"&&draft&&<>
          {catalog.isError?<button className={button} onClick={()=>void catalog.refetch()}>Retry NPCs</button>:
            <select aria-label="Event NPC" className={input} value={draft.npcId??""} onChange={e=>setDraft({...draft,npcId:e.target.value||null})}>
              <option value="">Choose NPC</option>{(catalog.data??[]).filter(n=>!isRetiredWorldNpc(n.name)).map(n=><option key={n.id} value={n.id}>{n.name}</option>)}
            </select>}
          {catalog.data?.find(n=>n.id===draft.npcId)?.imageUrl&&<img className="mx-auto h-32 object-contain" src={catalog.data.find(n=>n.id===draft.npcId)!.imageUrl!} alt="Selected NPC"/>}
          <button className={button+" w-full"} disabled={busy||catalog.isFetching||!draft.npcId} onClick={()=>void saveDraft()}>Save Event NPC</button>
        </>}
        {panel==="days"&&draft&&<>
          <label>Number of days<input aria-label="Event days" className={input} type="number" min={1} max={365} step={1} value={draft.days} onChange={e=>setDraft({...draft,days:Number(e.target.value)})}/></label>
          <p>The countdown starts when you unlock the event.</p>
          <button className={button+" w-full"} disabled={busy||!Number.isInteger(draft.days)||draft.days<1||draft.days>365} onClick={()=>void saveDraft()}>Save Event Days</button>
        </>}
        {error&&<p role="alert" className="font-semibold text-[#892b20]">{error}</p>}
        {panel!=="settings"&&<button className="w-full rounded border border-[#a78342] py-2" disabled={busy} onClick={()=>open("settings")}>Back to Event Settings</button>}
      </div>
    </WorldBankPanel></ViewportModalPortal>}
  </>;
}
