import {useRef,useState,useEffect,type PointerEvent as ReactPointerEvent} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {apiRequest} from "@/lib/queryClient";
import {safeSetPointerCapture} from "@/lib/homeCrossDevice";
import {sceneryArtworkUrl,sceneryRoot,type AnimatedScenery} from "@shared/animatedInsects";
import {ROAM_MIN_AREA_FRACTION,ROAM_AREA_LIMIT,ROAM_CREATURE_LIMIT,birdPerchInArea,birdPerchOnScene,defaultBirdRoamBounds,resizeRoamAreaPreservingPerches,type RoamArea,type RoamPoint,type RoamKind,type RoamPayload,type RoamScope} from "@shared/sceneRoam";
import SwimEditorButton from "./SwimEditorButton";
import SceneRoamArtwork from "./SceneRoamArtwork";

const button="min-h-10 rounded-lg border border-[#c9a65e]/60 bg-[#153c2a] px-3 py-2 text-xs font-semibold text-[#f5d98e] disabled:opacity-40";
type Props={scope:RoamScope;sceneId:string;imageUrl?:string|null;aspect?:number;disabled?:boolean;worldView?:{width:number;height:number;x:number;y:number;onClose:()=>void};initialMode?:"area"|"bird"|"insect"};
export default function SceneRoamEditor({scope,sceneId,imageUrl,aspect=1,disabled=false,initialMode,worldView}:Props){
  const touchButton=useRef<HTMLButtonElement|null>(null);
  const [atTop,setAtTop]=useState(false);
  const [selecting,setSelecting]=useState(false);
  const kind=initialMode==="bird"||initialMode==="insect"?initialMode:null;
  const title=kind==="bird"?"Birds & Roam Areas":kind==="insect"?"Insects & Roam Areas":"Roam Areas";
  const root="/api/admin/scene-roam/"+scope+"/"+sceneId;
  const queryClient=useQueryClient();
  const scene=useQuery<RoamPayload>({queryKey:[root],queryFn:async()=>(await apiRequest("GET",root)).json(),enabled:!!sceneId,staleTime:0});
  const [mode,setMode]=useState<"area"|"bird"|"insect"|null>(initialMode??null);
  const [selected,setSelected]=useState<string|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [quantity,setQuantity]=useState(1);
  const [birdPerchOnly,setBirdPerchOnly]=useState(false);
  const [movingPerch,setMovingPerch]=useState<{areaId:string;id:string}|null>(null);
  const perchPointer=useRef<{id:number;x:number;y:number}|null>(null);
  const [draftGeometry,setDraftGeometry]=useState<{x:number;y:number;width:number;height:number}|null>(null);
  useEffect(()=>{setDraftGeometry(null);},[selected]);
  const [drawing,setDrawing]=useState<{id:number;startX:number;startY:number;x:number;y:number}|null>(null);
  const surface=useRef<HTMLDivElement>(null);
  const [pendingCreature,setPendingCreature]=useState<{kind:RoamKind;assetId:string;name:string;remaining?:number;perchOnly?:boolean}|null>(null);
  const placingPerch=pendingCreature?.kind==="bird"||!!movingPerch;
  const catalogKind:RoamKind=mode==="bird"?"bird":"insect";
  const catalog=useQuery<AnimatedScenery[]>({queryKey:[sceneryRoot(catalogKind)],queryFn:async()=>(await apiRequest("GET",sceneryRoot(catalogKind))).json(),enabled:mode==="bird"||mode==="insect"});
  const areas=scene.data?.areas??[];
  const active=areas.find(a=>a.id===selected)??(areas.length===1?areas[0]:null);
  const count=areas.reduce((n,a)=>n+a.creatures.length,0);
  const geometry=draftGeometry??active;
  const point=(e:ReactPointerEvent<HTMLElement>)=>{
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
  const contains=(area:RoamArea,q:RoamPoint)=>q.x>=area.x&&q.x<=area.x+area.width&&q.y>=area.y&&q.y<=area.y+area.height;
  const placeBird=async(q:RoamPoint)=>{
    if(busy||disabled||!scene.data)return;
    if(movingPerch){
      const area=areas.find(a=>a.id===movingPerch.areaId);
      if(!area||!contains(area,q)){setMessage("Tap inside this bird's roam area. Resize the area first if you need more room.");return;}
      const perch=birdPerchInArea(area,q);
      if(await save(areas.map(a=>a.id===area.id?{...a,creatures:a.creatures.map(c=>c.id===movingPerch.id?{...c,perch}:c)}:a))){
        setMovingPerch(null);setSelected(area.id);setSelecting(true);setMessage("Bird's perch moved.");
      }
      return;
    }
    if(pendingCreature?.kind!=="bird"||count>=ROAM_CREATURE_LIMIT)return;
    // Prefer the selected area when rectangles overlap. Outside all areas,
    // create a nearby rectangle automatically so a perch needs only one tap.
    const existing=active&&contains(active,q)?active:areas.find(a=>contains(a,q));
    if(!existing&&areas.length>=ROAM_AREA_LIMIT){setMessage("Roam area limit reached. Tap inside an existing area.");return;}
    const area:RoamArea=existing??{id:crypto.randomUUID(),...defaultBirdRoamBounds(q,scope.startsWith("decor-")),creatures:[]};
    const bird={id:crypto.randomUUID(),kind:"bird" as const,assetId:pendingCreature.assetId,size:25,speed:1,
      perch:birdPerchInArea(area,q),perchOnly:pendingCreature.perchOnly===true};
    const next=existing?areas.map(a=>a.id===area.id?{...a,creatures:[...a.creatures,bird]}:a):[...areas,{...area,creatures:[bird]}];
    if(await save(next)){
      const remaining=Math.min((pendingCreature.remaining??1)-1,ROAM_CREATURE_LIMIT-count-1);
      setSelected(area.id);
      if(remaining>0){
        setPendingCreature({...pendingCreature,remaining});
        setMessage("Bird placed. Tap "+remaining+" more perch "+(remaining===1?"location.":"locations."));
      }else{
        setPendingCreature(null);setSelecting(true);setMessage("Bird placed at its perch.");
      }
    }
  };
  const resetPlacement=()=>{setPendingCreature(null);setMovingPerch(null);perchPointer.current=null;};
  const start=(e:ReactPointerEvent<HTMLDivElement>)=>{
    if(busy||disabled||!e.isPrimary||e.button!==0)return;
    if(placingPerch){
      e.preventDefault();e.stopPropagation();
      perchPointer.current={id:e.pointerId,x:e.clientX,y:e.clientY};
      safeSetPointerCapture(e.currentTarget,e.pointerId);return;
    }
    if(mode!=="area")return;
    e.preventDefault();e.stopPropagation();const q=point(e);
    setDrawing({id:e.pointerId,startX:q.x,startY:q.y,x:q.x,y:q.y});
    safeSetPointerCapture(e.currentTarget,e.pointerId);
  };
  const move=(e:ReactPointerEvent<HTMLDivElement>)=>{
    if(!drawing||e.pointerId!==drawing.id)return;
    e.stopPropagation();const q=point(e);setDrawing(d=>d?{...d,x:q.x,y:q.y}:d);
  };
  const end=(e:ReactPointerEvent<HTMLDivElement>)=>{
    const startPoint=perchPointer.current;
    if(startPoint?.id===e.pointerId){
      perchPointer.current=null;e.preventDefault();e.stopPropagation();
      if(Math.hypot(e.clientX-startPoint.x,e.clientY-startPoint.y)<=10)void placeBird(point(e));
      return;
    }
    if(!drawing||e.pointerId!==drawing.id)return;
    e.stopPropagation();const q=point(e),x=Math.min(drawing.startX,q.x),y=Math.min(drawing.startY,q.y),width=Math.abs(q.x-drawing.startX),height=Math.abs(q.y-drawing.startY);
    setDrawing(null);
    const rect=surface.current?.getBoundingClientRect();
    if(!rect||width<ROAM_MIN_AREA_FRACTION||height<ROAM_MIN_AREA_FRACTION||
        (worldView&&(width*rect.width<24||height*rect.height<24))){
      setMessage("Draw a larger rectangle to create a roam area.");return;
    }
    const id=crypto.randomUUID();
    void save([...areas,{id,x,y,width,height,creatures:[]}]).then(ok=>{if(ok){setSelected(id);setMode(worldView?kind:null);setMessage("Roam area created. Add a bird or insect.");}});
  };
  const add=async(kind:RoamKind,assetId:string,area=active)=>{
    if(!area){setMessage("Create or select a roam area first.");return;}
    if(count>=ROAM_CREATURE_LIMIT){setMessage("Roaming creature limit reached.");return;}
    const copies=Array.from({length:Math.min(quantity,ROAM_CREATURE_LIMIT-count)},()=>({id:crypto.randomUUID(),kind,assetId,size:25,speed:1}));
    if(await save(areas.map(a=>a.id===area.id?{...a,creatures:[...a.creatures,...copies]}:a))){setPendingCreature(null);setMessage("Added "+copies.length+" "+kind+(copies.length===1?"":"s")+" to the selected roam area.");}
  };
  const changeCreature=(areaId:string,id:string,changes:Partial<RoamArea["creatures"][number]>)=>
    void save(areas.map(a=>a.id===areaId?{...a,creatures:a.creatures.map(c=>c.id===id?{...c,...changes}:c)}:a));
  const updateGeometry=(changes:Partial<Pick<RoamArea,"x"|"y"|"width"|"height">>)=>{
    if(!active)return;
    const next={...(geometry??active),...changes};
    next.width=Math.max(ROAM_MIN_AREA_FRACTION,Math.min(next.width,1-next.x));next.height=Math.max(ROAM_MIN_AREA_FRACTION,Math.min(next.height,1-next.y));
    setDraftGeometry(next);
  };
  const saveGeometry=async(area:RoamArea,bounds:Pick<RoamArea,"x"|"y"|"width"|"height">)=>{
    const adjusted=resizeRoamAreaPreservingPerches(area,bounds);
    if(!adjusted){setMessage("The roam area must contain each bird's perch. Move the perch before shrinking its area.");return false;}
    return save(areas.map(a=>a.id===area.id?adjusted:a));
  };
  const resize=useRef<{id:number;corner:string;area:RoamArea}|null>(null);
  const cornerBounds=(e:ReactPointerEvent<HTMLButtonElement>)=>{
    const drag=resize.current;
    if(!drag||drag.id!==e.pointerId)return;
    const q=point(e),a=drag.area,right=a.x+a.width,bottom=a.y+a.height;
    const left=drag.corner.includes("w")?Math.min(q.x,right-ROAM_MIN_AREA_FRACTION):a.x;
    const top=drag.corner.includes("n")?Math.min(q.y,bottom-ROAM_MIN_AREA_FRACTION):a.y;
    return {x:left,y:top,width:(drag.corner.includes("e")?Math.max(q.x,left+ROAM_MIN_AREA_FRACTION):right)-left,
      height:(drag.corner.includes("s")?Math.max(q.y,top+ROAM_MIN_AREA_FRACTION):bottom)-top};
  };
  const draft=drawing?{x:Math.min(drawing.startX,drawing.x),y:Math.min(drawing.startY,drawing.y),width:Math.abs(drawing.x-drawing.startX),height:Math.abs(drawing.y-drawing.startY)}:null;
  const areaSurface=(<div ref={surface} data-testid="roam-editor-surface" className={worldView?"absolute touch-none":"relative mx-auto w-full max-w-[360px] overflow-hidden rounded border border-amber-400/50 bg-[#1a3928]"}
      style={worldView?{width:worldView.width,height:worldView.height,left:worldView.x,top:worldView.y,touchAction:"none"}:{aspectRatio:Math.max(.35,Math.min(3,aspect)),touchAction:mode==="area"||placingPerch?"none":"auto"}}
      onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={()=>{setDrawing(null);perchPointer.current=null;}} onLostPointerCapture={()=>{setDrawing(null);perchPointer.current=null;}}>
      {imageUrl&&<img src={imageUrl} alt="Scene preview" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full object-fill"/>}
      {!worldView&&scene.data&&<SceneRoamArtwork scope={scope} sceneId={sceneId} admin data={scene.data}/>}
      {areas.map((area,i)=><SwimEditorButton key={area.id} type="button" aria-label={"Select roam area "+(i+1)}
        className={"absolute border-2 border-dashed "+(active?.id===area.id?"border-amber-200":"border-cyan-200/60")}
        style={{left:((active?.id===area.id&&draftGeometry?draftGeometry.x:area.x)*100)+"%",top:((active?.id===area.id&&draftGeometry?draftGeometry.y:area.y)*100)+"%",width:((active?.id===area.id&&draftGeometry?draftGeometry.width:area.width)*100)+"%",height:((active?.id===area.id&&draftGeometry?draftGeometry.height:area.height)*100)+"%",background:"rgba(32,95,87,.09)",pointerEvents:mode==="area"||placingPerch?"none":"auto"}}
        onClick={()=>{if(placingPerch){void placeBird({x:area.x+area.width/2,y:area.y+area.height/2});return;}setSelected(area.id);setSelecting(false);if(pendingCreature)void add(pendingCreature.kind,pendingCreature.assetId,area);}} />)}
      {(!worldView||kind!=="insect")&&areas.flatMap(area=>area.creatures.filter(c=>c.kind==="bird").map(c=>{
        const q=birdPerchOnScene(area,c);
        return <span key={c.id} data-bird-perch-marker={c.id} aria-hidden="true" className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-amber-200 bg-[#153c2a]/85 shadow"
          style={{left:q.x*100+"%",top:q.y*100+"%"}}/>;
      }))}
      {worldView&&active&&geometry&&mode!=="area"&&!placingPerch&&["nw","ne","sw","se"].map(corner=><button key={corner}
        type="button" aria-label={"Resize roam area "+corner} disabled={busy}
        className="absolute h-6 w-6 -translate-x-1/2 -translate-y-1/2 touch-none rounded-full border border-amber-100 bg-[#21422c]"
        style={{left:100*(geometry.x+(corner.includes("e")?geometry.width:0))+"%",top:100*(geometry.y+(corner.includes("s")?geometry.height:0))+"%"}}
        onPointerDown={e=>{if(!e.isPrimary||e.button!==0)return;e.stopPropagation();resize.current={id:e.pointerId,corner,area:active};safeSetPointerCapture(e.currentTarget,e.pointerId);}}
        onPointerMove={e=>{const next=cornerBounds(e);if(next)setDraftGeometry(next);}}
        onPointerUp={e=>{const next=cornerBounds(e);if(!next)return;resize.current=null;void saveGeometry(active,next).finally(()=>setDraftGeometry(null));}}
        onLostPointerCapture={()=>{if(resize.current){resize.current=null;setDraftGeometry(null);}}}/>)}
      {draft&&<div className="pointer-events-none absolute border-2 border-dashed border-amber-300 bg-amber-200/10" style={{left:draft.x*100+"%",top:draft.y*100+"%",width:draft.width*100+"%",height:draft.height*100+"%"}}/>}
    </div>);
  const panel=(<section onPointerDownCapture={e=>{touchButton.current=e.pointerType==="touch"?(e.target as Element).closest("button"):null;}}
    onClickCapture={e=>{const origin=touchButton.current;touchButton.current=null;if(e.detail&&origin&&origin!==(e.target as Element).closest("button")){e.preventDefault();e.stopPropagation();}}}
    data-testid={"scene-roam-editor-"+scope} className="space-y-2 rounded-xl border border-[#b99a4c]/55 bg-[#10291d] p-3 text-amber-100">
    {!worldView&&<><strong className="block text-sm text-[#f5d98e]">Birds, Insects &amp; Roam Areas</strong>
    <p className="text-xs text-amber-100/75">Tap a perch to place a bird, or draw a roam area for insects. You can adjust flight bounds after placing a bird. Fish swim areas are separate.</p>
    <div className="grid grid-cols-3 gap-1">
      <SwimEditorButton type="button" className={button} disabled={disabled||busy||scene.isLoading} aria-pressed={mode==="bird"} onClick={()=>{resetPlacement();setMessage("");setMode(mode==="bird"?null:"bird");}}>Add Bird</SwimEditorButton>
      <SwimEditorButton type="button" className={button} disabled={disabled||busy||scene.isLoading} aria-pressed={mode==="insect"} onClick={()=>{resetPlacement();setMessage("");setMode(mode==="insect"?null:"insect");}}>Add Insect</SwimEditorButton>
      <SwimEditorButton type="button" className={button} disabled={disabled||busy||areas.length>=ROAM_AREA_LIMIT||scene.isLoading} aria-pressed={mode==="area"} onClick={()=>{resetPlacement();setMessage("");setMode(mode==="area"?null:"area");}}>Create Roam Area</SwimEditorButton>
    </div>
    </>}
    {worldView&&<><div className="flex items-center gap-1"><strong className="mr-auto text-sm">{title}</strong><SwimEditorButton className={button} onClick={()=>setAtTop(!atTop)}>{atTop?"↓ Bottom":"↑ Top"}</SwimEditorButton><SwimEditorButton className={button} disabled={busy} onClick={worldView.onClose}>Done</SwimEditorButton></div>
      <div className="flex gap-1"><SwimEditorButton className={button+" flex-1"} disabled={busy||!scene.data||areas.length>=ROAM_AREA_LIMIT} onClick={()=>{resetPlacement();setMessage("");setMode("area");setSelecting(false);}}>Create Roam Area</SwimEditorButton>
      <SwimEditorButton className={button+" flex-1"} disabled={!areas.length} onClick={()=>{resetPlacement();setMessage("");setMode(null);setSelecting(true);}}>Select area</SwimEditorButton>
      {(kind?[kind]:["bird","insect"] as const).map(k=><SwimEditorButton key={k} className={button+" flex-1"} onClick={()=>{resetPlacement();setMessage("");setMode(mode===k?null:k);setSelecting(false);}}>Add {k==="bird"?"Bird":"Insect"}</SwimEditorButton>)}</div></>}
    {scene.isError&&<SwimEditorButton className={button} onClick={()=>void scene.refetch()}>Retry loading roam areas</SwimEditorButton>}
    {message&&<p role="status" className="rounded bg-black/40 p-2 text-xs">{message}</p>}
    {!worldView&&areaSurface}
    {placingPerch&&<div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="flex-1">{movingPerch?"Tap the bird's new resting point.":"Tap a branch, ledge or perch directly on the artwork."}</span>
      <SwimEditorButton className={button} disabled={busy} onClick={()=>{const area=movingPerch?areas.find(a=>a.id===movingPerch.areaId):active;void placeBird(area?{x:area.x+area.width/2,y:area.y+area.height/2}:{x:.5,y:.5});}}>Use center</SwimEditorButton>
      <SwimEditorButton className={button} disabled={busy} onClick={()=>{resetPlacement();setMessage("");}}>Cancel placement</SwimEditorButton>
    </div>}
    {mode==="area"&&<p className="text-xs">Drag a rectangle across the scene to create a new roam area.</p>}
    {(mode==="bird"||mode==="insect")&&<div className="space-y-2">
      <p className="text-xs">{mode==="bird"?"Choose a bird, then tap its perch. A nearby roaming area will be created if needed.":worldView?(areas.length?"Choose a creature, then tap a roam area.":"Create a roam area first.") : active?"Adding to selected roam area.":"Select an area above first, or create one."}</p>
      {mode==="bird"&&<SwimEditorButton className={button+" w-full"} aria-pressed={birdPerchOnly} disabled={busy} onClick={()=>setBirdPerchOnly(v=>!v)}>{birdPerchOnly?"Perch only · no flights":"Perch & occasional flights"}</SwimEditorButton>}
      <label className="flex items-center gap-2 text-xs">Quantity <input aria-label="Roaming creature quantity" type="number" min={1} max={Math.max(1,Math.min(12,ROAM_CREATURE_LIMIT-count))} className="w-20 rounded border border-amber-400/40 bg-[#122a20] p-2 text-base text-amber-100"
        disabled={busy||count>=ROAM_CREATURE_LIMIT} value={Math.min(quantity,Math.max(1,ROAM_CREATURE_LIMIT-count))} onChange={e=>setQuantity(Math.max(1,Math.min(12,ROAM_CREATURE_LIMIT-count,Number(e.target.value)||1)))}/></label>
      {catalog.isLoading?<p className="text-xs">Loading {mode}s…</p>:catalog.isError?<SwimEditorButton className={button} onClick={()=>void catalog.refetch()}>Retry catalog</SwimEditorButton>:
        <div className="grid max-h-40 grid-cols-2 gap-2 overflow-y-auto">{catalog.data?.map(asset=><SwimEditorButton type="button" key={asset.id}
          className={button+" flex flex-col items-center"} disabled={busy||(mode==="insect"&&(worldView?!areas.length:!active))||count>=ROAM_CREATURE_LIMIT}
          onClick={()=>{
            if(mode==="bird"){
              setMovingPerch(null);setPendingCreature({kind:"bird",assetId:asset.id,name:asset.name,remaining:Math.min(quantity,ROAM_CREATURE_LIMIT-count),perchOnly:birdPerchOnly});
              setMode(null);setSelecting(false);setMessage("Tap a perch to place "+asset.name+".");return;
            }
            if(!worldView){void add(catalogKind,asset.id);return;}
            setPendingCreature({kind:catalogKind,assetId:asset.id,name:asset.name});setMode(null);setMessage("Tap a roam area to place "+asset.name+".");
          }}><img src={sceneryArtworkUrl(mode,asset.id)} alt="" className="h-12 w-12 object-contain"/><span className="truncate max-w-full">{asset.name}</span></SwimEditorButton>)}
        {!catalog.data?.length&&<p className="col-span-2 text-xs">Create {mode}s in Admin Realm → Add Character first.</p>}</div>}
    </div>}
    {(!worldView||selecting)&&!placingPerch&&active&&geometry&&<div className="space-y-2 rounded border border-amber-400/40 p-2 text-xs">
      <strong>Edit selected roam area</strong>
      <div className="grid grid-cols-2 gap-2">{(["x","y","width","height"] as const).map(axis=><label key={axis} className="space-y-1">{axis==="x"?"Left":axis==="y"?"Top":axis==="width"?"Width":"Height"} (%)
        <input className="block w-full rounded bg-[#183b28] p-2 text-base text-amber-100" aria-label={"Roam "+axis} type="number" min={0} max={100} step={0.1} value={Number((geometry[axis]*100).toFixed(1))} disabled={busy} onChange={e=>updateGeometry({[axis]:Math.max(axis==="x"||axis==="y"?0:ROAM_MIN_AREA_FRACTION,Math.min(1,Number(e.target.value)/100))})}/></label>)}</div>
      {draftGeometry&&<div className="flex gap-2"><SwimEditorButton className={button} onClick={()=>setDraftGeometry(null)} disabled={busy}>Discard Bounds</SwimEditorButton><SwimEditorButton className={button} disabled={busy} onClick={()=>{void saveGeometry(active,geometry).then(ok=>{if(ok)setDraftGeometry(null);});}}>Save Bounds</SwimEditorButton></div>}
    </div>}
    {(!worldView||selecting)&&!placingPerch&&areas.map((area,i)=><div key={area.id} className="rounded border border-amber-300/30 p-2 text-xs">
      <div className="flex items-center gap-2"><SwimEditorButton className={button+" flex-1 text-left"} aria-pressed={active?.id===area.id} onClick={()=>setSelected(area.id)}>Roam Area {i+1} · {area.creatures.length} creatures</SwimEditorButton>
        <SwimEditorButton type="button" className={button+" text-red-200"} disabled={busy} onClick={()=>{if(window.confirm("Remove this roam area and its creatures?"))void save(areas.filter(a=>a.id!==area.id)).then(ok=>{if(ok)setSelected(null);});}}>Remove</SwimEditorButton></div>
      {active?.id===area.id&&area.creatures.filter(c=>!worldView||!kind||c.kind===kind).map(c=><div key={c.id} className="mt-2 space-y-1 rounded bg-black/25 p-2">
        <div className="flex items-center justify-between"><span>{c.kind==="bird"?"Bird":"Insect"} · {scene.data?.catalog[c.kind+":"+c.assetId]?.name??"Missing catalog asset"}</span>
          <SwimEditorButton type="button" className={button} disabled={busy} onClick={()=>void save(areas.map(a=>a.id===area.id?{...a,creatures:a.creatures.filter(v=>v.id!==c.id)}:a))}>Remove</SwimEditorButton></div>
        {c.kind==="bird"&&<div className="flex flex-wrap gap-1">
          <SwimEditorButton className={button} disabled={busy} onClick={()=>{setPendingCreature(null);setMovingPerch({areaId:area.id,id:c.id});setMode(null);setMessage("Tap a new perch inside this roam area.");}}>Move perch</SwimEditorButton>
          <SwimEditorButton className={button} aria-pressed={c.perchOnly===true} disabled={busy} onClick={()=>changeCreature(area.id,c.id,{perchOnly:c.perchOnly!==true})}>{c.perchOnly?"Perch only":"Occasional flights"}</SwimEditorButton>
        </div>}
        <label className="flex items-center gap-2">Size <input aria-label="Creature size" type="range" min={5} max={40} value={c.size} disabled={busy} onChange={e=>changeCreature(area.id,c.id,{size:Number(e.target.value)})}/><span>{c.size}%</span></label>
        <label className="flex items-center gap-2">Speed <input aria-label="Creature speed" type="range" min={.3} max={3} step={.1} value={c.speed} disabled={busy} onChange={e=>changeCreature(area.id,c.id,{speed:Number(e.target.value)})}/><span>{c.speed.toFixed(1)}×</span></label>
      </div>)}
    </div>)}
    {!worldView&&<p className="text-xs opacity-70">Changes save immediately. Perches, areas, and creature sizes are relative to the artwork on every device.</p>}
  </section>);
  if(!worldView)return panel;
  return <div className="absolute inset-0 z-20 overflow-hidden" onPointerDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}>{areaSurface}<div className={"absolute inset-x-3 mx-auto max-h-[48%] max-w-sm overflow-y-auto overscroll-contain "+(atTop?"top-20":"bottom-[max(12px,env(safe-area-inset-bottom))]")}>{panel}</div></div>;
}
