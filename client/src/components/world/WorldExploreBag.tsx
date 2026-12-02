import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import ViewportModalPortal from "@/components/ViewportModalPortal";
import type { WorldBagItem } from "@shared/worlds/worldBag";
import { WORLD_TRAIL_LIMIT } from "@shared/worlds/worldExplorationCombat";

/** A handle owns the pointer while the rest of the compact list can scroll.
 * Keyboard move buttons offer the same ordering without a drag. */
export default function WorldExploreBag({items,trailVisible,onToggle,onReorder,onClose,loading,error,onRetry}:{
  items:readonly WorldBagItem[];trailVisible:boolean;onToggle:()=>void;
  onReorder:(from:string,to:string)=>void;onClose:()=>void;loading:boolean;error:boolean;onRetry:()=>void;
}){
  const list=useRef<HTMLDivElement>(null);
  const drag=useRef<{key:string;pointerId:number}|null>(null);
  const [dragged,setDragged]=useState<string|null>(null);
  const finish=()=>{drag.current=null;setDragged(null);};
  return <ViewportModalPortal><div className="absolute inset-0 z-[80] grid place-items-center bg-black/60 p-3">
    <section role="dialog" aria-modal="true" aria-label="World bag" className="flex max-h-[76%] w-full max-w-sm flex-col rounded-xl border border-amber-500/50 bg-[#10291d] p-3 text-amber-100 shadow-xl">
      <div className="flex items-center gap-2 pb-2">
        <h2 className="mr-auto font-semibold">World bag</h2>
        <button type="button" role="switch" aria-checked={trailVisible} aria-label="Trail" onClick={onToggle}
          className="min-h-11 touch-manipulation rounded-md border border-amber-500/50 px-3 text-xs">{trailVisible?"Trail: On":"Trail: Off"}</button>
        <button type="button" onPointerUp={event=>{
          if(event.pointerType==="touch"&&event.currentTarget.contains(document.elementFromPoint(event.clientX,event.clientY))){event.preventDefault();onClose();}
        }} onClick={onClose} className="min-h-11 touch-manipulation px-2 text-sm">Done</button>
      </div>
      <p className="pb-2 text-xs text-amber-100/80">Drag to choose the first {WORLD_TRAIL_LIMIT} trail items. Collected rewards are already saved in your inventory.</p>
      <div ref={list} className="min-h-0 overflow-y-auto overscroll-contain">
      {loading?"Loading rewards…":error?<button type="button" onClick={onRetry} className="min-h-11">Retry loading rewards</button>:
        items.length?items.map((item,index)=><div key={item.key} data-world-bag-row={item.key} data-testid="world-bag-item"
          className={"flex min-h-12 items-center gap-1 border-b border-amber-100/10 py-1 "+(dragged===item.key?"bg-amber-400/15":"")}>
          <button type="button" aria-label={"Drag "+item.name} className="h-11 w-11 shrink-0 touch-none text-amber-200/75"
            onPointerDown={event=>{
              event.preventDefault();event.currentTarget.setPointerCapture(event.pointerId);
              drag.current={key:item.key,pointerId:event.pointerId};setDragged(item.key);
            }}
            onPointerMove={event=>{
              if(drag.current?.pointerId!==event.pointerId||!list.current)return;
              const bounds=list.current.getBoundingClientRect();
              if(event.clientY<bounds.top+30)list.current.scrollTop-=14;
              else if(event.clientY>bounds.bottom-30)list.current.scrollTop+=14;
            }}
            onPointerUp={event=>{
              if(drag.current?.pointerId!==event.pointerId)return;
              const from=drag.current.key;
              const target=document.elementFromPoint(event.clientX,event.clientY)?.closest<HTMLElement>("[data-world-bag-row]");
              if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
              finish();
              if(target?.dataset.worldBagRow)onReorder(from,target.dataset.worldBagRow);
            }} onPointerCancel={finish} onLostPointerCapture={finish}><GripVertical size={19}/></button>
          <img src={item.imageUrl} alt="" draggable={false} className="h-9 w-9 shrink-0 object-contain"/>
          <div className="min-w-0 flex-1 text-sm"><div className="truncate">{item.name}</div>
            {index<WORLD_TRAIL_LIMIT&&<span className="text-[10px] text-amber-200/70">Trail {index+1}</span>}
          </div>
          <span className="text-xs">×{item.quantity}</span>
          <button type="button" aria-label={"Move "+item.name+" up"} disabled={index===0} onClick={()=>onReorder(item.key,items[index-1].key)}
            className="grid h-11 w-8 place-items-center disabled:opacity-25"><ArrowUp size={15}/></button>
          <button type="button" aria-label={"Move "+item.name+" down"} disabled={index===items.length-1} onClick={()=>onReorder(item.key,items[index+1].key)}
            className="grid h-11 w-8 place-items-center disabled:opacity-25"><ArrowDown size={15}/></button>
        </div>):<p className="py-3 text-sm">No rewards collected in this world yet.</p>}
      </div>
    </section>
  </div></ViewportModalPortal>;
}
