import { useRef, useState, type PointerEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { adminBankUrl, playerBankUrl } from "@shared/worlds/worldBanks";
import { defaultLockBoxTiles, insetLockBoxCorners, lockBoxCenter, lockBoxPolygon, lockBoxTileBounds, translateLockBoxCorners, parseLockBoxTiles, type LockBoxCorners, type LockBoxLayout, type LockBoxTile } from "@shared/worlds/worldBankLockBoxes";
import type { RoomButton } from "@shared/worlds/worldRoomButtons";
import { safeSetPointerCapture } from "@/lib/homeCrossDevice";
import { bankRequest } from "@/lib/worldBankApi";
import SwimEditorButton from "../SwimEditorButton";

const button = "min-h-10 rounded-lg border border-[#c9a65e]/60 bg-[#153c2a] px-3 py-2 text-xs font-semibold text-[#f5d98e] disabled:opacity-40";
export default function WorldBankLockBoxEditor({ worldId, buildingId, parent, width, height, panX, onClose }: {
  worldId: string; buildingId: string; parent: RoomButton; width: number; height: number; panX: number; onClose: () => void;
}) {
  const url = adminBankUrl(worldId, buildingId) + "/lock-boxes/layout";
  const cache = useQueryClient();
  const query = useQuery<LockBoxLayout>({ queryKey: [url], queryFn: ({ signal }) => bankRequest(url, "GET", undefined, signal), staleTime: 0 });
  const [draft, setDraft] = useState<LockBoxTile[] | null>(null);
  const baseRevision = useRef<number | null>(null);
  const [selected, setSelected] = useState(1);
  const [cornersMode, setCornersMode] = useState(false);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const [atTop, setAtTop] = useState(false);
  const surface = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; corner: number | null; number: number; x: number; y: number; tiles: LockBoxTile[];
    priorDraft: LockBoxTile[] | null; priorRevision: number | null } | null>(null);
  const tiles = draft ?? query.data?.tiles ?? [];
  const valid = !!tiles.length && !!parseLockBoxTiles(tiles, tiles.length);
  const update = (next: LockBoxTile[]) => {
    if (baseRevision.current === null) baseRevision.current = query.data?.revision ?? null;
    setDraft(next); setMessage("");
  };
  const begin = (event: PointerEvent<HTMLButtonElement>, number: number, corner: number | null) => {
    if (!event.isPrimary || event.button !== 0 || busy) return;
    event.preventDefault(); event.stopPropagation();
    setSelected(number);
    drag.current = { id: event.pointerId, corner, number, x: event.clientX, y: event.clientY, tiles, priorDraft: draft, priorRevision: baseRevision.current };
    safeSetPointerCapture(event.currentTarget, event.pointerId);
  };
  const move = (event: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current, rect = surface.current?.getBoundingClientRect();
    if (!d || d.id !== event.pointerId || !rect?.width || !rect.height) return;
    event.stopPropagation();
    const dx = (event.clientX - d.x) / rect.width, dy = (event.clientY - d.y) / rect.height;
    if (dx === 0 && dy === 0 && draft === d.priorDraft) return;
    const clamp = (n: number) => Math.max(0, Math.min(1, n));
    update(d.tiles.map(t => t.number !== d.number ? t : { ...t, corners: d.corner === null
      ? translateLockBoxCorners(t.corners, dx, dy)
      : t.corners.map((p, i) => i === d.corner ? { x: clamp(p.x + dx), y: clamp(p.y + dy) } : p) as LockBoxCorners }));
  };
  const finish = (event: PointerEvent<HTMLButtonElement>) => { move(event); drag.current = null; };
  const cancel = () => {
    const d = drag.current;
    if (!d) return;
    drag.current = null; setDraft(d.priorDraft); baseRevision.current = d.priorRevision;
  };
  const save = async () => {
    if (!query.data || !draft || !valid || busy) return;
    setBusy(true); setMessage("");
    try {
      const data = await bankRequest<LockBoxLayout>(url, "PUT", { revision: baseRevision.current, tiles: draft });
      cache.setQueryData([url], data); setDraft(null); baseRevision.current = null;
      void cache.invalidateQueries({ queryKey: [playerBankUrl(worldId, buildingId) + "/lock-boxes"] });
      setMessage("Lock box layout saved.");
    } catch (e) { setMessage(e instanceof Error ? e.message : "Could not save layout."); }
    finally { setBusy(false); }
  };
  const active = tiles.find(t => t.number === selected);
  return <>
    <div className="pointer-events-none absolute" style={{ width, height, left: panX, top: 0 }}>
    <div ref={surface} className="pointer-events-none absolute" style={{ left: parent.x * 100 + "%", top: parent.y * 100 + "%", width: parent.width * 100 + "%", height: parent.height * 100 + "%" }}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
        {tiles.map(tile => <polygon key={tile.number} points={tile.corners.map(p => p.x * 100 + "," + p.y * 100).join(" ")}
          fill={tile.number === selected ? "#f3cf6330" : "#10291d45"} stroke={tile.number === selected ? valid ? "#ffe1a0" : "#ff8b8b" : "#b9d9c3"}
          strokeWidth={1.5} vectorEffect="non-scaling-stroke"/>)}
      </svg>
      {tiles.map(tile => <button key={tile.number} type="button" aria-label={"Select lock box " + tile.number} disabled={busy}
        className="pointer-events-auto absolute inset-0 touch-none bg-transparent" style={{ clipPath: "polygon(" + lockBoxPolygon(tile.corners) + ")" }}
        onPointerDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); setSelected(tile.number); }}/>)}
      {tiles.map(tile => {
        const center = lockBoxCenter(tile.corners), bounds = lockBoxTileBounds(tile.corners);
        const size = Math.max(16, Math.min(30, Math.min(parent.width * width * bounds.width, parent.height * height * bounds.height) * .72));
        return <button key={"marker-" + tile.number} type="button" data-testid={"bank-lockbox-marker-" + tile.number}
          aria-label={"Move lock box " + tile.number} aria-pressed={selected === tile.number} disabled={busy}
          className={"pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 touch-none rounded-full border font-bold leading-none shadow focus-visible:outline focus-visible:outline-2 focus-visible:outline-white " +
            (selected === tile.number ? "z-[8] border-[#ffe3a0] bg-[#ba9142] text-[#10291d]" : "z-[5] border-[#d8b76e] bg-[#10291d]/95 text-amber-100")}
          style={{ left: center.x * 100 + "%", top: center.y * 100 + "%", width: size, height: size, fontSize: size < 23 ? 10 : 12 }}
          onPointerDown={e => begin(e, tile.number, null)} onPointerMove={move} onPointerUp={finish} onPointerCancel={cancel} onLostPointerCapture={cancel}
          onClick={e => { e.stopPropagation(); setSelected(tile.number); }}
          onKeyDown={e => {
            const delta = ({ ArrowLeft: [-.01, 0], ArrowRight: [.01, 0], ArrowUp: [0, -.01], ArrowDown: [0, .01] } as Record<string, number[]>)[e.key];
            if (!delta || busy) return;
            e.preventDefault(); e.stopPropagation(); setSelected(tile.number);
            update(tiles.map(t => t.number === tile.number ? { ...t, corners: translateLockBoxCorners(t.corners, delta[0], delta[1]) } : t));
          }}>{tile.number}</button>;
      })}
      {cornersMode && active?.corners.map((p, i) => <button type="button" key={i} aria-label={["Top left", "Top right", "Bottom right", "Bottom left"][i] + " corner of lock box " + selected}
        disabled={busy} className="pointer-events-auto absolute z-10 h-7 w-7 -translate-x-1/2 -translate-y-1/2 touch-none rounded-full border-2 border-amber-100 bg-[#21422c]"
        style={{ left: p.x * 100 + "%", top: p.y * 100 + "%" }}
        onPointerDown={e => begin(e, selected, i)} onPointerMove={move} onPointerUp={finish} onPointerCancel={cancel} onLostPointerCapture={cancel}/>)}
    </div>
    </div>
    {/* The controls live in the room viewport, not the panning plane. */}
    <section className={"pointer-events-auto absolute inset-x-3 z-[70] mx-auto max-h-[48%] max-w-sm space-y-2 overflow-y-auto rounded-xl border border-[#b99a4c]/55 bg-[#10291d]/95 p-3 text-amber-100 " + (atTop ? "top-20" : "bottom-[max(12px,env(safe-area-inset-bottom))]")}
      onPointerDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
      <div className="flex items-center gap-1"><strong className="mr-auto text-sm">Lock box layout</strong>
        <SwimEditorButton className={button} onClick={() => setAtTop(v => !v)}>{atTop ? "↓ Bottom" : "↑ Top"}</SwimEditorButton>
        <SwimEditorButton className={button} disabled={busy} onClick={() => { if (!draft || window.confirm("Discard unsaved lock box placement?")) onClose(); }}>Done</SwimEditorButton>
      </div>
      <p className="text-xs">Drag each numbered circle onto its box. Use Fit corners to match the artwork precisely, or Space targets to make room. Resize the whole Lock Boxes button first if needed.</p>
      {query.isError ? <SwimEditorButton className={button} onClick={() => void query.refetch()}>Retry loading layout</SwimEditorButton>
        : !tiles.length ? <p className="text-xs">Loading layout…</p> : <div className="flex items-center gap-1">
          <select className="min-w-0 flex-1 rounded-md border border-[#b99a4c]/60 bg-[#193827] p-2 text-sm" aria-label="Lock box number" value={selected} disabled={busy} onChange={e => setSelected(Number(e.target.value))}>
            {tiles.map(t => <option key={t.number} value={t.number}>Box {t.number}</option>)}
          </select>
          <SwimEditorButton className={button} disabled={busy} onClick={() => update(defaultLockBoxTiles(tiles.length))}>Reset grid</SwimEditorButton>
          <SwimEditorButton className={button} disabled={!draft || !valid || busy} onClick={() => void save()}>Save</SwimEditorButton>
        </div>}
      {!!tiles.length && <div className="grid grid-cols-2 gap-1">
        <SwimEditorButton className={button} disabled={busy} onClick={() => setCornersMode(v => !v)}>{cornersMode ? "Hide corners" : "Fit corners"}</SwimEditorButton>
        <SwimEditorButton className={button} disabled={busy} onClick={() => update(tiles.map(t => ({ ...t, corners: insetLockBoxCorners(t.corners) })))}>Space targets</SwimEditorButton>
      </div>}
      {!valid && !!tiles.length && <p role="alert" className="text-xs text-red-200">Boxes overlap or have invalid corners. Move them apart or use Space targets before saving.</p>}
      {message && <p role="status" className="text-xs">{message}</p>}
    </section>
  </>;
}
