import { HATCHING_SPOT_LABEL, HATCHING_SPOT_PREFIX, isHatchingSpot, resizeHatchingSpot } from "@shared/worlds/worldHatchery";
import { isSelectPetButton, SELECT_PET_BUTTON } from "@shared/worlds/worldCostumeShop";
import {useRef,useState,type PointerEvent} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {apiRequest} from "@/lib/queryClient";
import {safeSetPointerCapture} from "@/lib/homeCrossDevice";
import {positionRoomButton,resizeRoomButton,ROOM_BUTTON_LIMIT,type RoomButton,type RoomButtonScene} from "@shared/worlds/worldRoomButtons";
import { bankButtonAction } from "@shared/worlds/worldBanks";
import WorldBankLockBoxEditor from "./WorldBankLockBoxEditor";
import SwimEditorButton from "../SwimEditorButton";

const button="min-h-10 rounded-lg border border-[#c9a65e]/60 bg-[#153c2a] px-3 py-2 text-xs font-semibold text-[#f5d98e] disabled:opacity-40";
type Props={worldId:string;buildingId:string;width:number;height:number;panX:number;viewportWidth:number;center:{xPct:number;yPct:number};selectPet?:boolean;hatchery?:boolean;onClose:()=>void};
export default function WorldRoomButtonEditor({worldId,buildingId,width,height,panX,viewportWidth,center,selectPet=false,hatchery=false,onClose}:Props){
  const url="/api/admin/world-editor/"+worldId+"/buildings/"+buildingId+"/buttons";
  const cache=useQueryClient();
  const query=useQuery<RoomButtonScene>({queryKey:[url],queryFn:async()=>(await apiRequest("GET",url)).json(),staleTime:0});
  const [editingBoxes,setEditingBoxes]=useState(false);
  const [selected,setSelected]=useState<string|null>(selectPet ? SELECT_PET_BUTTON.id : null);
  const [name,setName]=useState(selectPet ? SELECT_PET_BUTTON.label : "");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [atTop,setAtTop]=useState(false);
  const [draft,setDraft]=useState<RoomButton|null>(null);
  const surface=useRef<HTMLDivElement>(null);
  const drag=useRef<{pointerId:number;button:RoomButton;x:number;y:number;width:number;height:number;resize:boolean}|null>(null);
  const saving=useRef(false);
  const buttons=query.data?.buttons??[];
  const active=buttons.find(b=>b.id===selected);
  const lockBoxes=buttons.find(b=>bankButtonAction(b.id)==="lockBoxes");
  const fixed=!!active&&(!!bankButtonAction(active.id)||isSelectPetButton(active.id)||isHatchingSpot(active.id));
  const save=async(next:RoomButton[])=>{
    if(!query.data||saving.current)return false;
    saving.current=true;setBusy(true);setMessage("");
    try{
      const data:RoomButtonScene=await(await apiRequest("PUT",url,{revision:query.data.revision,buttons:next})).json();
      cache.setQueryData([url],data);void cache.invalidateQueries({queryKey:["/api/worlds",worldId,"player-scene"]});setMessage("Saved.");return true;
    }catch(error){setMessage(error instanceof Error?error.message:"Could not save room buttons.");await query.refetch();return false;}
    finally{saving.current=false;setBusy(false);}
  };
  const select=(b:RoomButton)=>{setSelected(b.id);setName(b.label);};
  const add=async()=>{
    const label=hatchery?HATCHING_SPOT_LABEL:name.trim();
    if(!label||buttons.length>=ROOM_BUTTON_LIMIT)return;
    const w=Math.min(.24,Math.max(.04,viewportWidth/width*.42)),h=.10;
    let b:RoomButton={id:hatchery?HATCHING_SPOT_PREFIX+crypto.randomUUID().slice(9):crypto.randomUUID(),label,x:0,y:0,width:w,height:h};
    if(hatchery)b=resizeHatchingSpot(b,Math.min(width,height)*.14,width,height);
    b=positionRoomButton(b,center.xPct-b.width/2,center.yPct-b.height/2);
    if(await save([...buttons,b]))select(b);
  };
  const begin=(e:PointerEvent<HTMLButtonElement>,b:RoomButton,resize:boolean)=>{
    if(busy||!e.isPrimary||e.button!==0)return;
    const rect=surface.current?.getBoundingClientRect();if(!rect?.width||!rect.height)return;
    e.preventDefault();e.stopPropagation();select(b);
    drag.current={pointerId:e.pointerId,button:b,x:e.clientX,y:e.clientY,width:rect.width,height:rect.height,resize};
    safeSetPointerCapture(e.currentTarget,e.pointerId);
  };
  const next=(e:PointerEvent<HTMLButtonElement>)=>{
    const d=drag.current;if(!d||d.pointerId!==e.pointerId)return null;
    const dx=(e.clientX-d.x)/d.width,dy=(e.clientY-d.y)/d.height;
    if(d.resize&&isHatchingSpot(d.button.id))return resizeHatchingSpot(d.button,d.button.width*d.width+(e.clientX-d.x+e.clientY-d.y)/2,d.width,d.height);
    return d.resize?resizeRoomButton(d.button,d.button.width+dx,d.button.height+dy):positionRoomButton(d.button,d.button.x+dx,d.button.y+dy);
  };
  const move=(e:PointerEvent<HTMLButtonElement>)=>{const b=next(e);if(b){e.stopPropagation();setDraft(b);}};
  const finish=(e:PointerEvent<HTMLButtonElement>)=>{
    const b=next(e),d=drag.current;if(!b||!d)return;
    e.stopPropagation();drag.current=null;
    if(Math.hypot(e.clientX-d.x,e.clientY-d.y)<3){setDraft(null);return;}
    setDraft(b);void save(buttons.map(item=>item.id===b.id?b:item)).finally(()=>setDraft(null));
  };
  const cancel=()=>{if(drag.current){drag.current=null;setDraft(null);}};
  return <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden" data-testid="world-room-button-editor">
    {editingBoxes&&lockBoxes?<WorldBankLockBoxEditor worldId={worldId} buildingId={buildingId} parent={lockBoxes} width={width} height={height} panX={panX} onClose={()=>setEditingBoxes(false)}/>:<div ref={surface} className="pointer-events-none absolute" style={{width,height,left:panX,top:0}}>
      {buttons.map(b=>{
        const g=draft?.id===b.id?draft:b;
        return <div key={b.id} className="pointer-events-none absolute" style={{left:g.x*100+"%",top:g.y*100+"%",width:g.width*100+"%",height:g.height*100+"%"}}>
          <button type="button" data-testid={"room-hotspot-"+b.id} aria-label={"Move "+b.label+" button"} aria-pressed={selected===b.id} disabled={busy}
            className={"pointer-events-auto absolute inset-0 touch-none border-2 border-dashed px-1 text-xs font-bold text-amber-100 shadow "+(isSelectPetButton(b.id)||isHatchingSpot(b.id)?"rounded-full ":"rounded ")+(selected===b.id?"border-amber-200 bg-[#12291a]/65":"border-cyan-200 bg-[#12291a]/40")}
            onPointerDown={e=>begin(e,b,false)} onPointerMove={move} onPointerUp={finish} onPointerCancel={cancel} onLostPointerCapture={cancel} onClick={e=>{e.stopPropagation();select(b);}}>
            <span className="block truncate">{b.label}</span>
          </button>
          {selected===b.id&&<button type="button" aria-label={"Resize "+b.label+" button"} disabled={busy}
            className="pointer-events-auto absolute -bottom-3 -right-3 z-10 h-7 w-7 touch-none rounded-full border-2 border-amber-100 bg-[#21422c]"
            onPointerDown={e=>begin(e,b,true)} onPointerMove={move} onPointerUp={finish} onPointerCancel={cancel} onLostPointerCapture={cancel}/>}
        </div>;
      })}
    </div>}
    {!editingBoxes&&<section className={"pointer-events-auto absolute inset-x-3 mx-auto max-h-[48%] max-w-sm space-y-2 overflow-y-auto rounded-xl border border-[#b99a4c]/55 bg-[#10291d]/95 p-3 text-amber-100 "+(atTop?"top-20":"bottom-[max(12px,env(safe-area-inset-bottom))]")}
      onPointerDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}>
      <div className="flex items-center gap-1">
        <strong className="mr-auto text-sm">{hatchery?"Hatching Spots":"Room Buttons"}</strong>
        <SwimEditorButton className={button} onClick={()=>setAtTop(v=>!v)}>{atTop?"↓ Bottom":"↑ Top"}</SwimEditorButton>
        <SwimEditorButton className={button} disabled={busy} onClick={onClose}>Done</SwimEditorButton>
      </div>
      <p className="text-xs text-amber-100/80">{hatchery?"Add a spot, drag the circle onto a hatchery bed, and drag the corner to resize the egg. Swipe the background to pan.":"Name a button, then drag its outline onto the room artwork. Drag its corner to resize. Swipe the background to pan. Bank and Select Pet buttons already have assigned actions; other buttons are admin-only."}</p>
      {query.isError?<SwimEditorButton className={button} onClick={()=>void query.refetch()}>Retry loading buttons</SwimEditorButton>:query.isLoading?<p className="text-xs">Loading buttons…</p>:<>
        {hatchery?<SwimEditorButton className={button+" w-full"} disabled={busy||buttons.length>=ROOM_BUTTON_LIMIT} onClick={()=>void add()}>+ Hatching Spot</SwimEditorButton>:<form className="flex flex-wrap gap-1" onSubmit={e=>{e.preventDefault();if(active&&!fixed){void save(buttons.map(b=>b.id===active.id?{...b,label:name.trim()}:b));}else if(!active) void add();}}>
          <input className="min-w-0 flex-1 rounded border border-amber-300/40 bg-[#183b28] p-2 text-base" aria-label="Button name" placeholder="e.g. Exchange" value={name} maxLength={80} disabled={busy||fixed} onChange={e=>setName(e.target.value)}/>
          <button type="submit" className={button} disabled={busy||fixed||!name.trim()||(!active&&buttons.length>=ROOM_BUTTON_LIMIT)}>{active?"Rename":"Add Button"}</button>
        </form>}
        {lockBoxes&&<SwimEditorButton className={button+" w-full"} disabled={busy} onClick={()=>setEditingBoxes(true)}>Edit numbered lock boxes</SwimEditorButton>}
        {active && isHatchingSpot(active.id) && <div className="flex gap-1">{([-1,1] as const).map(direction=><SwimEditorButton key={direction} className={button+" flex-1"} disabled={busy}
          aria-label={direction<0?"Decrease hatching spot size":"Increase hatching spot size"} onClick={()=>{const next=resizeHatchingSpot(active,active.width*width+direction*width*.02,width,height);void save(buttons.map(b=>b.id===active.id?next:b));}}>{direction<0?"− Smaller":"+ Larger"}</SwimEditorButton>)}</div>}
        {active && isSelectPetButton(active.id) && <div className="flex gap-1">
          {([-1,1] as const).map(direction => <SwimEditorButton key={direction} className={button+" flex-1"} disabled={busy}
            aria-label={direction < 0 ? "Decrease Select Pet size" : "Increase Select Pet size"}
            onClick={() => { const next = resizeRoomButton(active, active.width + direction*.025, active.height + direction*.01);
              void save(buttons.map(b=>b.id===active.id?next:b)); }}>{direction < 0 ? "− Smaller" : "+ Larger"}</SwimEditorButton>)}
        </div>}
        {active&&<div className="flex gap-1"><SwimEditorButton className={button+" flex-1"} disabled={busy||buttons.length>=ROOM_BUTTON_LIMIT} onClick={()=>{setSelected(null);setName("");}}>{hatchery?"Deselect":"New Button"}</SwimEditorButton>
          <SwimEditorButton className={button+" text-red-200"} disabled={busy||(fixed&&!isHatchingSpot(active.id))} onClick={()=>{if(window.confirm(isHatchingSpot(active.id)?"Remove this hatching spot? Players keep their eggs and progress.":"Remove this room button?"))void save(buttons.filter(b=>b.id!==active.id)).then(ok=>{if(ok){setSelected(null);setName("");}});}}>Remove</SwimEditorButton></div>}
        {!!buttons.length&&<div className="flex flex-wrap gap-1">{buttons.map(b=><SwimEditorButton key={b.id} className={button+" max-w-full truncate"} aria-pressed={selected===b.id} disabled={busy} onClick={()=>select(b)}>{b.label}</SwimEditorButton>)}</div>}
      </>}
      {message&&<p role="status" className="text-xs">{message}</p>}
    </section>}
  </div>;
}
