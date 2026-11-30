import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { safeSetPointerCapture } from "@/lib/homeCrossDevice";
import { readWorldArtwork } from "@/lib/worldArtworkUpload";
import { ANIMATED_PLANT_LIMIT, ANIMATED_PLANT_LAYER_LIMIT, initialPlantPlacement } from "@shared/animatedPlants";
import { INSECT_PARTS, INSECT_PART_LABELS, insectVariant, insectLayerView, insectPartOptions, type InsectVariant, type InsectView, BIRD_FRONT_PARTS, BIRD_SIDE_PARTS, birdPartOptions, birdEditorLayers, mergeBirdEditorLayers, BIRD_PART_LABELS, initialBirdAttachment, isBirdPart, type BirdView, initialInsectAttachment, sceneryRoot, sceneryArtworkUrl, isInsectPart, type SceneryKind, type AnimatedScenery, type SceneryLayer } from "@shared/animatedInsects";
import AnimatedInsectArtwork from "./AnimatedInsectArtwork";
import AnimatedBirdArtwork from "./AnimatedBirdArtwork";
import AnimatedPlantArtwork, { plantLayerStyle } from "./AnimatedPlantArtwork";
import SwimEditorButton from "./SwimEditorButton";
import ArtworkJointHandle from "./ArtworkJointHandle";
import { jointAt, jointPoint, jointParents, resolvedJointLayers } from "@shared/artworkJoints";

const button="min-h-11 rounded-lg border border-[#c9a65e]/60 bg-[#173c2a] px-3 py-2 text-xs font-semibold text-[#f5d98e] disabled:opacity-40";
const field="block w-full rounded-lg border border-[#c9a65e]/50 bg-[#0b2117] px-3 py-2 text-base text-amber-100";
const panel="space-y-3 rounded-xl border border-[#c9a65e]/50 bg-[#10291d] p-3 text-amber-100";
const accept="image/png,image/jpeg,image/webp";
const errorText=(e:unknown)=>e instanceof Error?e.message:"Could not save animated artwork.";
const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value));
const imageAspect=async(data:string)=>{
  const img=new Image();img.src=data;await img.decode();return img.naturalWidth/img.naturalHeight;
};

export default function AnimatedPlantAdminPanel({kind="plant"}:{kind?:SceneryKind}){
  const insect=kind==="insect",bird=kind==="bird",root=sceneryRoot(kind),label=bird?"Bird":insect?"Insect":"Plant";
  const artworkUrl=(id:string,layer?:string)=>sceneryArtworkUrl(kind,id,layer);
  const list=useQuery<AnimatedScenery[]>({queryKey:[root],queryFn:async()=>(await apiRequest("GET",root)).json()});
  const [plant,setPlant]=useState<AnimatedScenery|null>(null);
  const [creating,setCreating]=useState(false);
  const [createInsectVariant,setCreateInsectVariant]=useState<InsectVariant>("ground");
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
      const saved:AnimatedScenery=await (await apiRequest("POST",root,{name:name.trim(),imageData:still,...(insect?{variant:createInsectVariant}:{})})).json();
      reset();void list.refetch();if(addParts)setPlant(saved);
    }catch(e){setMessage(errorText(e));}finally{setBusy(false);}
  };
  const open=async(id:string)=>{
    if(busy)return;setBusy(true);setMessage("");
    try{setPlant(await (await apiRequest("GET",root+"/"+id)).json());}
    catch(e){setMessage(errorText(e));}finally{setBusy(false);}
  };
  const remove=async(p:AnimatedScenery)=>{
    if(busy||!window.confirm("Delete "+p.name+" and its animated layers?"))return;
    setBusy(true);setMessage("");
    try{await apiRequest("DELETE",root+"/"+p.id);await list.refetch();}
    catch(e){setMessage(errorText(e));}finally{setBusy(false);}
  };
  if(plant)return <PlantPartsEditor key={plant.id} kind={kind} initial={plant} onBack={()=>{setPlant(null);void list.refetch();}}/>;
  return <section data-testid={bird?"birds-admin":insect?"insects-admin":"animated-plants-admin"} className="space-y-3 text-amber-100">
    <header><h2 className="font-fantasy text-lg text-[#f5d98e]">{bird?"Birds":insect?"Insects":"Animated Plants"}</h2><p className="text-xs text-amber-100/70">{bird?"Create separate front-facing and side-flying bird animations with blinking eyes and alternate wing poses.":insect?"Create regular wingless insects or flying insects, with separate front-facing and side-facing parts.":"Create layered scenery plants with a gentle, grounded breeze animation."}</p></header>
    {message&&<p role="alert" className="text-sm text-red-200">{message}</p>}
    {creating?<section className={panel} data-testid={bird?"create-animated-bird":insect?"create-animated-insect":"create-animated-plant"}>
      <h3 className="font-fantasy text-base">{bird?"Add Bird":insect?createInsectVariant==="flying"?"Add Flying Insect":"Add Insect":"Create Plant"}</h3>
      <label className="block text-xs">{label} name<input aria-label={label+" name"} className={field} value={name} maxLength={80} disabled={busy} onChange={e=>setName(e.target.value)}/></label>
      <label className="block cursor-pointer rounded-lg border border-dashed border-[#c9a65e]/60 p-3 text-center text-sm">{label} Still Image
        <input type="file" aria-label={label+" Still Image"} accept={accept} className="sr-only" disabled={busy} onChange={e=>{void choose(e.target.files?.[0]);e.target.value="";}}/>
        {still&&<img src={still} alt={label+" still preview"} className="mx-auto mt-2 h-40 max-w-full object-contain" draggable={false}/>}
        <span className="block text-xs text-amber-100/60">The completed still image is your alignment guide and fallback.</span>
      </label>
      <div className="flex flex-wrap gap-2">
        <SwimEditorButton className={button} disabled={busy} onClick={reset}>Cancel</SwimEditorButton>
        <SwimEditorButton className={button+" flex-1"} disabled={busy||!still||!name.trim()} onClick={()=>void create(false)}>Save {label}</SwimEditorButton>
        <SwimEditorButton className={button+" flex-1"} disabled={busy||!still||!name.trim()} onClick={()=>void create(true)}>{busy?"Preparing…":"Add Parts"}</SwimEditorButton>
      </div>
    </section>:<>
      <div className="flex flex-wrap gap-2">
        <SwimEditorButton data-testid={bird?"add-birds-button":insect?"add-insects-button":"create-plant-button"} className={button} disabled={busy||(list.data?.length??0)>=ANIMATED_PLANT_LIMIT} onClick={()=>{setCreateInsectVariant("ground");setCreating(true);setMessage("");}}>{bird?"+ Add Bird":insect?"+ Add Insects":"+ Create Plant"}</SwimEditorButton>
        {insect&&<SwimEditorButton data-testid="add-flying-insect-button" className={button} disabled={busy||(list.data?.length??0)>=ANIMATED_PLANT_LIMIT} onClick={()=>{setCreateInsectVariant("flying");setCreating(true);setMessage("");}}>+ Add Flying Insect</SwimEditorButton>}
      </div>
      {list.isLoading?<p className="text-xs">Loading {kind}s…</p>:list.isError?<SwimEditorButton className={button} onClick={()=>void list.refetch()}>Retry {kind}s</SwimEditorButton>:
        !list.data?.length?<p className={panel+" text-center text-xs"}>No animated {kind}s yet.</p>:<div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {list.data.map(p=><article key={p.id} className={panel}>
            <div className="flex items-center gap-2"><img src={artworkUrl(p.id)} alt="" loading="lazy" className="h-20 w-20 object-contain"/><div className="min-w-0 flex-1"><strong className="block truncate">{p.name}</strong><span className="text-xs text-amber-100/70">{p.layers.length} layers · {p.layers.length?(bird?"Wing / tail / eye motion":insect?(insectVariant(p)==="flying"?"Flying · wing / antenna motion":"Wingless · antenna motion"):"Sway animation"):"Still"}</span></div></div>
            <div className="flex gap-2"><SwimEditorButton className={button+" flex-1"} disabled={busy} onClick={()=>void open(p.id)}>Add Parts</SwimEditorButton>
              <SwimEditorButton className={button+" border-red-400/60 text-red-200"} disabled={busy} onClick={()=>void remove(p)}>Delete</SwimEditorButton></div>
          </article>)}
        </div>}
    </>}
  </section>;
}

type Draft={layer:SceneryLayer;imageData?:string};
function PlantPartsEditor({initial,onBack,kind}:{initial:AnimatedScenery;onBack:()=>void;kind:SceneryKind}){
  const insect=kind==="insect",bird=kind==="bird",structured=insect||bird,root=sceneryRoot(kind),limit=bird?BIRD_FRONT_PARTS.length+BIRD_SIDE_PARTS.length:insect?INSECT_PARTS.length:ANIMATED_PLANT_LAYER_LIMIT;
  const artworkUrl=(id:string,layer?:string)=>sceneryArtworkUrl(kind,id,layer);
  const [plant,setPlant]=useState(initial);
  const [birdView,setBirdView]=useState<BirdView>("front");
  const [insectView,setInsectView]=useState<InsectView>("front");
  const insectType=insect?insectVariant(plant):"ground";
  const activeView=bird?birdView:insect?insectView:"front";
  const [birdPreviewPose,setBirdPreviewPose]=useState<"up"|"down">("down");
  const [birdFrontMotion,setBirdFrontMotion]=useState<"idle"|"flight">("idle");
  const [birdPreviewEyes,setBirdPreviewEyes]=useState<"open"|"closed">("open");
  const [draft,setDraft]=useState<Draft|null>(null);
  const [moveJoint,setMoveJoint]=useState(false);
  useEffect(()=>setMoveJoint(false),[draft?.layer.id,draft?.layer.part,activeView]);
  const [busy,setBusy]=useState(false);
  const [guide,setGuide]=useState(true);
  const [animate,setAnimate]=useState(!bird);
  // Changing flight/idle/static or viewing side artwork starts a fresh
  // preview timeline, so no old pose animation can retain a transform.
  const birdMotion=birdView==="side"?"flight":birdFrontMotion;
  const birdPreviewKey=birdView+":"+(!draft&&animate?birdMotion:"static");
  const [message,setMessage]=useState("");
  const canvas=useRef<HTMLDivElement>(null);
  const gesture=useRef<{id:number;x:number;y:number;startX:number;startY:number}|null>(null);
  const url=root+"/"+plant.id+"/layers";
  const viewLayers=bird?birdEditorLayers(plant.layers,birdView):insect?plant.layers.filter(layer=>insectLayerView(layer)===insectView):plant.layers;
  const preview=draft?[...viewLayers.filter(l=>l.id!==draft.layer.id),draft.layer]:viewLayers;
  // Keep the other view and its saved artwork untouched while editing one pose set.
  const ordered=draft&&draft.layer.id!=="draft"?viewLayers.map(l=>l.id===draft.layer.id?draft.layer:l):preview;
  const allOrdered=bird?mergeBirdEditorLayers(plant.layers,birdView,ordered):insect?[...plant.layers.filter(layer=>insectLayerView(layer)!==insectView),...ordered]:ordered;
  const resolved=resolvedJointLayers(ordered);
  const activeLayer=resolved.find(l=>l.id===draft?.layer.id);
  const parentLayer=resolved.find(l=>l.id===activeLayer?.jointParentId);
  const candidates=activeLayer?jointParents(activeLayer,resolved):[];
  const patch=(changes:Partial<SceneryLayer>)=>setDraft(d=>{
    if(!d)return d;
    const next={...d.layer,...changes};
    if(parentLayer&&activeLayer&&changes.pivotX===undefined&&(changes.x!==undefined||changes.y!==undefined)){
      const positioned={...activeLayer,...changes};
      return {...d,layer:{...next,x:positioned.x,y:positioned.y,...jointAt(positioned,jointPoint(positioned),parentLayer)}};
    }
    return {...d,layer:next};
  });
  const choose=async(file?:File)=>{
    if(!file)return;
    setBusy(true);setMessage("");
    try{
      const imageData=await readWorldArtwork(file);
      const aspect=await imageAspect(imageData);
      const placement=initialPlantPlacement(plant.aspect,aspect);
      setDraft(d=>d?{imageData,layer:{id:"draft",...placement,...(bird&&isBirdPart(d.layer.part)?initialBirdAttachment(d.layer.part,placement,birdView):insect&&d.layer.part?initialInsectAttachment(d.layer.part as typeof INSECT_PARTS[number],placement,insectView):{})}}:d);
    }catch(e){setMessage(errorText(e));}finally{setBusy(false);}
  };
  const save=async(layers:SceneryLayer[],newLayer?:Draft)=>{
    if(busy)return;
    setBusy(true);setMessage("");
    try{
      const method=newLayer?"POST":"PUT";
      const body=newLayer?{revision:plant.revision,placement:newLayer.layer,imageData:newLayer.imageData}:{revision:plant.revision,layers};
      const saved:AnimatedScenery=await (await apiRequest(method,url,body)).json();
      setPlant(saved);setDraft(null);
    }catch(e){setMessage(errorText(e));}finally{setBusy(false);}
  };
  const moveLayer=(index:number,step:number)=>{
    const target=index+step;if(target<0||target>=viewLayers.length)return;
    const reordered=[...viewLayers];[reordered[index],reordered[target]]=[reordered[target],reordered[index]];
    void save(bird?mergeBirdEditorLayers(plant.layers,birdView,reordered):insect?[...plant.layers.filter(layer=>insectLayerView(layer)!==insectView),...reordered]:reordered);
  };
  const start=(event:ReactPointerEvent<HTMLDivElement>)=>{
    if(moveJoint||!draft||busy||(draft.layer.id==="draft"&&!draft.imageData)||!event.isPrimary||event.button!==0)return;
    event.preventDefault();gesture.current={id:event.pointerId,x:event.clientX,y:event.clientY,startX:activeLayer?.x??draft.layer.x,startY:activeLayer?.y??draft.layer.y};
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
  const missingParts=insectPartOptions(insectType,insectView).filter(part=>!viewLayers.some(layer=>layer.part===part));
  const missingBirdParts=birdPartOptions(birdView).filter(part=>!viewLayers.some(layer=>layer.part===part));
  const uploadLayer=()=>{
    const placement={x:.5,y:.5,width:1,height:1};
    setDraft({layer:{id:"draft",...placement,...(bird&&missingBirdParts.length?initialBirdAttachment(missingBirdParts[0],placement,birdView):insect&&missingParts.length?initialInsectAttachment(missingParts[0],placement,insectView):{})}});
    setMessage("");
  };
  return <section data-testid={bird?"bird-parts-editor":insect?"insect-parts-editor":"plant-parts-editor"} className={panel}>
    <header className="flex items-start justify-between gap-2"><div><h2 className="font-fantasy text-lg">Add Parts</h2><p className="text-xs">{plant.name} · upload layers from back to front.{structured?" Left/right refer to the artwork as viewed.":""}</p></div><SwimEditorButton className={button} disabled={busy} onClick={()=>{if(!draft||window.confirm("Discard the unsaved layer?"))onBack();}}>Done</SwimEditorButton></header>
    {insect&&<p className="text-xs text-amber-100/80">{insectType==="flying"?"Flying insect":"Regular wingless insect"} · {insectType==="ground"?"no wing uploads required":"front and side wing/antenna parts"}</p>}
    {bird&&<p className="text-xs text-amber-100/80">For both bird views, paint closed eyes directly onto the head and upload Open Eyes as an overlay. The head joint moves the eyes with the head. {birdView==="front"?"Open wings flap during flight and stretches, behind the body. Down wings are only for perching, in front of the body.":"Side flight alternates the up and down frames; back wings stay behind the body and front wings stay in front."}</p>}
    {bird&&plant.layers.some(layer=>layer.part==="closedEyes")&&<div className="rounded border border-amber-700/40 p-2 text-xs text-amber-100/70">
      <p>This bird has a retired eye overlay. Existing artwork is preserved until you replace it with blinking built into the head.</p>
      <SwimEditorButton className={button+" mt-1"} disabled={busy||!!draft} onClick={()=>{if(window.confirm("Remove the retired bird eye overlay? The head artwork will show when blinking."))void save(plant.layers.filter(layer=>layer.part!=="closedEyes"));}}>Remove retired overlay</SwimEditorButton>
    </div>}
    {bird&&<div role="tablist" aria-label="Bird animation view" className="grid grid-cols-2 gap-2">
      {(["front","side"] as const).map(view=><SwimEditorButton key={view} role="tab" aria-selected={birdView===view} data-testid={"bird-view-"+view} className={button+(birdView===view?" border-amber-100 bg-emerald-700":"")} disabled={busy} onClick={()=>{if(draft&&!window.confirm("Discard unsaved layer changes?"))return;setDraft(null);setBirdView(view);setMessage("");}}>{view==="front"?"Front Facing Parts":"Side Flying Parts"}</SwimEditorButton>)}
    </div>}
    {insect&&<div role="tablist" aria-label="Insect animation view" className="grid grid-cols-2 gap-2">
      {(["front","side"] as const).map(view=><SwimEditorButton key={view} role="tab" aria-selected={insectView===view} data-testid={"insect-view-"+view} className={button+(insectView===view?" border-amber-100 bg-emerald-700":"")} disabled={busy} onClick={()=>{if(draft&&!window.confirm("Discard unsaved layer changes?"))return;setDraft(null);setInsectView(view);setMessage("");}}>{view==="front"?"Front Facing Parts":"Side Facing Parts"}</SwimEditorButton>)}
    </div>}
    <div className="flex flex-wrap gap-3 text-xs"><label className="flex items-center gap-1"><input type="checkbox" checked={guide} onChange={e=>setGuide(e.target.checked)}/> Still image guide</label>
      {bird?<SwimEditorButton className={button} aria-pressed={animate} disabled={!!draft||busy} onClick={()=>setAnimate(v=>!v)}>Preview motion</SwimEditorButton>:<label className="flex items-center gap-1"><input type="checkbox" checked={animate} disabled={!!draft} onChange={e=>setAnimate(e.target.checked)}/> {structured?"Preview motion":"Preview sway"}</label>}</div>
    {bird&&birdView==="front"&&animate&&!draft&&<div className="flex flex-wrap items-center gap-2 text-xs" aria-label="Front bird motion preview">
      <span>Motion:</span>{(["idle","flight"] as const).map(motion=><SwimEditorButton key={motion} aria-pressed={birdFrontMotion===motion} className={button+(birdFrontMotion===motion?" border-amber-100 bg-emerald-700":"")} onClick={()=>setBirdFrontMotion(motion)}>{motion==="idle"?"Perched & Stretch":"Flying"}</SwimEditorButton>)}
    </div>}
    {bird&&!animate&&!draft&&<div className="flex flex-wrap items-center gap-2 text-xs" data-testid="bird-static-pose-controls">
      <span>Wing preview:</span>{(["up","down"] as const).map(pose=><SwimEditorButton key={pose} aria-pressed={birdPreviewPose===pose} className={button} onClick={()=>setBirdPreviewPose(pose)}>{birdView==="front"?(pose==="up"?"Open Wings":"Perched Wings"):(pose==="up"?"Wings Up":"Wings Down")}</SwimEditorButton>)}
      <span>Eyes:</span>{(["open","closed"] as const).map(eyes=><SwimEditorButton key={eyes} aria-pressed={birdPreviewEyes===eyes} className={button} onClick={()=>setBirdPreviewEyes(eyes)}>{eyes==="open"?"Show Open Eyes":"Blink Preview"}</SwimEditorButton>)}
    </div>}
    <div ref={canvas} data-testid={bird?"bird-layer-canvas":insect?"insect-layer-canvas":"plant-layer-canvas"} className={"relative mx-auto w-full max-w-[400px] isolate rounded-lg border"+(moveJoint?" overflow-visible":" overflow-hidden")+" border-emerald-400/30 bg-[#071d14]"} style={{aspectRatio:plant.aspect,maxWidth:Math.max(80,Math.min(400,plant.aspect*400)),touchAction:draft?"none":undefined}}
      onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
      {bird?<AnimatedBirdArtwork key={birdPreviewKey} bird={plant} layers={allOrdered.filter(layer=>layer.id!=="draft"||!!draft?.imageData)} view={birdView} motion={birdMotion} animated={!draft&&animate} previewPose={draft?.layer.part?.endsWith("Down")?"down":draft?.layer.part?.endsWith("Up")?"up":birdPreviewPose} previewEyes={draft?.layer.part==="openEyes"?"open":birdPreviewEyes} draftUrl={draft?.imageData} guide={!!draft&&guide}/>:insect?<AnimatedInsectArtwork insect={plant} layers={allOrdered.filter(layer=>layer.id!=="draft"||!!draft?.imageData)} view={insectView} animated={!draft&&animate} draftUrl={draft?.imageData} guide={!!draft&&guide}/>:<AnimatedPlantArtwork plant={plant} layers={ordered.filter(layer=>layer.id!=="draft"||!!draft?.imageData)} animated={!draft&&animate} draftUrl={draft?.imageData} guide={!!draft&&guide}/>}
      {!insect&&<span className="pointer-events-none absolute inset-x-0 bottom-0 border-b border-dashed border-amber-200/60"/>}
      {draft&&activeLayer&&(draft.layer.id!=="draft"||draft.imageData)&&<>
        <div data-testid={bird?"bird-active-layer":insect?"insect-active-layer":"plant-active-layer"} className={"absolute z-[100] touch-none border-2 border-amber-200 "+(moveJoint?"pointer-events-none":"cursor-grab")} style={plantLayerStyle(activeLayer)} onPointerDown={start}/>
        {structured&&moveJoint&&draft.layer.part!=="body"&&<ArtworkJointHandle layer={activeLayer} parent={parentLayer} canvas={canvas} onChange={patch} disabled={busy}/>}
      </>}
    </div>
    {message&&<p role="alert" className="text-sm text-red-200">{message}</p>}
    {draft?<section className={panel}>
      <h3 className="font-semibold">{draft.layer.id==="draft"?"Add Layer":"Adjust Layer"}</h3>
      {structured&&draft.layer.id==="draft"&&<label className="block text-xs">{bird?"Bird part":"Insect part"}<select aria-label={bird?"Bird part":"Insect part"} className={field} value={draft.layer.part} disabled={busy} onChange={e=>{if(bird&&isBirdPart(e.target.value))patch(initialBirdAttachment(e.target.value,draft.layer,birdView));else if(insect&&isInsectPart(e.target.value))patch(initialInsectAttachment(e.target.value,draft.layer,insectView));}}>
        {bird?missingBirdParts.map(part=><option key={part} value={part}>{BIRD_PART_LABELS[part]}</option>):missingParts.map(part=><option key={part} value={part}>{INSECT_PART_LABELS[part]}</option>)}
      </select></label>}
      {draft.layer.id==="draft"&&<label className="block cursor-pointer rounded-lg border border-dashed border-[#c9a65e]/60 p-3 text-center text-sm">{draft.imageData?"Replace Layer Image":"Upload Layer Image"}
        <input type="file" aria-label="Upload Layer Image" accept={accept} className="sr-only" disabled={busy} onChange={e=>{void choose(e.target.files?.[0]);e.target.value="";}}/></label>}
      <p className="text-xs text-amber-100/70">Transparent PNG or WebP layers work best. Drag into place against the still image; the last saved layer appears in front.</p>
      {!structured&&<div className="flex gap-2">
        <SwimEditorButton className={button+" flex-1"} disabled={busy} onClick={()=>scale(.90)}>Size −</SwimEditorButton>
        <SwimEditorButton className={button+" flex-1"} disabled={busy} onClick={()=>scale(1.10)}>Size +</SwimEditorButton>
      </div>}
      <div className="grid grid-cols-2 gap-2">
        {(["x","y"] as const).map(axis=><label key={axis} className="text-xs">{axis.toUpperCase()} position<input className={field} type="number" min={0} max={100} value={Math.round((activeLayer??draft.layer)[axis]*100)} onChange={e=>patch({[axis]:clamp(Number(e.target.value)/100,0,1)})} disabled={busy}/></label>)}
      </div>
      {structured&&activeLayer&&draft.layer.part!=="body"&&<div className="space-y-2">
        <SwimEditorButton className={button+" w-full "+(moveJoint?"border-amber-100 bg-emerald-700":"")} aria-pressed={moveJoint}
          disabled={busy||(draft.layer.id==="draft"&&!draft.imageData)} onClick={()=>setMoveJoint(v=>!v)}>{moveJoint?"Done Moving Joint":"Move Joint"}</SwimEditorButton>
        {moveJoint&&<>
          <label className="block text-xs">Connect joint to<select aria-label="Connect joint to" className={field}
            value={parentLayer?.id??""} onChange={e=>patch({...jointAt(activeLayer,jointPoint(activeLayer),candidates.find(l=>l.id===e.target.value)),x:activeLayer.x,y:activeLayer.y})}>
            <option value="">Independent (no parent)</option>
            {candidates.map(l=><option key={l.id} value={l.id}>{bird&&isBirdPart(l.part)?BIRD_PART_LABELS[l.part]:isInsectPart(l.part)?INSECT_PART_LABELS[l.part]:l.part}</option>)}
          </select></label>
          <p className="text-xs text-amber-100/75">Drag the gold circle directly onto the matching area of the connected layer. The part stays in place as you adjust its joint.</p>
        </>}
      </div>}
      <div className="flex gap-2"><SwimEditorButton className={button} disabled={busy} onClick={()=>setDraft(null)}>Cancel</SwimEditorButton>
        <SwimEditorButton className={button+" flex-1"} disabled={busy||(draft.layer.id==="draft"&&!draft.imageData)} onClick={()=>void save(allOrdered,draft.layer.id==="draft"?draft:undefined)}>{busy?"Saving…":"Save Layer"}</SwimEditorButton></div>
    </section>:<SwimEditorButton data-testid={bird?"add-bird-layer":insect?"add-insect-layer":"add-plant-layer"} className={button+" w-full"} disabled={busy||(bird?missingBirdParts.length===0:insect?missingParts.length===0:plant.layers.length>=limit)} onClick={uploadLayer}>+ Add Layer</SwimEditorButton>}
    <h3 className="font-semibold text-sm">{bird?(birdView==="front"?"Front Facing":"Side Flying")+" Layers":insect?(insectView==="front"?"Front Facing":"Side Facing")+" Layers":"Layers"} ({bird?birdPartOptions(birdView).filter(part=>viewLayers.some(layer=>layer.part===part)).length:insect?insectPartOptions(insectType,insectView).filter(part=>viewLayers.some(layer=>layer.part===part)).length:viewLayers.length}/{bird?birdPartOptions(birdView).length:insect?insectPartOptions(insectType,insectView).length:limit}) · back → front</h3>
    {structured&&(bird?missingBirdParts:missingParts).length>0&&<p className="text-xs text-amber-100/70">Parts remaining: {bird?missingBirdParts.map(part=>BIRD_PART_LABELS[part]).join(", "):missingParts.map(part=>INSECT_PART_LABELS[part]).join(", ")}</p>}
    {viewLayers.map((layer,i)=><article key={layer.id} data-testid={bird?"saved-bird-layer":insect?"saved-insect-layer":"saved-plant-layer"} className="rounded-lg border border-[#c9a65e]/35 p-2">
      <div className="flex items-center gap-2"><img src={artworkUrl(plant.id,layer.id)} alt="" className="h-12 w-12 object-contain"/><strong className="flex-1 text-sm">{bird&&isBirdPart(layer.part)?BIRD_PART_LABELS[layer.part]:insect&&layer.part?INSECT_PART_LABELS[layer.part as keyof typeof INSECT_PART_LABELS]:"Layer "+(i+1)} {i===0?"· Back":i===viewLayers.length-1?"· Front":""}</strong>
        <SwimEditorButton className={button} disabled={busy||!!draft} onClick={()=>setDraft({layer})}>Edit</SwimEditorButton></div>
      <div className="mt-1 flex gap-1"><SwimEditorButton aria-label={"Move layer "+(i+1)+" back"} className={button+" flex-1"} disabled={busy||!!draft||i===0} onClick={()=>moveLayer(i,-1)}>← Back</SwimEditorButton>
        <SwimEditorButton aria-label={"Move layer "+(i+1)+" forward"} className={button+" flex-1"} disabled={busy||!!draft||i===viewLayers.length-1} onClick={()=>moveLayer(i,1)}>Front →</SwimEditorButton>
        <SwimEditorButton className={button+" text-red-200"} disabled={busy||!!draft} onClick={()=>{if(window.confirm("Remove this "+kind+" layer?"))void save(plant.layers.filter(l=>l.id!==layer.id));}}>Remove</SwimEditorButton></div>
    </article>)}
    {!viewLayers.length&&<p className="text-xs text-amber-100/70">The still image remains visible until you add the first layer.</p>}
  </section>;
}
