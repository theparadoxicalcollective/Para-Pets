import { useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { LoaderCircle, RefreshCw, X } from "lucide-react";
import ViewportModalPortal from "@/components/ViewportModalPortal";
import type { WorldBagItem } from "@shared/worlds/worldBag";

type Point = {x:number;y:number};
type PendingDrop = {key:string; name:string; point?:Point};

/** Drag an item's artwork onto another tile to reorder, or onto the map to
 * request a drop. The tile labels and gaps remain native touch-scroll areas. */
export default function WorldExploreBag({items,onReorder,onClose,loading,error,onRetry,onPlace,placing}:{
  items:readonly WorldBagItem[];
  onPlace:(item:WorldBagItem,point?:Point)=>void;placing:boolean;
  onReorder:(from:string,to:string)=>void;onClose:()=>void;loading:boolean;error:boolean;onRetry:()=>void;
}){
  const panel=useRef<HTMLElement>(null), list=useRef<HTMLDivElement>(null);
  const drag=useRef<{item:WorldBagItem;pointerId:number;start:Point;moved:boolean}|null>(null);
  const [ghost,setGhost]=useState<{item:WorldBagItem;x:number;y:number}|null>(null);
  const [pending,setPending]=useState<PendingDrop|null>(null);
  const pendingRef=useRef<PendingDrop|null>(null);
  const cancelButton=useRef<HTMLButtonElement>(null),confirmButton=useRef<HTMLButtonElement>(null);
  const returnFocus=useRef<HTMLElement|null>(null);

  const finishDrag=(pointerId:number)=>{
    if(drag.current?.pointerId!==pointerId)return;
    drag.current=null;setGhost(null);
  };
  const requestDrop=(item:WorldBagItem,element:HTMLElement,point?:Point)=>{
    if(!item.canDrop||placing||pendingRef.current)return;
    returnFocus.current=element;
    const next={key:item.key,name:item.name,point};
    pendingRef.current=next;setPending(next);
  };
  const dismissDrop=()=>{
    pendingRef.current=null;setPending(null);
  };
  const confirmDrop=()=>{
    const request=pendingRef.current;
    if(!request||placing)return;
    const item=items.find(item=>item.key===request.key&&item.canDrop);
    dismissDrop();
    if(item)onPlace(item,request.point);
  };
  // While confirming, neither the bag nor its controls can be operated.
  // Restore focus to the tile after cancellation (or a rejected drop).
  useLayoutEffect(()=>{
    const bag=panel.current;
    if(pending){
      bag?.setAttribute("inert","");
      cancelButton.current?.focus();
    }else{
      bag?.removeAttribute("inert");
      returnFocus.current?.focus();
      returnFocus.current=null;
    }
    return ()=>bag?.removeAttribute("inert");
  },[pending]);
  const available=!!pending&&items.some(item=>item.key===pending.key&&item.canDrop);
  // The stage suppresses the synthetic click generated just after a touch drag.
  // Activate the confirmation controls on a genuine, in-bounds touch release
  // as well as keyboard/mouse clicks. The pending ref guards repeat activation.
  const touchActivate=(event:PointerEvent<HTMLButtonElement>,activate:()=>void)=>{
    if(event.pointerType==="touch"&&event.currentTarget.contains(document.elementFromPoint(event.clientX,event.clientY))){
      event.preventDefault();activate();
    }
  };
  return <ViewportModalPortal><div className="absolute inset-0 z-[80] flex items-end justify-center bg-black/20 p-3 pb-[max(12px,env(safe-area-inset-bottom))]">
    <section ref={panel} role="dialog" aria-modal={!pending} aria-hidden={pending?true:undefined} aria-label="World bag" className="flex max-h-[48%] w-full max-w-sm flex-col rounded-xl border border-amber-500/50 bg-[#10291d] p-3 text-amber-100 shadow-xl">
      <div className="flex justify-end pb-1">
        <button type="button" aria-label="Close world bag" onPointerUp={event=>{
          if(event.pointerType==="touch"&&event.currentTarget.contains(document.elementFromPoint(event.clientX,event.clientY))){event.preventDefault();onClose();}
        }} onClick={onClose} className="grid h-11 w-11 touch-manipulation place-items-center rounded-lg hover:bg-amber-100/10"><X size={23}/></button>
      </div>
      <div ref={list} className="min-h-0 overflow-y-auto overscroll-contain touch-pan-y">
        {loading?<div role="status" aria-label="Loading world bag" className="grid min-h-20 place-items-center"><LoaderCircle aria-hidden="true" className="animate-spin"/></div>:
          error?<button type="button" aria-label="Retry loading rewards" onClick={onRetry} className="grid h-14 w-full place-items-center"><RefreshCw/></button>:
          items.length?<div className="grid grid-cols-3 gap-2 min-[360px]:grid-cols-4">
          {items.map((item,index)=><div key={item.key} data-world-bag-row={item.key} data-testid="world-bag-item"
            className={"flex aspect-square min-w-0 flex-col items-center overflow-hidden rounded-lg border border-amber-500/35 bg-black/20 p-1 "+(ghost?.item.key===item.key?"opacity-50":"")}>
            <button type="button" aria-label={(item.canDrop?"Place ":"Drag ")+item.name}
              aria-description={"Quantity "+item.quantity+". Use arrow keys to reorder."}
              aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
              disabled={placing} className="flex min-h-0 w-full flex-1 touch-none items-center justify-center rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300 disabled:opacity-50"
              onPointerDown={event=>{
                if(!event.isPrimary||event.button!==0||drag.current||pendingRef.current)return;
                event.preventDefault();event.currentTarget.setPointerCapture(event.pointerId);
                drag.current={item,pointerId:event.pointerId,start:{x:event.clientX,y:event.clientY},moved:false};
              }} onPointerMove={event=>{
                const active=drag.current;if(active?.pointerId!==event.pointerId)return;
                active.moved||=Math.hypot(event.clientX-active.start.x,event.clientY-active.start.y)>6;
                if(!active.moved)return;
                setGhost({item,x:event.clientX,y:event.clientY});
                const bounds=list.current?.getBoundingClientRect();
                if(bounds&&event.clientX>=bounds.left&&event.clientX<=bounds.right&&event.clientY>=bounds.top&&event.clientY<=bounds.bottom){
                  if(event.clientY<bounds.top+20)list.current!.scrollTop-=12;
                  else if(event.clientY>bounds.bottom-20)list.current!.scrollTop+=12;
                }
              }} onPointerUp={event=>{
                const active=drag.current;if(active?.pointerId!==event.pointerId)return;
                const moved=active.moved||Math.hypot(event.clientX-active.start.x,event.clientY-active.start.y)>6;
                const bounds=panel.current?.getBoundingClientRect();
                const outside=bounds&&(event.clientX<bounds.left||event.clientX>bounds.right||event.clientY<bounds.top||event.clientY>bounds.bottom);
                const target=document.elementFromPoint(event.clientX,event.clientY)?.closest<HTMLElement>("[data-world-bag-row]");
                finishDrag(event.pointerId);
                if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
                if(moved&&outside)requestDrop(item,event.currentTarget,{x:event.clientX,y:event.clientY});
                else if(moved&&target?.dataset.worldBagRow&&target.dataset.worldBagRow!==item.key)onReorder(item.key,target.dataset.worldBagRow);
                else if(!moved)requestDrop(item,event.currentTarget);
              }} onPointerCancel={event=>finishDrag(event.pointerId)} onLostPointerCapture={event=>finishDrag(event.pointerId)}
              onClick={event=>{if(event.detail===0&&!drag.current)requestDrop(item,event.currentTarget);}}
              onKeyDown={event=>{
                if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(event.key))return;
                const grid=list.current?.firstElementChild;
                const columns=grid?getComputedStyle(grid).gridTemplateColumns.split(" ").length:1;
                const offset=event.key==="ArrowLeft"?-1:event.key==="ArrowRight"?1:event.key==="ArrowUp"?-columns:event.key==="ArrowDown"?columns:0;
                if(!offset)return;
                event.preventDefault();
                const target=items[index+offset];if(target)onReorder(item.key,target.key);
              }}>
              <img src={item.imageUrl} alt="" draggable={false} className="h-full w-full object-contain"/>
            </button>
            <span title={item.name} className="line-clamp-2 w-full shrink-0 text-center text-[10px] leading-tight select-none">{item.name}</span>
          </div>)}
          </div>:<div role="status" aria-label="World bag is empty" className="min-h-20"/>}
      </div>
    </section>
    {ghost&&<img src={ghost.item.imageUrl} alt="" draggable={false} className="pointer-events-none fixed z-[90] h-20 w-20 object-contain drop-shadow-lg" style={{left:ghost.x,top:ghost.y,transform:"translate(-50%,-50%)"}}/>}
    {pending&&<div className="absolute inset-0 z-[95] flex items-center justify-center bg-black/60 p-4">
      <section role="alertdialog" aria-modal="true" aria-labelledby="world-drop-title" aria-describedby="world-drop-message" className="game-message-box w-full max-w-xs p-3 text-center"
        onKeyDown={event=>{
          if(event.key==="Escape"){event.preventDefault();event.stopPropagation();dismissDrop();}
          if(event.key==="Tab"){
            event.preventDefault();
            if(document.activeElement===cancelButton.current&&available&&!placing)confirmButton.current?.focus();
            else cancelButton.current?.focus();
          }
        }}>
        <h2 id="world-drop-title" className="game-message-title text-lg">Drop item?</h2>
        <p id="world-drop-message" className="mt-2 text-sm">{available?"Are you sure you want to drop "+pending.name+"?":"This item is no longer available."}</p>
        <div className="mt-4 flex gap-2">
          <button ref={cancelButton} type="button" className="game-message-choice min-h-11 flex-1 touch-manipulation" onPointerUp={event=>touchActivate(event,dismissDrop)} onClick={dismissDrop}>Cancel</button>
          <button ref={confirmButton} type="button" className="game-message-choice game-message-choice--primary min-h-11 flex-1 touch-manipulation" disabled={!available||placing} onPointerUp={event=>touchActivate(event,confirmDrop)} onClick={confirmDrop}>Confirm</button>
        </div>
      </section>
    </div>}
  </div></ViewportModalPortal>;
}
