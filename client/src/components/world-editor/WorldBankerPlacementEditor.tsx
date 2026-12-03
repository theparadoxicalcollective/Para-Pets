import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { adminBankUrl, playerBankUrl, BANKER_MIN_SIZE, BANKER_MAX_SIZE, type BankConfig, type BankerPlacement, type BankerPosition } from "@shared/worlds/worldBanks";
import { bankRequest } from "@/lib/worldBankApi";
import { safeSetPointerCapture } from "@/lib/homeCrossDevice";
import WorldBankerArtwork, { bankerSceneStyle } from "../world/WorldBankerArtwork";
import SwimEditorButton from "../SwimEditorButton";

const button = "min-h-10 rounded-lg border border-[#c9a65e]/60 bg-[#153c2a] px-3 py-2 text-xs font-semibold text-[#f5d98e] disabled:opacity-40";
const clamp = (n: number) => Math.max(0, Math.min(1, n));
export default function WorldBankerPlacementEditor({ worldId, buildingId, config, banker, width, height, panX, onClose, role = "banker", saveOwner }: {
  worldId: string; buildingId: string; config: Pick<BankConfig, "revision" | "bankerPlacement">; banker: { id: string; name: string; imageUrl: string };
  width: number; height: number; panX: number; onClose: () => void;
  role?: "banker" | "shop owner" | "hatchery NPC"; saveOwner?: (position: BankerPosition, revision: number, npcId: string) => Promise<boolean>;
}) {
  const cache = useQueryClient();
  const url = adminBankUrl(worldId, buildingId);
  // Hold the revision and identity from opening the editor; a concurrent
  // teller change or reposition must not silently overwrite another editor.
  const base = useRef({ bankRevision: config.revision, placement: config.bankerPlacement, npcId: banker.id });
  const [position, setPosition] = useState<BankerPosition>(base.current.placement);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [atTop, setAtTop] = useState(false);
  const dragging = useRef<{ id: number; clientX: number; clientY: number; width: number; height: number; position: BankerPosition } | null>(null);
  const plane = useRef<HTMLDivElement>(null);
  const sending = useRef(false);
  const dirty = position.xPct !== base.current.placement.xPct || position.yPct !== base.current.placement.yPct ||
    position.size !== base.current.placement.size || position.flipped !== base.current.placement.flipped;
  const cancelDrag = () => { if (dragging.current) { setPosition(dragging.current.position); dragging.current = null; } };
  useEffect(() => { if (dragging.current) { setPosition(dragging.current.position); dragging.current = null; } }, [width, height]);
  const start = (event: PointerEvent<HTMLButtonElement>) => {
    if (busy || !event.isPrimary || event.button !== 0) return;
    const rect = plane.current?.getBoundingClientRect();
    if (!rect?.width || !rect.height) return;
    event.preventDefault(); event.stopPropagation();
    dragging.current = { id: event.pointerId, clientX: event.clientX, clientY: event.clientY, width: rect.width, height: rect.height, position };
    safeSetPointerCapture(event.currentTarget, event.pointerId);
  };
  const move = (event: PointerEvent<HTMLButtonElement>) => {
    const d = dragging.current;
    if (!d || d.id !== event.pointerId) return;
    event.stopPropagation();
    setPosition({ ...d.position, xPct: clamp(d.position.xPct + (event.clientX - d.clientX) / d.width),
      yPct: clamp(d.position.yPct + (event.clientY - d.clientY) / d.height) });
  };
  const save = async () => {
    if (sending.current) return;
    sending.current = true; setBusy(true); setError("");
    try {
      if (saveOwner) {
        if (!await saveOwner(position, base.current.bankRevision, base.current.npcId)) throw new Error("NPC settings changed or could not be saved. Reopen the placement editor.");
        onClose();
        return;
      }
      const saved = await bankRequest<BankerPlacement>(url + "/banker-placement", "PUT", {
        npcId: base.current.npcId, bankRevision: base.current.bankRevision, revision: base.current.placement.revision, position,
      });
      cache.setQueryData<BankConfig | null>([url], previous => previous ? { ...previous, bankerPlacement: saved } : previous);
      void cache.invalidateQueries({ queryKey: [playerBankUrl(worldId, buildingId)] });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save banker placement.");
      void cache.invalidateQueries({ queryKey: [url] });
    } finally { sending.current = false; setBusy(false); }
  };
  return <div data-testid="world-banker-placement-editor" className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
    <div ref={plane} className="pointer-events-none absolute" style={{ width, height, left: panX, top: 0 }}>
      <WorldBankerArtwork banker={banker} position={position} width={width} height={height} editor/>
      <button type="button" aria-label={"Move " + banker.name} data-testid="world-banker-drag-handle" disabled={busy}
        className="pointer-events-auto absolute touch-none rounded-lg border-2 border-dashed border-[#f8d479] bg-transparent focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-100"
        style={bankerSceneStyle(position, width, height)}
        onPointerDown={start} onPointerMove={move} onPointerUp={e => { move(e); dragging.current = null; }}
        onPointerCancel={cancelDrag} onLostPointerCapture={cancelDrag}
        onKeyDown={e => {
          const offsets: Record<string, [number, number]> = { ArrowLeft: [-.01,0], ArrowRight: [.01,0], ArrowUp: [0,-.01], ArrowDown: [0,.01] };
          const delta = offsets[e.key]; if (!delta) return;
          e.preventDefault(); setPosition(old => ({ ...old, xPct: clamp(old.xPct + delta[0]), yPct: clamp(old.yPct + delta[1]) }));
        }}/>
    </div>
    <section className={"pointer-events-auto absolute inset-x-3 mx-auto max-h-[40%] max-w-sm space-y-2 overflow-y-auto rounded-xl border border-[#b99a4c]/55 bg-[#10291d]/95 p-3 text-amber-100 " + (atTop ? "top-20" : "bottom-[max(12px,env(safe-area-inset-bottom))]")}
      onPointerDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
      <div className="flex items-center gap-1">
        <strong className="mr-auto truncate text-sm">{banker.name} · Placement</strong>
        <SwimEditorButton className={button} onClick={() => setAtTop(v => !v)}>{atTop ? "↓ Bottom" : "↑ Top"}</SwimEditorButton>
        <SwimEditorButton className={button} disabled={busy} onClick={() => { if (!dirty || window.confirm("Discard unsaved " + role + " placement?")) onClose(); }}>Cancel</SwimEditorButton>
      </div>
      <p className="text-xs">Drag the {role} {role === "hatchery NPC" ? "into place" : "to fit the counter"}. Swipe the room to pan.</p>
      <label className="flex items-center gap-2 text-xs">Size
        <input type="range" aria-label={role === "banker" ? "Banker size" : role === "hatchery NPC" ? "Hatchery NPC size" : "Shop owner size"} min={BANKER_MIN_SIZE} max={BANKER_MAX_SIZE} value={position.size}
          disabled={busy} className="min-w-0 flex-1 accent-[#d9ba68]" onChange={e => setPosition(old => ({ ...old, size: Number(e.target.value) }))}/>
        <span className="tabular-nums">{position.size}</span>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <SwimEditorButton className={button} disabled={busy} onClick={() => setPosition(old => ({ ...old, flipped: !old.flipped }))}>Flip facing</SwimEditorButton>
        <SwimEditorButton className={button} disabled={busy} onClick={() => dirty ? void save() : onClose()}>{busy ? "Saving…" : "Save placement"}</SwimEditorButton>
      </div>
      {error && <p role="alert" className="text-xs">{error}</p>}
    </section>
  </div>;
}
