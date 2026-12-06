import { useEffect, useRef, useState } from "react";
import type { WorldEntryPoint } from "@shared/worlds/worldEntryPoint";
import { worldWalkBounds } from "@/lib/worldSceneWalk";
import { safeSetPointerCapture } from "@/lib/homeCrossDevice";

/** Admin-only ground-contact marker. Direct selection and drag keep ordinary
 * scenery selection, camera gestures and terrain/fish tools independent. */
export default function WorldEntryMarker({ point, editing, saving, readOnly = false, width, height, panX, panY, worldWidth, worldHeight, onSelect, onSave }: {
  point: WorldEntryPoint; editing: boolean; saving: boolean; readOnly?: boolean;
  width: number; height: number; panX: number; panY: number;
  worldWidth: number; worldHeight: number;
  onSelect: () => void;
  onSave: (point: WorldEntryPoint) => void;
}) {
  const drag = useRef<{ id: number; x: number; y: number; origin: WorldEntryPoint; latest: WorldEntryPoint; scaleX: number; scaleY: number } | null>(null);
  const [preview, setPreview] = useState<WorldEntryPoint | null>(null);
  const cancel = () => { drag.current = null; setPreview(null); };
  useEffect(cancel, [width, height, panX, panY]);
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
    role={readOnly ? undefined : "button"} tabIndex={saving || readOnly ? -1 : 0} aria-pressed={readOnly ? undefined : editing} aria-disabled={saving || readOnly}
    aria-label={readOnly ? "Player entry point" : "Player entry point. Drag to move; arrow keys also move the spawn."}
    className="absolute z-20 flex h-10 w-28 select-none items-center justify-center rounded-[50%] border-2 border-dashed border-[#f5cf64] text-center text-[10px] font-semibold text-[#f5cf64] shadow-[0_0_10px_rgba(245,207,100,.55)]"
    style={{ left: panX + shown.xPct * width, top: panY + shown.yPct * height,
      transform: "translate(-50%, -50%)", touchAction: "none",
      backgroundColor: editing ? "rgba(20,60,39,.8)" : "rgba(20,60,39,.18)",
      pointerEvents: editing ? "auto" : "none", cursor: saving ? "wait" : "grab" }}
    onPointerDown={event => {
      event.stopPropagation();
      if (saving || readOnly || !event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
      onSelect();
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
    onLostPointerCapture={event => { event.stopPropagation(); if (event.target === event.currentTarget && drag.current) cancel(); }}
    onClick={event => { event.stopPropagation(); if (!saving && !readOnly && event.detail === 0) onSelect(); }}
    onKeyDown={event => {
      if (saving || readOnly) return;
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelect(); return; }
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
      if (!step) return;
      event.preventDefault(); event.stopPropagation();
      onSelect();
      onSave(clamp({ xPct: point.xPct + step[0] * 20 / worldWidth, yPct: point.yPct + step[1] * 20 / worldHeight }));
    }}>
    {/* The outline and label remain selectable above the scenery in normal
        mode, without stealing taps from an NPC/decor centered in the oval.
        Once selected the whole oval is a drag target. */}
    {/* HTML hit targets avoid SVG stroke hit-testing differences in WebKit. */}
    {(["left", "right"] as const).map(side => <span key={side} data-world-entry-handle={side} aria-hidden="true"
      className={`absolute inset-y-0 w-7 rounded-full ${readOnly ? "pointer-events-none" : "pointer-events-auto"} flex items-center justify-center ${side === "left" ? "left-0" : "right-0"}`}
      style={{ cursor: saving ? "wait" : "grab" }}>
      <span className="h-2 w-2 rounded-full bg-[#f5cf64] pointer-events-none" />
    </span>)}
    <span className={editing ? "pointer-events-none" : "absolute bottom-full left-1/2 -translate-x-1/2 min-h-8 w-28 flex items-center justify-center rounded-full bg-[#143c27]/90 border border-[#f5cf64] " + (readOnly ? "pointer-events-none" : "pointer-events-auto")}
      style={{ cursor: saving ? "wait" : "grab" }}>
      {saving ? "Saving…" : editing ? "Drag player entry" : "Player entry"}
    </span>
  </div>;
}
