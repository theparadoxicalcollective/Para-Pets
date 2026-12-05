import EggRarityArtwork from "@/components/EggRarityArtwork";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import type { WelcomeQuestView } from "@shared/welcomeQuest";
import { ELYSIAN_BAYOU_WORLD_ID } from "@shared/worlds/elysianBayou";
import { useWelcomeQuestContext } from "@/hooks/useWelcomeQuest";
import QuestGuideSpotlight from "./QuestGuideSpotlight";
import ViewportModalPortal from "./ViewportModalPortal";
import watcherFallback from "@assets/generated_images/veridian_watcher_avatar.png";
import "./WelcomeQuestGuide.css";

export const welcomeBayouPath="/world/"+ELYSIAN_BAYOU_WORLD_ID;
export const WELCOME_RECOVERY_SELECTOR="[data-welcome-recovery]";
export function WelcomeWatcherPortrait({view}:{view:WelcomeQuestView|undefined}){
  return <span className="welcome-npc-crop"><img src={view?.watcher?.imageUrl || watcherFallback} alt="" draggable={false}/></span>;
}
function WelcomeSignOut({inDialog=false}:{inDialog?:boolean}){
  const quest=useWelcomeQuestContext();
  return <button type="button" data-welcome-recovery className={inDialog?"welcome-quest-dialog-signout":"welcome-quest-recovery"}
    onClick={async()=>{try{await apiRequest("POST","/api/auth/logout");window.location.assign("/");}catch{void quest?.refresh();}}}>Sign out</button>;
}
export function WelcomeQuestDialogue({title,intro,children,portrait,name="Veridian Watcher",testId="welcome-quest-dialog"}:{
  title:string;intro:ReactNode;children:ReactNode;portrait?:ReactNode;name?:string;testId?:string;
}){
  const panel=useRef<HTMLElement>(null);
  useEffect(()=>{
    panel.current?.focus();
    const onFocus=(event:FocusEvent)=>{
      const target=event.target;
      if(target instanceof Element&&!panel.current?.contains(target)&&!target.closest("[data-welcome-recovery]"))panel.current?.focus();
    };
    document.addEventListener("focusin",onFocus);
    return ()=>document.removeEventListener("focusin",onFocus);
  },[]);
  return <ViewportModalPortal><div className="welcome-quest-shade" data-testid={testId} data-quest-guide-blocker role="presentation">
    <section ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="welcome-quest-panel game-message-box" data-welcome-popup>
      <header className="welcome-quest-heading">
        <p className="welcome-quest-speaker">{name}</p>
        <h2 className="font-fantasy text-lg font-bold">{title}</h2>
      </header>
      <div className="welcome-quest-dialogue-copy">
        {portrait&&<div className="welcome-quest-portrait" data-testid="welcome-dialogue-portrait"><span className="welcome-npc-crop">{portrait}</span></div>}
        {intro}
      </div>
      <div className="welcome-quest-actions">
        {children}
        <WelcomeSignOut inDialog/>
      </div>
    </section>
  </div></ViewportModalPortal>;
}
export const WelcomeChoice=({children,onClick,disabled,testId}:{children:ReactNode;onClick:()=>void;disabled?:boolean;testId?:string})=>
  <button type="button" data-testid={testId} disabled={disabled} onClick={onClick}
    className="game-message-choice game-message-choice--primary w-full disabled:opacity-60">{children}</button>;

type Reward={rewardId:string;bundleMessage:string|null;coinAmount:number;items:{id:string;name:string;imageUrl:string|null;eggImageUrl:string|null;rarity?:number|null;type?:string;quantity?:number}[]};
function WelcomeRewards({userId}:{userId:string}){
  const quest=useWelcomeQuestContext()!;
  const view=quest.view!;
  const cache=useQueryClient();
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const rewards=useQuery<Reward[]>({queryKey:["/api/rewards/pending",userId,"welcome-quest"],enabled:!!view.rewardId,
    queryFn:async()=> (await apiRequest("GET","/api/rewards/pending")).json(),staleTime:0});
  const gift=rewards.data?.find(r=>r.rewardId===view.rewardId);
  const retry=async()=>{
    setBusy(true);setError("");
    try{await apiRequest("POST","/api/auth/reconcile-onboarding");await quest.refresh();await rewards.refetch();}
    catch{setError("Your rewards are still being prepared. Please retry.");}finally{setBusy(false);}
  };
  useEffect(()=>{if(!view.rewardClaimed&&!view.rewardId)void retry();},[userId,view.rewardClaimed,view.rewardId]);
  const collect=async()=>{
    setBusy(true);setError("");
    try{
      if(!view.rewardClaimed){
        if(!gift)throw new Error("Your gift is not ready.");
        try{await apiRequest("POST","/api/rewards/"+gift.rewardId+"/claim");}
        catch(e){await quest.refresh();throw e;}
        void cache.invalidateQueries({queryKey:["/api/auth/me"]});
        void cache.invalidateQueries({queryKey:["/api/inventory"]});
        void cache.invalidateQueries({queryKey:["/api/rewards/pending"]});
      }
      await quest.advance("welcome");
    }catch(e){setError(e instanceof Error?e.message:"Please retry.");}
    finally{setBusy(false);}
  };
  const grouped=new Map<string,{name:string;imageUrl:string|null;count:number;rarity?:number|null;egg:boolean}>();
  for(const item of gift?.items??[]){
    const previous=grouped.get(item.id);
    grouped.set(item.id,{name:item.name,imageUrl:item.eggImageUrl||item.imageUrl,rarity:item.rarity,egg:item.type==="pet",count:(previous?.count??0)+(item.quantity??1)});
  }
  return <WelcomeQuestDialogue title="Welcome, Keeper, to Veridia!" portrait={<WelcomeWatcherPortrait view={view}/>}
    intro={<><p>A magical realm awaits, filled with extraordinary creatures, enchanted lands and discoveries. Every great journey begins somewhere.</p>
    {view.rewardClaimed&&<p>Your Welcome Rewards have already been collected. Let’s discover your first companion!</p>}</>}>
    {!view.rewardClaimed&&(gift?<div className="welcome-quest-reward-list">
      <h3 className="font-fantasy font-bold">Welcome Rewards</h3>
      {gift.bundleMessage&&<p className="text-xs">{gift.bundleMessage}</p>}
      {gift.coinAmount>0&&<p className="font-bold">{gift.coinAmount.toLocaleString()} coins</p>}
      {[...grouped.values()].map((item,i)=><div key={i} className="flex items-center gap-2 text-left">
        {item.imageUrl&&(item.egg?<EggRarityArtwork src={item.imageUrl} alt="" rarity={item.rarity} className="h-9 w-9 shrink-0"/>:<img src={item.imageUrl} alt="" className="h-9 w-9 object-contain"/>)}
        <span>{item.name} × {item.count}</span>
      </div>)}
    </div>:<p role="status">{busy||rewards.isFetching?"Preparing your rewards…":"Welcome rewards aren't ready yet."}</p>)}
    {error&&<p role="alert">{error}</p>}
    {view.rewardClaimed||gift?<WelcomeChoice onClick={()=>void collect()} disabled={busy} testId="welcome-quest-claim">
      {busy?"Collecting…":view.rewardClaimed?"Continue":"Claim Welcome Rewards"}</WelcomeChoice>:
      <WelcomeChoice onClick={()=>void retry()} disabled={busy||rewards.isFetching}>Retry Welcome Rewards</WelcomeChoice>}
  </WelcomeQuestDialogue>;
}
function StarterChoice(){
  const quest=useWelcomeQuestContext()!,view=quest.view!;
  const [selected,setSelected]=useState<string|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const submit=async()=>{
    if(!selected)return;
    setBusy(true);setError("");
    try{await quest.advance("choose",{petId:selected});}
    catch(e){setError(e instanceof Error?e.message:"Could not choose your egg.");await quest.refresh();setSelected(null);}
    finally{setBusy(false);}
  };
  return <WelcomeQuestDialogue title="Choose Your First Companion" portrait={<WelcomeWatcherPortrait view={view}/>}
    intro={<p>Every Keeper needs a companion. Choose the egg you would like to hatch and begin your adventures together.</p>}>
    <div className="welcome-quest-starters">
      {view.choices.map(pet=><button key={pet.id} type="button" aria-pressed={selected===pet.id} disabled={busy}
        className="welcome-quest-starter" data-testid={"welcome-starter-"+pet.id} onClick={()=>setSelected(pet.id)}>
        {selected===pet.id&&<span aria-hidden="true" className="welcome-quest-starter-check">✓</span>}
        <EggRarityArtwork src={pet.eggImageUrl||pet.imageUrl||""} alt="" rarity={pet.rarity} animate={selected===pet.id}/>
        <strong>{pet.name}</strong><span className="text-xs">{"★".repeat(Math.max(0,Math.min(5,pet.rarity??0)))}</span>
      </button>)}
    </div>
    {error&&<p role="alert">{error}</p>}
    {view.choices.length!==3?<><p>The starter companions are being prepared. Your progress is safe.</p><WelcomeChoice onClick={()=>void quest.refresh()}>Refresh choices</WelcomeChoice></>:
      <WelcomeChoice onClick={()=>void submit()} disabled={busy||!view.choices.some(p=>p.id===selected)} testId="welcome-starter-confirm">{busy?"Preparing your egg…":"Choose this egg"}</WelcomeChoice>}
  </WelcomeQuestDialogue>;
}
function Farewell(){
  const quest=useWelcomeQuestContext()!,[busy,setBusy]=useState(false),[error,setError]=useState("");
  return <WelcomeQuestDialogue title="Your Adventure Begins!" portrait={<WelcomeWatcherPortrait view={quest.view}/>}
    intro={<><p>Well done, Keeper! You've welcomed your first companion into the realm. Veridia is filled with mysteries, friendly faces and extraordinary discoveries.</p>
    <p>The path is now yours to choose. You are ready to explore!</p></>}>
    {error&&<p role="alert">{error}</p>}
    <WelcomeChoice testId="welcome-quest-complete" disabled={busy} onClick={async()=>{
      setBusy(true);setError("");try{await quest.advance("finish");}
      catch(e){setError(e instanceof Error?e.message:"Please retry.");}finally{setBusy(false);}
    }}>Begin Exploring</WelcomeChoice>
  </WelcomeQuestDialogue>;
}
/** The shared guide owns root/map arrows; the hatchery owns its own NPC and
 * local controls. Route changes never write speculative account progress. */
export default function WelcomeQuestGuide({userId}:{userId:string}){
  const quest=useWelcomeQuestContext();
  const [location,navigate]=useLocation();
  const [navOpen,setNavOpen]=useState(false),[pickerOpen,setPickerOpen]=useState(false);
  const stage=quest?.view?.progress?.stage;
  const active=quest?.active;
  useEffect(()=>{
    if(!active||location!=="/")return;
    const read=()=>{
      setNavOpen(document.querySelector('[data-testid="button-floating-nav"]')?.getAttribute("aria-expanded")==="true");
      setPickerOpen(!!document.querySelector('[data-testid="home-player-team-picker"]'));
    };
    read();const observer=new MutationObserver(read);
    observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["aria-expanded"]});
    return ()=>observer.disconnect();
  },[active,location]);
  if(!active||!quest?.view)return null;
  const view=quest.view;
  const recovery=<WelcomeSignOut/>;
  if(stage==="welcome"&&location==="/")return <WelcomeRewards key={userId} userId={userId}/>;
  if(stage==="choose"&&location==="/")return <StarterChoice/>;
  if(stage==="farewell"&&location==="/")return <Farewell/>;
  const travel=stage==="travel"||stage==="hatchery";
  const portrait=<WelcomeWatcherPortrait view={view}/>;
  let selector:string|null=null,label="",pan=false;
  const allowed=[WELCOME_RECOVERY_SELECTOR];
  if(stage==="avatar"&&location==="/"){
    selector='[data-testid="home-design-character"],[data-testid="home-avatar-character"]';label="Design your Keeper, then save your character.";
  }else if(travel&&location==="/"){
    selector=navOpen?'[data-testid="nav-item-map"]':'[data-testid="button-floating-nav"]';
    label=navOpen?"Open the Map.":"Open your Navigation Book.";
    if(navOpen)allowed.push('[data-testid="button-floating-nav"]');
  }else if(travel&&location==="/map"){
    selector='[data-testid="button-location-'+ELYSIAN_BAYOU_WORLD_ID+'"]';label="Visit Elysian Bayou.";pan=true;
  }else if(stage==="equip"&&location==="/"){
    selector=pickerOpen?'[data-testid="home-player-picker-pet-'+view.progress!.starterInventoryId+'"]':'[data-testid^="home-player-team-slot-"][data-visual-position="2"]';
    label=pickerOpen?"Choose your newly hatched companion.":"Tap the center pet group slot to equip your companion.";
    if(pickerOpen)allowed.push('[aria-label="Close team picker"]');
  }
  return <>{selector&&<QuestGuideSpotlight selector={selector} label={label} guidePortrait={portrait}
    blockingGuide mode={pan?"pan":"target"} allowedSelectors={allowed} allowWithinModal testId="welcome-quest-guide"/>}
    {recovery}
    {travel&&location==="/map"&&<button className="welcome-quest-recovery welcome-quest-home" data-welcome-recovery onClick={()=>navigate("/")}>Back home</button>}
  </>;
}
