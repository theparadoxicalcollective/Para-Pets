import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { safeSetPointerCapture } from "@/lib/homeCrossDevice";
import { DECOR_SWIM_AREA_LIMIT, DECOR_SWIM_FISH_LIMIT, type DecorSwimScene } from "@shared/decorSwimAreas";
import { containsSwimPoint, type SwimBounds, type SwimPoint, type WorldFishCatalogEntry, type WorldSwimArea } from "@shared/worlds/worldSwimAreas";

import DecorSwimFish from "./DecorSwimFish";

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
  const [previewSwimming, setPreviewSwimming] = useState(false);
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
  const areaAt = (q: SwimPoint) => [...areas].reverse().find(a => containsSwimPoint(a,q));
  const update = (next: WorldSwimArea[], fish: WorldFishCatalogEntry[] = value.swimFish) => onChange({swimAreas: next, swimFish: fish});
  const start = (e: PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (disabled || !e.isPrimary || e.button !== 0 || !mode) return;
    const q = point(e);
    setConfirmRemove(false);
    if (mode === "fish") {
      const area = areaAt(q);
      setSelected(area?.id ?? null);
      if (!choice) return;
      if (!area) {setMessage("Tap inside an outlined swim area."); return;}
      if (count >= DECOR_SWIM_FISH_LIMIT) {setMessage("Fish limit reached. Remove a fish first."); return;}
      const placed = {id: crypto.randomUUID(), fishId: choice.id, x: Math.min(1,Math.max(0,(q.x-area.x)/area.width)), y: Math.min(1,Math.max(0,(q.y-area.y)/area.height))};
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
    <div className="grid grid-cols-2 gap-2">
      <button type="button" className={button} aria-pressed={mode === "area"} disabled={disabled || !imageUrl} onClick={() => {setMode(mode === "area" ? null : "area");setChoice(null);setMessage("");}}>Create Swim Area</button>
      <button type="button" className={button} aria-pressed={mode === "fish"} disabled={disabled || !imageUrl} onClick={() => {setMode(mode === "fish" ? null : "fish");setChoice(null);setMessage("");}}>Add Fish</button>
    </div>
    {!imageUrl && <p className="text-[11px]">Upload decor artwork to enable these tools.</p>}
    {imageUrl && mode && <>
      <p className="text-xs">{mode === "area" ? "Drag over the water in the artwork to create a swim area." : "Choose a fish, then tap inside a swim area. Tap without a fish selected to edit an area."}</p>
      <div ref={surface} data-testid="decor-swim-surface" className="relative mx-auto aspect-square w-full max-w-[320px] touch-none overflow-hidden rounded-lg border border-[#b99a4c]/65 bg-[#10291d]"
        onPointerDown={start} onPointerMove={e => {if (drag.current?.id === e.pointerId) setDrawing(bounds(drag.current.start,point(e)));}} onPointerUp={finish}
        onPointerCancel={() => {drag.current=null;setDrawing(null);}} onLostPointerCapture={() => {drag.current=null;setDrawing(null);}}>
        <img src={imageUrl} alt="Decoration swim area preview" className="pointer-events-none absolute inset-0 h-full w-full object-contain" draggable={false}/>
        {previewSwimming && <DecorSwimFish scene={value} size={surfaceSize} />}
        {/* Static markers are visible when not previewing live tracks. */}
        {areas.map(a => <div key={a.id} className="pointer-events-none absolute z-[3] border-2 bg-[#72d6c0]/10" style={{...box(a),borderColor:"#83e0cb",borderStyle:selected===a.id?"solid":"dashed"}}>
          {!previewSwimming && a.fish.map(f => {const entry=value.swimFish.find(item=>item.id===f.fishId);return entry?.imageUrl && <img key={f.id} src={entry.imageUrl} alt="" className="absolute h-7 w-7 object-contain" style={{left:`${f.x*100}%`,top:`${f.y*100}%`,transform:"translate(-50%,-50%)"}}/>;})}
          <span className="absolute top-0 left-0 bg-[#10291d]/90 px-1 text-[10px]">{a.fish.length} fish</span>
        </div>)}
        {drawing && <div className="pointer-events-none absolute z-[4] border-2 border-dashed border-[#83e0cb] bg-[#72d6c0]/20" style={box(drawing)}/>}
      </div>
      {count > 0 && <button type="button" className={button} aria-pressed={previewSwimming} onClick={() => setPreviewSwimming(v=>!v)}>{previewSwimming?"Show placement markers":"Preview Swimming"}</button>}
      {mode === "fish" && <>
        {catalog.isLoading ? <p className="text-xs">Loading fish…</p> : catalog.isError ? <button type="button" className={button} onClick={() => void catalog.refetch()}>Retry fish list</button> :
          <div className="grid grid-cols-3 gap-1">
            {catalog.data?.fish.map(f => <button type="button" key={f.id} aria-label={`Select ${f.name}`} aria-pressed={choice?.id===f.id}
              disabled={disabled} className="min-w-0 rounded border bg-[#214532] p-1 text-[10px]" style={{borderColor:choice?.id===f.id?"#83e0cb":"#b99a4c55"}} onClick={() => {setChoice(f);setMessage("Tap a swim area to place the fish.");}}>
              <img src={f.imageUrl!} alt="" className="h-10 w-full object-contain" draggable={false}/><span className="block truncate">{f.name}</span>
            </button>)}
            {!catalog.data?.fish.length && <p className="col-span-3 text-xs">No fish available.</p>}
          </div>}
        <div className="flex justify-between gap-1">
          <button type="button" className={button} disabled={!page} onClick={() => setPage(n=>n-1)}>Previous</button>
          <button type="button" className={button} onClick={() => setChoice(null)}>Select Area</button>
          <button type="button" className={button} disabled={!catalog.data?.more} onClick={() => setPage(n=>n+1)}>Next</button>
        </div>
      </>}
      {active && <div className="flex flex-wrap items-center gap-1">
        <span className="flex-1 text-xs">{active.fish.length} fish in area</span>
        <button type="button" className={button} disabled={disabled || !active.fish.length} onClick={() => {update(areas.map(a => a.id===active.id?{...a,fish:a.fish.slice(0,-1)}:a));setChoice(null);}}>Undo Fish</button>
        <button type="button" className={button} disabled={disabled} onClick={() => {
          if (!confirmRemove && active.fish.length) {setConfirmRemove(true);return;}
          update(areas.filter(a=>a.id!==active.id));setSelected(null);setConfirmRemove(false);
        }}>{confirmRemove?"Remove all?":"Remove Area"}</button>
      </div>}
      {active && active.fish.length > 0 && <div className="flex flex-wrap gap-1">
        {active.fish.map((fish,index) => {
          const entry=value.swimFish.find(f=>f.id===fish.fishId);
          return <button key={fish.id} type="button" className={button} disabled={disabled}
            aria-label={`Remove ${entry?.name ?? "fish"} ${index+1}`} onClick={() => update(areas.map(a=>a.id===active.id?{...a,fish:a.fish.filter(f=>f.id!==fish.id)}:a))}>
            {entry?.name ?? "Fish"} ×
          </button>;
        })}
      </div>}
      {message && <p role="status" className="text-xs text-[#83e0cb]">{message}</p>}
      <button type="button" className={button} onClick={() => setMode(null)}>Done Editing Fish</button>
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
      <button type="button" className={button} disabled={disabled || saving} onClick={async () => {
        setSaving(true);setStatus("");
        try {
          if (await onSave(draft.swimAreas)) {setConfirmed(draft);setStatus("Swim areas saved.");setDraft(null);}
          else setStatus("Could not save. Your draft is still here.");
        } catch {setStatus("Could not save. Your draft is still here.");}
        finally {setSaving(false);}
      }}>{saving?"Saving…":"Save Swim Areas & Fish"}</button>
      <button type="button" className={button} disabled={saving} onClick={() => {setDraft(null);setStatus("");}}>Discard Draft</button>
    </div>}
    {status && <p role="status" className="text-xs text-amber-100">{status}</p>}
  </div>;
}
