import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { readFileAsDataUrl } from "@/lib/utils";
import { Pencil, Plus, Trash2, Upload, X } from "lucide-react";
import { ENEMY_ARTWORK_SIZE, ENEMY_PART_LIMIT, ENEMY_PART_TYPES, enemyPartRect, DEFAULT_ENEMY_FACING, type EnemyFacing, type EnemyArtworkPart } from "@shared/enemyArtwork";
import EnemyPartArtwork from "./EnemyPartArtwork";

type Enemy = { id:string; name:string; imageUrl:string|null; originalImageUrl?:string|null; naturalFacing?:EnemyFacing };
type Draft = EnemyArtworkPart & { imageData?:string };
const label=(type:string)=>type === "eyes" ? "Open Eyes" : type === "closed_eyes" ? "Closed Eyes (legacy)" : type.replaceAll("_"," ").replace(/\b\w/g,c=>c.toUpperCase());
const field="w-full min-h-10 rounded-lg border border-amber-700/50 bg-black/35 px-2 py-1 text-sm text-amber-50";
const button="min-h-10 rounded-lg border border-amber-600/50 bg-emerald-950 px-3 py-2 text-xs font-semibold text-amber-100 disabled:opacity-40";
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,Math.round(n)));

export default function EnemyPartsEditor({enemy,onClose,onChanged}:{enemy:Enemy;onClose:()=>void;onChanged:()=>Promise<unknown>}) {
  const qc=useQueryClient();
  const key=["/api/admin/enemy-parts",enemy.id];
  const url=`/api/admin/enemy-parts/${enemy.id}`;
  const query=useQuery<EnemyArtworkPart[]>({queryKey:key,queryFn:async()=> (await apiRequest("GET",url)).json()});
  const parts=query.data??[];
  const canvas=useRef<HTMLDivElement>(null);
  const drag=useRef<{pointerId:number;x:number;y:number;posX:number;posY:number}|null>(null);
  const [draft,setDraft]=useState<Draft|null>(null);
  const [naturalFacing,setNaturalFacing]=useState<EnemyFacing>(enemy.naturalFacing??DEFAULT_ENEMY_FACING);
  const [animate,setAnimate]=useState(true);
  const [mouthOpen,setMouthOpen]=useState(false);
  const [guide,setGuide]=useState(true);
  const [error,setError]=useState("");
  const [reading,setReading]=useState(false);
  const refresh=async()=>{await qc.invalidateQueries({queryKey:key});await onChanged();};
  const save=useMutation({
    mutationFn:async(value:Draft)=>{
      const {partType,posX,posY,width,height,zIndex,imageData}=value;
      return apiRequest(value.id==="new"?"POST":"PATCH",value.id==="new"?url:`/api/admin/enemy-parts/${value.id}`,
        {partType,posX,posY,width,height,zIndex,...(imageData?{imageData}:{})});
    },
    onSuccess:async()=>{await refresh();setDraft(null);setError("");},
    onError:err=>setError(err instanceof Error?err.message:"Could not save enemy part."),
  });
  const remove=useMutation({
    mutationFn:(id:string)=>apiRequest("DELETE",`/api/admin/enemy-parts/${id}`),
    onSuccess:async()=>{await refresh();setDraft(null);setError("");},
    onError:err=>setError(err instanceof Error?err.message:"Could not remove enemy part."),
  });
  const saveFacing=useMutation({
    mutationFn:(value:EnemyFacing)=>apiRequest("PATCH",`/api/admin/enemies/${enemy.id}`,{naturalFacing:value}),
    onSuccess:async(_response,value)=>{setNaturalFacing(value);setError("");await onChanged();},
    onError:err=>setError(err instanceof Error?err.message:"Could not save artwork direction."),
  });
  const busy=reading||save.isPending||remove.isPending||saveFacing.isPending;
  const add=()=>{
    const highest=Math.max(0,...parts.map(part=>part.zIndex));
    setDraft({id:"new",partType:parts.length?"other":"body",imageUrl:"",posX:100,posY:100,width:200,height:200,zIndex:Math.min(100,highest+1)});
    setError("");
  };
  const update=(patch:Partial<Draft>)=>setDraft(current=>current?{...current,...patch}:current);
  const upload=async(file:File|undefined)=>{
    if(!file)return;
    if(file.size>12_000_000){setError("Choose an image smaller than 12 MB.");return;}
    setReading(true);setError("");
    try {
      const imageData=await readFileAsDataUrl(file);
      const dimensions=await new Promise<{width:number;height:number}>((resolve,reject)=>{
        const image=new Image();image.onload=()=>resolve({width:image.naturalWidth,height:image.naturalHeight});image.onerror=()=>reject(new Error("Could not read this image."));image.src=imageData;
      });
      setDraft(current=>{
        if(!current)return current;
        if(current.imageUrl)return {...current,imageData,imageUrl:imageData};
        const scale=200/Math.max(dimensions.width,dimensions.height);
        const width=Math.max(1,Math.round(dimensions.width*scale)),height=Math.max(1,Math.round(dimensions.height*scale));
        return {...current,imageData,imageUrl:imageData,width,height,posX:Math.round((ENEMY_ARTWORK_SIZE-width)/2),posY:Math.round((ENEMY_ARTWORK_SIZE-height)/2)};
      });
    }catch(err){setError(err instanceof Error?err.message:"Could not load this image.");}
    finally{setReading(false);}
  };
  const pointerDown=(event:ReactPointerEvent<HTMLDivElement>)=>{
    if(!draft||busy)return;
    event.preventDefault();event.currentTarget.setPointerCapture(event.pointerId);
    drag.current={pointerId:event.pointerId,x:event.clientX,y:event.clientY,posX:draft.posX,posY:draft.posY};
  };
  const pointerMove=(event:ReactPointerEvent<HTMLDivElement>)=>{
    const current=drag.current,rect=canvas.current?.getBoundingClientRect();
    if(!current||current.pointerId!==event.pointerId||!rect?.width)return;
    const scale=ENEMY_ARTWORK_SIZE/rect.width;
    update({posX:clamp(current.posX+(event.clientX-current.x)*scale,-400,400),posY:clamp(current.posY+(event.clientY-current.y)*scale,-400,400)});
  };
  const endDrag=(event:ReactPointerEvent<HTMLDivElement>)=>{if(drag.current?.pointerId===event.pointerId)drag.current=null;};
  const preview=draft?[...parts.filter(part=>part.id!==draft.id && !(draft.partType==="closed_eyes"&&part.partType==="eyes")),draft]:parts;
  const original=enemy.originalImageUrl===undefined?enemy.imageUrl:enemy.originalImageUrl;
  return <div role="dialog" aria-modal="true" aria-label={`Enemy Parts: ${enemy.name}`} data-testid="enemy-parts-editor"
    className="fixed inset-0 z-[1100] flex items-start justify-center overflow-y-auto bg-black/80 p-3 sm:p-6">
    <section className="my-auto w-full max-w-xl rounded-2xl border border-amber-700/75 bg-[#071a11] p-4 text-amber-100 shadow-2xl">
      <header className="mb-3 flex items-start justify-between gap-2">
        <div><h3 className="font-fantasy text-lg">Enemy Parts</h3><p className="text-xs text-amber-100/75">{enemy.name} · upload and position transparent layers once for use everywhere.</p></div>
        <button type="button" aria-label="Close enemy parts" onClick={onClose} disabled={busy} className="p-2"><X size={20}/></button>
      </header>
      {query.isLoading?<p>Loading parts…</p>:query.isError?<p role="alert">Could not load enemy parts. <button onClick={()=>void query.refetch()} className={button}>Retry</button></p>:<>
        <label className="mb-3 block text-xs text-amber-100">Artwork faces
          <select aria-label="Enemy artwork faces" data-testid="enemy-parts-facing" value={naturalFacing} disabled={busy||!!draft} onChange={e=>saveFacing.mutate(e.target.value as EnemyFacing)} className={field+" mt-1"}>
            <option value="right">Right facing →</option><option value="left">← Left facing</option>
          </select>
          <span className="mt-1 block text-amber-100/65">Saved for this enemy in every world. Choose the original artwork direction.</span>
        </label>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 text-xs">
          <label className="flex items-center gap-2"><input type="checkbox" checked={guide} onChange={e=>setGuide(e.target.checked)}/> Original image guide</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={animate} onChange={e=>setAnimate(e.target.checked)} disabled={!!draft}/> Preview animation</label>
          {parts.some(part=>part.partType==="open_mouth")&&<button type="button" aria-pressed={mouthOpen} className={button+(mouthOpen?" border-amber-300 bg-amber-900":"")} onClick={()=>setMouthOpen(open=>!open)} disabled={!!draft}>Preview open mouth</button>}
        </div>
        <div ref={canvas} data-testid="enemy-part-canvas" className="relative mx-auto aspect-square w-full max-w-[400px] overflow-hidden rounded-xl border border-emerald-500/45 bg-emerald-950/80" style={{touchAction:draft?"none":undefined}}
          onPointerMove={pointerMove} onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag}>
          <span className="absolute inset-x-0 top-1/2 border-t border-emerald-400/20"/><span className="absolute inset-y-0 left-1/2 border-l border-emerald-400/20"/>
          {guide&&original&&(draft||!parts.length)&&<img src={original} alt="Original alignment guide" draggable={false} className="absolute inset-0 h-full w-full object-contain opacity-25 pointer-events-none"/>}
          <EnemyPartArtwork parts={preview} naturalFacing={naturalFacing} roaming animated={!draft&&animate} mouthOpen={draft ? draft.partType==="open_mouth" : mouthOpen}/>
          {draft?.imageUrl&&<div data-testid="enemy-active-part" className="absolute cursor-grab border-2 border-amber-300 touch-none" style={{...enemyPartRect(draft),touchAction:"none"}} onPointerDown={pointerDown}/>}
          {!preview.some(p=>p.imageUrl)&&!original&&<div className="absolute inset-0 grid place-items-center text-xs text-stone-400 pointer-events-none">Add a body or other part to begin.</div>}
        </div>
        {error&&<p role="alert" className="mt-2 text-sm text-red-300">{error}</p>}
        {draft&&<div className="mt-3 space-y-3 rounded-xl border border-amber-700/50 p-3">
          <div className="flex gap-2">
            <label className="flex-1 text-xs">Part type<select data-testid="enemy-part-type" value={draft.partType} onChange={e=>update({partType:e.target.value})} className={field} disabled={busy}>
              {[...new Set([...ENEMY_PART_TYPES,draft.partType])].map(type=><option key={type} value={type}>{label(type)}</option>)}
            </select></label>
            <label className={button+" self-end cursor-pointer flex items-center gap-1"}><Upload size={15}/>{draft.imageUrl?"Replace":"Upload"}<input data-testid="enemy-part-upload" type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" disabled={busy} onChange={e=>void upload(e.target.files?.[0])}/></label>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {([["posX","X position",-400,400],["posY","Y position",-400,400],["zIndex","Layer",-100,100]] as const).map(([prop,title,min,max])=>
              <label key={prop} className="text-xs">{title}<input aria-label={title} className={field} type="number" min={min} max={max} value={draft[prop]} disabled={busy} onChange={e=>update({[prop]:clamp(Number(e.target.value)||0,min,max)})}/></label>)}
          </div>
          <p className="text-xs text-amber-100/65">Drag the outlined part, or adjust its position and layer. Higher layers appear in front. Upload open eyes over the head with closed eyes already painted on it. Closed and open mouth art are alternate frames.</p>
          <div className="flex justify-end gap-2"><button type="button" className={button} onClick={()=>setDraft(null)} disabled={busy}>Cancel</button><button type="button" className={button+" bg-amber-800"} data-testid="enemy-part-save" disabled={!draft.imageUrl||busy} onClick={()=>save.mutate(draft)}>{save.isPending?"Saving…":"Save Part"}</button></div>
        </div>}
        <div className="mt-4 flex items-center justify-between gap-2"><h4 className="font-bold text-sm">Saved parts ({parts.length}/{ENEMY_PART_LIMIT})</h4><button data-testid="enemy-add-part" className={button} onClick={add} disabled={busy||!!draft||parts.length>=ENEMY_PART_LIMIT}><Plus className="mr-1 inline" size={14}/> Add Enemy Part</button></div>
        <ul className="mt-2 space-y-2">{[...parts].sort((a,b)=>a.zIndex-b.zIndex||a.id.localeCompare(b.id)).map(part=><li key={part.id} className="flex items-center gap-2 rounded-lg border border-amber-800/40 bg-black/20 p-2">
          <img src={part.imageUrl} alt="" className="h-12 w-12 object-contain"/><div className="flex-1"><b className="text-sm">{label(part.partType)}</b><p className="text-[11px] text-stone-400">Layer {part.zIndex}</p></div>
          <button aria-label={`Edit ${label(part.partType)}`} className={button} disabled={busy||!!draft} onClick={()=>{setDraft({...part,posX:clamp(part.posX,-400,400),posY:clamp(part.posY,-400,400),width:clamp(part.width,1,800),height:clamp(part.height,1,800),zIndex:clamp(part.zIndex,-100,100)});setError("");}}><Pencil size={15}/></button>
          <button aria-label={`Remove ${label(part.partType)}`} className={button+" text-red-300"} disabled={busy||!!draft} onClick={()=>{if(window.confirm(`Remove ${label(part.partType)} from ${enemy.name}?`))remove.mutate(part.id);}}><Trash2 size={15}/></button>
        </li>)}</ul>
        {!parts.length&&<p className="mt-2 text-xs text-stone-400">No saved parts. The original image remains in use until parts are added.</p>}
      </>}
    </section>
  </div>;
}
