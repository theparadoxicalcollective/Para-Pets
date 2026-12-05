import { useRef, useState, type PointerEvent } from "react";
import { buildingWorldDoorFit, clampWorldDoorFit, isAttachedWorldDoor, type WorldDoorFit } from "@shared/worlds/worldDoors";
import type { WorldScenePlacement } from "@shared/worlds/worldSceneContent";

type Props = {
  building: WorldScenePlacement;
  imageUrl: string;
  world: { width: number; height: number };
  doors: readonly WorldScenePlacement[];
  canAdd: boolean;
  busy: boolean;
  onAdd: (fit: WorldDoorFit) => Promise<WorldScenePlacement | null>;
  onSave: (id: string, fit: WorldDoorFit) => Promise<unknown>;
  onRemove: (id: string) => Promise<unknown>;
};
const button = "min-h-10 rounded-md border border-[#b99a4c]/65 bg-[#21422c] px-3 py-1 text-xs font-semibold disabled:opacity-40";

/** Door fits use the unflipped facade's actual object-contain square, just
 * like building lights. Drag locally; save once on release. */
export default function WorldBuildingDoorEditor(props: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ id: string; fit: WorldDoorFit } | null>(null);
  const preview = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; pointer: number; startX: number; startY: number; fit: WorldDoorFit; moved: boolean } | null>(null);
  const selected = props.doors.find(door => door.id === selectedId) ?? props.doors[0];
  const fitFor = (door: WorldScenePlacement) => draft?.id === door.id ? draft.fit : buildingWorldDoorFit(door, props.building, props.world);
  const save = async (id: string, fit: WorldDoorFit) => {
    setDraft({ id, fit });
    try { await props.onSave(id, fit); }
    finally { setDraft(null); }
  };
  const start = (event: PointerEvent<HTMLButtonElement>, door: WorldScenePlacement) => {
    if (props.busy || !event.isPrimary) return;
    event.preventDefault();
    event.stopPropagation();
    setSelectedId(door.id);
    drag.current = { id: door.id, pointer: event.pointerId, startX: event.clientX, startY: event.clientY, fit: fitFor(door), moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent<HTMLButtonElement>) => {
    const state = drag.current, bounds = preview.current?.getBoundingClientRect();
    if (!state || state.pointer !== event.pointerId || !bounds?.width || !bounds.height) return;
    event.stopPropagation();
    const dx = event.clientX - state.startX, dy = event.clientY - state.startY;
    if (!state.moved && Math.hypot(dx, dy) < 2) return;
    state.moved = true;
    setDraft({ id: state.id, fit: clampWorldDoorFit({ ...state.fit, xPct: state.fit.xPct + dx / bounds.width, yPct: state.fit.yPct + dy / bounds.height }) });
  };
  const finish = (event: PointerEvent<HTMLButtonElement>) => {
    const state = drag.current, bounds = preview.current?.getBoundingClientRect();
    if (!state || state.pointer !== event.pointerId) return;
    drag.current = null;
    if (state.moved && bounds?.width && bounds.height) void save(state.id, clampWorldDoorFit({
      ...state.fit, xPct: state.fit.xPct + (event.clientX - state.startX) / bounds.width,
      yPct: state.fit.yPct + (event.clientY - state.startY) / bounds.height,
    }));
  };
  return <section className="space-y-3" data-testid="world-building-door-editor" aria-label="Building doors">
    <p className="text-xs text-amber-100/75">Drag a door onto the entrance artwork. It moves, resizes, flips and rotates with this building. Players walk into the invisible doorway to enter.</p>
    {!props.canAdd && <p className="text-xs text-amber-100/75">Upload an interior background, link an existing room, or choose a Mini Game door activity before adding a door.</p>}
    <button type="button" className={button} disabled={props.busy || !props.canAdd}
      onClick={async () => {
        const door = await props.onAdd({ xPct: .5, yPct: .8, size: 200 });
        if (door) setSelectedId(door.id);
      }}>+ Add door</button>
    {props.doors.length > 0 && <>
      {props.doors.length > 1 && <label className="block space-y-1 text-xs">Door to edit
        <select aria-label="Door to edit" value={selected?.id ?? ""} disabled={props.busy}
          onChange={event => setSelectedId(event.target.value)}
          className="min-h-11 w-full rounded-md border border-[#b99a4c]/65 bg-[#132a20] px-2 text-base text-amber-100">
          {props.doors.map((door, index) => <option key={door.id} value={door.id}>Door {index + 1}</option>)}
        </select>
      </label>}
      <div ref={preview} data-testid="world-building-door-preview" className="relative mx-auto aspect-square w-full max-w-sm rounded-lg bg-[#0c2117] ring-1 ring-[#b99a4c]/60">
        <img draggable={false} src={props.imageUrl} alt="Building doorway fitting preview" className="pointer-events-none absolute inset-0 h-full w-full object-contain" />
        {props.doors.map((door, index) => {
          const fit = fitFor(door);
          return <button key={door.id} type="button" disabled={props.busy} aria-label={`Position door ${index + 1}`}
            aria-pressed={selected?.id === door.id} data-testid={`world-building-door-${door.id}`}
            className={`absolute grid touch-none select-none place-items-center rounded border-2 border-dashed text-[#ffdf9a] ${selected?.id === door.id ? "z-10 border-[#ffe7a1] bg-[#3e7852]/55" : "border-[#b99a4c] bg-[#153523]/40"}`}
            style={{ left: fit.xPct * 100 + "%", top: fit.yPct * 100 + "%", width: fit.size / 10 + "%", height: fit.size / 10 + "%", transform: "translate(-50%, -50%)" }}
            onClick={() => setSelectedId(door.id)}
            onPointerDown={event => start(event, door)} onPointerMove={move} onPointerUp={finish}
            onPointerCancel={() => { drag.current = null; setDraft(null); }}
            onKeyDown={event => {
              const delta = { ArrowLeft: [-.01, 0], ArrowRight: [.01, 0], ArrowUp: [0, -.01], ArrowDown: [0, .01] }[event.key];
              if (!delta || props.busy) return;
              event.preventDefault();
              void save(door.id, clampWorldDoorFit({ ...fit, xPct: fit.xPct + delta[0], yPct: fit.yPct + delta[1] }));
            }}>
            <span className="pointer-events-none rounded bg-[#10291d]/90 px-1 text-[10px]">Door {index + 1}</span>
          </button>;
        })}
      </div>
      {selected && (() => {
        const fit = fitFor(selected);
        const resize = (delta: number) => void save(selected.id, clampWorldDoorFit({ ...fit, size: fit.size + delta }));
        return <>
          {!isAttachedWorldDoor(selected) && <p className="text-xs text-amber-100/75">This is an older map doorway. Adjust it or choose Attach door to save the shown position to this building.</p>}
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-auto text-xs tabular-nums">Door size {fit.size / 10}%</span>
            <button type="button" className={button} disabled={props.busy || fit.size <= 20} aria-label="Decrease door size" onClick={() => resize(-20)}>− Size</button>
            <button type="button" className={button} disabled={props.busy || fit.size >= 1000} aria-label="Increase door size" onClick={() => resize(20)}>+ Size</button>
            {!isAttachedWorldDoor(selected) && <button type="button" className={button} disabled={props.busy || !props.canAdd} onClick={() => void save(selected.id, fit)}>Attach door</button>}
            <button type="button" aria-label="Remove selected door" className="min-h-10 rounded-md border border-red-300/40 bg-[#451f25] px-3 py-1 text-xs text-[#ffd4c9]" disabled={props.busy} onClick={() => void props.onRemove(selected.id)}>Remove door</button>
          </div>
        </>;
      })()}
    </>}
  </section>;
}
