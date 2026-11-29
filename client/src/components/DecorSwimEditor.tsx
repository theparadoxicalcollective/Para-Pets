import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { safeSetPointerCapture } from "@/lib/homeCrossDevice";
import { DECOR_SWIM_AREA_LIMIT, DECOR_SWIM_FISH_LIMIT, type DecorSwimScene } from "@shared/decorSwimAreas";
import { containsSwimAreaPoint, reshapeSwimArea, swimAreaCorners, swimAreaFishPoint, swimShapePoint, type SwimBounds, type SwimPoint, type WorldFishCatalogEntry, type WorldSwimArea } from "@shared/worlds/worldSwimAreas";

import DecorSwimFish from "./DecorSwimFish";
import SwimAreaOutline from "./SwimAreaOutline";
import SwimEditorButton from "./SwimEditorButton";

const button = "min-h-10 rounded-lg border border-[#b99a4c]/65 bg-[#214532] px-2 py-1.5 text-xs font-semibold text-[#f5d890] disabled:opacity-40";
export const EMPTY_DECOR_SWIM: DecorSwimScene = {swimAreas: [], swimFish: []};
const bounds = (a: SwimPoint, b: SwimPoint): SwimBounds => ({x: Math.min(a.x,b.x), y: Math.min(a.y,b.y), width: Math.abs(a.x-b.x), height: Math.abs(a.y-b.y)});
const box = (b: SwimBounds) => ({left: `${b.x*100}%`, top: `${b.y*100}%`, width: `${b.width*100}%`, height: `${b.height*100}%`});

/** Draft editor for uploaded artwork, shared by all three decor forms. */
export default function DecorSwimEditor({imageUrl, value, onChange, disabled = false}: {
  imageUrl: string | null | undefined; value: DecorSwimScene; onChange: (scene: DecorSwimScene) => void; disabled?: boolean;
}) {
  const [mode, setMode] = useState<"area" | "fish" | null>(null);
  const [page, setPage] = useState(0);
  const [choice, setChoice] = useState<WorldFishCatalogEntry | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [previewSwimming, setPreviewSwimming] = useState(true);
  const [surfaceSize, setSurfaceSize] = useState(0);
  const [drawing, setDrawing] = useState<SwimBounds | null>(null);
  const [message, setMessage] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const surface = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = surface.current;
    if (!node || !mode) return;
    const measure = () => setSurfaceSize(node.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [mode, imageUrl]);
  const cornerDrag = useRef<{id: number; area: WorldSwimArea; index: number; draft: WorldSwimArea; offset: SwimPoint} | null>(null);
  const [reshaped,setReshaped] = useState<WorldSwimArea|null>(null);
  // Show the real sizing and movement immediately, but don't rebuild live
  // tracks for every intermediate corner-drag or draw pointer sample.
  const livePreview = previewSwimming && !drawing && !reshaped;
  const drag = useRef<{id: number; start: SwimPoint} | null>(null);
  const catalog = useQuery<{fish: WorldFishCatalogEntry[]; more: boolean}>({
    queryKey: ["/api/admin/decor-swim/fish-catalog", page],
    enabled: mode === "fish",
    queryFn: async () => (await apiRequest("GET", `/api/admin/decor-swim/fish-catalog?page=${page}`)).json(),
    staleTime: 60_000,
  });
  const areas = value.swimAreas;
  const count = areas.reduce((n,a) => n+a.fish.length,0);
  const active = areas.find(a => a.id === selected);
  const point = (e: PointerEvent): SwimPoint => {
    const r = surface.current!.getBoundingClientRect();
    const clamp = (v: number) => Math.min(1, Math.max(0, v));
    const node = surface.current!;
    return {x: clamp((e.clientX-r.left-node.clientLeft)/Math.max(1,node.clientWidth)), y: clamp((e.clientY-r.top-node.clientTop)/Math.max(1,node.clientHeight))};
  };
  const areaAt = (q: SwimPoint) => [...areas].reverse().find(a => containsSwimAreaPoint(a,a,q));
  const update = (next: WorldSwimArea[], fish: WorldFishCatalogEntry[] = value.swimFish) => onChange({swimAreas: next, swimFish: fish});
  const cornerStart = (e: PointerEvent<HTMLButtonElement>, index: number) => {
    e.stopPropagation();
    if (disabled || mode !== "fish" || !active || !e.isPrimary || e.button !== 0) return;
    setChoice(null);
    setConfirmRemove(false);
    const initial=swimAreaCorners(active,active)[index], hit=point(e);
    cornerDrag.current={id:e.pointerId,area:active,index,draft:active,offset:{x:initial.x-hit.x,y:initial.y-hit.y}};
    safeSetPointerCapture(surface.current!,e.pointerId);
  };
  const cornerShape=(d:NonNullable<typeof cornerDrag.current>,e:PointerEvent<HTMLDivElement>)=>{
    const q=point(e),clamp=(v:number)=>Math.max(0,Math.min(1,v));
    return reshapeSwimArea(d.area,d.area,d.index,{x:clamp(q.x+d.offset.x),y:clamp(q.y+d.offset.y)});
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d=cornerDrag.current;
    if(d?.id===e.pointerId) {
      const next=cornerShape(d,e);
      if(next){d.draft=next;setReshaped(next);}
      return;
    }
    if(drag.current?.id===e.pointerId) setDrawing(bounds(drag.current.start,point(e)));
  };
  const cancel = () => {drag.current=null;cornerDrag.current=null;setDrawing(null);setReshaped(null);};
  const start = (e: PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (disabled || !e.isPrimary || e.button !== 0 || !mode || cornerDrag.current) return;
    const q = point(e);
    setConfirmRemove(false);
    if (mode === "fish") {
      const area = areaAt(q);
      setSelected(area?.id ?? null);
      if (!choice) return;
      if (!area) {setMessage("Tap inside an outlined swim area."); return;}
      if (count >= DECOR_SWIM_FISH_LIMIT) {setMessage("Fish limit reached. Remove a fish first."); return;}
      const placed = {id: crypto.randomUUID(), fishId: choice.id, ...swimAreaFishPoint(area,area,q)};
      update(areas.map(a => a.id === area.id ? {...a, fish: [...a.fish, placed]} : a),
        [...value.swimFish.filter(f => f.id !== choice.id), choice]);
      setMessage(`${choice.name} added.`); return;
    }
    if (areas.length >= DECOR_SWIM_AREA_LIMIT) {setMessage("Swim area limit reached."); return;}
    drag.current = {id: e.pointerId, start: q};
    setDrawing(bounds(q,q));
    safeSetPointerCapture(e.currentTarget,e.pointerId);
  };
  const finish = (e: PointerEvent<HTMLDivElement>) => {
    const d=cornerDrag.current;
    if(d?.id===e.pointerId) {
      const next=cornerShape(d,e) ?? d.draft;
      cancel();
      if(next!==d.area){update(areas.map(a=>a.id===next.id?next:a));setMessage("Swim area adjusted.");}
      return;
    }
    if (drag.current?.id !== e.pointerId) return;
    const b = bounds(drag.current.start,point(e));
    drag.current = null; setDrawing(null);
    if (b.width < .035 || b.height < .035) {setSelected(areaAt(point(e))?.id ?? null); setMessage("Drag from one corner of the water to another."); return;}
    const area: WorldSwimArea = {...b,id:crypto.randomUUID(),buildingId:null,groundLevel:1,fish:[]};
    update([...areas,area]); setSelected(area.id); setMode("fish"); setChoice(null); setMessage("Swim area created. Choose a fish!");
  };
  return <section data-testid="decor-swim-editor" className="space-y-2 rounded-xl border border-[#b99a4c]/55 bg-[#153523] p-2 text-amber-100"
    onPointerDown={e => e.stopPropagation()}>
    <strong className="block text-xs text-[#f5d98e]">Fish &amp; Swim Areas ({areas.length} areas · {count} fish)</strong>
    <SwimEditorButton type="button" className={button} aria-expanded={mode !== null} disabled={disabled || !imageUrl}
      onClick={() => {cancel();setMode(mode ? null : "fish");setChoice(null);setSelected(null);setMessage("");}}>Add Fish</SwimEditorButton>
    {!imageUrl && <p className="text-[11px]">Upload decor artwork to enable these tools.</p>}
    {imageUrl && mode && <>
      <SwimEditorButton type="button" className={button} aria-pressed={mode === "area"} disabled={disabled}
        style={mode === "area" ? {background:"#385745",borderColor:"#83e0cb"} : {}}
        onClick={() => {cancel();setMode(mode === "area" ? "fish" : "area");setChoice(null);setMessage("");}}>Create Swim Area</SwimEditorButton>
      <p className="text-xs">{mode === "area" ? "Drag over the water to create a swim area. Toggle off to adjust corners." : choice ? "Tap inside a swim area to place the selected fish, or choose Select Area to edit." : "Tap an outlined swim area, then drag any of its four corners to fit the water. Choose a fish to place it."}</p>
      <div ref={surface} data-testid="decor-swim-surface" className="relative mx-auto aspect-square w-full max-w-[320px] touch-none overflow-hidden rounded-lg border border-[#b99a4c]/65 bg-[#10291d]"
        onPointerDown={start} onPointerMove={move} onPointerUp={finish}
        onPointerCancel={cancel} onLostPointerCapture={e=>{if(e.target===e.currentTarget)cancel();}}>
        <img src={imageUrl} alt="Decoration swim area preview" className="pointer-events-none absolute inset-0 h-full w-full object-contain" draggable={false}/>
        {livePreview && <DecorSwimFish scene={value} size={surfaceSize} />}
        {/* Static markers are visible when not previewing live tracks. */}
        {areas.map(original => {
          const a=reshaped?.id===original.id?reshaped:original;
          return <SwimAreaOutline key={a.id} area={a} style={box(a)} testId="decor-swim-area-outline"
            selected={selected===a.id} editable={mode==="fish" && !choice && !disabled} onCornerDown={cornerStart}>
            {!livePreview && a.fish.map(f => {const entry=value.swimFish.find(item=>item.id===f.fishId),q=swimShapePoint(swimAreaCorners(a),f);return entry?.imageUrl && <img key={f.id} src={entry.imageUrl} alt="" className="absolute h-7 w-7 object-contain" style={{left:`${q.x*100}%`,top:`${q.y*100}%`,transform:"translate(-50%,-50%)"}}/>;})}
            <span className="absolute top-0 left-0 bg-[#10291d]/90 px-1 text-[10px]">{a.fish.length} fish</span>
          </SwimAreaOutline>;
        })}
        {drawing && <div className="pointer-events-none absolute z-[4] border-2 border-dashed border-[#83e0cb] bg-[#72d6c0]/20" style={box(drawing)}/>}
      </div>
      {count > 0 && <SwimEditorButton type="button" className={button} aria-pressed={previewSwimming} onClick={() => setPreviewSwimming(v=>!v)}>{previewSwimming?"Show placement markers":"Preview Swimming"}</SwimEditorButton>}
      {mode === "fish" && <>
        {catalog.isLoading ? <p className="text-xs">Loading fish…</p> : catalog.isError ? <SwimEditorButton type="button" className={button} onClick={() => void catalog.refetch()}>Retry fish list</SwimEditorButton> :
          <div className="grid grid-cols-3 gap-1">
            {catalog.data?.fish.map(f => <SwimEditorButton type="button" key={f.id} aria-label={`Select ${f.name}`} aria-pressed={choice?.id===f.id}
              disabled={disabled} className="min-w-0 touch-manipulation rounded border bg-[#214532] p-1 text-[10px]" style={{borderColor:choice?.id===f.id?"#83e0cb":"#b99a4c55"}} onClick={() => {setChoice(f);setMessage("Tap a swim area to place the fish.");}}>
              <img src={f.imageUrl!} alt="" className="h-10 w-full object-contain" draggable={false}/><span className="block truncate">{f.name}</span>
            </SwimEditorButton>)}
            {!catalog.data?.fish.length && <p className="col-span-3 text-xs">No fish available.</p>}
          </div>}
        <div className="flex justify-between gap-1">
          <SwimEditorButton type="button" className={button} disabled={!page} onClick={() => setPage(n=>n-1)}>Previous</SwimEditorButton>
          <SwimEditorButton type="button" className={button} onClick={() => setChoice(null)}>Select Area</SwimEditorButton>
          <SwimEditorButton type="button" className={button} disabled={!catalog.data?.more} onClick={() => setPage(n=>n+1)}>Next</SwimEditorButton>
        </div>
      </>}
      {active && <div className="flex flex-wrap items-center gap-1">
        <span className="flex-1 text-xs">{active.fish.length} fish in area</span>
        <SwimEditorButton type="button" className={button} disabled={disabled || !active.fish.length} onClick={() => {update(areas.map(a => a.id===active.id?{...a,fish:a.fish.slice(0,-1)}:a));setChoice(null);}}>Undo Fish</SwimEditorButton>
        <SwimEditorButton type="button" className={button} disabled={disabled} onClick={() => {
          if (!confirmRemove && active.fish.length) {setConfirmRemove(true);return;}
          update(areas.filter(a=>a.id!==active.id));setSelected(null);setConfirmRemove(false);
        }}>{confirmRemove?"Remove all?":"Remove Area"}</SwimEditorButton>
      </div>}
      {active && active.fish.length > 0 && <div className="flex flex-wrap gap-1">
        {active.fish.map((fish,index) => {
          const entry=value.swimFish.find(f=>f.id===fish.fishId);
          return <SwimEditorButton key={fish.id} type="button" className={button} disabled={disabled}
            aria-label={`Remove ${entry?.name ?? "fish"} ${index+1}`} onClick={() => update(areas.map(a=>a.id===active.id?{...a,fish:a.fish.filter(f=>f.id!==fish.id)}:a))}>
            {entry?.name ?? "Fish"} ×
          </SwimEditorButton>;
        })}
      </div>}
      {message && <p role="status" className="text-xs text-[#83e0cb]">{message}</p>}
      <SwimEditorButton type="button" className={button} onClick={() => {cancel();setMode(null);setChoice(null);setSelected(null);}}>Done Editing Fish</SwimEditorButton>
    </>}
  </section>;
}

/** Editors with individually saved settings keep a draft until explicit Save. */
export function SavedDecorSwimEditor({imageUrl, initial, disabled, onSave}: {
  imageUrl: string | null; initial?: DecorSwimScene; disabled?: boolean; onSave: (areas: WorldSwimArea[]) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<DecorSwimScene | null>(null);
  const [confirmed, setConfirmed] = useState<DecorSwimScene | null>(null);
  useEffect(() => {setConfirmed(null);}, [initial]);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  return <div className="space-y-1">
    <DecorSwimEditor imageUrl={imageUrl} value={draft ?? confirmed ?? initial ?? EMPTY_DECOR_SWIM} disabled={disabled || saving}
      onChange={value => {setDraft(value);setStatus("");}}/>
    {draft && <div className="flex gap-2">
      <SwimEditorButton type="button" className={button} disabled={disabled || saving} onClick={async () => {
        setSaving(true);setStatus("");
        try {
          if (await onSave(draft.swimAreas)) {setConfirmed(draft);setStatus("Swim areas saved.");setDraft(null);}
          else setStatus("Could not save. Your draft is still here.");
        } catch {setStatus("Could not save. Your draft is still here.");}
        finally {setSaving(false);}
      }}>{saving?"Saving…":"Save Swim Areas & Fish"}</SwimEditorButton>
      <SwimEditorButton type="button" className={button} disabled={saving} onClick={() => {setDraft(null);setStatus("");}}>Discard Draft</SwimEditorButton>
    </div>}
    {status && <p role="status" className="text-xs text-amber-100">{status}</p>}
  </div>;
}
