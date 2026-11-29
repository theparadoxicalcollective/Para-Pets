import { useEffect, useRef, useState } from "react";
import type { WorldEntryPoint } from "@shared/worlds/worldEntryPoint";
import { worldWalkBounds } from "@/lib/worldSceneWalk";
import { safeSetPointerCapture } from "@/lib/homeCrossDevice";

/** Admin-only ground-contact marker. Dedicated drag mode keeps ordinary
 * scenery selection, camera gestures and terrain/fish tools independent. */
export default function WorldEntryMarker({ point, editing, saving, width, height, panX, panY, worldWidth, worldHeight, onSave }: {
  point: WorldEntryPoint; editing: boolean; saving: boolean;
  width: number; height: number; panX: number; panY: number;
  worldWidth: number; worldHeight: number;
  onSave: (point: WorldEntryPoint) => void;
}) {
  const drag = useRef<{ id: number; x: number; y: number; origin: WorldEntryPoint; latest: WorldEntryPoint; scaleX: number; scaleY: number } | null>(null);
  const [preview, setPreview] = useState<WorldEntryPoint | null>(null);
  const cancel = () => { drag.current = null; setPreview(null); };
  useEffect(cancel, [editing, width, height, panX, panY]);
  useEffect(() => { if (!saving) setPreview(null); }, [saving, point.xPct, point.yPct]);
  const shown = preview ?? point;
  const clamp = (value: WorldEntryPoint) => {
    const bounds = worldWalkBounds({ width: worldWidth, height: worldHeight });
    return { xPct: Math.max(bounds.xMin, Math.min(bounds.xMax, value.xPct)),
      yPct: Math.max(bounds.yMin, Math.min(bounds.yMax, value.yPct)) };
  };
  return <div
    data-testid="world-entry-point-marker" data-world-entry-marker
    data-x-pct={shown.xPct} data-y-pct={shown.yPct}
    role={editing ? "button" : undefined} tabIndex={editing && !saving ? 0 : undefined}
    aria-label="Player entry point. Drag to move; arrow keys also move the spawn."
    className="absolute z-[15] flex h-10 w-28 select-none items-center justify-center rounded-[50%] border-2 border-dashed border-[#f5cf64] bg-[#143c27]/80 text-center text-[10px] font-semibold text-[#f5cf64] shadow-[0_0_10px_rgba(245,207,100,.55)]"
    style={{ left: panX + shown.xPct * width, top: panY + shown.yPct * height,
      transform: "translate(-50%, -50%)", touchAction: "none",
      pointerEvents: editing ? "auto" : "none", cursor: editing ? "grab" : "default" }}
    onPointerDown={event => {
      event.stopPropagation();
      if (!editing || saving || !event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
      const viewport = event.currentTarget.parentElement?.getBoundingClientRect();
      // Convert client movement into normalized artwork coordinates, including
      // any CSS viewport scaling. Never use the oval's dimensions as world units.
      drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY,
        origin: point, latest: point,
        scaleX: (event.currentTarget.parentElement?.clientWidth ?? 1) / Math.max(1, viewport?.width ?? 1) / width,
        scaleY: (event.currentTarget.parentElement?.clientHeight ?? 1) / Math.max(1, viewport?.height ?? 1) / height };
      safeSetPointerCapture(event.currentTarget, event.pointerId);
    }}
    onPointerMove={event => {
      event.stopPropagation();
      const start = drag.current;
      if (start?.id !== event.pointerId) return;
      start.latest = clamp({ xPct: start.origin.xPct + (event.clientX - start.x) * start.scaleX,
        yPct: start.origin.yPct + (event.clientY - start.y) * start.scaleY });
      setPreview(start.latest);
    }}
    onPointerUp={event => {
      event.stopPropagation();
      const start = drag.current;
      if (start?.id !== event.pointerId) return;
      drag.current = null;
      if (start.latest.xPct !== point.xPct || start.latest.yPct !== point.yPct) onSave(start.latest);
      else setPreview(null);
    }}
    onPointerCancel={event => { event.stopPropagation(); cancel(); }}
    onLostPointerCapture={() => { if (drag.current) cancel(); }}
    onKeyDown={event => {
      if (!editing || saving) return;
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
      if (!step) return;
      event.preventDefault(); event.stopPropagation();
      onSave(clamp({ xPct: point.xPct + step[0] * 20 / worldWidth, yPct: point.yPct + step[1] * 20 / worldHeight }));
    }}>
    {saving ? "Saving…" : "Player entry"}
  </div>;
}
