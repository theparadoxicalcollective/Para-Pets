import { useRef, useState, type PointerEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { safeSetPointerCapture } from "@/lib/homeCrossDevice";
import {
  containsSwimAreaPoint, reshapeSwimArea, swimAreaCorners, swimAreaFishPoint, swimAreaBounds, SWIM_AREA_LIMIT, SWIM_FISH_LIMIT, SWIM_FISH_PER_AREA,
  SWIM_FISH_SIZE_MIN, SWIM_FISH_SIZE_MAX, SWIM_FISH_SIZE_DEFAULT, SWIM_FISH_SIZE_STEP, swimFishSizePercent,
  type SwimPoint, type WorldFishCatalogEntry, type WorldSwimArea, type WorldSwimScene,
} from "@shared/worlds/worldSwimAreas";

import SwimAreaOutline from "../SwimAreaOutline";
import SwimEditorButton from "../SwimEditorButton";

type Props = {
  worldId: string; worldName: string; buildingId: string | null; groundLevel: number;
  areas: WorldSwimArea[]; swimFish?: WorldFishCatalogEntry[]; width: number; height: number; panX: number; panY: number;
  /** Private scene editors may provide their own isolated save endpoint;
   * existing worlds retain their exact catalog and save paths. */
  catalogUrl?: string; saveAreas?: (areas: WorldSwimArea[]) => Promise<WorldSwimScene>; sceneLabel?: string;
  viewportWidth: number; viewportHeight: number; onSaved: (scene: WorldSwimScene) => void; onClose: () => void;
};
const button = "min-h-10 rounded-lg border border-[#b99a4c]/75 bg-[#214532] px-2 py-1.5 text-xs font-semibold text-[#f5d890] disabled:opacity-40";
const sizeButton = "min-h-9 min-w-9 rounded-md border border-[#b99a4c]/75 bg-[#214532] px-2 text-sm font-semibold text-[#f5d890] disabled:opacity-40";
function stepSize(size: number, direction: -1 | 1) {
  return Math.max(SWIM_FISH_SIZE_MIN, Math.min(SWIM_FISH_SIZE_MAX, size + direction * SWIM_FISH_SIZE_STEP));
}
function FishSizeControls({size, busy, onChange}: {size:number;busy:boolean;onChange:(size:number)=>void}) {
  return <div className="flex shrink-0 items-center gap-1">
    <SwimEditorButton className={sizeButton} aria-label="Decrease fish size" disabled={busy || size <= SWIM_FISH_SIZE_MIN}
      onClick={()=>onChange(stepSize(size,-1))}>−</SwimEditorButton>
    <span data-testid="world-fish-size" className="min-w-10 text-center text-xs tabular-nums" title="Percent of rarity-based fish size; limited by the available water">{size}%</span>
    <SwimEditorButton className={sizeButton} aria-label="Increase fish size" disabled={busy || size >= SWIM_FISH_SIZE_MAX}
      onClick={()=>onChange(stepSize(size,1))}>+</SwimEditorButton>
  </div>;
}
const accents: Record<string, string> = {
  swamp: "#6bc7a9", haunted_woods: "#a7a1e9", volcanic: "#f0a176", snowy_mountain: "#b5def1",
  sky_realm: "#a6d4ee", island: "#73d8d0", desert: "#e9c477", enchanted_grove: "#b0dc88",
};
export default function WorldFishEditor(p: Props) {
  const [mode, setMode] = useState<"area" | "fish">("fish");
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [dock, setDock] = useState<"top" | "bottom">("bottom");
  const [cornerActive, setCornerActive] = useState(false);
  const [selectedArea, setSelectedArea] = useState<string | null>(null);
  const [selectedFish, setSelectedFish] = useState<WorldFishCatalogEntry | null>(null);
  const [nextFishSize, setNextFishSize] = useState(SWIM_FISH_SIZE_DEFAULT);
  const [selectedPlacementId, setSelectedPlacementId] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [drawing, setDrawing] = useState<{start: SwimPoint; end: SwimPoint} | null>(null);
  const [ghost, setGhost] = useState<{fish: WorldFishCatalogEntry; x: number; y: number} | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const cornerDrag = useRef<{pointer:number;area:WorldSwimArea;index:number;draft:WorldSwimArea;offset:SwimPoint}|null>(null);
  const [reshaped,setReshaped]=useState<WorldSwimArea|null>(null);
  const drag = useRef<{pointer: number; start: SwimPoint} | null>(null);
  const fishDrag = useRef<{pointer: number; x: number; y: number; fish: WorldFishCatalogEntry; dragging: boolean; captureTarget: EventTarget | null} | null>(null);
  const saving = useRef(false);
  const fishClickGuard = useRef(false);
  const catalog = useQuery<{fish: WorldFishCatalogEntry[]; more: boolean}>({
    queryKey: p.catalogUrl ? [p.catalogUrl, page] : ["/api/admin/world-editor", p.worldId, "fish-catalog", page],
    enabled: mode === "fish" && catalogOpen,
    queryFn: async () => (await apiRequest("GET", `${p.catalogUrl ?? `/api/admin/world-editor/${p.worldId}/fish-catalog`}?page=${page}`)).json(),
    staleTime: 60_000,
  });
  const areas = p.areas.filter(a => a.buildingId === p.buildingId);
  const selection = areas.find(a => a.id === selectedArea);
  const selectedPlacement = selection?.fish.find(f=>f.id===selectedPlacementId) ?? selection?.fish.at(-1);
  const fishName = (fishId: string) => p.swimFish?.find(f=>f.id===fishId)?.name
    ?? catalog.data?.fish.find(f=>f.id===fishId)?.name ?? "Fish";
  const totalFish = p.areas.reduce((n, a) => n + a.fish.length, 0);
  const accent = accents[p.worldId] ?? "#e6c572";
  const position = (clientX: number, clientY: number): SwimPoint => {
    const r = root.current!.getBoundingClientRect();
    return {x: ((clientX - r.left) * p.viewportWidth / Math.max(1, r.width) - p.panX) / p.width,
      y: ((clientY - r.top) * p.viewportHeight / Math.max(1, r.height) - p.panY) / p.height};
  };
  const clamp = (q: SwimPoint): SwimPoint => ({x: Math.max(0, Math.min(1, q.x)), y: Math.max(0, Math.min(1, q.y))});
  const areaAt = (q: SwimPoint) => [...areas].reverse().find(a => containsSwimAreaPoint(a,swimAreaBounds(a, p.groundLevel), q));
  // Keep the compact toolbar on the opposite side of the water. Admins
  // can also move it manually to reach any other part of the scene.
  const dockAwayFrom = (q: SwimPoint) => setDock(p.panY + q.y * p.height > p.viewportHeight / 2 ? "top" : "bottom");
  const focusArea = (a: WorldSwimArea) => {
    const b=swimAreaBounds(a,p.groundLevel);
    dockAwayFrom({x:b.x+b.width/2,y:b.y+b.height/2});
  };
  const preview = drawing && {x: Math.min(drawing.start.x, drawing.end.x), y: Math.min(drawing.start.y, drawing.end.y),
    width: Math.abs(drawing.start.x - drawing.end.x), height: Math.abs(drawing.start.y - drawing.end.y)};
  const box = (b: {x: number; y: number; width: number; height: number}) => ({
    left: p.panX + b.x * p.width, top: p.panY + b.y * p.height, width: b.width * p.width, height: b.height * p.height,
    borderColor: accent,
  });
  const save = async (next: WorldSwimArea[], success: string) => {
    if (saving.current) return;
    setBusy(true); saving.current = true; setMessage("");
    try {
      const scene = p.saveAreas ? await p.saveAreas(next)
        : await (await apiRequest("PUT", `/api/admin/world-editor/${p.worldId}/swim-areas`, {areas: next})).json();
      p.onSaved(scene); setMessage(success);
    } catch { setMessage("Could not save. Please try again."); }
    finally { saving.current = false; setBusy(false); }
  };
  const addFish = (fish: WorldFishCatalogEntry, q: SwimPoint) => {
    const a = areaAt(q);
    if (!a) { setMessage("Drop the fish inside a marked swim area."); return; }
    if (a.fish.length >= SWIM_FISH_PER_AREA || totalFish >= SWIM_FISH_LIMIT) {
      setMessage("Fish limit reached. Remove a fish before adding another."); return;
    }
    const b = swimAreaBounds(a, p.groundLevel);
    const point = swimAreaFishPoint(a,b,q);
    setSelectedArea(a.id); setConfirmRemove(false); focusArea(a);
    const placement = {...point, id: crypto.randomUUID(), fishId: fish.id,
      ...(nextFishSize !== SWIM_FISH_SIZE_DEFAULT && {sizePercent:nextFishSize})};
    setSelectedPlacementId(placement.id);
    void save(p.areas.map(item => item.id === a.id ? {...item, fish: [...item.fish, placement]} : item),
      `${fish.name} added!`);
  };
  const resizeFish = (sizePercent: number) => {
    if (!selection || !selectedPlacement) return;
    void save(p.areas.map(a => a.id === selection.id ? {...a, fish: a.fish.map(f =>
      f.id === selectedPlacement.id ? {...f, sizePercent} : f)} : a), "Fish size saved.");
  };
  const cornerStart = (e:PointerEvent<HTMLButtonElement>,index:number) => {
    e.stopPropagation();
    if(busy||mode!=="fish"||!selection||!e.isPrimary||e.button!==0)return;
    setSelectedFish(null);setConfirmRemove(false);setCatalogOpen(false);setCornerActive(true);
    const initial=swimAreaCorners(selection,swimAreaBounds(selection,p.groundLevel))[index],hit=position(e.clientX,e.clientY);
    cornerDrag.current={pointer:e.pointerId,area:selection,index,draft:selection,offset:{x:initial.x-hit.x,y:initial.y-hit.y}};
    safeSetPointerCapture(surface.current!,e.pointerId);
  };
  const cornerShape = (d:NonNullable<typeof cornerDrag.current>,e:PointerEvent<HTMLDivElement>) => {
    const q=position(e.clientX,e.clientY);
    return reshapeSwimArea(d.area,swimAreaBounds(d.area,p.groundLevel),d.index,clamp({x:q.x+d.offset.x,y:q.y+d.offset.y}),p.groundLevel);
  };
  const cancel = () => {drag.current=null;cornerDrag.current=null;setDrawing(null);setReshaped(null);setCornerActive(false);};
  const start = (e: PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (busy || !e.isPrimary || e.button !== 0 || drag.current || cornerDrag.current) return;
    const q = position(e.clientX, e.clientY);
    if (mode === "fish") {
      if (selectedFish) addFish(selectedFish, q);
      else {
        const a=areaAt(q);
        setSelectedArea(a?.id ?? null);setSelectedPlacementId(null);setCatalogOpen(false);setConfirmRemove(false);
        if(a)focusArea(a);
      }
      return;
    }
    if (p.areas.length >= SWIM_AREA_LIMIT) { setMessage("Swim area limit reached."); return; }
    const start = clamp(q);
    drag.current = {pointer: e.pointerId, start};
    setDrawing({start, end: start});
    safeSetPointerCapture(e.currentTarget, e.pointerId);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const corner=cornerDrag.current;
    if(corner?.pointer===e.pointerId) {
      const next=cornerShape(corner,e);
      if(next){corner.draft=next;setReshaped(next);}
      return;
    }
    if (drag.current?.pointer !== e.pointerId) return;
    setDrawing({start: drag.current.start, end: clamp(position(e.clientX, e.clientY))});
  };
  const end = (e: PointerEvent<HTMLDivElement>) => {
    const corner=cornerDrag.current;
    if(corner?.pointer===e.pointerId){
      const next=cornerShape(corner,e)??corner.draft;
      cancel();
      if(next!==corner.area) {focusArea(next);void save(p.areas.map(a=>a.id===next.id?next:a),"Swim area adjusted.");}
      return;
    }
    const d = drag.current;
    if (d?.pointer !== e.pointerId) return;
    drag.current = null; setDrawing(null);
    const q = clamp(position(e.clientX, e.clientY));
    const b = {x: Math.min(d.start.x, q.x), y: Math.min(d.start.y, q.y),
      width: Math.abs(d.start.x - q.x), height: Math.abs(d.start.y - q.y)};
    if (b.width < .005 || b.height < .005 || b.width * p.width < 24 || b.height * p.height < 24) {
      setSelectedArea(areaAt(q)?.id ?? null); setMessage("Drag from one corner to another to create a swim area."); return;
    }
    const a: WorldSwimArea = {...b, id: crypto.randomUUID(), buildingId: p.buildingId, groundLevel: p.groundLevel, fish: []};
    setSelectedArea(a.id); setMode("fish"); setSelectedFish(null); focusArea(a);
    void save([...p.areas, a], "Swim area created. Choose a fish!");
  };
  const chooseFish = (fish: WorldFishCatalogEntry) => {
    setSelectedFish(fish); setCatalogOpen(false); setConfirmRemove(false);
    setMessage("Tap an outlined swim area to place the fish.");
  };
  const fishStart = (e: PointerEvent<HTMLButtonElement>, fish: WorldFishCatalogEntry) => {
    if (!e.isPrimary || e.button !== 0 || busy || fishDrag.current) return;
    const captureTarget=safeSetPointerCapture(root.current!,e.pointerId)?root.current
      :safeSetPointerCapture(e.currentTarget,e.pointerId)?e.currentTarget:null;
    fishDrag.current = {pointer:e.pointerId,x:e.clientX,y:e.clientY,fish,dragging:false,captureTarget};
    // Prefer the persistent root. Even if Safari retains implicit capture on
    // the tile, keep the hidden catalogue mounted until the gesture ends.
  };
  const fishMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = fishDrag.current;
    if (d?.pointer !== e.pointerId) return;
    if (!d.dragging && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 7) return;
    if (!d.dragging) {d.dragging=true;setSelectedFish(d.fish);setConfirmRemove(false);}
    const r = root.current!.getBoundingClientRect();
    setGhost({fish: d.fish, x: (e.clientX - r.left) * p.viewportWidth / Math.max(1,r.width), y: (e.clientY - r.top) * p.viewportHeight / Math.max(1,r.height)});
    e.stopPropagation();
  };
  const fishEnd = (e: PointerEvent<HTMLDivElement>) => {
    const d = fishDrag.current;
    if (d?.pointer !== e.pointerId) return;
    fishDrag.current = null; setGhost(null);
    // Closing the catalog synchronously can retarget the touch-generated
    // click to a different control underneath (e.g. Create Swim Area).
    // Treat this pointer release as the only activation of that gesture.
    fishClickGuard.current = true;
    e.preventDefault();
    chooseFish(d.fish);
    if (d.dragging || Math.hypot(e.clientX - d.x, e.clientY - d.y) >= 7) {
      // The catalogue is no longer a hit target. The drop belongs only to
      // the artwork coordinates and actual swim polygon, even over the
      // place formerly occupied by the catalogue.
      const r=root.current!.getBoundingClientRect();
      if(e.clientX>=r.left && e.clientX<=r.right && e.clientY>=r.top && e.clientY<=r.bottom)
        addFish(d.fish, position(e.clientX, e.clientY));
      else setMessage("Drop the fish inside a marked swim area.");
    }
    e.stopPropagation();
  };
  const fishCancel = (e: PointerEvent<HTMLDivElement>) => {
    if(fishDrag.current?.pointer!==e.pointerId)return;
    fishDrag.current=null;setGhost(null);setSelectedFish(null);
  };
  const controlsHidden = !!ghost || !!drawing || cornerActive;
  return <div ref={root} data-testid="world-fish-editor" className="pointer-events-none absolute inset-0 z-20 overflow-hidden"
    onPointerDownCapture={()=>{fishClickGuard.current=false;}}
    onClickCapture={e=>{if(fishClickGuard.current&&e.detail!==0){fishClickGuard.current=false;e.preventDefault();e.stopPropagation();}}}
    onPointerMoveCapture={fishMove} onPointerUpCapture={fishEnd} onPointerCancelCapture={fishCancel}
    onLostPointerCapture={e=>{if(e.target===fishDrag.current?.captureTarget)fishCancel(e);}}
    onPointerLeave={e=>{if(!fishDrag.current?.captureTarget)fishCancel(e);}}>
    <div ref={surface} data-testid="world-fish-surface" className="pointer-events-auto absolute inset-0 z-0 touch-none"
      style={{cursor: mode === "area" ? "crosshair" : "default"}}
      onPointerDown={start} onPointerMove={move} onPointerUp={end}
      onPointerCancel={cancel} onLostPointerCapture={e=>{if(e.target===e.currentTarget)cancel();}}>
      {areas.map(original => {
        const a=reshaped?.id===original.id?reshaped:original;
        return <SwimAreaOutline key={a.id} area={a} style={box(swimAreaBounds(a,p.groundLevel))}
          selected={a.id===selectedArea} editable={mode==="fish" && !catalogOpen && !selectedFish && !busy} accent={accent}
          onCornerDown={cornerStart} testId="world-fish-area-outline">
          <span className="absolute left-0 top-0 rounded-br bg-[#10291d]/90 px-1 text-[10px]" style={{color:accent}}>{a.fish.length} fish</span>
        </SwimAreaOutline>;
      })}
      {preview && <div className="pointer-events-none absolute rounded-md border-2 border-dashed bg-[#72d6c0]/20" style={box(preview)} />}
    </div>
    <section data-testid="world-fish-controls" data-dock={dock}
      className={`absolute inset-x-3 z-20 mx-auto max-w-lg overflow-y-auto rounded-xl border bg-[#10291d]/95 p-2 text-[#f4d999] shadow-xl ${controlsHidden ? "invisible pointer-events-none" : "pointer-events-auto"}`}
      style={{borderColor: accent, maxHeight: "min(48%, 420px)",
        ...(dock==="top" ? {top:"calc(max(12px, env(safe-area-inset-top, 0px)) + 52px)"} : {bottom:"max(12px, env(safe-area-inset-bottom, 0px))"})}}
      aria-hidden={controlsHidden}
      onPointerDown={e => e.stopPropagation()} onPointerMove={e => e.stopPropagation()} onPointerUp={e => e.stopPropagation()}>
      <div className="flex items-center gap-1">
        <div className="min-w-0 flex-1"><strong className="block truncate text-sm" style={{color: accent}}>Fish &amp; Swim Areas</strong>
          {catalogOpen && <span className="block truncate text-[11px]">{p.worldName} · {p.sceneLabel ?? (p.buildingId ? "Inside this building" : "Outdoors")}</span>}</div>
        <SwimEditorButton type="button" className={button} aria-label={`Move controls to ${dock==="top"?"bottom":"top"}`}
          onClick={()=>setDock(d=>d==="top"?"bottom":"top")}>{dock==="top"?"↓ Bottom":"↑ Top"}</SwimEditorButton>
        <SwimEditorButton type="button" className={button} disabled={busy} onClick={p.onClose}>Done</SwimEditorButton>
      </div>
      <div className="mt-1 grid grid-cols-3 gap-1">
        <SwimEditorButton type="button" className={button} aria-pressed={mode === "area"} style={mode === "area" ? {borderColor: accent, background: "#385745"} : {}} disabled={busy}
          onClick={() => {cancel(); setMode(mode==="area"?"fish":"area"); setCatalogOpen(false); setSelectedFish(null); setMessage("");}}>Create Swim Area</SwimEditorButton>
        <SwimEditorButton type="button" className={button} aria-pressed={mode==="fish"&&!catalogOpen&&!selectedFish} disabled={busy}
          onClick={() => {cancel();setMode("fish");setCatalogOpen(false);setSelectedFish(null);setMessage("");}}>Select area</SwimEditorButton>
        <SwimEditorButton type="button" className={button} aria-expanded={catalogOpen} style={catalogOpen||selectedFish ? {borderColor: accent, background: "#385745"} : {}} disabled={busy}
          onClick={() => {cancel(); setMode("fish"); setCatalogOpen(open=>!open); setSelectedFish(null); setNextFishSize(SWIM_FISH_SIZE_DEFAULT); setMessage("");}}>Add Fish</SwimEditorButton>
      </div>
      <p className="mt-1 text-xs leading-snug">{mode === "area" ? "Drag across the water; toggle off to adjust."
        : selectedFish ? `${selectedFish.name}: tap any marked water to place.` : catalogOpen ? "Drag a fish onto the water, or tap to select it." : "Tap an outline and drag its corners."}</p>
      {mode === "fish" && (catalogOpen || selectedFish) && <div className="mt-1 flex items-center justify-between gap-2 rounded-md border border-[#b99a4c]/30 px-2 py-1">
        <span className="text-xs">New fish size <span className="block text-[10px] opacity-80">Fits available water</span></span>
        <FishSizeControls size={nextFishSize} busy={busy} onChange={setNextFishSize}/>
      </div>}
      {mode === "fish" && catalogOpen && <div data-testid="world-fish-catalog" className="mt-1">
        {catalog.isLoading ? <p className="text-xs">Loading fish…</p> : catalog.isError ?
          <SwimEditorButton type="button" className={button} onClick={() => void catalog.refetch()}>Retry fish list</SwimEditorButton> :
          <div className="grid grid-cols-3 gap-1">
            {catalog.data?.fish.map(f => <button key={f.id} type="button" aria-label={`Select ${f.name}`} aria-pressed={selectedFish?.id === f.id}
              className="flex min-w-0 touch-none flex-col items-center rounded-md border bg-[#193c2c] p-1 text-center text-[10px] leading-tight"
              style={{borderColor: selectedFish?.id === f.id ? accent : "#b99a4c55"}} disabled={busy}
              onPointerDown={e => fishStart(e, f)}
              onClick={e => {if (e.detail === 0) chooseFish(f);}}>
              {f.imageUrl && <img src={f.imageUrl} alt="" draggable={false} className="h-9 w-full select-none object-contain" />}
              <span className="block w-full truncate">{f.name}</span>
              <span className="block text-[#e6cd86]">{f.starRarity ?? 1}★ · {f.facingDirection === "left" ? "Left" : "Right"}{f.fishSwimZone === "bottom" ? " · Bottom" : ""}</span>
            </button>)}
            {catalog.data?.fish.length === 0 && <p className="col-span-3 text-xs">No fish in the catalogue.</p>}
          </div>}
        <div className="mt-1 flex items-center justify-between gap-1">
          <SwimEditorButton type="button" className={button} disabled={!page || busy} onClick={() => setPage(n => n - 1)}>Previous</SwimEditorButton>
          <SwimEditorButton type="button" className={button} disabled={!catalog.data?.more || busy} onClick={() => setPage(n => n + 1)}>Next</SwimEditorButton>
        </div>
      </div>}
      {selection && mode==="fish" && !catalogOpen && !selectedFish && selectedPlacement && <div className="mt-1 flex items-center gap-1 rounded-md border border-[#b99a4c]/30 px-2 py-1">
        <label className="min-w-0 flex-1 text-[11px]">
          <span className="block">Fish size</span>
          <select aria-label="Choose fish to resize" className="w-full rounded border border-[#b99a4c]/55 bg-[#193c2c] p-1 text-xs text-[#f4d999]"
            disabled={busy} value={selectedPlacement.id} onChange={e=>setSelectedPlacementId(e.target.value)}>
            {selection.fish.map((f,i)=><option key={f.id} value={f.id}>{i+1}. {fishName(f.fishId)} ({swimFishSizePercent(f)}%)</option>)}
          </select>
        </label>
        <FishSizeControls size={swimFishSizePercent(selectedPlacement)} busy={busy} onChange={resizeFish}/>
      </div>}
      {selection && mode==="fish" && !catalogOpen && !selectedFish && <div className="mt-1 flex items-center gap-1 text-[11px]">
        <span className="flex-1">{selection.fish.length} fish in selected area</span>
        {selection.fish.length > 0 && <SwimEditorButton className={button} type="button" disabled={busy} onClick={() => void save(p.areas.map(a => a.id === selection.id ? {...a, fish: a.fish.slice(0, -1)} : a), "Last fish removed.")}>Undo fish</SwimEditorButton>}
        <SwimEditorButton className={button} type="button" disabled={busy} onClick={() => {
          if (!confirmRemove && selection.fish.length) {setConfirmRemove(true); return;}
          setConfirmRemove(false); setSelectedArea(null);
          void save(p.areas.filter(a => a.id !== selection.id), "Swim area removed.");
        }}>{confirmRemove ? "Remove all?" : "Remove area"}</SwimEditorButton>
      </div>}
      {(busy || message) && <p role="status" className="mt-1 text-xs" style={{color: accent}}>{busy ? "Saving…" : message}</p>}
    </section>
    {ghost?.fish.imageUrl && <img src={ghost.fish.imageUrl} alt="" draggable={false}
      className="pointer-events-none absolute z-30 h-16 w-16 object-contain opacity-90"
      style={{left: ghost.x - 32, top: ghost.y - 32}} />}
  </div>;
}
