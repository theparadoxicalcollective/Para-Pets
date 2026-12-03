import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import cardStarImg from "@assets/uploads/CardStar.png";
import "./WorldPetPickerGallery.css";

export function WorldPetRarityStars({stars}:{stars:number}) {
  return <span className="flex items-center justify-center gap-0.5" role="img" aria-label={stars+" of 5 rarity stars"}>
    {Array.from({length:5},(_,i)=><img key={i} src={cardStarImg} alt="" draggable={false}
      className="h-3.5 w-3.5 object-contain world-pet-picker-art" style={{opacity:i<stars?1:.22}}/>)}
  </span>;
}

/** Native horizontal scrolling works with touch and trackpads, while arrows
 * give keyboard/mouse users the same access. No custom swipe recognizer. */
export default function WorldPetPickerGallery({children,testId,filterKey,count}:{
  children:ReactNode;testId:string;filterKey:string;count:number;
}) {
  const ref=useRef<HTMLDivElement>(null);
  const [edges,setEdges]=useState({start:true,end:true});
  const update=()=>{
    const el=ref.current;
    if(el)setEdges({start:el.scrollLeft<=1,end:el.scrollLeft+el.clientWidth>=el.scrollWidth-1});
  };
  useEffect(()=>{
    const el=ref.current;
    if(!el)return;
    el.scrollLeft=0;
    update();
    const observer=new ResizeObserver(update);
    observer.observe(el);
    return ()=>observer.disconnect();
  },[filterKey,count]);
  const move=(direction:number)=>{
    const el=ref.current;
    if(el)el.scrollBy({left:direction*(el.clientWidth+8)/2,behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
  };
  const navClass="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[#b99a4c]/60 bg-[#173b2a] text-amber-100 disabled:opacity-30";
  return <>
    <div className="flex items-center justify-between gap-2">
      <button type="button" className={navClass} aria-label="Previous pets" disabled={edges.start} onClick={()=>move(-1)}><ChevronLeft size={19}/></button>
      <span className="text-center font-serif text-xs text-[#633b09]">Swipe to browse</span>
      <button type="button" className={navClass} aria-label="Next pets" disabled={edges.end} onClick={()=>move(1)}><ChevronRight size={19}/></button>
    </div>
    <div ref={ref} data-testid={testId} onScroll={update}
      style={{gridAutoColumns:"calc((100% - 8px) / 2)",touchAction:"pan-x pan-y"}}
      className="grid snap-x snap-mandatory grid-flow-col gap-2 overflow-x-auto overscroll-x-contain pb-2 [&>*]:snap-start">
      {children}
    </div>
  </>;
}
