import {useRef,useState,useEffect,type PointerEvent as ReactPointerEvent} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {apiRequest} from "@/lib/queryClient";
import {safeSetPointerCapture} from "@/lib/homeCrossDevice";
import {sceneryArtworkUrl,sceneryRoot,type AnimatedScenery} from "@shared/animatedInsects";
import {ROAM_AREA_LIMIT,ROAM_CREATURE_LIMIT,type RoamArea,type RoamKind,type RoamPayload,type RoamScope} from "@shared/sceneRoam";
import SceneRoamArtwork from "./SceneRoamArtwork";

const button="min-h-10 rounded-lg border border-[#c9a65e]/60 bg-[#153c2a] px-3 py-2 text-xs font-semibold text-[#f5d98e] disabled:opacity-40";
type Props={scope:RoamScope;sceneId:string;imageUrl?:string|null;aspect?:number;disabled?:boolean;initialMode?:"area"|"bird"|"insect"};
export default function SceneRoamEditor({scope,sceneId,imageUrl,aspect=1,disabled=false,initialMode}:Props){
  const root="/api/admin/scene-roam/"+scope+"/"+sceneId;
  const queryClient=useQueryClient();
  const scene=useQuery<RoamPayload>({queryKey:[root],queryFn:async()=>(await apiRequest("GET",root)).json(),enabled:!!sceneId,staleTime:0});
  const [mode,setMode]=useState<"area"|"bird"|"insect"|null>(initialMode??null);
  const [selected,setSelected]=useState<string|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [quantity,setQuantity]=useState(1);
  const [draftGeometry,setDraftGeometry]=useState<{x:number;y:number;width:number;height:number}|null>(null);
  useEffect(()=>{setDraftGeometry(null);},[selected]);
  const [drawing,setDrawing]=useState<{id:number;startX:number;startY:number;x:number;y:number}|null>(null);
  const surface=useRef<HTMLDivElement>(null);
  const catalogKind:RoamKind=mode==="bird"?"bird":"insect";
  const catalog=useQuery<AnimatedScenery[]>({queryKey:[sceneryRoot(catalogKind)],queryFn:async()=>(await apiRequest("GET",sceneryRoot(catalogKind))).json(),enabled:mode==="bird"||mode==="insect"});
  const areas=scene.data?.areas??[];
  const active=areas.find(a=>a.id===selected)??(areas.length===1?areas[0]:null);
  const count=areas.reduce((n,a)=>n+a.creatures.length,0);
  const geometry=draftGeometry??active;
  const point=(e:ReactPointerEvent<HTMLDivElement>)=>{
    const r=surface.current?.getBoundingClientRect();
    if(!r?.width||!r.height)return {x:0,y:0};
    return {x:Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),y:Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))};
  };
  const save=async(next:RoamArea[])=>{
    if(!scene.data||busy||disabled)return false;
    setBusy(true);setMessage("");
    try{
      const updated:RoamPayload=await (await apiRequest("PUT",root,{revision:scene.data.revision,areas:next})).json();
      queryClient.setQueryData([root],updated);
      await queryClient.invalidateQueries({queryKey:["/api/scene-roam/"+scope+"/"+sceneId]});
      return true;
    }catch(e){setMessage(e instanceof Error?e.message:"Could not save roam areas.");await scene.refetch();return false;}
    finally{setBusy(false);}
  };
  const start=(e:ReactPointerEvent<HTMLDivElement>)=>{
    if(mode!=="area"||busy||disabled||!e.isPrimary||e.button!==0)return;
    e.preventDefault();e.stopPropagation();const q=point(e);
    setDrawing({id:e.pointerId,startX:q.x,startY:q.y,x:q.x,y:q.y});
    safeSetPointerCapture(e.currentTarget,e.pointerId);
  };
  const move=(e:ReactPointerEvent<HTMLDivElement>)=>{
    if(!drawing||e.pointerId!==drawing.id)return;
    e.stopPropagation();const q=point(e);setDrawing(d=>d?{...d,x:q.x,y:q.y}:d);
  };
  const end=(e:ReactPointerEvent<HTMLDivElement>)=>{
    if(!drawing||e.pointerId!==drawing.id)return;
    e.stopPropagation();const q=point(e),x=Math.min(drawing.startX,q.x),y=Math.min(drawing.startY,q.y),width=Math.abs(q.x-drawing.startX),height=Math.abs(q.y-drawing.startY);
    setDrawing(null);
    if(width<.05||height<.05){setMessage("Drag across the preview to outline a roam area at least 5% wide and high.");return;}
    const id=crypto.randomUUID();
    void save([...areas,{id,x,y,width,height,creatures:[]}]).then(ok=>{if(ok){setSelected(id);setMode(null);setMessage("Roam area created. Add a bird or insect.");}});
  };
  const add=async(kind:RoamKind,assetId:string)=>{
    const area=active;
    if(!area){setMessage("Create or select a roam area first.");return;}
    if(count>=ROAM_CREATURE_LIMIT){setMessage("Roaming creature limit reached.");return;}
    const copies=Array.from({length:Math.min(quantity,ROAM_CREATURE_LIMIT-count)},()=>({id:crypto.randomUUID(),kind,assetId,size:25,speed:1}));
    if(await save(areas.map(a=>a.id===area.id?{...a,creatures:[...a.creatures,...copies]}:a)))setMessage("Added "+copies.length+" "+kind+(copies.length===1?"":"s")+" to the selected roam area.");
  };
  const changeCreature=(areaId:string,id:string,changes:Partial<RoamArea["creatures"][number]>)=>
    void save(areas.map(a=>a.id===areaId?{...a,creatures:a.creatures.map(c=>c.id===id?{...c,...changes}:c)}:a));
  const updateGeometry=(changes:Partial<Pick<RoamArea,"x"|"y"|"width"|"height">>)=>{
    if(!active)return;
    const next={...(geometry??active),...changes};
    next.width=Math.max(.05,Math.min(next.width,1-next.x));next.height=Math.max(.05,Math.min(next.height,1-next.y));
    setDraftGeometry(next);
  };
  const draft=drawing?{x:Math.min(drawing.startX,drawing.x),y:Math.min(drawing.startY,drawing.y),width:Math.abs(drawing.x-drawing.startX),height:Math.abs(drawing.y-drawing.startY)}:null;
  return <section data-testid={"scene-roam-editor-"+scope} className="space-y-2 rounded-xl border border-[#b99a4c]/55 bg-[#10291d] p-3 text-amber-100">
    <strong className="block text-sm text-[#f5d98e]">Birds, Insects &amp; Roam Areas</strong>
    <p className="text-xs text-amber-100/75">Define areas on this scene, then add saved creatures. Fish swim areas are separate and unchanged.</p>
    <div className="grid grid-cols-3 gap-1">
      <button type="button" className={button} disabled={disabled||busy||scene.isLoading} aria-pressed={mode==="bird"} onClick={()=>setMode(mode==="bird"?null:"bird")}>Add Bird</button>
      <button type="button" className={button} disabled={disabled||busy||scene.isLoading} aria-pressed={mode==="insect"} onClick={()=>setMode(mode==="insect"?null:"insect")}>Add Insect</button>
      <button type="button" className={button} disabled={disabled||busy||areas.length>=ROAM_AREA_LIMIT||scene.isLoading} aria-pressed={mode==="area"} onClick={()=>setMode(mode==="area"?null:"area")}>Create Roam Area</button>
    </div>
    {scene.isError&&<button className={button} onClick={()=>void scene.refetch()}>Retry loading roam areas</button>}
    {message&&<p role="status" className="rounded bg-black/40 p-2 text-xs">{message}</p>}
    <div ref={surface} data-testid="roam-editor-surface" className="relative mx-auto w-full max-w-[360px] overflow-hidden rounded border border-amber-400/50 bg-[#1a3928]"
      style={{aspectRatio:Math.max(.35,Math.min(3,aspect)),touchAction:mode==="area"?"none":"auto"}}
      onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={()=>setDrawing(null)} onLostPointerCapture={()=>setDrawing(null)}>
      {imageUrl&&<img src={imageUrl} alt="Scene preview" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full object-fill"/>}
      {scene.data&&<SceneRoamArtwork scope={scope} sceneId={sceneId} admin data={scene.data}/>}
      {areas.map((area,i)=><button key={area.id} type="button" aria-label={"Select roam area "+(i+1)}
        className={"absolute border-2 border-dashed "+(active?.id===area.id?"border-amber-200":"border-cyan-200/60")}
        style={{left:((active?.id===area.id&&draftGeometry?draftGeometry.x:area.x)*100)+"%",top:((active?.id===area.id&&draftGeometry?draftGeometry.y:area.y)*100)+"%",width:((active?.id===area.id&&draftGeometry?draftGeometry.width:area.width)*100)+"%",height:((active?.id===area.id&&draftGeometry?draftGeometry.height:area.height)*100)+"%",background:"rgba(32,95,87,.09)",pointerEvents:mode==="area"?"none":"auto"}}
        onClick={()=>setSelected(area.id)} />)}
      {draft&&<div className="pointer-events-none absolute border-2 border-dashed border-amber-300 bg-amber-200/10" style={{left:draft.x*100+"%",top:draft.y*100+"%",width:draft.width*100+"%",height:draft.height*100+"%"}}/>}
    </div>
    {mode==="area"&&<p className="text-xs">Drag a rectangle across the preview to create a new roam area.</p>}
    {(mode==="bird"||mode==="insect")&&<div className="space-y-2">
      <p className="text-xs">{active?"Adding to selected roam area.":"Select an area above first, or create one."}</p>
      <label className="flex items-center gap-2 text-xs">Quantity <input aria-label="Roaming creature quantity" type="number" min={1} max={Math.max(1,Math.min(12,ROAM_CREATURE_LIMIT-count))} className="w-20 rounded border border-amber-400/40 bg-[#122a20] p-2 text-base text-amber-100"
        disabled={busy||count>=ROAM_CREATURE_LIMIT} value={Math.min(quantity,Math.max(1,ROAM_CREATURE_LIMIT-count))} onChange={e=>setQuantity(Math.max(1,Math.min(12,ROAM_CREATURE_LIMIT-count,Number(e.target.value)||1)))}/></label>
      {catalog.isLoading?<p className="text-xs">Loading {mode}s…</p>:catalog.isError?<button className={button} onClick={()=>void catalog.refetch()}>Retry catalog</button>:
        <div className="grid max-h-40 grid-cols-2 gap-2 overflow-y-auto">{catalog.data?.map(asset=><button type="button" key={asset.id}
          className={button+" flex flex-col items-center"} disabled={busy||!active||count>=ROAM_CREATURE_LIMIT}
          onClick={()=>void add(catalogKind,asset.id)}><img src={sceneryArtworkUrl(mode,asset.id)} alt="" className="h-12 w-12 object-contain"/><span className="truncate max-w-full">{asset.name}</span></button>)}
        {!catalog.data?.length&&<p className="col-span-2 text-xs">Create {mode}s in Admin Realm → Add Character first.</p>}</div>}
    </div>}
    {active&&geometry&&<div className="space-y-2 rounded border border-amber-400/40 p-2 text-xs">
      <strong>Edit selected roam area</strong>
      <div className="grid grid-cols-2 gap-2">{(["x","y","width","height"] as const).map(axis=><label key={axis} className="space-y-1">{axis==="x"?"Left":axis==="y"?"Top":axis==="width"?"Width":"Height"} (%)
        <input className="block w-full rounded bg-[#183b28] p-2 text-base text-amber-100" aria-label={"Roam "+axis} type="number" min={0} max={100} value={Math.round(geometry[axis]*100)} disabled={busy} onChange={e=>updateGeometry({[axis]:Math.max(axis==="x"||axis==="y"?0:.05,Math.min(1,Number(e.target.value)/100))})}/></label>)}</div>
      {draftGeometry&&<div className="flex gap-2"><button className={button} onClick={()=>setDraftGeometry(null)} disabled={busy}>Discard Bounds</button><button className={button} disabled={busy} onClick={()=>{void save(areas.map(a=>a.id===active.id?{...a,x:geometry.x,y:geometry.y,width:geometry.width,height:geometry.height}:a)).then(ok=>{if(ok)setDraftGeometry(null);});}}>Save Bounds</button></div>}
    </div>}
    {areas.map((area,i)=><div key={area.id} className="rounded border border-amber-300/30 p-2 text-xs">
      <div className="flex items-center gap-2"><button className={button+" flex-1 text-left"} aria-pressed={active?.id===area.id} onClick={()=>setSelected(area.id)}>Roam Area {i+1} · {area.creatures.length} creatures</button>
        <button type="button" className={button+" text-red-200"} disabled={busy} onClick={()=>{if(window.confirm("Remove this roam area and its creatures?"))void save(areas.filter(a=>a.id!==area.id)).then(ok=>{if(ok)setSelected(null);});}}>Remove</button></div>
      {active?.id===area.id&&area.creatures.map(c=><div key={c.id} className="mt-2 space-y-1 rounded bg-black/25 p-2">
        <div className="flex items-center justify-between"><span>{c.kind==="bird"?"Bird":"Insect"} · {scene.data?.catalog[c.kind+":"+c.assetId]?.name??"Missing catalog asset"}</span>
          <button type="button" className={button} disabled={busy} onClick={()=>void save(areas.map(a=>a.id===area.id?{...a,creatures:a.creatures.filter(v=>v.id!==c.id)}:a))}>Remove</button></div>
        <label className="flex items-center gap-2">Size <input aria-label="Creature size" type="range" min={5} max={40} value={c.size} disabled={busy} onChange={e=>changeCreature(area.id,c.id,{size:Number(e.target.value)})}/><span>{c.size}%</span></label>
        <label className="flex items-center gap-2">Speed <input aria-label="Creature speed" type="range" min={.3} max={3} step={.1} value={c.speed} disabled={busy} onChange={e=>changeCreature(area.id,c.id,{speed:Number(e.target.value)})}/><span>{c.speed.toFixed(1)}×</span></label>
      </div>)}
    </div>)}
    <p className="text-xs opacity-70">Changes save immediately. Area boundaries and creature sizes are relative to the artwork on every device.</p>
  </section>;
}
