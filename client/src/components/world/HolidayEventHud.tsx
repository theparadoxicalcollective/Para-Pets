import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import ViewportModalPortal from "@/components/ViewportModalPortal";
import WorldBankPanel from "./WorldBankPanel";
import { sceneShopItemArt } from "@shared/sceneShopCatalog";
import { HOLIDAY_REWARD_SLOTS, type HolidayEventView } from "@shared/worlds/holidayEvent";
import { WelcomeChoice } from "@/components/WelcomeQuestGuide";
import { BankerGuideFigure } from "./WorldBankDialog";

function errorMessage(error:unknown,fallback:string){
  if(!(error instanceof Error))return fallback;
  try{return JSON.parse(error.message.replace(/^\d+: /,"")).message??fallback;}catch{return error.message;}
}
const root=(worldId:string)=>"/api/worlds/"+encodeURIComponent(worldId)+"/holiday-event";
export const holidayViewKey=(worldId:string,userId?:string)=>["holiday-event",worldId,userId] as const;
export const holidayBalanceQueryKey=(worldId:string,userId:string,runId:string)=>["holiday-event-balance",worldId,userId,runId] as const;
export function useHolidayEvent(worldId:string,userId:string|undefined,enabled:boolean){
  return useQuery<HolidayEventView|null>({
    queryKey:holidayViewKey(worldId,userId),enabled:!!userId&&enabled,
    queryFn:async()=> (await apiRequest("GET",root(worldId))).json(),staleTime:0,refetchOnMount:"always",
    refetchOnWindowFocus:false,retry:1,
  });
}
function remainingText(ms:number) {
  const seconds=Math.max(0,Math.ceil(ms/1000));
  const days=Math.floor(seconds/86400),hours=Math.floor(seconds/3600)%24,minutes=Math.floor(seconds/60)%60;
  return (days?days+"d ":"")+String(hours).padStart(2,"0")+":"+String(minutes).padStart(2,"0")+":"+String(seconds%60).padStart(2,"0");
}
function EventCountdown({event,receivedAt,onEnded}:{event:HolidayEventView;receivedAt:number;onEnded:()=>void}){
  const [deadline]=useState(()=>performance.now()+Math.max(0,event.expiresAt-event.serverNow-Math.max(0,Date.now()-receivedAt)));
  const [remaining,setRemaining]=useState(()=>Math.max(0,deadline-performance.now()));
  useEffect(()=>{
    const tick=()=>setRemaining(Math.max(0,deadline-performance.now()));
    const timer=setInterval(tick,1000);window.addEventListener("focus",tick);
    return()=>{clearInterval(timer);window.removeEventListener("focus",tick);};
  },[deadline]);
  useEffect(()=>{if(remaining===0)onEnded();},[remaining,onEnded]);
  return <div data-testid="holiday-event-countdown" aria-label="Event time remaining" className="rounded-lg border border-[#b99a4c]/70 bg-[#10291d]/95 px-3 py-2 text-right text-xs font-semibold tabular-nums text-[#f5d77b]">
    <span className="block text-[10px]">Event ends in</span>{remainingText(remaining)}
  </div>;
}
export default function HolidayEventHud({event,receivedAt,worldId,userId,modal,onModal,onExit,onEnded,admin,onEdit}:{
  event:HolidayEventView;receivedAt:number;worldId:string;userId:string;modal:"welcome"|"shop"|null;
  onModal:(modal:"welcome"|"shop"|null)=>void;onExit:()=>void;onEnded:()=>void;admin:boolean;onEdit:()=>void;
}){
  const cache=useQueryClient(),balanceKey=holidayBalanceQueryKey(worldId,userId,event.runId);
  const balanceQuery=useQuery<{balance:number}>({queryKey:balanceKey,queryFn:async()=>(await apiRequest("GET",root(worldId)+"/balance")).json(),
    initialData:{balance:event.balance},staleTime:0,refetchOnWindowFocus:true});
  const balance=balanceQuery.data?.balance??event.balance;
  const [busy,setBusy]=useState<number|null>(null),[message,setMessage]=useState("");
  async function buy(slot:number){
    if(busy!==null)return;
    setBusy(slot);setMessage("");
    try{
      await cache.cancelQueries({queryKey:balanceKey});
      const result=await(await apiRequest("POST",root(worldId)+"/purchase",{runId:event.runId,slot})).json();
      cache.setQueryData(balanceKey,result);
      setMessage("Reward collected! Check your inventory.");
      void cache.invalidateQueries({queryKey:["/api/inventory"]});
      void cache.invalidateQueries({queryKey:["/api/player/avatar"]});
      void cache.invalidateQueries({queryKey:["/api/clearing/inventory"]});
      void cache.invalidateQueries({queryKey:["world-exploration-bag",userId,worldId]});
    }catch(e){setMessage(errorMessage(e,"Could not purchase reward."));void balanceQuery.refetch();}
    finally{setBusy(null);}
  }
  const close=()=>onModal(null);
  const slotMap=new Map(event.rewards.map(r=>[r.slot,r]));
  return <>
    <div className="pointer-events-none absolute inset-x-3 z-30 flex justify-between gap-2" style={{top:"max(52px, calc(env(safe-area-inset-top, 0px) + 12px))"}}>
      <div className="flex flex-col items-start gap-2">
        <div data-testid="holiday-event-balance" aria-label="Event currency balance" className="flex items-center gap-2 rounded-lg border border-[#b99a4c]/70 bg-[#10291d]/95 px-2 py-1 text-sm font-bold text-[#f5d77b]">
          <img src={event.currencyImage} alt="Event currency" className="h-8 w-8 object-contain"/><span>{balance.toLocaleString()}</span>
        </div>
        <button data-testid="holiday-event-shop" aria-label="Open event reward shop" onClick={()=>{setMessage("");onModal("shop");void balanceQuery.refetch();}}
          className="pointer-events-auto grid h-14 w-14 place-items-center rounded-lg border border-[#b99a4c]/70 bg-[#10291d]/95">
          <img src={event.shopImage} alt="" className="h-12 w-12 object-contain"/>
        </button>
      </div>
      <div className="flex flex-col items-end gap-2">
        <EventCountdown event={event} receivedAt={receivedAt} onEnded={onEnded}/>
        <button className="pointer-events-auto rounded-full border border-[#b99a4c]/70 bg-[#10291d]/95 px-3 py-2 text-xs font-semibold text-[#f5d77b]" onClick={onExit}>← Exit Event</button>
        {admin&&<button className="pointer-events-auto rounded-full border border-[#b99a4c]/70 bg-[#10291d]/95 px-3 py-2 text-xs font-semibold text-[#f5d77b]" onClick={onEdit}>Admin Controls</button>}
      </div>
    </div>
    {modal&&<ViewportModalPortal><WorldBankPanel title={modal==="welcome"?event.npc.name:"Event Reward Shop"}
      busy={busy!==null&&modal==="shop"} onClose={close} closeLabel="Close event message" dialogue={modal==="welcome"}
      floatingPortrait={modal==="welcome"&&event.npc.imageUrl?<span className="welcome-npc-crop"><BankerGuideFigure banker={event.npc} phase="talking_casual" testId="holiday-event-npc"/></span>:undefined}>
      {modal==="welcome"?<>
        <p className="py-3 text-sm leading-relaxed">Welcome to the holiday event! Explore, fight, and earn event currency to unlock limited event-only rewards.</p>
        <div className="clear-both pt-3"><WelcomeChoice onClick={close}>Let's Explore!</WelcomeChoice></div>
      </>:
        <div className="space-y-3 pt-3">
          <div className="flex items-center justify-center gap-2 font-semibold"><img src={event.currencyImage} className="h-7 w-7 object-contain" alt="Event currency"/>{balance.toLocaleString()}</div>
          <div className="grid grid-cols-3 gap-2">
            {Array.from({length:HOLIDAY_REWARD_SLOTS},(_,slot)=>{
              const reward=slotMap.get(slot), art=reward&&sceneShopItemArt(reward.item);
              return <button key={slot} type="button" data-testid={`holiday-shop-slot-${slot}`} disabled={!reward||busy!==null||balance<reward.price}
                onClick={()=>void buy(slot)} className="min-h-24 rounded-lg border border-[#a78342] bg-[#fff3d2] p-1 text-center text-xs disabled:opacity-50">
                {art&&<img src={art} alt="" loading="lazy" className="mx-auto h-12 w-12 object-contain"/>}
                <span className="block break-words font-semibold">{reward?.item.name??"—"}</span>
                {reward&&<span className="flex items-center justify-center gap-1"><img src={event.currencyImage} alt="" className="h-4 w-4 object-contain"/>{reward.price.toLocaleString()}</span>}
              </button>;
            })}
          </div>
          {message&&<p role="status" className="text-center text-sm">{message}</p>}
        </div>}
    </WorldBankPanel></ViewportModalPortal>}
  </>;
}
