import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { safeSetPointerCapture } from "@/lib/homeCrossDevice";
import { readWorldArtwork } from "@/lib/worldArtworkUpload";
import { ANIMATED_PLANT_ROOT, ANIMATED_PLANT_LIMIT, ANIMATED_PLANT_LAYER_LIMIT, plantArtworkUrl, initialPlantPlacement, type AnimatedPlant, type PlantLayer } from "@shared/animatedPlants";
import AnimatedPlantArtwork, { plantLayerStyle } from "./AnimatedPlantArtwork";
import SwimEditorButton from "./SwimEditorButton";

const button="min-h-11 rounded-lg border border-[#c9a65e]/60 bg-[#173c2a] px-3 py-2 text-xs font-semibold text-[#f5d98e] disabled:opacity-40";
const field="block w-full rounded-lg border border-[#c9a65e]/50 bg-[#0b2117] px-3 py-2 text-base text-amber-100";
const panel="space-y-3 rounded-xl border border-[#c9a65e]/50 bg-[#10291d] p-3 text-amber-100";
const accept="image/png,image/jpeg,image/webp";
const errorText=(e:unknown)=>e instanceof Error?e.message:"Could not save plant.";
const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value));
const imageAspect=async(data:string)=>{
  const img=new Image();img.src=data;await img.decode();return img.naturalWidth/img.naturalHeight;
};

export default function AnimatedPlantAdminPanel(){
  const list=useQuery<AnimatedPlant[]>({queryKey:[ANIMATED_PLANT_ROOT],queryFn:async()=>(await apiRequest("GET",ANIMATED_PLANT_ROOT)).json()});
  const [plant,setPlant]=useState<AnimatedPlant|null>(null);
  const [creating,setCreating]=useState(false);
  const [name,setName]=useState("");
  const [still,setStill]=useState<string|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const reset=()=>{setCreating(false);setName("");setStill(null);setMessage("");};
  const choose=async(file?:File)=>{
    if(!file)return;
    setBusy(true);setMessage("");
    try{setStill(await readWorldArtwork(file));}catch(e){setMessage(errorText(e));}finally{setBusy(false);}
  };
  const create=async(addParts:boolean)=>{
    if(busy||!still||!name.trim())return;
    setBusy(true);setMessage("");
    try{
      const saved:AnimatedPlant=await (await apiRequest("POST",ANIMATED_PLANT_ROOT,{name:name.trim(),imageData:still})).json();
      reset();void list.refetch();if(addParts)setPlant(saved);
    }catch(e){setMessage(errorText(e));}finally{setBusy(false);}
  };
  const open=async(id:string)=>{
    if(busy)return;setBusy(true);setMessage("");
    try{setPlant(await (await apiRequest("GET",ANIMATED_PLANT_ROOT+"/"+id)).json());}
    catch(e){setMessage(errorText(e));}finally{setBusy(false);}
  };
  const remove=async(p:AnimatedPlant)=>{
    if(busy||!window.confirm("Delete "+p.name+" and its animated layers?"))return;
    setBusy(true);setMessage("");
    try{await apiRequest("DELETE",ANIMATED_PLANT_ROOT+"/"+p.id);await list.refetch();}
    catch(e){setMessage(errorText(e));}finally{setBusy(false);}
  };
  if(plant)return <PlantPartsEditor key={plant.id} initial={plant} onBack={()=>{setPlant(null);void list.refetch();}}/>;
  return <section data-testid="animated-plants-admin" className="space-y-3 text-amber-100">
    <header><h2 className="font-fantasy text-lg text-[#f5d98e]">Animated Plants</h2><p className="text-xs text-amber-100/70">Create layered scenery plants with a gentle, grounded breeze animation.</p></header>
    {message&&<p role="alert" className="text-sm text-red-200">{message}</p>}
    {creating?<section className={panel} data-testid="create-animated-plant">
      <h3 className="font-fantasy text-base">Create Plant</h3>
      <label className="block text-xs">Plant name<input aria-label="Plant name" className={field} value={name} maxLength={80} disabled={busy} onChange={e=>setName(e.target.value)}/></label>
      <label className="block cursor-pointer rounded-lg border border-dashed border-[#c9a65e]/60 p-3 text-center text-sm">Plant Still Image
        <input type="file" aria-label="Plant Still Image" accept={accept} className="sr-only" disabled={busy} onChange={e=>{void choose(e.target.files?.[0]);e.target.value="";}}/>
        {still&&<img src={still} alt="Plant still preview" className="mx-auto mt-2 h-40 max-w-full object-contain" draggable={false}/>}
        <span className="block text-xs text-amber-100/60">The completed still image is your alignment guide and fallback.</span>
      </label>
      <div className="flex flex-wrap gap-2">
        <SwimEditorButton className={button} disabled={busy} onClick={reset}>Cancel</SwimEditorButton>
        <SwimEditorButton className={button+" flex-1"} disabled={busy||!still||!name.trim()} onClick={()=>void create(false)}>Save Plant</SwimEditorButton>
        <SwimEditorButton className={button+" flex-1"} disabled={busy||!still||!name.trim()} onClick={()=>void create(true)}>{busy?"Preparing…":"Add Parts"}</SwimEditorButton>
      </div>
    </section>:<>
      <SwimEditorButton data-testid="create-plant-button" className={button} disabled={busy||(list.data?.length??0)>=ANIMATED_PLANT_LIMIT} onClick={()=>{setCreating(true);setMessage("");}}>+ Create Plant</SwimEditorButton>
      {list.isLoading?<p className="text-xs">Loading plants…</p>:list.isError?<SwimEditorButton className={button} onClick={()=>void list.refetch()}>Retry plants</SwimEditorButton>:
        !list.data?.length?<p className={panel+" text-center text-xs"}>No animated plants yet.</p>:<div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {list.data.map(p=><article key={p.id} className={panel}>
            <div className="flex items-center gap-2"><img src={plantArtworkUrl(p.id)} alt="" loading="lazy" className="h-20 w-20 object-contain"/><div className="min-w-0 flex-1"><strong className="block truncate">{p.name}</strong><span className="text-xs text-amber-100/70">{p.layers.length} layers · {p.layers.length?"Sway animation":"Still"}</span></div></div>
            <div className="flex gap-2"><SwimEditorButton className={button+" flex-1"} disabled={busy} onClick={()=>void open(p.id)}>Add Parts</SwimEditorButton>
              <SwimEditorButton className={button+" border-red-400/60 text-red-200"} disabled={busy} onClick={()=>void remove(p)}>Delete</SwimEditorButton></div>
          </article>)}
        </div>}
    </>}
  </section>;
}

type Draft={layer:PlantLayer;imageData?:string};
function PlantPartsEditor({initial,onBack}:{initial:AnimatedPlant;onBack:()=>void}){
  const [plant,setPlant]=useState(initial);
  const [draft,setDraft]=useState<Draft|null>(null);
  const [busy,setBusy]=useState(false);
  const [guide,setGuide]=useState(true);
  const [animate,setAnimate]=useState(true);
  const [message,setMessage]=useState("");
  const canvas=useRef<HTMLDivElement>(null);
  const gesture=useRef<{id:number;x:number;y:number;startX:number;startY:number}|null>(null);
  const url=ANIMATED_PLANT_ROOT+"/"+plant.id+"/layers";
  const preview=draft?[...plant.layers.filter(l=>l.id!==draft.layer.id),draft.layer]:plant.layers;
  // While editing an existing layer, keep its real stack index in the guide.
  const ordered=draft&&draft.layer.id!=="draft"?plant.layers.map(l=>l.id===draft.layer.id?draft.layer:l):preview;
  const patch=(changes:Partial<PlantLayer>)=>setDraft(d=>d?{...d,layer:{...d.layer,...changes}}:d);
  const choose=async(file?:File)=>{
    if(!file)return;
    setBusy(true);setMessage("");
    try{
      const imageData=await readWorldArtwork(file);
      const aspect=await imageAspect(imageData);
      const placement=initialPlantPlacement(plant.aspect,aspect);
      setDraft({imageData,layer:{id:"draft",...placement}});
    }catch(e){setMessage(errorText(e));}finally{setBusy(false);}
  };
  const save=async(layers:PlantLayer[],newLayer?:Draft)=>{
    if(busy)return;
    setBusy(true);setMessage("");
    try{
      const method=newLayer?"POST":"PUT";
      const body=newLayer?{revision:plant.revision,placement:newLayer.layer,imageData:newLayer.imageData}:{revision:plant.revision,layers};
      const saved:AnimatedPlant=await (await apiRequest(method,url,body)).json();
      setPlant(saved);setDraft(null);
    }catch(e){setMessage(errorText(e));}finally{setBusy(false);}
  };
  const moveLayer=(index:number,step:number)=>{
    const target=index+step;if(target<0||target>=plant.layers.length)return;
    const layers=[...plant.layers];[layers[index],layers[target]]=[layers[target],layers[index]];void save(layers);
  };
  const start=(event:ReactPointerEvent<HTMLDivElement>)=>{
    if(!draft||busy||(draft.layer.id==="draft"&&!draft.imageData)||!event.isPrimary||event.button!==0)return;
    event.preventDefault();gesture.current={id:event.pointerId,x:event.clientX,y:event.clientY,startX:draft.layer.x,startY:draft.layer.y};
    safeSetPointerCapture(event.currentTarget,event.pointerId);
  };
  const move=(event:ReactPointerEvent<HTMLDivElement>)=>{
    const g=gesture.current,r=canvas.current?.getBoundingClientRect();
    if(!g||g.id!==event.pointerId||!r?.width||!r.height)return;
    patch({x:clamp(g.startX+(event.clientX-g.x)/r.width,0,1),y:clamp(g.startY+(event.clientY-g.y)/r.height,0,1)});
  };
  const end=(event:ReactPointerEvent<HTMLDivElement>)=>{if(gesture.current?.id===event.pointerId)gesture.current=null;};
  const scale=(multiplier:number)=>{
    if(!draft)return;const {width,height}=draft.layer;
    const factor=clamp(multiplier,Math.max(.01/width,.01/height),Math.min(2/width,2/height));patch({width:width*factor,height:height*factor});
  };
  return <section data-testid="plant-parts-editor" className={panel}>
    <header className="flex items-start justify-between gap-2"><div><h2 className="font-fantasy text-lg">Add Parts</h2><p className="text-xs">{plant.name} · upload layers from back to front.</p></div><SwimEditorButton className={button} disabled={busy} onClick={()=>{if(!draft||window.confirm("Discard the unsaved layer?"))onBack();}}>Done</SwimEditorButton></header>
    <div className="flex flex-wrap gap-3 text-xs"><label className="flex items-center gap-1"><input type="checkbox" checked={guide} onChange={e=>setGuide(e.target.checked)}/> Still image guide</label>
      <label className="flex items-center gap-1"><input type="checkbox" checked={animate} disabled={!!draft} onChange={e=>setAnimate(e.target.checked)}/> Preview sway</label></div>
    <div ref={canvas} data-testid="plant-layer-canvas" className="relative mx-auto w-full max-w-[400px] overflow-hidden rounded-lg border border-emerald-400/30 bg-[#071d14]" style={{aspectRatio:plant.aspect,maxWidth:Math.max(80,Math.min(400,plant.aspect*400)),touchAction:draft?"none":undefined}}
      onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
      <AnimatedPlantArtwork plant={plant} layers={ordered.filter(layer=>layer.id!=="draft"||!!draft?.imageData)} animated={!draft&&animate} draftUrl={draft?.imageData} guide={!!draft&&guide}/>
      <span className="pointer-events-none absolute inset-x-0 bottom-0 border-b border-dashed border-amber-200/60"/>
      {draft&&(draft.layer.id!=="draft"||draft.imageData)&&<div data-testid="plant-active-layer" className="absolute cursor-grab touch-none border-2 border-amber-200" style={plantLayerStyle(draft.layer)} onPointerDown={start}/>}
    </div>
    {message&&<p role="alert" className="text-sm text-red-200">{message}</p>}
    {draft?<section className={panel}>
      <h3 className="font-semibold">{draft.layer.id==="draft"?"Add Layer":"Adjust Layer"}</h3>
      {draft.layer.id==="draft"&&<label className="block cursor-pointer rounded-lg border border-dashed border-[#c9a65e]/60 p-3 text-center text-sm">{draft.imageData?"Replace Layer Image":"Upload Layer Image"}
        <input type="file" aria-label="Upload Layer Image" accept={accept} className="sr-only" disabled={busy} onChange={e=>{void choose(e.target.files?.[0]);e.target.value="";}}/></label>}
      <p className="text-xs text-amber-100/70">Transparent PNG or WebP layers work best. Drag into place against the still image; the last saved layer appears in front.</p>
      <div className="flex gap-2">
        <SwimEditorButton className={button+" flex-1"} disabled={busy} onClick={()=>scale(.90)}>Size −</SwimEditorButton>
        <SwimEditorButton className={button+" flex-1"} disabled={busy} onClick={()=>scale(1.10)}>Size +</SwimEditorButton>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {(["x","y"] as const).map(axis=><label key={axis} className="text-xs">{axis.toUpperCase()} position<input className={field} type="number" min={0} max={100} value={Math.round(draft.layer[axis]*100)} onChange={e=>patch({[axis]:clamp(Number(e.target.value)/100,0,1)})} disabled={busy}/></label>)}
      </div>
      <div className="flex gap-2"><SwimEditorButton className={button} disabled={busy} onClick={()=>setDraft(null)}>Cancel</SwimEditorButton>
        <SwimEditorButton className={button+" flex-1"} disabled={busy||(draft.layer.id==="draft"&&!draft.imageData)} onClick={()=>void save(ordered,draft.layer.id==="draft"?draft:undefined)}>{busy?"Saving…":"Save Layer"}</SwimEditorButton></div>
    </section>:<SwimEditorButton data-testid="add-plant-layer" className={button+" w-full"} disabled={busy||plant.layers.length>=ANIMATED_PLANT_LAYER_LIMIT} onClick={()=>{setDraft({layer:{id:"draft",x:.5,y:.5,width:1,height:1}});setMessage("");}}>+ Add Layer</SwimEditorButton>}
    <h3 className="font-semibold text-sm">Layers ({plant.layers.length}/{ANIMATED_PLANT_LAYER_LIMIT}) · back → front</h3>
    {plant.layers.map((layer,i)=><article key={layer.id} data-testid="saved-plant-layer" className="rounded-lg border border-[#c9a65e]/35 p-2">
      <div className="flex items-center gap-2"><img src={plantArtworkUrl(plant.id,layer.id)} alt="" className="h-12 w-12 object-contain"/><strong className="flex-1 text-sm">Layer {i+1} {i===0?"· Back":i===plant.layers.length-1?"· Front":""}</strong>
        <SwimEditorButton className={button} disabled={busy||!!draft} onClick={()=>setDraft({layer})}>Edit</SwimEditorButton></div>
      <div className="mt-1 flex gap-1"><SwimEditorButton aria-label={"Move layer "+(i+1)+" back"} className={button+" flex-1"} disabled={busy||!!draft||i===0} onClick={()=>moveLayer(i,-1)}>← Back</SwimEditorButton>
        <SwimEditorButton aria-label={"Move layer "+(i+1)+" forward"} className={button+" flex-1"} disabled={busy||!!draft||i===plant.layers.length-1} onClick={()=>moveLayer(i,1)}>Front →</SwimEditorButton>
        <SwimEditorButton className={button+" text-red-200"} disabled={busy||!!draft} onClick={()=>{if(window.confirm("Remove this plant layer?"))void save(plant.layers.filter(l=>l.id!==layer.id));}}>Remove</SwimEditorButton></div>
    </article>)}
    {!plant.layers.length&&<p className="text-xs text-amber-100/70">The still image remains visible until you add the first layer.</p>}
  </section>;
}
