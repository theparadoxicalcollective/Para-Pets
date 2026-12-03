import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import PlayerCharacterRenderer from "./PlayerCharacterRenderer";
import { PLAYER_CHARACTER_PART_TYPES, PLAYER_CHARACTER_PART_LABELS, resolvePlayerCharacterParts,
  type StoredPlayerCharacterPart, type PlayerCharacterPartType } from "@shared/playerCharacter";
import { pickupHoldingArm, type PickupFit, type PickupFitOption } from "@shared/worlds/worldQuestItems";

const KEY=["/api/admin/player-character/pickups"];
const control="min-h-10 rounded-md border border-[#b99a4c]/65 bg-[#20412b] px-2 py-1.5 text-sm text-[#f2da99] disabled:opacity-40";
const bound=(n:number)=>Math.max(0,Math.min(100,n));
type Base={id:string;name:string;publishedParts:StoredPlayerCharacterPart[]|null;draftParts:StoredPlayerCharacterPart[]};

/** Fittings share the avatar renderer's character-space anchors rather than
 * introducing screen coordinates or a separate avatar/equipment inventory. */
export default function PlayerPickupAdminPanel({bases,onDirtyChange}:{
  bases:Base[];onDirtyChange:(dirty:boolean)=>void;
}) {
  const qc=useQueryClient(),{toast}=useToast();
  const list=useQuery<PickupFitOption[]>({queryKey:KEY,queryFn:async()=>(await apiRequest("GET",KEY[0])).json(),refetchOnMount:"always"});
  const [chosen,setChosen]=useState<string|null>(null);
  const [fit,setFit]=useState<PickupFit|null>(null);
  const [baseId,setBaseId]=useState("");
  const [pose,setPose]=useState(false);
  const [saving,setSaving]=useState(false);
  const canvas=useRef<HTMLDivElement>(null);
  const drag=useRef<{id:number;dx:number;dy:number}|null>(null);
  const itemKey=(item:PickupFitOption)=>item.source+":"+item.itemId;
  const selected=list.data?.find(item=>itemKey(item)===chosen);
  const base=bases.find(base=>base.id===baseId)??bases.find(base=>base.publishedParts?.length)??bases[0];
  const parts=base?resolvePlayerCharacterParts(base.publishedParts??base.draftParts):[];
  const dirty=!!(selected&&fit&&JSON.stringify(fit)!==JSON.stringify(selected.fit));
  useEffect(()=>{onDirtyChange(dirty||saving);return ()=>onDirtyChange(false);},[dirty,saving,onDirtyChange]);
  const lamp=!!selected?.decorEffects?.some(effect=>effect.type==="lamp_light");
  const heldOut=!!(selected&&fit&&pickupHoldingArm({...selected,fit}));
  const editingCarry=pose&&heldOut;
  const canDrag=!pose||editingCarry;
  const rotation=editingCarry?fit?.carryPose?.rotationDeg??fit?.rotationDeg??0:fit?.rotationDeg??0;
  const isArm=(part:PlayerCharacterPartType)=>part==="left_arm"||part==="right_arm";
  const edit=(delta:Partial<PickupFit>)=>setFit(old=>old?{...old,...delta}:old);
  // Use the actual renderer's rectangle (including its foot-anchored
  // world squash), not the surrounding card or screen dimensions.
  const previewGeometry=()=>{
    const rig=canvas.current?.querySelector('[data-testid="player-character-renderer"]');
    const item=rig?.querySelector('[data-testid="world-carried-pickup"]');
    if(!rig||!item)return;
    const rect=rig.getBoundingClientRect(),box=item.getBoundingClientRect();
    if(!rect.width||!rect.height)return;
    return {rect,center:{xPct:bound((box.left+box.width/2-rect.left)/rect.width*100),
      yPct:bound((box.top+box.height/2-rect.top)/rect.height*100)}};
  };
  const editPosition=(xPct:number,yPct:number)=>{
    setFit(old=>old?editingCarry
      ? {...old,carryPose:{xPct:bound(xPct),yPct:bound(yPct),rotationDeg:old.carryPose?.rotationDeg??old.rotationDeg??0}}
      : {...old,xPct:bound(xPct),yPct:bound(yPct)}:old);
  };
  const editRotation=(rotationDeg:number)=>{
    const angle=Math.max(-180,Math.min(180,rotationDeg));
    if(editingCarry){
      const center=fit?.carryPose??previewGeometry()?.center;
      if(center)edit({carryPose:{xPct:center.xPct,yPct:center.yPct,rotationDeg:angle}});
    }else edit({rotationDeg:angle});
  };
  const choose=(item:PickupFitOption)=>{
    setChosen(itemKey(item));setFit({...item.fit});setPose(false);
  };
  const save=async()=>{
    if(!selected||!fit||saving)return;
    setSaving(true);
    try {
      const saved:PickupFit=await (await apiRequest("PUT",KEY[0]+"/"+encodeURIComponent(selected.source)+"/"+encodeURIComponent(selected.itemId),{...fit,partType:lamp&&!(["left_arm","right_arm"].includes(fit.partType))?"right_arm":fit.partType})).json();
      qc.setQueryData<PickupFitOption[]>(KEY,rows=>rows?.map(row=>itemKey(row)===chosen?{...row,fit:saved}:row));
      setFit(saved);
      toast({title:"Pickup fitting saved"});
    } catch(error) {toast({title:"Could not save pickup fitting",description:String(error),variant:"destructive"});}
    finally {setSaving(false);}
  };
  return <section data-testid="avatar-pickup-editor" className="space-y-3 rounded-xl border border-[#9c854b]/60 bg-[#10291d]/90 p-3">
    <h3 className="text-lg font-semibold">World pickups</h3>
    <p className="text-xs text-amber-100/80">Select a placed pickup from any world, drag its artwork on the avatar, and choose the body part it follows. The same fit is used for every placement of that item.</p>
    {list.isPending && <p>Loading pickups…</p>}
    {list.isError && <button className={control} onClick={()=>void list.refetch()}>Could not load pickups · Retry</button>}
    {list.data?.length===0 && <p className="text-sm">No pickups yet. Place an item using Add Pickup in a world editor first.</p>}
    <div className="grid max-h-48 grid-cols-2 gap-1 overflow-y-auto">
      {list.data?.map(item=><button key={itemKey(item)} type="button" disabled={saving||dirty}
        aria-pressed={chosen===itemKey(item)} onClick={()=>choose(item)}
        className={control+" flex items-center gap-2 text-left "+(chosen===itemKey(item)?" ring-2 ring-amber-300":"")}>
        {item.imageUrl&&<img src={item.imageUrl} alt="" className="h-10 w-10 object-contain"/>}
        <span className="min-w-0"><span className="block break-words">{item.name}</span>
          <span className="block text-[10px] text-amber-100/75">{item.worldIds.map(id=>id.replaceAll("-"," ")).join(", ")}</span></span>
      </button>)}
    </div>
    {selected&&fit&&<>
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-sm flex-1">Preview body
          <select className={control+" w-full"} value={base?.id??""} onChange={e=>setBaseId(e.target.value)}>
            {bases.map(body=><option key={body.id} value={body.id}>{body.name}</option>)}
          </select></label>
        <button className={control} type="button" disabled={saving} aria-pressed={pose} onClick={()=>setPose(v=>!v)}>
          {pose?"Edit resting pose":heldOut?"Edit held-out pose":"Preview carry pose"}
        </button>
      </div>
      {!parts.length&&<p className="text-xs text-amber-100/75">Add or publish an avatar body to preview the fit.</p>}
      <div ref={canvas} className="relative mx-auto aspect-square w-full max-w-[320px] overflow-hidden rounded-lg border border-[#c5a760]/60 bg-[#071b13]" data-testid="pickup-fit-canvas">
        <div className={"absolute inset-0 pointer-events-none"+(pose?" world-scene-player-avatar":"")}>
          <PlayerCharacterRenderer parts={parts} worldGait={pose} motion={pose?"idle":"static"}
            carriedPickup={{...selected,fit}} ariaLabel="Avatar pickup preview"
            pickupEditor={canDrag?<button type="button" aria-label="Drag pickup on avatar" data-testid="pickup-fit-drag"
              className="pointer-events-auto absolute inset-0 touch-none border border-dashed border-amber-300/80 focus-visible:ring-2 focus-visible:ring-amber-300"
              disabled={saving}
              onPointerDown={e=>{
                const geometry=previewGeometry();
                if(!geometry)return;
                const {rect,center}=geometry;
                drag.current={id:e.pointerId,dx:center.xPct-(e.clientX-rect.left)/rect.width*100,
                  dy:center.yPct-(e.clientY-rect.top)/rect.height*100};
                e.currentTarget.setPointerCapture(e.pointerId);
              }} onPointerMove={e=>{
                if(drag.current?.id!==e.pointerId)return;
                const geometry=previewGeometry();
                if(!geometry)return;
                const {rect}=geometry;
                editPosition((e.clientX-rect.left)/rect.width*100+drag.current.dx,
                  (e.clientY-rect.top)/rect.height*100+drag.current.dy);
              }} onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}}
              onLostPointerCapture={()=>{drag.current=null;}}
              onKeyDown={e=>{
                const dx=e.key==="ArrowLeft"?-1:e.key==="ArrowRight"?1:0,dy=e.key==="ArrowUp"?-1:e.key==="ArrowDown"?1:0;
                if(dx||dy){
                  e.preventDefault();const center=previewGeometry()?.center;
                  if(center)editPosition(center.xPct+dx,center.yPct+dy);
                }
              }}/> : undefined}/>
        </div>
      </div>
      <label className="block text-sm">Moves with
        <select className={control+" w-full"} value={lamp&&!(["left_arm","right_arm"].includes(fit.partType))?"right_arm":fit.partType} disabled={saving}
          onChange={e=>{
            const partType=e.target.value as PlayerCharacterPartType;
            edit({partType,carryPose:undefined,...(!isArm(partType)?{holdOut:undefined}:{})});
            if(!isArm(partType))setPose(false);
          }}>
          {PLAYER_CHARACTER_PART_TYPES.filter(type=>!lamp||type==="left_arm"||type==="right_arm").map(type=><option key={type} value={type}>{PLAYER_CHARACTER_PART_LABELS[type]}</option>)}
        </select>
      </label>
      {!lamp&&isArm(fit.partType)&&<label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={!!fit.holdOut} disabled={saving} className="h-4 w-4 accent-amber-400"
          onChange={e=>{edit({holdOut:e.target.checked,carryPose:undefined});setPose(e.target.checked);}}/>
        Hold arm out while carrying
      </label>}
      {heldOut&&<p className="text-xs text-amber-100/75">{editingCarry
        ?"Drag the item directly onto the held-out hand and rotate it. This position is saved separately."
        :"Fit the resting hand here, then choose Edit held-out pose to place the item on the extended hand."}</p>}
      {pose&&!heldOut&&<p className="text-xs text-amber-100/75">Switch to the resting pose to adjust the attachment position.</p>}
      {editingCarry&&fit.carryPose&&<button type="button" className={control} disabled={saving}
        onClick={()=>edit({carryPose:undefined})}>Use resting fit for held-out pose</button>}
      <label className="block text-sm">Rotation · {Math.round(rotation)}°
        <input aria-label="Pickup rotation" type="range" min={-180} max={180} step={1} value={rotation} disabled={saving}
          className="block w-full accent-amber-400" onChange={e=>editRotation(Number(e.target.value))}/>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className={control} disabled={saving||rotation<=-180} onClick={()=>editRotation(rotation-5)}>Rotate left</button>
        <button type="button" className={control} disabled={saving||rotation>=180} onClick={()=>editRotation(rotation+5)}>Rotate right</button>
      </div>
      <label className="block text-sm">Size · {Math.round(fit.widthPct)}%
        <input type="range" min={2} max={150} step={1} value={fit.widthPct} disabled={saving} className="block w-full accent-amber-400" onChange={e=>edit({widthPct:Number(e.target.value)})}/>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className={control} disabled={!dirty||saving} onClick={()=>setFit({...selected.fit})}>Reset changes</button>
        <button type="button" className={control} disabled={!dirty||saving} onClick={()=>void save()}>{saving?"Saving…":"Save fitting"}</button>
      </div>
    </>}
  </section>;
}
