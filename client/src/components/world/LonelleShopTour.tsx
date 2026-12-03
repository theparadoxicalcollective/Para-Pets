import QuestGuideSpotlight from "@/components/QuestGuideSpotlight";
import type { LonelleQuestView } from "@shared/worlds/lonelleQuest";
import { BankerGuideFigure } from "./WorldBankDialog";
import { useEffect, useState } from "react";
import ViewportModalPortal from "@/components/ViewportModalPortal";
import WorldBankPanel from "./WorldBankPanel";
import { GuideChoice } from "./WorldBankDialog";

type Step="select"|"head"|"left"|"right"|"equip"|"bed"|"farewell";
export default function LonelleShopTour({quest,step,petPicker,rewardPicker,hasBed,error,onNext}:{
  quest:LonelleQuestView;step:Step;petPicker:boolean;rewardPicker:boolean;hasBed:boolean;error:string|null;onNext:()=>void;
}){
  const [removing,setRemoving]=useState(false);
  useEffect(()=>{
    const timer=window.setInterval(()=>setRemoving(!!document.querySelector('[data-testid="button-confirm-unequip-adornment"]')),150);
    return ()=>window.clearInterval(timer);
  },[]);
  let selector="",label="",explain=false;
  if(quest.stage==="equipped"){
    selector='[data-testid="world-costume-bed"]';label="This is where you can pair your pet up with a mini pet of their own. Tap anywhere to continue.";explain=true;
    if(!hasBed)return <ViewportModalPortal><WorldBankPanel title="Lonelle · Lost Scarf" dialogue onClose={onNext}>
      <p>This is where you can pair your pet up with a mini pet of their own.</p><GuideChoice primary onClick={onNext}>Continue</GuideChoice>
    </WorldBankPanel></ViewportModalPortal>;
  }else if(step==="select"){
    selector=petPicker?'button[data-testid^="world-costume-pet-"]':'[data-testid="world-costume-select-pet"]';
    label=petPicker?"Choose your first pet to try an adornment.":"Click Select Pet to choose a pet.";
  }else if(step==="head"||step==="left"||step==="right"){
    selector='[data-testid="slot-costume-'+(step==="head"?1:step==="left"?2:3)+'"]';
    label=(step==="head"?"This space is for head adornments.":step==="left"?"This is the left-hand adornment space.":"This is the right-hand adornment space.")+" Tap anywhere to continue.";
    explain=true;
  }else if(step==="equip"){
    selector=rewardPicker?'[data-testid="bag-costume-'+CSS.escape(quest.reward?.inventoryId??"")+'"]':removing?'[data-testid="button-confirm-unequip-adornment"]':'[data-testid="slot-costume-3"]';
    label=rewardPicker?"Click your Firefly Cluster to equip it.":removing?"You can unequip this adornment first; it will stay in your bag.":"Click the right-hand slot to equip your gift.";
  }
  if(!selector)return null;
  return <QuestGuideSpotlight key={selector+step} selector={selector} label={"Lonelle: "+label+(error?" "+error:"")} allowWithinModal
    mode={explain?"tour":"target"} blockingGuide={explain} tapAnywhere onTourAdvance={onNext} testId="lonelle-shop-guide"
    guidePortrait={quest.guide?<BankerGuideFigure banker={quest.guide} phase={step==="bed"?"happy":"talking_casual"} testId="lonelle-tour-portrait"/>:undefined}/>;
}
