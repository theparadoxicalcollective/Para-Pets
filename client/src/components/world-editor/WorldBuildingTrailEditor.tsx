import type { WorldBuildingTrail } from "@shared/worlds/worldSceneBuildingTrails";
import { WORLD_BUILDING_TRAIL_MAX_POINTS } from "@shared/worlds/worldSceneBuildingTrails";

export type TrailEditMode = "move" | "set";
const button = "rounded-lg border border-[#b99a4c]/65 bg-[#173a28] px-3 py-2 text-xs text-[#f6dda2] min-h-10 disabled:opacity-40";
const active = " ring-2 ring-[#f4d485] bg-[#385137]";

export default function WorldBuildingTrailEditor({ mode, hidden, buildingId, buildings, trails, pointCount, busy,
  onMode, onHidden, onChoose, onUndo, onClear, onSave, onRemove, onClose }: {
  mode: TrailEditMode; hidden: boolean; buildingId: string; buildings: { id: string; name: string }[];
  trails: readonly WorldBuildingTrail[]; pointCount: number; busy: boolean;
  onMode: (mode: TrailEditMode) => void; onHidden: (hidden: boolean) => void; onChoose: (id: string) => void;
  onUndo: () => void; onClear: () => void; onSave: () => void; onRemove: () => void; onClose: () => void;
}) {
  const saved = trails.some(trail => trail.buildingId === buildingId);
  return <section data-testid="world-building-trail-editor"
    className="pointer-events-none absolute inset-x-3 top-[max(12px,env(safe-area-inset-top))] z-30 flex flex-col items-start gap-2 font-fantasy">
    <div className="pointer-events-auto flex items-center gap-2">
      <button type="button" className={button} data-testid="world-trail-hide-buttons" aria-expanded={!hidden}
        onClick={() => onHidden(!hidden)}>{hidden ? "Show buttons" : "Hide buttons"}</button>
      {hidden && <span className="rounded-full bg-black/75 px-3 py-1.5 text-xs text-[#f6dda2]">
        {mode === "set" ? `Set trail · ${pointCount} points` : "Move scene"}</span>}
    </div>
    {!hidden && <div className="pointer-events-auto w-full max-w-sm max-h-[45dvh] overflow-y-auto rounded-xl border border-[#b99a4c]/65 bg-[#10291d]/95 p-3 text-[#f6dda2] space-y-3 shadow-lg">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">Building trail</h2>
        <button type="button" className={button} disabled={busy} onClick={onClose}>Done</button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" data-testid="world-trail-move" aria-pressed={mode === "move"} className={button + (mode === "move" ? active : "")}
          disabled={busy} onClick={() => onMode("move")}>Move scene</button>
        <button type="button" data-testid="world-trail-set" aria-pressed={mode === "set"} className={button + (mode === "set" ? active : "")}
          disabled={busy || !buildingId} onClick={() => onMode("set")}>Set trail</button>
      </div>
      <label className="block space-y-1 text-xs">
        Destination building
        <select data-testid="world-trail-building" className="block w-full rounded-lg border border-[#b99a4c]/65 bg-[#173a28] p-2 text-[#f6dda2]"
          value={buildingId} disabled={busy} onChange={event => onChoose(event.target.value)}>
          <option value="">Choose building…</option>
          {buildings.map(building => <option key={building.id} value={building.id}>{building.name}</option>)}
        </select>
      </label>
      <p className="text-xs leading-relaxed text-amber-100/85">{mode === "set"
        ? "Tap the ground in travel order, starting near the player entry circle. Tap at each bend and finish by the building's door."
        : "Drag or pinch to move the scene. Choose Set trail to place points without moving any scenery."}</p>
      <div className="flex flex-wrap items-center gap-2">
        <span data-testid="world-trail-point-count" className="text-xs">{pointCount}/{WORLD_BUILDING_TRAIL_MAX_POINTS} points</span>
        <button type="button" className={button} disabled={busy || !pointCount} onClick={onUndo}>Undo point</button>
        <button type="button" className={button} disabled={busy || !pointCount} onClick={onClear}>Clear points</button>
      </div>
      <button type="button" data-testid="world-trail-save" className={button + " w-full font-semibold"}
        disabled={busy || !buildingId || pointCount < 2} onClick={onSave}>{busy ? "Saving…" : "Save trail"}</button>
      <details className="rounded-lg border border-[#b99a4c]/40 p-2 text-xs">
        <summary className="cursor-pointer">Saved trails ({trails.length})</summary>
        {trails.length === 0 ? <p className="pt-2">No saved trails yet.</p> : <div className="flex flex-col gap-1 pt-2">
          {trails.map(trail => <button type="button" className={button + (trail.buildingId === buildingId ? active : "")}
            key={trail.buildingId} disabled={busy} onClick={() => onChoose(trail.buildingId)}>
            {buildings.find(building => building.id === trail.buildingId)?.name ?? "Building"} · {trail.points.length} points
          </button>)}
        </div>}
      </details>
      {saved && <button type="button" className="text-xs text-red-200 underline disabled:opacity-40" disabled={busy}
        onClick={onRemove}>Remove saved trail</button>}
    </div>}
  </section>;
}
