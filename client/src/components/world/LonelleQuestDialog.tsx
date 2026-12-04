import { useState } from "react";
import ViewportModalPortal from "@/components/ViewportModalPortal";
import WorldBankPanel from "./WorldBankPanel";
import { BankerGuideFigure, GuideChoice } from "./WorldBankDialog";
import { LONELLE_LOCK_MESSAGE, LONELLE_QUEST_TITLE, type LonelleQuestView } from "@shared/worlds/lonelleQuest";
import type { NpcPhase } from "@shared/npcPhases";
import lockIcon from "@assets/Photoroom_20260706_104316_PM_1783395823714.png";

export type LonelleAction = "start"|"give"|"continue"|"equip"|"finish";
export type LonelleRun = (action:LonelleAction,petInventoryId?:string)=>Promise<boolean>;

export function LonelleLockedDialog({onClose,message=LONELLE_LOCK_MESSAGE}:{onClose:()=>void;message?:string}){
  return <ViewportModalPortal><WorldBankPanel title="Adornment shop closed" onClose={onClose} closeLabel="Close message" dialogue>
    <div className="flex flex-col items-center gap-2 text-center" data-testid="lonelle-shop-locked">
      <img src={lockIcon} alt="Locked" className="h-20 w-20 object-contain"/>
      <p>{message}</p>
      <GuideChoice primary onClick={onClose}>Okay</GuideChoice>
    </div>
  </WorldBankPanel></ViewportModalPortal>;
}

export function LonelleDialogue({quest,room=false,onClose,run,busy,error,finished=false}:{
  quest:LonelleQuestView;room?:boolean;onClose:()=>void;run:LonelleRun;busy:boolean;error:string|null;finished?:boolean;
}){
  const [rewardShown,setRewardShown]=useState(false);
  let phase:NpcPhase="talking_casual";
  let message="",choice="Continue",action:LonelleAction|undefined,art:LonelleQuestView["scarf"]|null=null;
  let title="Lonelle · "+LONELLE_QUEST_TITLE;
  let next=onClose;
  if(finished||quest.stage==="complete"){
    phase="happy";message="Thank you again for the help! You can now visit the adornment shop anytime to make your pets a little more unique.";choice="Finish";
    if(quest.stage==="equipped")action="finish";
  }else if(quest.stage==="available"){
    phase="happy";message="Hi there explorer! Could you help me with something?";action="start";
  }else if(quest.stage==="finding"&&room&&quest.hasScarf){
    phase="shocked";message="Oh, you found it! Wonderful.";art=quest.scarf;choice="Give Lonelle her scarf";action="give";
  }else if(quest.stage==="finding"){
    phase="sad";message="Great! Thank you. I have lost my scarf on the way to visit the merchant. Could you find it for me and bring it to me at the adornment shop?"+(quest.hasScarf?" Oh, you already found it! Meet me at the shop.":"");
  }else if(quest.stage==="reward"&&room){
    phase="happy";
    if(rewardShown){title="Received Firefly Cluster";art=quest.reward;message="A gift from Lonelle!";action="continue";}
    else{message="Let me give you this in return and show you around the shop!";next=()=>setRewardShown(true);}
  }else{
    phase="happy";message="Come meet me at the adornment shop to continue our lesson.";
  }
  return <ViewportModalPortal><WorldBankPanel title={title} onClose={onClose} busy={busy} closeLabel="Close Lonelle dialogue" portraitTestId="lonelle-floating-portrait" dialogue
    floatingPortrait={quest.guide?<BankerGuideFigure banker={quest.guide} phase={phase} testId="lonelle-guide-figure"/>:undefined}>
    <div data-testid="lonelle-quest-dialogue" data-stage={quest.stage} className="text-sm leading-relaxed space-y-3">
      <p>{message}</p>
      {art&&<div className="mx-auto flex flex-col items-center"><img src={art.imageUrl??undefined} alt={art.name} className="h-24 w-24 object-contain"/><span>{art.name}</span></div>}
      {error&&<p role="alert" className="text-red-800">{error}</p>}
      <div className="flex flex-wrap justify-center gap-2">
        <GuideChoice primary disabled={busy} onClick={()=>{if(action)void run(action);else next();}}>{choice}</GuideChoice>
        {quest.stage==="available"&&<GuideChoice disabled={busy} onClick={onClose}>Later</GuideChoice>}
      </div>
    </div>
  </WorldBankPanel></ViewportModalPortal>;
}
