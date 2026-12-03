import { useHomeOutdoorLighting } from "@/components/HomeOutdoorAtmosphere";
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { apiRequest } from "@/lib/queryClient";
import { readWorldArtwork } from "@/lib/worldArtworkUpload";
import { HOME_TOUCH_SURFACE_STYLE, safeSetPointerCapture } from "@/lib/homeCrossDevice";
import { bindWorldPointerInput } from "@/lib/worldSceneInput";
import { interiorCameraCenterX, worldEditorInteriorCamera } from "@/lib/worldEditorInteriorCamera";
import { HomeInteriorDarknessLayer, HOME_INTERIOR_EFFECT_OPTIONS } from "@/components/HomeInteriorEffect";
import { ParkEffectVisual } from "@/components/ParkEffectVisual";
import { MiniPetArtwork, SceneCharacterMotionStyles } from "@/components/MiniPetRenderer";
import { SceneMiniPetPicker } from "@/components/SceneCharacterControls";
import WorldSwimFish from "@/components/WorldSwimFish";
import SceneRoamEditor from "@/components/SceneRoamEditor";
import SceneRoamArtwork from "@/components/SceneRoamArtwork";
import {useQueryClient} from "@tanstack/react-query";
import SwimEditorButton from "@/components/SwimEditorButton";
import WorldFishEditor from "@/components/world-editor/WorldFishEditor";
import { worldInteriorLights } from "@/lib/worldInteriorLighting";
import { DEFAULT_PARK_LIGHT_COLOR, PARK_COLORED_LIGHT_OPTION, PARK_FIREFLIES_OPTION, PARK_WATER_EFFECT_OPTIONS } from "@shared/petParkEffects";
import { worldMiniPetSleeping, worldSleepSpots, WORLD_ARTWORK_ACCEPT, stepWorldSceneRotation } from "@shared/worlds/worldSceneContent";
import {
  TRANQUIL_GROUND_LEVEL, TRANQUIL_ITEM_LIMIT, TRANQUIL_ROOT, TRANQUIL_SCENE_LIMIT, tranquilArtworkUrl,
  type TranquilItem, type TranquilScene, type TranquilSummary,
} from "@shared/tranquilScene";
import type { WorldSwimArea } from "@shared/worlds/worldSwimAreas";
import type { SceneMiniPet } from "@shared/miniPet";

const button = "min-h-11 rounded-xl border border-[#c9a65e]/75 bg-[#173c2a]/95 px-3 py-2 text-sm font-semibold text-[#f5d98e] disabled:opacity-40";
const panel = "rounded-2xl border border-[#c9a65e]/70 bg-[#10291d]/95 p-3 text-[#f5d98e] shadow-xl";
const effectOptions = [
  ...HOME_INTERIOR_EFFECT_OPTIONS.map(e=>({...e,label:e.type==="sleep"?"Sleeping Spot":e.label,size:e.defaultSize*6})),
  ...PARK_WATER_EFFECT_OPTIONS.map(e=>({...e,size:e.defaultSize})),
  {...PARK_COLORED_LIGHT_OPTION,size:PARK_COLORED_LIGHT_OPTION.defaultSize*6},
  {...PARK_FIREFLIES_OPTION,size:PARK_FIREFLIES_OPTION.defaultSize},
];
const clamp = (n:number) => Math.max(0,Math.min(1,n));
const errorMessage = (error:unknown) => error instanceof Error ? error.message : "Could not save. Please try again.";

export default function TranquilPage({userId}:{userId:string}) {
  const [,navigate]=useLocation();
  const [scene,setScene]=useState<TranquilScene|null>(null);
  const [creating,setCreating]=useState(false);
  const [name,setName]=useState("");
  const [image,setImage]=useState<string|null>(null);
  const [reading,setReading]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const list=useQuery<TranquilSummary[]>({queryKey:[TRANQUIL_ROOT,userId],queryFn:async()=> (await apiRequest("GET",TRANQUIL_ROOT)).json(),enabled:!scene,staleTime:0});
  const choose=async(file?:File)=>{
    if (!file) return;
    setReading(true);setMessage("");
    try {setImage(await readWorldArtwork(file,2400));}
    catch (error) {setMessage(errorMessage(error));}
    finally {setReading(false);}
  };
  const create=async()=>{
    if(!image||busy||reading)return;
    setBusy(true);setMessage("");
    try {
      const saved:TranquilScene=await (await apiRequest("POST",TRANQUIL_ROOT,{name:name.trim()||"Tranquil Scene",imageData:image})).json();
      setScene(saved);setImage(null);setCreating(false);setName("");void list.refetch();
    } catch(error){setMessage(errorMessage(error));}
    finally{setBusy(false);}
  };
  const open=async(id:string)=>{
    if(busy)return;
    setBusy(true);setMessage("");
    try{setScene(await (await apiRequest("GET",TRANQUIL_ROOT+"/"+id)).json());}
    catch(error){setMessage(errorMessage(error));}
    finally{setBusy(false);}
  };
  const deleteScene=async(item:TranquilSummary)=>{
    if(busy||!window.confirm("Delete your private scene “"+item.name+"” and its uploaded artwork?"))return;
    setBusy(true);setMessage("");
    try{await apiRequest("DELETE",TRANQUIL_ROOT+"/"+item.id);await list.refetch();}
    catch(error){setMessage(errorMessage(error));}
    finally{setBusy(false);}
  };
  if(scene)return <TranquilEditor key={scene.id} initial={scene} onBack={()=>{setScene(null);void list.refetch();}}/>;
  return <main data-testid="tranquil-page" className="relative h-full w-full overflow-y-auto bg-[#0b2117] text-[#f5d98e]">
    <div className="mx-auto max-w-3xl px-4 pb-8" style={{paddingTop:"max(18px, env(safe-area-inset-top))"}}>
      <header className="mb-5 flex items-center gap-3"><SwimEditorButton type="button" className={button} onClick={()=>creating?(setCreating(false),setImage(null),setMessage("")):navigate("/admin")}>← Back</SwimEditorButton>
        <h1 className="font-fantasy text-xl tracking-wide">Tranquil</h1><span className="ml-auto rounded-full border border-[#c9a65e]/50 px-2 py-1 text-[11px]">Admin only</span></header>
      <p className="mb-5 text-sm text-amber-100/80">Your private space to practice designing animated scenes. Nothing here is published to players or changes the worlds, Pet Park or homes.</p>
      {message&&<p role="alert" className="mb-3 rounded-xl border border-amber-500/60 p-3 text-sm">{message}</p>}
      {creating?<section className={panel}>
        <h2 className="mb-3 font-fantasy text-lg">Design Tranquil Scene</h2>
        <label className="block space-y-1 text-sm">Scene name (optional)
          <input aria-label="Scene name" value={name} maxLength={80} onChange={e=>setName(e.target.value)} placeholder="Tranquil Scene" className="w-full rounded-lg border border-[#c9a65e]/50 bg-[#0c2217] p-3 text-base"/>
        </label>
        <label className="mt-4 block cursor-pointer rounded-xl border border-dashed border-[#c9a65e]/70 p-4 text-center">Add Scene Background
          <input type="file" aria-label="Add Scene Background" accept={WORLD_ARTWORK_ACCEPT} className="sr-only" disabled={busy||reading} onChange={e=>{void choose(e.target.files?.[0]);e.target.value="";}}/>
          {image&&<img src={image} alt="Scene background preview" className="mx-auto mt-3 max-h-60 w-full object-contain"/>}
          <span className="mt-2 block text-xs text-amber-100/70">{reading?"Preparing artwork…":image?"Tap to replace background":"PNG, JPEG, WebP or GIF"}</span>
        </label>
        <SwimEditorButton type="button" className={button+" mt-4 w-full"} disabled={!image||reading||busy} onClick={()=>void create()}>{busy?"Saving scene…":"Continue to Design"}</SwimEditorButton>
      </section>:<>
        <SwimEditorButton type="button" className={button+" w-full"} disabled={busy||(list.data?.length??0)>=TRANQUIL_SCENE_LIMIT} onClick={()=>{setCreating(true);setMessage("");}}>+ Design Tranquil Scene</SwimEditorButton>
        {list.isLoading?<p className="mt-4 text-center text-sm">Loading your scenes…</p>:list.isError?<SwimEditorButton type="button" className={button+" mt-3 w-full"} onClick={()=>void list.refetch()}>Retry loading scenes</SwimEditorButton>:
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">{(list.data??[]).map(item=><article key={item.id} className={panel}>
          <SwimEditorButton type="button" data-testid={"tranquil-open-"+item.id} className="block w-full text-left" onClick={()=>void open(item.id)} disabled={busy}>
            <img loading="lazy" draggable={false} src={tranquilArtworkUrl(item.id)} alt="" className="mb-2 h-32 w-full rounded-lg object-cover"/>
            <strong className="block truncate">{item.name}</strong><span className="text-xs text-amber-100/70">Open scene</span>
          </SwimEditorButton><SwimEditorButton type="button" className={button+" mt-2 w-full border-red-400/60 text-red-200"} disabled={busy} onClick={()=>void deleteScene(item)}>Delete Scene</SwimEditorButton></article>)}</div>}
      </>}
    </div>
  </main>;
}

type Gesture = {id:number; startX:number; startY:number; panX:number; item:TranquilItem|null; tapped:string|null; moved:boolean};
function TranquilEditor({initial,onBack}:{initial:TranquilScene;onBack:()=>void}) {
  const lighting=useHomeOutdoorLighting("auto");
  const roamCache=useQueryClient();
  const [scene,setScene]=useState(initial);
  const [size,setSize]=useState({width:1,height:1});
  const [center,setCenter]=useState(.5);
  const [viewing,setViewing]=useState(false);
  const [selected,setSelected]=useState<string|null>(null);
  const [draft,setDraft]=useState<TranquilItem|null>(null);
  const [selectionDock,setSelectionDock]=useState<"top"|"bottom">("bottom");
  const [tool,setTool]=useState<"effects"|"mini"|"decor"|"fish"|"lighting"|"clear"|"bird"|"insect"|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [lampColor,setLampColor]=useState(DEFAULT_PARK_LIGHT_COLOR);
  const [darkness,setDarkness]=useState(initial.darkness);
  const [replacement,setReplacement]=useState<string|null>(null);
  const [backgroundRevision,setBackgroundRevision]=useState(initial.revision);
  const [artworkReady,setArtworkReady]=useState(false);
  const [artworkError,setArtworkError]=useState(false);
  const [decorData,setDecorData]=useState<string|null>(null);
  const [decorName,setDecorName]=useState("Decoration");
  const [reading,setReading]=useState(false);
  const viewport=useRef<HTMLDivElement>(null);
  const gesture=useRef<Gesture|null>(null);
  const lastTap=useRef<{time:number;x:number;y:number}|null>(null);
  const saving=useRef(false);
  const sceneRef=useRef(scene);sceneRef.current=scene;
  const root=TRANQUIL_ROOT+"/"+scene.id;
  const camera=worldEditorInteriorCamera(size,scene.aspect,center);
  const scale=camera.width/850;
  const selectedItem=scene.items.find(i=>i.id===selected);
  const items=useMemo(()=>scene.items.map(i=>draft?.id===i.id?draft:i),[scene.items,draft]);
  const spots=useMemo(()=>worldSleepSpots(items),[items]);
  const miniPets=useMemo(()=>new Map(scene.miniPets.map(p=>[p.shopItemId,p])),[scene.miniPets]);
  const lights=useMemo(()=>worldInteriorLights(items.map(i=>({...i,worldId:"tranquil",buildingId:scene.id})),camera.width,camera.height),[items,scene.id,camera.width,camera.height]);
  useLayoutEffect(()=>{if(selectedItem)setSelectionDock(selectedItem.yPct>.58?"top":"bottom");},[selectedItem?.id]);

  useLayoutEffect(()=>{
    const element=viewport.current!;
    const measure=()=>{const r=element.getBoundingClientRect();setSize(old=>r.width===old.width&&r.height===old.height?old:{width:r.width,height:r.height});};
    measure();const observer=new ResizeObserver(measure);observer.observe(element);return()=>observer.disconnect();
  },[]);

  async function saveLayout(items:TranquilItem[],nextDarkness=sceneRef.current.darkness) {
    if(saving.current)return false;
    saving.current=true;setBusy(true);setMessage("");
    try{
      const updated:TranquilScene=await (await apiRequest("PUT",root+"/layout",{items,darkness:nextDarkness,revision:sceneRef.current.revision})).json();
      sceneRef.current=updated;setScene(updated);setDarkness(updated.darkness);return true;
    }catch(error){setMessage(errorMessage(error));setDarkness(sceneRef.current.darkness);return false;}
    finally{saving.current=false;setBusy(false);setDraft(null);}
  }
  const placement=()=>({xPct:clamp((size.width/2-camera.pan.x)/camera.width),yPct:.5,rotation:0,flipped:false});
  async function addEffect(option:typeof effectOptions[number]){
    if(sceneRef.current.items.length>=TRANQUIL_ITEM_LIMIT)return;
    const item:TranquilItem={id:crypto.randomUUID(),kind:"effect",name:option.label,assetId:null,effectType:option.type,
      effectColor:option.type==="lamp_light"||option.type==="colored_light"?lampColor:null,size:option.size,...placement()};
    if(await saveLayout([...sceneRef.current.items,item])){setSelected(item.id);setTool(null);}
  }
  async function addMiniPet(pet:SceneMiniPet){
    if(sceneRef.current.items.length>=TRANQUIL_ITEM_LIMIT)return;
    const item:TranquilItem={id:crypto.randomUUID(),kind:"mini_pet",name:pet.name,assetId:pet.shopItemId,effectType:null,effectColor:null,size:88,...placement()};
    if(await saveLayout([...sceneRef.current.items,item])){setSelected(item.id);setTool(null);}
  }
  const chooseDecor=async(file?:File)=>{
    if(!file)return;
    setReading(true);setMessage("");
    try{setDecorData(await readWorldArtwork(file));setDecorName(file.name.replace(/\.[^.]+$/,"").slice(0,80)||"Decoration");}
    catch(error){setMessage(errorMessage(error));}
    finally{setReading(false);}
  };
  async function addDecor(){
    if(!decorData||saving.current||reading)return;
    saving.current=true;setBusy(true);setMessage("");
    try{
      const updated:TranquilScene=await (await apiRequest("POST",root+"/decor",{name:decorName.trim()||"Decoration",imageData:decorData,...placement(),revision:sceneRef.current.revision})).json();
      sceneRef.current=updated;setScene(updated);setSelected(updated.items.at(-1)!.id);setDecorData(null);setTool(null);
    }catch(error){setMessage(errorMessage(error));}
    finally{saving.current=false;setBusy(false);}
  }
  async function saveAreas(areas:WorldSwimArea[]){
    // WorldFishEditor owns the pending interaction and error treatment.
    const updated:TranquilScene=await (await apiRequest("PUT",root+"/swim-areas",{areas,revision:sceneRef.current.revision})).json();
    sceneRef.current=updated;setScene(updated);return updated;
  }
  const patch=(changes:Partial<TranquilItem>)=>{
    if(!selectedItem)return;
    void saveLayout(sceneRef.current.items.map(i=>i.id===selectedItem.id?{...i,...changes} as TranquilItem:i));
  };
  const remove=async()=>{
    if(!selectedItem||!window.confirm("Remove this item from your private scene?"))return;
    if(await saveLayout(sceneRef.current.items.filter(i=>i.id!==selectedItem.id)))setSelected(null);
  };
  const closeTool=()=>{setDarkness(sceneRef.current.darkness);setReplacement(null);setTool(null);};
  const chooseReplacement=async(file?:File)=>{
    if(!file)return;
    setReading(true);setMessage("");
    try{setReplacement(await readWorldArtwork(file,2400));}
    catch(error){setMessage(errorMessage(error));}
    finally{setReading(false);}
  };
  const clearScene=async()=>{
    if(!replacement||reading||saving.current)return;
    saving.current=true;setBusy(true);setMessage("");
    try{
      const updated:TranquilScene=await (await apiRequest("PUT",root+"/background",{imageData:replacement,revision:sceneRef.current.revision})).json();
      sceneRef.current=updated;setScene(updated);setDarkness(0);setCenter(.5);setSelected(null);setDraft(null);
      await roamCache.invalidateQueries({queryKey:["/api/admin/scene-roam/tranquil/"+scene.id]});
      setArtworkReady(false);setArtworkError(false);setBackgroundRevision(updated.revision);setReplacement(null);setTool(null);
    }catch(error){setMessage(errorMessage(error));}
    finally{saving.current=false;setBusy(false);}
  };
  const cancelGesture=()=>{gesture.current=null;lastTap.current=null;setDraft(null);};
  const panTo=(x:number)=>setCenter(interiorCameraCenterX(size.width,camera.width,x));
  function pointerDown(event:PointerEvent,target:HTMLDivElement){
    if(!artworkReady||tool==="fish"||tool==="bird"||tool==="insect"||saving.current||!event.isPrimary||event.button!==0||gesture.current)return;
    // Tool panels are siblings, never input targets on the artwork surface.
    let hit=!viewing&&event.target instanceof Element?event.target.closest<HTMLElement>("[data-tranquil-item]")?.dataset.tranquilItem:null;
    // The actively selected object remains draggable even underneath a large
    // glow or sleeping pet; only check its DOM bounds once, at gesture start.
    if(!viewing&&selected){
      const r=target.querySelector<HTMLElement>('[data-tranquil-item="'+selected+'"]')?.getBoundingClientRect();
      if(r&&event.clientX>=r.left&&event.clientX<=r.right&&event.clientY>=r.top&&event.clientY<=r.bottom)hit=selected;
    }
    const item=!viewing&&hit===selected?sceneRef.current.items.find(i=>i.id===hit)??null:null;
    gesture.current={id:event.pointerId,startX:event.clientX,startY:event.clientY,panX:camera.pan.x,item,tapped:hit??null,moved:false};
    safeSetPointerCapture(target,event.pointerId);
  }
  const movedItem=(g:Gesture,event:PointerEvent):TranquilItem=>({...g.item!,xPct:clamp(g.item!.xPct+(event.clientX-g.startX)/camera.width),yPct:clamp(g.item!.yPct+(event.clientY-g.startY)/camera.height)});
  function pointerMove(event:PointerEvent){
    const g=gesture.current;if(!g||g.id!==event.pointerId)return;
    if(event.pointerType==="mouse"&&!event.buttons){cancelGesture();return;}
    if(Math.hypot(event.clientX-g.startX,event.clientY-g.startY)>7)g.moved=true;
    if(!g.moved)return;
    lastTap.current=null;
    if(g.item)setDraft(movedItem(g,event));
    else panTo(g.panX+event.clientX-g.startX);
    event.preventDefault();
  }
  function pointerEnd(event:PointerEvent){
    const g=gesture.current;if(!g||g.id!==event.pointerId)return;
    gesture.current=null;
    if(event.type!=="pointerup"){cancelGesture();return;}
    const moved=g.moved||Math.hypot(event.clientX-g.startX,event.clientY-g.startY)>7;
    if(moved){
      lastTap.current=null;
      if(g.item){const next=movedItem(g,event);setDraft(next);void saveLayout(sceneRef.current.items.map(i=>i.id===next.id?next:i));}
      else panTo(g.panX+event.clientX-g.startX);
    }else if(viewing){
      const now=performance.now(),previous=lastTap.current;
      if(previous&&now-previous.time<450&&Math.hypot(previous.x-event.clientX,previous.y-event.clientY)<44){
        lastTap.current=null;setViewing(false);
      }else lastTap.current={time:now,x:event.clientX,y:event.clientY};
    }else {setSelected(g.tapped);closeTool();}
  }
  const handlers=useRef({down:pointerDown,move:pointerMove,end:pointerEnd,cancel:cancelGesture});
  handlers.current={down:pointerDown,move:pointerMove,end:pointerEnd,cancel:cancelGesture};
  useLayoutEffect(()=>{
    const target=viewport.current!;
    const cleanup=bindWorldPointerInput(target,{down:(e,t)=>handlers.current.down(e,t),move:e=>handlers.current.move(e),end:e=>handlers.current.end(e)});
    const cancel=()=>handlers.current.cancel();
    const visibility=()=>{if(document.hidden)cancel();};
    window.addEventListener("blur",cancel);document.addEventListener("visibilitychange",visibility);
    return()=>{cleanup();window.removeEventListener("blur",cancel);document.removeEventListener("visibilitychange",visibility);};
  },[]);
  useLayoutEffect(()=>{
    // Keyboard escape is a desktop convenience; touch preview uses genuine double taps.
    if(!viewing)return;
    const escape=(e:KeyboardEvent)=>{if(e.key==="Escape")setViewing(false);};
    window.addEventListener("keydown",escape);return()=>window.removeEventListener("keydown",escape);
  },[viewing]);

  const view=()=>{cancelGesture();setSelected(null);closeTool();setViewing(true);};
  const panelTitle=(title:string,children:ReactNode)=><section className={panel+" overflow-y-auto"} style={{maxHeight:Math.max(120,size.height*.55)}} data-testid="tranquil-tool-panel">
    <div className="mb-3 flex items-center justify-between gap-2"><h2 className="font-fantasy text-base">{title}</h2><SwimEditorButton type="button" className={button} disabled={busy||reading} onClick={closeTool}>Done</SwimEditorButton></div>{children}
  </section>;
  return <main data-testid="tranquil-editor" data-preview={viewing?"true":"false"} className="relative h-full w-full overflow-hidden bg-[#07120d] text-[#f5d98e]">
    <SceneCharacterMotionStyles/>
    <div ref={viewport} data-testid="tranquil-viewport" data-gameplay-touch-gesture="true"
      className="absolute inset-0 isolate overflow-hidden touch-none" style={HOME_TOUCH_SURFACE_STYLE}
      onContextMenu={e=>e.preventDefault()}>
      <div data-testid="tranquil-artwork" className="absolute top-0 isolate overflow-hidden" style={{left:camera.pan.x,width:camera.width,height:camera.height}}>
        <img src={tranquilArtworkUrl(scene.id)+"?background="+backgroundRevision} alt={scene.name} draggable={false} className="pointer-events-none absolute inset-0 h-full w-full select-none object-fill"
          onLoad={()=>{setArtworkReady(true);setArtworkError(false);}} onError={()=>{setArtworkReady(false);setArtworkError(true);}}/>
        {artworkReady&&<>
          <WorldSwimFish areas={scene.swimAreas} fish={scene.swimFish} buildingId={null} groundLevel={TRANQUIL_GROUND_LEVEL} sleeping={lighting.animalsSleeping}
            width={camera.width} height={camera.height} scale={scale} panX={camera.pan.x} panY={0} viewportWidth={size.width} viewportHeight={size.height}/>
          <SceneRoamArtwork scope="tranquil" sceneId={scene.id} admin />
          <HomeInteriorDarknessLayer darkness={darkness} effects={lights} panX={0} imgWidth={camera.width} sceneHeight={camera.height} keepMaskMounted worldRoomCutouts zIndex={3}/>
          {(["objects","effects"] as const).map(group=><div key={group} className="pointer-events-none absolute inset-0" style={{zIndex:group==="objects"?2:4}}>
            {items.filter(i=>group==="objects"?i.kind!=="effect"||i.effectType==="sleep":i.kind==="effect"&&i.effectType!=="sleep").map(item=>{
              // Sleep spot is editor-only; the placed pet supplies the live Zzz animation.
              if(viewing&&item.effectType==="sleep")return null;
              const pet=item.kind==="mini_pet"?miniPets.get(item.assetId):undefined;
              const sleeping=!!pet&&worldMiniPetSleeping(item,spots,camera.width,camera.height,scale);
              const px=item.size*scale;
              const style={left:item.xPct*camera.width,top:item.yPct*camera.height,width:px,height:px,
                transform:`translate(-50%, -50%) rotate(${item.rotation}deg)`,
                zIndex:sleeping?20001:item.effectType==="sleep"?20000:Math.round(item.yPct*10000),
                outline:!viewing&&selected===item.id?"2px dashed #e6c572":undefined};
              const visual=<span className="pointer-events-none absolute inset-0" style={{transform:item.flipped?"scaleX(-1)":undefined}}>
                {item.kind==="decor"&&<><img src={tranquilArtworkUrl(scene.id,item.id)} alt="" draggable={false} className="h-full w-full object-contain"/><SceneRoamArtwork scope="decor-tranquil" sceneId={scene.id+"_"+item.id} admin /></>}
                {pet&&<MiniPetArtwork pet={pet} scene placementId={item.id} sleeping={sleeping} animated={viewing||selected!==item.id||sleeping}/>}
                {item.kind==="effect"&&<ParkEffectVisual type={item.effectType} color={item.effectColor??undefined} adminPreview={!viewing} interior reducedMotion={false}/>}
              </span>;
              return <div key={item.id} role={viewing?undefined:"button"} tabIndex={viewing?undefined:0} aria-label={viewing?undefined:item.name}
                  data-tranquil-item={viewing?undefined:item.id} className={viewing?"pointer-events-none absolute":"pointer-events-auto absolute touch-none rounded"} style={style}
                  onKeyDown={e=>{if(!viewing&&(e.key==="Enter"||e.key===" ")){e.preventDefault();setSelected(item.id);closeTool();}}}>{visual}</div>;
            })}
          </div>)}
        </>}
      </div>
      {!artworkReady&&<div role={artworkError?"alert":"status"} className="absolute inset-0 grid place-items-center bg-[#10291d] p-4 text-center">{artworkError?"Scene artwork could not be loaded. Return to your scenes and try again.":"Loading scene artwork…"}</div>}
    </div>
    {!viewing&&tool==="fish"&&artworkReady&&<WorldFishEditor worldId="tranquil" worldName={scene.name} sceneLabel="Private scene" buildingId={null} groundLevel={TRANQUIL_GROUND_LEVEL}
      areas={scene.swimAreas} swimFish={scene.swimFish} width={camera.width} height={camera.height} panX={camera.pan.x} panY={0} viewportWidth={size.width} viewportHeight={size.height}
      catalogUrl="/api/admin/decor-swim/fish-catalog" saveAreas={saveAreas} onSaved={()=>{}} onClose={()=>setTool(null)}/>}
    {!viewing&&(tool==="bird"||tool==="insect")&&artworkReady&&<SceneRoamEditor key={tool} scope="tranquil" sceneId={scene.id}
      initialMode={tool} worldView={{width:camera.width,height:camera.height,x:camera.pan.x,y:0,onClose:closeTool}}/>}
    {!viewing&&tool!=="fish"&&tool!=="bird"&&tool!=="insect"&&<>
      <div data-testid="tranquil-tools" className="pointer-events-none absolute inset-x-3 top-0 z-10 space-y-2" style={{paddingTop:"max(14px, env(safe-area-inset-top))"}}>
        <div className="pointer-events-auto flex items-center gap-2"><SwimEditorButton type="button" className={button} disabled={busy||reading} onClick={onBack}>← Scenes</SwimEditorButton>
          <strong className="min-w-0 flex-1 truncate rounded-xl bg-[#0e281ee0] px-2 py-2 text-center">{scene.name}</strong>
          <SwimEditorButton type="button" data-testid="tranquil-view" className={button} disabled={busy||reading||!artworkReady} onClick={view}>View Scene</SwimEditorButton></div>
        <div className="pointer-events-auto flex flex-wrap gap-1 rounded-xl bg-[#10291d]/90 p-1">
          {([["effects","Add Effects"],["mini","Add Mini Pet"],["fish","Add Fish"],["decor","Add Decor"],["bird","Add Bird"],["insect","Add Insect"],["lighting","Lighting"]] as const).map(([key,label])=>
            <SwimEditorButton key={key} type="button" className={button+" flex-1 text-xs"} disabled={busy||reading||!artworkReady} aria-pressed={tool===key}
              onClick={()=>{setSelected(null);setReplacement(null);setDarkness(sceneRef.current.darkness);setTool(tool===key?null:key);setMessage("");}}>{label}</SwimEditorButton>)}
          <SwimEditorButton type="button" className={button+" flex-1 border-red-400/60 text-xs text-red-200"} disabled={busy||reading}
            aria-pressed={tool==="clear"} onClick={()=>{setSelected(null);setDarkness(sceneRef.current.darkness);setReplacement(null);setTool(tool==="clear"?null:"clear");setMessage("");}}>Clear Scene</SwimEditorButton>
        </div>
        {message&&<p role="alert" className="pointer-events-auto rounded-xl border border-amber-500/70 bg-[#10291d] p-2 text-xs">{message}</p>}
        {!tool&&!selected&&<p className="w-fit rounded-lg bg-black/55 px-2 py-1 text-xs text-amber-100">Swipe to explore · Tap an item, then drag to move it. Double-tap the live view to edit again.</p>}
      </div>
      <div className="pointer-events-none absolute inset-x-3 bottom-0 z-10 flex max-h-[65%] flex-col justify-end" style={{paddingBottom:"max(12px, env(safe-area-inset-bottom))"}}>
        {tool&&<div className="pointer-events-auto max-h-full overflow-y-auto">
          {tool==="effects"&&panelTitle("Add Effects",<>
            <label className="mb-2 flex items-center gap-2 text-xs">Lamp color <input aria-label="Lamp color" type="color" value={lampColor} onChange={e=>setLampColor(e.target.value)}/></label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{effectOptions.map(option=><SwimEditorButton type="button" key={option.type} disabled={busy||scene.items.length>=TRANQUIL_ITEM_LIMIT}
              aria-label={"Add "+option.label} className={button+" flex min-h-24 flex-col items-center justify-center gap-1 text-xs"} onClick={()=>void addEffect(option)}>
              <span className="relative block h-10 w-10"><ParkEffectVisual type={option.type} color={lampColor} interior adminPreview reducedMotion/></span>{option.label}
            </SwimEditorButton>)}</div>
          </>)}
          {tool==="mini"&&panelTitle("Add Mini Pet",<SceneMiniPetPicker busy={busy||scene.items.length>=TRANQUIL_ITEM_LIMIT} onPlace={pet=>void addMiniPet(pet)}/>)}
          {tool==="decor"&&panelTitle("Add Decor",<>
            <label className="block cursor-pointer rounded-xl border border-dashed border-[#c9a65e]/60 p-3 text-center text-sm">Upload Decor Artwork
              <input type="file" aria-label="Upload Decor Artwork" accept={WORLD_ARTWORK_ACCEPT} className="sr-only" disabled={busy||reading} onChange={e=>{void chooseDecor(e.target.files?.[0]);e.target.value="";}}/>
              {decorData&&<img src={decorData} alt="Decoration preview" className="mx-auto mt-2 h-20 max-w-full object-contain"/>}
            </label>
            <label className="mt-2 block text-xs">Decoration name<input aria-label="Decoration name" value={decorName} maxLength={80} onChange={e=>setDecorName(e.target.value)} className="mt-1 w-full rounded-lg border border-[#c9a65e]/60 bg-[#0c2217] p-2 text-base"/></label>
            <SwimEditorButton type="button" className={button+" mt-2 w-full"} disabled={busy||reading||!decorData||scene.items.length>=TRANQUIL_ITEM_LIMIT} onClick={()=>void addDecor()}>{reading?"Preparing…":"Place Decoration"}</SwimEditorButton>
          </>)}
          {tool==="clear"&&panelTitle("Clear Scene",<>
            <p className="mb-3 text-sm text-red-200">Start from scratch in this private scene. Your current artwork, placements, effects and fish will be removed only when you continue with a new background.</p>
            <label className="block cursor-pointer rounded-xl border border-dashed border-[#c9a65e]/70 p-3 text-center text-sm">Add New Scene Background
              <input type="file" aria-label="Add New Scene Background" accept={WORLD_ARTWORK_ACCEPT} className="sr-only" disabled={busy||reading} onChange={e=>{void chooseReplacement(e.target.files?.[0]);e.target.value="";}}/>
              {replacement&&<img src={replacement} alt="Replacement background preview" className="mx-auto mt-2 max-h-36 w-full object-contain"/>}
            </label>
            <SwimEditorButton type="button" className={button+" mt-3 w-full border-red-400/70 text-red-100"} disabled={busy||reading||!replacement} onClick={()=>{if(window.confirm("Clear this scene and replace it with the new background?"))void clearScene();}}>{busy?"Clearing scene…":"Clear & Continue to Design"}</SwimEditorButton>
          </>)}
          {tool==="lighting"&&panelTitle("Scene Lighting",<label className="block text-sm">Darkness · {darkness}% <span className="text-xs text-amber-100/70">(Save to keep changes)</span>
            <input aria-label="Scene darkness" type="range" min="0" max="90" step="1" disabled={busy} value={darkness} className="mt-2 block w-full accent-[#d6b66e]"
              onChange={e=>setDarkness(Number(e.target.value))}/>
            <SwimEditorButton type="button" className={button+" mt-3 w-full"} disabled={busy} onClick={()=>{void saveLayout(sceneRef.current.items,darkness).then(saved=>{if(saved)setTool(null);});}}>Save Lighting</SwimEditorButton>
          </label>)}
        </div>}
      </div>
      {!tool&&selectedItem&&<div className={"pointer-events-none absolute inset-x-3 z-10 "+(selectionDock==="top"?"top-[max(145px,calc(env(safe-area-inset-top)+130px))]":"bottom-0")} style={{paddingBottom:selectionDock==="bottom"?"max(12px, env(safe-area-inset-bottom))":0}}>
        <section className={panel+" pointer-events-auto max-h-[40dvh] overflow-y-auto"} data-testid="tranquil-selection">
          <div className="flex items-center justify-between gap-2"><strong className="truncate">{selectedItem.name}</strong><SwimEditorButton type="button" className={button} aria-label={"Move item controls to "+(selectionDock==="top"?"bottom":"top")} onClick={()=>setSelectionDock(d=>d==="top"?"bottom":"top")}>{selectionDock==="top"?"↓":"↑"}</SwimEditorButton><SwimEditorButton type="button" className={button} disabled={busy} onClick={()=>setSelected(null)}>Done</SwimEditorButton></div>
          <p className="mb-2 text-xs text-amber-100/75">Drag the selected item on the scene.</p>
          <div className="grid grid-cols-3 gap-1">
            <SwimEditorButton type="button" aria-label="Decrease size" className={button} disabled={busy||selectedItem.size<=5} onClick={()=>patch({size:Math.max(5,selectedItem.size-10)})}>Size −</SwimEditorButton>
            <span className="grid place-items-center text-xs">{selectedItem.size}</span>
            <SwimEditorButton type="button" aria-label="Increase size" className={button} disabled={busy||selectedItem.size>=1000} onClick={()=>patch({size:Math.min(1000,selectedItem.size+10)})}>Size +</SwimEditorButton>
            <SwimEditorButton type="button" className={button} disabled={busy} onClick={()=>patch({rotation:stepWorldSceneRotation(selectedItem.rotation,-1)})}>↶ Rotate</SwimEditorButton>
            <SwimEditorButton type="button" className={button} disabled={busy} onClick={()=>patch({flipped:!selectedItem.flipped})}>Flip</SwimEditorButton>
            <SwimEditorButton type="button" className={button} disabled={busy} onClick={()=>patch({rotation:stepWorldSceneRotation(selectedItem.rotation,1)})}>Rotate ↷</SwimEditorButton>
            {selectedItem.kind==="effect"&&(selectedItem.effectType==="lamp_light"||selectedItem.effectType==="colored_light")&&<label className="col-span-2 flex items-center gap-2 text-xs">Light color<input aria-label="Selected light color" type="color" disabled={busy} value={selectedItem.effectColor??DEFAULT_PARK_LIGHT_COLOR} onChange={e=>patch({effectColor:e.target.value})}/></label>}
            <SwimEditorButton type="button" className={button+" border-red-400/60 text-red-200"} disabled={busy} onClick={()=>void remove()}>Remove</SwimEditorButton>
          </div>
          {selectedItem.kind==="decor"&&<SceneRoamEditor scope="decor-tranquil" sceneId={scene.id+"_"+selectedItem.id} imageUrl={tranquilArtworkUrl(scene.id,selectedItem.id)} disabled={busy}/>}
        </section></div>}
    </>}
  </main>;
}
