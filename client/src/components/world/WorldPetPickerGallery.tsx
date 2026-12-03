import { useEffect, useRef, type PointerEvent, type ReactNode } from "react";
import cardStarImg from "@assets/uploads/CardStar.png";
import "./WorldPetPickerGallery.css";

export function WorldPetRarityStars({stars}:{stars:number}) {
  return <span className="flex items-center justify-center gap-0.5" role="img" aria-label={stars+" of 5 rarity stars"}>
    {Array.from({length:5},(_,i)=><img key={i} src={cardStarImg} alt="" draggable={false}
      className="h-3.5 w-3.5 object-contain world-pet-picker-art" style={{opacity:i<stars?1:.22}}/>)}
  </span>;
}

/** Horizontal pointer dragging is explicit: iOS can inherit a gameplay
 * touch-action restriction from the room. Keep vertical scrolling native
 * and preserve taps, keyboard focus, wheel/trackpad scrolling and filtering. */
export default function WorldPetPickerGallery({children,testId,filterKey,count}:{
  children:ReactNode;testId:string;filterKey:string;count:number;
}) {
  const ref=useRef<HTMLDivElement>(null);
  const press=useRef<{id:number;x:number;y:number;left:number;dragging:boolean}|null>(null);
  const suppressClick=useRef(false);
  useEffect(()=>{
    const el=ref.current;
    if(el){el.style.scrollSnapType="";el.scrollLeft=0;}
    press.current=null;
    suppressClick.current=false;
  },[filterKey,count]);

  const finish=(event:PointerEvent<HTMLDivElement>,settle=true)=>{
    const gesture=press.current;
    if(!gesture||gesture.id!==event.pointerId)return;
    const el=event.currentTarget;
    press.current=null;
    el.style.scrollSnapType="";
    delete el.dataset.swiping;
    if(gesture.dragging){
      suppressClick.current=true;
      // Snap to one card, not a full page, so every pet remains reachable.
      const step=(el.clientWidth+8)/2;
      const startIndex=Math.round(gesture.left/step), delta=el.scrollLeft-gesture.left;
      const targetIndex=Math.abs(delta)>Math.min(24,step*.2)
        ? (delta>0?Math.max(startIndex+1,Math.round(el.scrollLeft/step)):Math.min(startIndex-1,Math.round(el.scrollLeft/step)))
        : Math.round(el.scrollLeft/step);
      if(settle && step>0)el.scrollTo({
        left:targetIndex*step,
        behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth",
      });
      if(el.hasPointerCapture(event.pointerId))el.releasePointerCapture(event.pointerId);
      event.stopPropagation();
    }
  };

  return <div ref={ref} data-testid={testId}
    role="region" tabIndex={0} aria-label="Browse pets horizontally"
    style={{gridAutoColumns:"calc((100% - 8px) / 2)",touchAction:"pan-y"}}
    className="world-pet-picker-gallery grid snap-x snap-mandatory grid-flow-col gap-2 overflow-x-auto overscroll-x-contain pb-2 [&>*]:snap-start"
    onPointerDown={event=>{
      if(!event.isPrimary||event.button!==0)return;
      suppressClick.current=false;
      if(event.currentTarget.scrollWidth<=event.currentTarget.clientWidth+1)return;
      press.current={id:event.pointerId,x:event.clientX,y:event.clientY,left:event.currentTarget.scrollLeft,dragging:false};
    }}
    onPointerMove={event=>{
      const gesture=press.current;
      if(!gesture||gesture.id!==event.pointerId)return;
      const dx=event.clientX-gesture.x,dy=event.clientY-gesture.y;
      const el=event.currentTarget;
      if(!gesture.dragging){
        if(Math.abs(dy)>8&&Math.abs(dy)>Math.abs(dx)){press.current=null;return;}
        if(Math.abs(dx)<8||Math.abs(dx)<=Math.abs(dy))return;
        gesture.dragging=true;
        suppressClick.current=true;
        el.style.scrollSnapType="none";
        el.dataset.swiping="true";
        // Captured horizontal drags cannot become pet-button taps.
        try{el.setPointerCapture(event.pointerId);}catch{/* pointer already ended */}
      }
      event.stopPropagation();
      if(event.cancelable)event.preventDefault();
      el.scrollLeft=gesture.left-dx;
    }}
    onPointerUp={event=>finish(event)}
    onPointerCancel={event=>finish(event,false)}
    onLostPointerCapture={event=>{if(event.target===event.currentTarget)finish(event,false);}}
    onPointerLeave={event=>{if(!press.current?.dragging)finish(event,false);}}
    onClickCapture={event=>{
      if(suppressClick.current&&event.detail!==0){
        event.preventDefault();event.stopPropagation();
        suppressClick.current=false;
      }
    }}
    onDragStart={event=>event.preventDefault()}
    onKeyDown={event=>{
      if(event.target!==event.currentTarget||!["ArrowLeft","ArrowRight"].includes(event.key))return;
      event.preventDefault();
      const el=event.currentTarget;
      el.scrollBy({left:(event.key==="ArrowLeft"?-1:1)*(el.clientWidth+8)/2,
        behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
    }}>
    {children}
  </div>;
}
