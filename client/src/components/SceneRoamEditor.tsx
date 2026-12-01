import {useRef,useState,useEffect,type PointerEvent as ReactPointerEvent} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {apiRequest} from "@/lib/queryClient";
import {safeSetPointerCapture} from "@/lib/homeCrossDevice";
import {sceneryArtworkUrl,sceneryRoot,type AnimatedScenery} from "@shared/animatedInsects";
import {ROAM_MIN_AREA_FRACTION,ROAM_AREA_LIMIT,ROAM_CREATURE_LIMIT,ROAM_MIN_CREATURE_SIZE,ROAM_MAX_CREATURE_SIZE,roamSceneExtent,roamCreatureAnchor,moveRoamCreatureAnchor,birdPerchInArea,defaultBirdRoamBounds,resizeRoamAreaPreservingPerches,reshapeRoamArea,roamCorners,roamIsContained,containsRoamPoint,type RoamArea,type RoamPoint,type RoamKind,type RoamPayload,type RoamScope} from "@shared/sceneRoam";
import SwimEditorButton from "./SwimEditorButton";
import SceneRoamArtwork from "./SceneRoamArtwork";

const button="min-h-10 rounded-lg border border-[#c9a65e]/60 bg-[#153c2a] px-3 py-2 text-xs font-semibold text-[#f5d98e] disabled:opacity-40";
type Props={scope:RoamScope;sceneId:string;imageUrl?:string|null;aspect?:number;disabled?:boolean;worldView?:{width:number;height:number;x:number;y:number;onClose:()=>void};initialMode?:"area"|"bird"|"insect";sleeping?:boolean};
export default function SceneRoamEditor({scope,sceneId,imageUrl,aspect=1,disabled=false,initialMode,worldView,sleeping=false}:Props){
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
  const [draftGeometry,setDraftGeometry]=useState<RoamArea|null>(null);
  useEffect(()=>{setDraftGeometry(null);},[selected]);
  const [drawing,setDrawing]=useState<{id:number;startX:number;startY:number;x:number;y:number}|null>(null);
  const surface=useRef<HTMLDivElement>(null);
  const [pendingCreature,setPendingCreature]=useState<{kind:RoamKind;assetId:string;name:string;remaining?:number;perchOnly?:boolean}|null>(null);
  const placingPerch=!!pendingCreature||!!movingPerch;
  const {min,max}=roamSceneExtent(scope),span=max-min;
  const position=(v:number)=>100*(v-min)/span+"%";
  const length=(v:number)=>100*v/span+"%";
  const [selectedCreature,setSelectedCreature]=useState<string|null>(null);
  const anchorDrag=useRef<{pointerId:number;areaId:string;id:string;x:number;y:number}|null>(null);
  const [draftAnchor,setDraftAnchor]=useState<{areaId:string;id:string;point:RoamPoint}|null>(null);
  const [draftSize,setDraftSize]=useState<{areaId:string;id:string;size:number}|null>(null);
  const sizeDraft=useRef<typeof draftSize>(null);
  const catalogKind:RoamKind=mode==="bird"?"bird":"insect";
  const catalog=useQuery<AnimatedScenery[]>({queryKey:[sceneryRoot(catalogKind)],queryFn:async()=>(await apiRequest("GET",sceneryRoot(catalogKind))).json(),enabled:mode==="bird"||mode==="insect"});
  const areas=(scene.data?.areas??[]).map(a=>scope==="world"?{...a,contained:true}:a);
  const active=areas.find(a=>a.id===selected)??(areas.length===1?areas[0]:null);
  const count=areas.reduce((n,a)=>n+a.creatures.length,0);
  const geometry=draftGeometry??active;
  const activeCreature=active?.creatures.find(c=>c.id===selectedCreature&&(!worldView||!kind||c.kind===kind))??active?.creatures.find(c=>!worldView||!kind||c.kind===kind);
  const previewAreas=areas.map(a=>{
    const shaped=draftGeometry?.id===a.id?draftGeometry:a;
    const moved=draftAnchor?.areaId===a.id?moveRoamCreatureAnchor(shaped,draftAnchor.id,draftAnchor.point,scope):shaped;
    return draftSize?.areaId===a.id?{...moved,creatures:moved.creatures.map(c=>c.id===draftSize.id?{...c,size:draftSize.size}:c)}:moved;
  });
  const clearSizeDraft=()=>{sizeDraft.current=null;setDraftSize(null);};
  const point=(e:ReactPointerEvent<HTMLElement>)=>{
    const r=surface.current?.getBoundingClientRect();
    if(!r?.width||!r.height)return {x:0,y:0};
    return {x:Math.max(min,Math.min(max,min+span*(e.clientX-r.left)/r.width)),y:Math.max(min,Math.min(max,min+span*(e.clientY-r.top)/r.height))};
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
  const contains=containsRoamPoint;
  const moveAnchor=async(areaId:string,id:string,q:RoamPoint)=>{
    const area=areas.find(a=>a.id===areaId), creature=area?.creatures.find(c=>c.id===id);
    if(!area||!creature)return;
    if(await save(areas.map(a=>a.id===areaId?moveRoamCreatureAnchor(a,id,q,scope):a))){
      setMovingPerch(null);setSelected(areaId);setSelectedCreature(id);setSelecting(true);
      setMessage(creature.kind==="bird"?"Bird's perch moved.":"Insect's starting spot moved.");
    }
  };
  const placeCreature=async(q:RoamPoint)=>{
    if(busy||disabled||!scene.data)return;
    if(movingPerch){await moveAnchor(movingPerch.areaId,movingPerch.id,q);return;}
    if(!pendingCreature||count>=ROAM_CREATURE_LIMIT)return;
    const existing=active&&contains(active,q)?active:areas.find(a=>contains(a,q));
    if(!existing&&areas.length>=ROAM_AREA_LIMIT){setMessage("Roam area limit reached. Tap inside an existing area.");return;}
    const area:RoamArea=existing??{id:crypto.randomUUID(),...defaultBirdRoamBounds(q,scope.startsWith("decor-")),creatures:[],...(scope==="world"?{contained:true}:{})};
    const anchor=birdPerchInArea(area,q), bird=pendingCreature.kind==="bird";
    const creature:RoamArea["creatures"][number]={id:crypto.randomUUID(),kind:pendingCreature.kind,assetId:pendingCreature.assetId,size:25,speed:1,
      ...(bird?{perch:anchor,perchOnly:pendingCreature.perchOnly===true}:{start:anchor})};
    const next=existing?areas.map(a=>a.id===area.id?{...a,creatures:[...a.creatures,creature]}:a):[...areas,{...area,creatures:[creature]}];
    if(await save(next)){
      const remaining=Math.min((pendingCreature.remaining??1)-1,ROAM_CREATURE_LIMIT-count-1);
      setSelected(area.id);setSelectedCreature(creature.id);
      if(remaining>0){
        setPendingCreature({...pendingCreature,remaining});
        setMessage((bird?"Bird placed. Tap ":"Insect placed. Tap ")+remaining+" more "+(bird?"perch ":"starting ")+(remaining===1?"location.":"locations."));
      }else{
        setPendingCreature(null);setSelecting(true);setMessage(bird?"Bird placed at its perch.":"Insect placed at its starting spot.");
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
      if(Math.hypot(e.clientX-startPoint.x,e.clientY-startPoint.y)<=10)void placeCreature(point(e));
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
    void save([...areas,{id,x,y,width,height,creatures:[],...(scope==="world"?{contained:true}:{})}]).then(ok=>{if(ok){setSelected(id);setMode(worldView?kind:null);setMessage("Roam area created. Add a bird or insect.");}});
  };
  const changeCreature=(areaId:string,id:string,changes:Partial<RoamArea["creatures"][number]>)=>
    void save(areas.map(a=>a.id===areaId?{...a,creatures:a.creatures.map(c=>c.id===id?{...c,...changes}:c)}:a));
  const commitSize=()=>{
    const next=sizeDraft.current;
    if(!next)return;
    clearSizeDraft();
    const current=areas.find(a=>a.id===next.areaId)?.creatures.find(c=>c.id===next.id);
    if(current&&current.size!==next.size)changeCreature(next.areaId,next.id,{size:next.size});
  };
  const updateGeometry=(changes:Partial<Pick<RoamArea,"x"|"y"|"width"|"height">>)=>{
    if(!active)return;
    const next={...(geometry??active),...changes};
    next.x=Math.max(min,Math.min(max-ROAM_MIN_AREA_FRACTION,next.x));next.y=Math.max(min,Math.min(max-ROAM_MIN_AREA_FRACTION,next.y));
    next.width=Math.max(ROAM_MIN_AREA_FRACTION,Math.min(next.width,max-next.x));next.height=Math.max(ROAM_MIN_AREA_FRACTION,Math.min(next.height,max-next.y));
    setDraftGeometry(resizeRoamAreaPreservingPerches(active,next)??next);
  };
  const saveGeometry=async(area:RoamArea,bounds:Pick<RoamArea,"x"|"y"|"width"|"height">)=>{
    const adjusted=resizeRoamAreaPreservingPerches(area,bounds);
    if(!adjusted){setMessage("The roam area must contain each perch and starting spot. Move the marker before shrinking its area.");return false;}
    return save(areas.map(a=>a.id===area.id?adjusted:a));
  };
  const resize=useRef<{id:number;index:number;area:RoamArea}|null>(null);
  const cornerBounds=(e:ReactPointerEvent<HTMLButtonElement>)=>{
    const drag=resize.current;
    if(!drag||drag.id!==e.pointerId)return null;
    return reshapeRoamArea(drag.area,drag.index,point(e),scope);
  };
  const draft=drawing?{x:Math.min(drawing.startX,drawing.x),y:Math.min(drawing.startY,drawing.y),width:Math.abs(drawing.x-drawing.startX),height:Math.abs(drawing.y-drawing.startY)}:null;
  const areaSurface=(<div ref={surface} data-testid="roam-editor-surface" className={worldView?"absolute touch-none":"relative mx-auto w-full max-w-[360px] overflow-hidden rounded border border-amber-400/50 bg-[#1a3928]"}
      style={worldView?{width:worldView.width,height:worldView.height,left:worldView.x,top:worldView.y,touchAction:"none"}:{aspectRatio:Math.max(.35,Math.min(3,aspect)),touchAction:mode==="area"||placingPerch?"none":"auto"}}
      onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={()=>{setDrawing(null);perchPointer.current=null;}} onLostPointerCapture={()=>{setDrawing(null);perchPointer.current=null;}}>
      {(!worldView||scope==="world")&&<div data-testid="roam-editor-reference" className="pointer-events-none absolute" style={{left:position(0),top:position(0),width:length(1),height:length(1)}}>
        {scope.startsWith("decor-")&&<div className="absolute inset-0 border border-amber-200/30"/>}
        {imageUrl&&<img src={imageUrl} alt="Scene preview" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full object-fill"/>}
        {scene.data&&<SceneRoamArtwork scope={scope} sceneId={sceneId} admin editing sleeping={sleeping} data={{...scene.data,areas:previewAreas}}/>}
      </div>}
      {previewAreas.map((area,i)=>{
        const g=active?.id===area.id&&draftGeometry?draftGeometry:area;
        const corners=roamCorners(g).map(p=>({x:(p.x-g.x)/g.width*100,y:(p.y-g.y)/g.height*100}));
        const shape=corners.map(p=>p.x+"% "+p.y+"%").join(",");
        const bounds={left:position(g.x),top:position(g.y),width:length(g.width),height:length(g.height)};
        return <div key={area.id} className="pointer-events-none absolute" style={bounds}>
          <SwimEditorButton type="button" aria-label={"Select roam area "+(i+1)}
            className="absolute inset-0 h-full w-full" style={{clipPath:"polygon("+shape+")",background:"rgba(32,95,87,.09)",pointerEvents:mode==="area"||placingPerch?"none":"auto"}}
            onClick={()=>{setSelected(area.id);setSelectedCreature(null);setSelecting(true);}}/>
          <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polygon points={corners.map(p=>p.x+","+p.y).join(" ")} fill="none" stroke={active?.id===area.id?"#fef3c7":"#a5f3fc"} strokeWidth="2" strokeDasharray="5 4" vectorEffect="non-scaling-stroke"/>
          </svg>
        </div>;
      })}
      {previewAreas.flatMap(area=>area.creatures.filter(c=>!worldView||!kind||c.kind===kind).map(c=>{
        const q=roamCreatureAnchor(area,c), isSelected=active?.id===area.id&&activeCreature?.id===c.id;
        return <button key={c.id} type="button" data-testid={"roam-anchor-"+c.id}
          data-bird-perch-marker={c.kind==="bird"?c.id:undefined} data-insect-start-marker={c.kind==="insect"?c.id:undefined}
          aria-label={c.kind==="bird"?"Bird perch marker":"Insect starting spot marker"} aria-pressed={isSelected}
          disabled={busy||disabled} className="absolute z-10 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 touch-none items-center justify-center rounded-full"
          style={{left:position(q.x),top:position(q.y),pointerEvents:mode==="area"||placingPerch?"none":"auto"}}
          onPointerDown={e=>{if(!e.isPrimary||e.button!==0)return;e.stopPropagation();e.preventDefault();setSelected(area.id);setSelectedCreature(c.id);setSelecting(true);anchorDrag.current={pointerId:e.pointerId,areaId:area.id,id:c.id,x:e.clientX,y:e.clientY};safeSetPointerCapture(e.currentTarget,e.pointerId);}}
          onPointerMove={e=>{const d=anchorDrag.current;if(d?.pointerId!==e.pointerId)return;e.stopPropagation();if(Math.hypot(e.clientX-d.x,e.clientY-d.y)>4)setDraftAnchor({areaId:d.areaId,id:d.id,point:point(e)});}}
          onPointerUp={e=>{const d=anchorDrag.current;if(d?.pointerId!==e.pointerId)return;e.stopPropagation();anchorDrag.current=null;if(Math.hypot(e.clientX-d.x,e.clientY-d.y)>4)void moveAnchor(d.areaId,d.id,point(e)).finally(()=>setDraftAnchor(null));else setDraftAnchor(null);}}
          onPointerCancel={()=>{anchorDrag.current=null;setDraftAnchor(null);}}
          onLostPointerCapture={()=>{if(anchorDrag.current){anchorDrag.current=null;setDraftAnchor(null);}}}
          onClick={e=>{e.stopPropagation();setSelected(area.id);setSelectedCreature(c.id);setSelecting(true);}}>
          <span className={"h-4 w-4 rounded-full border-[3px] shadow "+(isSelected?"border-amber-100 bg-[#153c2a] ring-2 ring-amber-300/40":"border-cyan-200 bg-[#153c2a]/85")}/>
        </button>;
      }))}
      {active&&geometry&&mode!=="area"&&!placingPerch&&["nw","ne","se","sw"].map((corner,index)=><button key={corner}
        type="button" aria-label={"Resize roam area "+corner} disabled={busy}
        className="absolute z-20 h-7 w-7 -translate-x-1/2 -translate-y-1/2 touch-none rounded-full border-2 border-amber-100 bg-[#21422c]"
        style={{left:position(roamCorners(geometry)[index].x),top:position(roamCorners(geometry)[index].y)}}
        onPointerDown={e=>{if(!e.isPrimary||e.button!==0)return;e.stopPropagation();e.preventDefault();resize.current={id:e.pointerId,index,area:active};safeSetPointerCapture(e.currentTarget,e.pointerId);}}
        onPointerMove={e=>{const next=cornerBounds(e);if(next)setDraftGeometry(next);}}
        onPointerUp={e=>{const next=cornerBounds(e);resize.current=null;if(!next){setDraftGeometry(null);setMessage("Keep the four corners in order without crossing.");return;}void save(areas.map(a=>a.id===active.id?next:a)).finally(()=>setDraftGeometry(null));}}
        onLostPointerCapture={()=>{if(resize.current){resize.current=null;setDraftGeometry(null);}}}/>)}
      {draft&&<div className="pointer-events-none absolute border-2 border-dashed border-amber-300 bg-amber-200/10" style={{left:position(draft.x),top:position(draft.y),width:length(draft.width),height:length(draft.height)}}/>}
    </div>);
  const panel=(<section onPointerDownCapture={e=>{touchButton.current=e.pointerType==="touch"?(e.target as Element).closest("button"):null;}}
    onClickCapture={e=>{const origin=touchButton.current;touchButton.current=null;if(e.detail&&origin&&origin!==(e.target as Element).closest("button")){e.preventDefault();e.stopPropagation();}}}
    data-testid={"scene-roam-editor-"+scope} className="space-y-2 rounded-xl border border-[#b99a4c]/55 bg-[#10291d] p-3 text-amber-100">
    {!worldView&&<><strong className="block text-sm text-[#f5d98e]">Birds, Insects &amp; Roam Areas</strong>
    <p className="text-xs text-amber-100/75">Choose a bird or insect, then tap its starting spot. Drag a round marker to move it, and drag the four corner handles to change its roam area. Fish swim areas are separate.</p>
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
    {!worldView&&<>{scope.startsWith("decor-")&&<p className="text-xs text-amber-100/75">The extra space around the artwork is available for roaming.</p>}{areaSurface}</>}
    {placingPerch&&<div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="flex-1">{movingPerch?"Tap the new resting or starting point.":pendingCreature?.kind==="bird"?"Tap a branch, ledge or perch directly on the artwork.":"Tap where the insect should begin roaming."}</span>
      <SwimEditorButton className={button} disabled={busy} onClick={()=>{const area=movingPerch?areas.find(a=>a.id===movingPerch.areaId):active;void placeCreature(area?{x:area.x+area.width/2,y:area.y+area.height/2}:{x:.5,y:.5});}}>Use center</SwimEditorButton>
      <SwimEditorButton className={button} disabled={busy} onClick={()=>{resetPlacement();setMessage("");}}>Cancel placement</SwimEditorButton>
    </div>}
    {mode==="area"&&<p className="text-xs">Drag a rectangle to create a roam area, then adjust each corner independently.</p>}
    {(mode==="bird"||mode==="insect")&&<div className="space-y-2">
      <p className="text-xs">{mode==="bird"?"Choose a bird, then tap its perch. A nearby roaming area will be created if needed.":"Choose an insect, then tap its starting spot. A nearby roaming area will be created if needed."}</p>
      {mode==="bird"&&<SwimEditorButton className={button+" w-full"} aria-pressed={birdPerchOnly} disabled={busy} onClick={()=>setBirdPerchOnly(v=>!v)}>{birdPerchOnly?"Perch only · no flights":"Perch & occasional flights"}</SwimEditorButton>}
      <label className="flex items-center gap-2 text-xs">Quantity <input aria-label="Roaming creature quantity" type="number" min={1} max={Math.max(1,Math.min(12,ROAM_CREATURE_LIMIT-count))} className="w-20 rounded border border-amber-400/40 bg-[#122a20] p-2 text-base text-amber-100"
        disabled={busy||count>=ROAM_CREATURE_LIMIT} value={Math.min(quantity,Math.max(1,ROAM_CREATURE_LIMIT-count))} onChange={e=>setQuantity(Math.max(1,Math.min(12,ROAM_CREATURE_LIMIT-count,Number(e.target.value)||1)))}/></label>
      {catalog.isLoading?<p className="text-xs">Loading {mode}s…</p>:catalog.isError?<SwimEditorButton className={button} onClick={()=>void catalog.refetch()}>Retry catalog</SwimEditorButton>:
        <div className="grid max-h-40 grid-cols-2 gap-2 overflow-y-auto">{catalog.data?.map(asset=><SwimEditorButton type="button" key={asset.id}
          className={button+" flex flex-col items-center"} disabled={busy||count>=ROAM_CREATURE_LIMIT}
          onClick={()=>{
            setMovingPerch(null);setPendingCreature({kind:catalogKind,assetId:asset.id,name:asset.name,remaining:Math.min(quantity,ROAM_CREATURE_LIMIT-count),perchOnly:mode==="bird"&&birdPerchOnly});
            setMode(null);setSelecting(false);setMessage("Tap "+(mode==="bird"?"a perch":"a starting spot")+" to place "+asset.name+".");
          }}><img src={sceneryArtworkUrl(mode,asset.id)} alt="" className="h-12 w-12 object-contain"/><span className="truncate max-w-full">{asset.name}</span></SwimEditorButton>)}
        {!catalog.data?.length&&<p className="col-span-2 text-xs">Create {mode}s in Admin Realm → Add Character first.</p>}</div>}
    </div>}
    {(!worldView||selecting)&&!placingPerch&&mode!=="area"&&active&&activeCreature&&<div className="space-y-2 rounded border border-amber-300/60 bg-black/25 p-2 text-xs">
      <strong>Selected {activeCreature.kind} · {scene.data?.catalog[activeCreature.kind+":"+activeCreature.assetId]?.name??"Missing catalog asset"}</strong>
      <div className="flex flex-wrap gap-1">
        <SwimEditorButton className={button} disabled={busy||disabled} onClick={()=>{setPendingCreature(null);setMovingPerch({areaId:active.id,id:activeCreature.id});setMode(null);setMessage(roamIsContained(active)?"Tap its new location inside the enclosure.":"Tap its new location, inside or outside the current roam area.");}}>{activeCreature.kind==="bird"?"Move perch":"Move starting spot"}</SwimEditorButton>
        {activeCreature.kind==="bird"&&<SwimEditorButton className={button} aria-pressed={activeCreature.perchOnly===true} disabled={busy||disabled} onClick={()=>changeCreature(active.id,activeCreature.id,{perchOnly:activeCreature.perchOnly!==true})}>{activeCreature.perchOnly?"Perch only":"Occasional flights"}</SwimEditorButton>}
      </div>
      <div className="flex items-center gap-2">
        <SwimEditorButton className={button} aria-label="Decrease creature size" disabled={busy||disabled||activeCreature.size<=ROAM_MIN_CREATURE_SIZE} onClick={()=>changeCreature(active.id,activeCreature.id,{size:Math.max(ROAM_MIN_CREATURE_SIZE,activeCreature.size-5)})}>−</SwimEditorButton>
        <label className="flex flex-1 items-center gap-1">Size <input className="min-w-0 flex-1" aria-label="Creature size" type="range" min={ROAM_MIN_CREATURE_SIZE} max={ROAM_MAX_CREATURE_SIZE}
          value={draftSize?.id===activeCreature.id?draftSize.size:activeCreature.size} disabled={busy||disabled}
          onChange={e=>{const draft={areaId:active.id,id:activeCreature.id,size:Number(e.target.value)};sizeDraft.current=draft;setDraftSize(draft);}}
          onPointerUp={commitSize} onKeyUp={commitSize} onBlur={commitSize} onPointerCancel={clearSizeDraft}/>
          <span>{draftSize?.id===activeCreature.id?draftSize.size:activeCreature.size}%</span></label>
        <SwimEditorButton className={button} aria-label="Increase creature size" disabled={busy||disabled||activeCreature.size>=ROAM_MAX_CREATURE_SIZE} onClick={()=>changeCreature(active.id,activeCreature.id,{size:Math.min(ROAM_MAX_CREATURE_SIZE,activeCreature.size+5)})}>+</SwimEditorButton>
      </div>
      <label className="flex items-center gap-2">Speed <input aria-label="Creature speed" type="range" min={.3} max={3} step={.1} value={activeCreature.speed} disabled={busy||disabled} onChange={e=>changeCreature(active.id,activeCreature.id,{speed:Number(e.target.value)})}/><span>{activeCreature.speed.toFixed(1)}×</span></label>
      <p className="opacity-75">Tap another marker or creature below to select it. Size adjusts the whole creature, not individual parts.</p>
    </div>}
    {(!worldView||selecting)&&!placingPerch&&active&&geometry&&<div className="space-y-2 rounded border border-amber-400/40 p-2 text-xs">
      <strong>Edit selected roam area</strong>
      <SwimEditorButton className={button+" w-full"} aria-pressed={roamIsContained(active)} disabled={busy||!!active.corners||scope==="world"} onClick={()=>void save(areas.map(a=>a.id===active.id?{...a,contained:!roamIsContained(a)}:a))}>{roamIsContained(active)?"✓ Keep creatures inside":"Keep creatures inside"}</SwimEditorButton>
      <p className="opacity-75">Drag any corner to fit a cage. World and shaped areas always keep creatures inside.</p>
      <div className="grid grid-cols-2 gap-2">{(["x","y","width","height"] as const).map(axis=><label key={axis} className="space-y-1">{axis==="x"?"Left":axis==="y"?"Top":axis==="width"?"Width":"Height"} (%)
        <input className="block w-full rounded bg-[#183b28] p-2 text-base text-amber-100" aria-label={"Roam "+axis} type="number" min={(axis==="x"||axis==="y"?min:ROAM_MIN_AREA_FRACTION)*100} max={(axis==="x"||axis==="y"?max:span)*100} step={0.1} value={Number((geometry[axis]*100).toFixed(1))} disabled={busy} onChange={e=>updateGeometry({[axis]:Math.max(axis==="x"||axis==="y"?min:ROAM_MIN_AREA_FRACTION,Math.min(axis==="x"||axis==="y"?max:span,Number(e.target.value)/100))})}/></label>)}</div>
      {draftGeometry&&<div className="flex gap-2"><SwimEditorButton className={button} onClick={()=>setDraftGeometry(null)} disabled={busy}>Discard Bounds</SwimEditorButton><SwimEditorButton className={button} disabled={busy} onClick={()=>{void saveGeometry(active,geometry).then(ok=>{if(ok)setDraftGeometry(null);});}}>Save Bounds</SwimEditorButton></div>}
    </div>}
    {(!worldView||selecting)&&!placingPerch&&areas.map((area,i)=><div key={area.id} className="rounded border border-amber-300/30 p-2 text-xs">
      <div className="flex items-center gap-2"><SwimEditorButton className={button+" flex-1 text-left"} aria-pressed={active?.id===area.id} onClick={()=>setSelected(area.id)}>Roam Area {i+1} · {area.creatures.length} creatures</SwimEditorButton>
        <SwimEditorButton type="button" className={button+" text-red-200"} disabled={busy} onClick={()=>{if(window.confirm("Remove this roam area and its creatures?"))void save(areas.filter(a=>a.id!==area.id)).then(ok=>{if(ok)setSelected(null);});}}>Remove</SwimEditorButton></div>
      {active?.id===area.id&&area.creatures.filter(c=>!worldView||!kind||c.kind===kind).map(c=><div key={c.id} className="mt-2 space-y-1 rounded bg-black/25 p-2">
        <div className="flex items-center gap-2">
          <SwimEditorButton className={button+" flex-1 text-left"} aria-pressed={activeCreature?.id===c.id} onClick={()=>{setSelected(area.id);setSelectedCreature(c.id);setSelecting(true);}}>{c.kind==="bird"?"Bird":"Insect"} · {scene.data?.catalog[c.kind+":"+c.assetId]?.name??"Missing catalog asset"} · {c.size}%</SwimEditorButton>
          <SwimEditorButton type="button" className={button} disabled={busy||disabled} onClick={()=>void save(areas.map(a=>a.id===area.id?{...a,creatures:a.creatures.filter(v=>v.id!==c.id)}:a))}>Remove</SwimEditorButton>
        </div>
      </div>)}
    </div>)}
    {!worldView&&<p className="text-xs opacity-70">Changes save immediately. Perches, areas, and creature sizes are relative to the artwork on every device.</p>}
  </section>);
  if(!worldView)return panel;
  return <div className="absolute inset-0 z-20 overflow-hidden" onPointerDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}>{areaSurface}<div className={"absolute inset-x-3 mx-auto max-h-[48%] max-w-sm overflow-y-auto overscroll-contain "+(atTop?"top-20":"bottom-[max(12px,env(safe-area-inset-bottom))]")}>{panel}</div></div>;
}
