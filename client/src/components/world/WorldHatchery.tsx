import EggRarityArtwork from "@/components/EggRarityArtwork";
import { useWelcomeQuestContext } from "@/hooks/useWelcomeQuest";
import { WelcomeChoice, WelcomeQuestDialogue } from "@/components/WelcomeQuestGuide";
import QuestGuideSpotlight from "@/components/QuestGuideSpotlight";
import { BankerGuideFigure } from "./WorldBankDialog";
import type { Banker } from "@shared/worlds/worldBanks";
import { useLocation } from "wouter";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { safeSetPointerCapture } from "@/lib/homeCrossDevice";
import ViewportModalPortal from "@/components/ViewportModalPortal";
import WorldBankPanel from "./WorldBankPanel";
import { hatcheryProgress, type HatcheryEgg, type HatcheryPotion, type HatcheryState } from "@shared/worlds/worldHatchery";
import type { RoomButton } from "@shared/worlds/worldRoomButtons";
import "./WorldHatchery.css";

type Action = { action:"place"|"remove"|"potion"|"hatch"; spotId:string; inventoryId:string; potionId?:string };
type Result = HatcheryState & { hatched: HatcheryEgg | null };
const art = (egg:HatcheryEgg) => egg.eggImageUrl || egg.imageUrl || "";
const button = "game-message-choice game-message-choice--primary min-h-11 rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-50";
const timeText = (ms:number) => {
  const seconds=Math.ceil(ms/1000), hours=Math.floor(seconds/3600), minutes=Math.floor(seconds/60)%60;
  return hours ? hours+"h "+minutes+"m" : minutes ? minutes+"m "+seconds%60+"s" : seconds+"s";
};
function Stars({rarity}:{rarity:number|null}) {
  return <div aria-label={(rarity??1)+" star rarity"} className="text-center text-lg text-[#b17a21]">{"★".repeat(Math.max(1,Math.min(5,rarity??1)))}</div>;
}
function Progress({egg,now}:{egg:HatcheryEgg;now:number}) {
  const progress=hatcheryProgress(egg,now);
  return <div className="w-full space-y-1 text-center text-xs font-medium" data-testid="hatchery-progress">
    <div role="progressbar" aria-label="Egg hatching progress" aria-valuenow={Math.floor(progress.fraction*100)} aria-valuemin={0} aria-valuemax={100}
      className="h-3 overflow-hidden rounded-full border border-[#ad8b46] bg-[#2c3929]/25">
      <div className="h-full rounded-full bg-gradient-to-r from-[#477a45] to-[#d4a94e]" style={{width:progress.fraction*100+"%"}}/>
    </div>
    <span>{progress.ready?"Ready to hatch!":timeText(progress.remaining)+" remaining"}</span>
  </div>;
}

export default function WorldHatchery({worldId,buildingId,userId,spots,tutorialNpc,tutorialIntroOpen=false}:{
  worldId:string;buildingId:string;userId?:string;spots:RoomButton[];tutorialNpc?:Banker;tutorialIntroOpen?:boolean
}) {
  const welcomeQuest=useWelcomeQuestContext();
  const [,navigate]=useLocation();
  const tutorialFlow=!!welcomeQuest?.active&&welcomeQuest.view?.hatcheryId===buildingId&&
    ["hatchery","equip"].includes(welcomeQuest.view?.progress?.stage??"");
  const tutorialStarterId=tutorialFlow?welcomeQuest?.view?.progress?.starterInventoryId:null;
  const tutorialHatching=tutorialFlow&&welcomeQuest?.view?.progress?.stage==="hatchery";
  const tutorialPortrait=tutorialNpc?<span className="welcome-npc-crop"><BankerGuideFigure banker={tutorialNpc} phase="talking_casual" testId="welcome-hatchery-portrait"/></span>:undefined;
  const cache=useQueryClient();
  const url="/api/worlds/"+worldId+"/buildings/"+buildingId+"/hatchery";
  const key=[url,userId];
  const query=useQuery<HatcheryState>({queryKey:key,queryFn:async()=> (await apiRequest("GET",url)).json(),enabled:!!userId,refetchInterval:10000,staleTime:0});
  const [selected,setSelected]=useState<string|null>(null);
  const [quicker,setQuicker]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const [reveal,setReveal]=useState<HatcheryEgg|null>(null);
  const [tick,setTick]=useState(Date.now);
  const [drag,setDrag]=useState<{potion:HatcheryPotion;x:number;y:number}|null>(null);
  const gesture=useRef<{id:number;potion:HatcheryPotion;x:number;y:number}|null>(null);
  const eggTarget=useRef<HTMLDivElement>(null),pending=useRef(false),failedHatch=useRef<string|null>(null);
  const state=query.data;
  const now=state?state.serverNow+Math.max(0,tick-query.dataUpdatedAt):tick;
  useEffect(()=>{const timer=window.setInterval(()=>setTick(Date.now()),500);return()=>window.clearInterval(timer);},[]);
  useEffect(()=>{if(!reveal)return;const timer=window.setTimeout(()=>setReveal(null),3500);return()=>window.clearTimeout(timer);},[reveal]);
  const close=()=>{if(pending.current)return;setSelected(null);setQuicker(false);setError("");setDrag(null);gesture.current=null;};
  const run=async(action:Action)=>{
    if(pending.current)return;
    pending.current=true;setBusy(true);setError("");
    try{
      await cache.cancelQueries({queryKey:key});
      const result:Result=await (await apiRequest("POST",url,action)).json();
      await cache.cancelQueries({queryKey:key});
      cache.setQueryData(key,result);
      setTick(Date.now());
      void cache.invalidateQueries({queryKey:["/api/inventory"]});
      void cache.invalidateQueries({queryKey:["/api/auth/me"]});
      if(result.hatched){setReveal(result.hatched);setSelected(null);setQuicker(false);
        if(tutorialStarterId===result.hatched.inventoryId)void welcomeQuest?.refresh();}
      else if(tutorialHatching&&action.action==="potion"&&result.occupied[action.spotId]&&hatcheryProgress(result.occupied[action.spotId],result.serverNow).ready){
        setSelected(null);setQuicker(false);
      }
      else if(action.action==="remove"){setSelected(null);setQuicker(false);}
      else if(action.action==="place"){setSelected(tutorialHatching?null:action.spotId);setQuicker(false);}
      failedHatch.current=null;
    }catch(err){
      if(action.action==="hatch"){failedHatch.current=action.inventoryId;if(tutorialHatching){setSelected(action.spotId);void welcomeQuest?.refresh();}}
      setError(err instanceof Error?err.message:"Could not update the egg.");
      void query.refetch();
    }finally{pending.current=false;setBusy(false);setDrag(null);gesture.current=null;}
  };
  useEffect(()=>{
    if(!state||busy||reveal||pending.current||tutorialFlow)return;
    const ready=Object.entries(state.occupied).find(([,egg])=>egg.inventoryId!==failedHatch.current&&hatcheryProgress(egg,now).ready);
    if(ready)void run({action:"hatch",spotId:ready[0],inventoryId:ready[1].inventoryId});
  },[state,now,busy,reveal,tutorialFlow]);
  const selectedEgg=selected?state?.occupied[selected]:undefined;
  const starterSpot=tutorialStarterId?Object.entries(state?.occupied??{}).find(([,egg])=>egg.inventoryId===tutorialStarterId):undefined;
  const freeSpot=spots.find(spot=>!state?.occupied[spot.id]);
  const firstSpot=starterSpot?.[0]??freeSpot?.id??spots[0]?.id;
  const starterReady=!!starterSpot&&hatcheryProgress(starterSpot[1],now).ready;
  const hatcheryHint=starterReady?"Your egg is ready! Tap the glowing egg to hatch it.":starterSpot?"Tap your egg to check its progress.":freeSpot?"Choose an empty hatching spot.":"Choose an occupied spot and remove its egg to free a hatching spot.";
  const canUseSelected=!tutorialHatching||selectedEgg?.inventoryId===tutorialStarterId;
  const starterInOtherSpot=!!starterSpot;
  useEffect(()=>{
    if(tutorialHatching&&selected&&starterReady&&selected===starterSpot?.[0]&&!busy&&!reveal){setSelected(null);setQuicker(false);}
  },[tutorialHatching,selected,starterReady,starterSpot?.[0],busy,reveal]);
  const select=(spot:RoomButton)=>{
    const egg=state?.occupied[spot.id];
    if(tutorialHatching&&egg&&egg.inventoryId===tutorialStarterId&&hatcheryProgress(egg,now).ready){
      void run({action:"hatch",spotId:spot.id,inventoryId:egg.inventoryId});return;
    }
    setSelected(spot.id);setQuicker(false);setError("");failedHatch.current=null;void query.refetch();};
  const usePotion=(potion:HatcheryPotion)=>{
    if(selected&&selectedEgg&&canUseSelected&&!hatcheryProgress(selectedEgg,now).ready)
      void run({action:"potion",spotId:selected,inventoryId:selectedEgg.inventoryId,potionId:potion.inventoryId});
  };
  const startDrag=(event:ReactPointerEvent<HTMLButtonElement>,potion:HatcheryPotion)=>{
    if(busy||!event.isPrimary||event.button!==0)return;
    gesture.current={id:event.pointerId,potion,x:event.clientX,y:event.clientY};
    safeSetPointerCapture(event.currentTarget,event.pointerId);
  };
  const moveDrag=(event:ReactPointerEvent<HTMLButtonElement>)=>{
    const g=gesture.current;if(!g||g.id!==event.pointerId)return;
    if(Math.hypot(event.clientX-g.x,event.clientY-g.y)>5)setDrag({potion:g.potion,x:event.clientX,y:event.clientY});
  };
  const endDrag=(event:ReactPointerEvent<HTMLButtonElement>)=>{
    const g=gesture.current;if(!g||g.id!==event.pointerId)return;
    gesture.current=null;setDrag(null);
    const rect=eggTarget.current?.getBoundingClientRect();
    if(rect&&event.clientX>=rect.left&&event.clientX<=rect.right&&event.clientY>=rect.top&&event.clientY<=rect.bottom){event.preventDefault();usePotion(g.potion);}
  };
  const cancelDrag=()=>{gesture.current=null;setDrag(null);};
  return <>
    {tutorialHatching&&!tutorialIntroOpen&&!selected&&!busy&&!reveal&&firstSpot&&state&&<QuestGuideSpotlight
      selector={'[data-testid="hatchery-spot-'+firstSpot+'"]'} label={hatcheryHint} guidePortrait={tutorialPortrait}
      testId="welcome-hatchery-spot-guide" allowWithinModal/>}
    {tutorialHatching&&!selected&&error&&<div role="alert" className="pointer-events-none absolute inset-x-4 bottom-12 z-30 rounded-lg bg-[#12281a]/95 p-3 text-center text-sm text-amber-100">{error} Tap the egg to retry.</div>}
    {spots.map(spot=>{
      const egg=state?.occupied[spot.id];
      return <button key={spot.id} type="button" data-testid={"hatchery-spot-"+spot.id} data-world-interior-action="hatchery"
        aria-label={egg?(tutorialHatching&&egg.inventoryId===tutorialStarterId&&hatcheryProgress(egg,now).ready?"Hatch "+egg.name:"View "+egg.name+" egg"):"Choose egg for hatching spot"}
        disabled={busy||!!reveal||tutorialIntroOpen|| (tutorialHatching&&(starterInOtherSpot ? spot.id!==starterSpot?.[0] : !!egg&&!!freeSpot))}
        onClick={()=>select(spot)} className={"absolute z-20 touch-none rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-200 "+(!egg?"border border-dashed border-[#e8c578]/75 bg-[#123c28]/35":"")+(tutorialHatching&&egg?.inventoryId===tutorialStarterId&&starterReady?" welcome-egg-ready":"")}
        style={{left:spot.x*100+"%",top:spot.y*100+"%",width:spot.width*100+"%",height:spot.height*100+"%"}}>
        {tutorialHatching&&egg?.inventoryId===tutorialStarterId&&starterReady&&<span aria-hidden="true" className="welcome-egg-ready-sparkle">✦</span>}
        {egg?<EggRarityArtwork src={art(egg)} alt={egg.name} rarity={egg.rarity} className="pointer-events-none h-full w-full" imageClassName="drop-shadow-lg"/>:<span className="pointer-events-none text-xs font-semibold text-[#ffe2a0] drop-shadow-md">+</span>}
      </button>;
    })}
    {selected&&!reveal&&<ViewportModalPortal><WorldBankPanel title={selectedEgg?(quicker?"Hatch Quicker":selectedEgg.name):"Choose an Egg"} onClose={close} busy={busy} closeLabel="Close hatchery">
      <div className={"space-y-3 pt-3"+(tutorialHatching&&quicker?" welcome-hatchery-compact":"")} data-testid="hatchery-egg-panel">
        {tutorialHatching&&<div className="flex items-center gap-2 rounded-lg border border-[#b99a4c]/60 p-2 text-xs">
          {tutorialPortrait&&<span className="welcome-hatchery-portrait h-14 w-12 shrink-0">{tutorialPortrait}</span>}
          <p><strong>{tutorialNpc?.name??"Hatchery Keeper"}:</strong> {selectedEgg?(canUseSelected?(quicker?"Drag your hatching potions onto the egg until it is ready.":"Choose Hatch Quicker to speed up your egg."):"Remove this egg to free the spot; it will safely return to your inventory."):"Select your newly chosen starter egg."}</p>
        </div>}
        {!state?<p>{query.isError?"Could not load your eggs.":"Loading eggs…"}</p>:selectedEgg?<>
          <div ref={eggTarget} data-testid="hatchery-egg-drop-zone" className={"flex flex-col items-center gap-2 rounded-xl p-2 "+(quicker?"border border-dashed border-[#b99a4c]":"")}>
            <EggRarityArtwork src={art(selectedEgg)} alt={selectedEgg.name} rarity={selectedEgg.rarity} animate className={"mx-auto w-full "+(quicker?"h-[clamp(100px,29vh,220px)]":"h-[clamp(90px,22vh,160px)]")}/>
            <Stars rarity={selectedEgg.rarity}/><Progress egg={selectedEgg} now={now}/>
          </div>
          {!quicker?<div className="grid grid-cols-2 gap-2">
            {canUseSelected&&<button className={button} data-testid="hatchery-hatch-quicker" disabled={busy} onClick={()=>setQuicker(true)}>Hatch Quicker</button>}
            {(!tutorialHatching||!canUseSelected)&&<button className={button.replace(" game-message-choice--primary","")} disabled={busy} onClick={()=>void run({action:"remove",spotId:selected,inventoryId:selectedEgg.inventoryId})}>Remove Egg</button>}
          </div>:<>
            {!tutorialHatching&&<p className="text-center text-xs">Drag a hatching potion onto your egg.</p>}
            <div className="flex gap-2 overflow-x-auto overscroll-x-contain pb-2" data-testid="hatchery-potions">
              {state.potions.map(potion=><button key={potion.inventoryId} type="button" disabled={busy||hatcheryProgress(selectedEgg,now).ready}
                data-testid={"hatchery-potion-"+potion.inventoryId}
                aria-label={"Use "+potion.name+", "+potion.specialAmount+" minutes"}
                className="game-message-choice flex w-24 shrink-0 flex-col items-center gap-1 rounded-lg p-2 text-xs select-none disabled:opacity-50"
                style={{touchAction:"pan-x"}} onPointerDown={e=>startDrag(e,potion)} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={cancelDrag} onLostPointerCapture={cancelDrag}
                onClick={e=>{if(e.detail===0)usePotion(potion);}}>
                {potion.imageUrl&&<img src={potion.imageUrl} alt="" draggable={false} className="pointer-events-none h-12 w-12 object-contain"/>}
                <span>{potion.name}</span><span>−{potion.specialAmount} min · ×{potion.quantity}</span>
              </button>)}
              {!state.potions.length&&<p className="py-3 text-center text-sm">No hatching potions in your inventory. {tutorialHatching?"Your egg will keep hatching while you are away; you can sign out and return later.":""}</p>}
            </div>
            <button className={button+" w-full"} disabled={busy} onClick={()=>setQuicker(false)}>Back</button>
          </>}
        </>:<div className="grid grid-cols-2 gap-2" data-testid="hatchery-egg-inventory">
          {state.eggs.filter(egg=>!tutorialHatching||egg.inventoryId===tutorialStarterId).map(egg=><button key={egg.inventoryId} type="button" disabled={busy} data-testid={"hatchery-choose-egg-"+egg.inventoryId}
            className="game-message-choice flex flex-col items-center rounded-lg p-2 text-sm disabled:opacity-50"
            onClick={()=>void run({action:"place",spotId:selected,inventoryId:egg.inventoryId})}>
            <EggRarityArtwork src={art(egg)} alt="" rarity={egg.rarity} className="h-20 w-20"/><Stars rarity={egg.rarity}/><span>{egg.name}</span>
          </button>)}
          {!state.eggs.length&&<p className="col-span-2 text-center text-sm">No available eggs in your inventory.</p>}
        </div>}
        {selectedEgg&&hatcheryProgress(selectedEgg,now).ready&&<button className={button+" w-full"} disabled={busy} onClick={()=>void run({action:"hatch",spotId:selected,inventoryId:selectedEgg.inventoryId})}>Hatch Egg</button>}
        {(error||query.isError)&&<div role="alert" className="text-sm"><p>{error||"Could not load the hatchery."}</p><button className={button} onClick={()=>{failedHatch.current=null;void query.refetch();}}>Retry</button></div>}
      </div>
    </WorldBankPanel></ViewportModalPortal>}
    {tutorialFlow&&!reveal&&welcomeQuest?.view?.progress?.stage==="equip"&&<WelcomeQuestDialogue title="Your Companion Has Hatched!" name={tutorialNpc?.name??"Hatchery Keeper"} portrait={tutorialPortrait}
      intro={<p>Your new pet is safely in your inventory. Return to the main page and equip your companion in your pet group.</p>}>
      <WelcomeChoice testId="welcome-hatchery-continue" onClick={()=>navigate("/")}>Continue Home</WelcomeChoice>
    </WelcomeQuestDialogue>}
    {drag&&createPortal(<div className="pointer-events-none fixed z-[9999] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#133d2a]/80 p-2" style={{left:drag.x,top:drag.y}}>
      {drag.potion.imageUrl&&<img src={drag.potion.imageUrl} alt="" className="h-14 w-14 object-contain"/>}
    </div>,document.body)}
    {reveal&&<ViewportModalPortal><div className={"world-hatchery-reveal pointer-events-auto absolute inset-0 z-[100] grid place-items-center bg-[#12281a]/95"+(tutorialFlow?" world-hatchery-reveal--tutorial":"")} role="status" aria-live="polite" data-testid="hatchery-hatch-reveal">
      <div className="absolute inset-0" style={{animation:"hatchFlashBg 3.5s ease-out forwards"}}/>
      <div className="relative grid h-[min(60vw,260px)] w-[min(60vw,260px)] place-items-center">
        <EggRarityArtwork className="world-hatchery-reveal-egg h-full w-full" style={{position:"absolute"}} src={art(reveal)} alt="" rarity={reveal.rarity}/>
        {Array.from({length:14},(_,i)=><span key={i} className="world-hatchery-orb absolute h-3 w-3 rounded-full" style={{"--endX":Math.cos(i*Math.PI/7)*120+"px","--endY":Math.sin(i*Math.PI/7)*120+"px",animationDelay:(i*.035+.5)+"s"} as React.CSSProperties}/>)}
        <img className="world-hatchery-reveal-pet absolute h-full w-full object-contain" src={reveal.hatchedImageUrl||reveal.imageUrl||""} alt={reveal.name}/>
        <div className="absolute -bottom-16 text-center font-fantasy text-xl font-bold text-[#ffe09c]">Hatched!<p className="text-base">{reveal.name}</p></div>
      </div>
    </div></ViewportModalPortal>}
  </>;
}
