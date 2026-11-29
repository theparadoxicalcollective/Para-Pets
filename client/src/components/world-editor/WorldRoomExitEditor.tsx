import { useRef, useState, type PointerEvent } from "react";
import { safeSetPointerCapture } from "@/lib/homeCrossDevice";
import { stepWorldExitSize, worldRoomExitArtworkBox, WORLD_EXIT_MIN_SIZE, WORLD_EXIT_MAX_SIZE, type WorldRoomExit } from "@shared/worlds/worldRoomExit";

type Position = Pick<WorldRoomExit, "xPct" | "yPct">;

/** The sign itself owns its tap/drag. A tap opens the replacement picker,
 * whereas a drag saves the sign in the room's normalized artwork coordinates.
 * Neither gesture can pan the room or select an underlying decor/shop item. */
export default function WorldRoomExitEditor({ sign, roomWidth, roomHeight, busy, onReplace, onSave }: {
  sign: WorldRoomExit;
  roomWidth: number;
  roomHeight: number;
  busy: boolean;
  onReplace: () => void;
  onSave: (changes: Partial<Position & { size: number }>) => Promise<void>;
}) {
  const [preview, setPreview] = useState<Position | null>(null);
  const [aspect, setAspect] = useState(1);
  const drag = useRef<{
    id: number; x: number; y: number; width: number; height: number;
    start: Position; latest: Position; moved: boolean;
  } | null>(null);
  const position = preview ?? sign;
  const { width, height, hitWidth, hitHeight } = worldRoomExitArtworkBox(sign.size, roomWidth, aspect);
  const clear = (event: PointerEvent<HTMLButtonElement>) => {
    if (drag.current?.id !== event.pointerId) return;
    drag.current = null;
    setPreview(null);
  };
  const move = (event: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d || d.id !== event.pointerId) return;
    event.stopPropagation();
    const dx = event.clientX - d.x, dy = event.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 5) return;
    d.moved = true;
    event.preventDefault();
    // Keep the actual sign within the room, including the corners of its art.
    const clamp = (n: number, margin: number) => Math.max(margin, Math.min(1 - margin, n));
    d.latest = {
      xPct: clamp(d.start.xPct + dx / d.width, Math.min(.5, width / (2 * roomWidth))),
      yPct: clamp(d.start.yPct + dy / d.height, Math.min(.5, height / (2 * roomHeight))),
    };
    setPreview(d.latest);
  };
  return <div data-testid="world-editor-exit-sign"
    className="absolute z-20 pointer-events-none"
    style={{ left: position.xPct * roomWidth, top: position.yPct * roomHeight,
      width: hitWidth, height: hitHeight, transform: "translate(-50%,-50%)" }}>
    <button type="button" aria-label="Replace or move Exit sign" disabled={busy}
      data-testid="world-editor-exit-artwork"
      className="pointer-events-auto absolute inset-0 touch-none rounded border border-[#f5ce73]/70 bg-transparent focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-200"
      onPointerDown={event => {
        event.stopPropagation();
        if (busy || !event.isPrimary || event.button !== 0 || drag.current) return;
        const room = event.currentTarget.parentElement?.parentElement?.getBoundingClientRect();
        if (!room?.width || !room.height) return;
        drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, width: room.width, height: room.height,
          start: { xPct: sign.xPct, yPct: sign.yPct }, latest: sign, moved: false };
        safeSetPointerCapture(event.currentTarget, event.pointerId);
      }}
      onPointerMove={move}
      onPointerUp={event => {
        event.stopPropagation();
        const d = drag.current;
        if (!d || d.id !== event.pointerId) return;
        if (Math.hypot(event.clientX - d.x, event.clientY - d.y) >= 5) move(event);
        drag.current = null;
        event.preventDefault();
        if (d.moved) void onSave(d.latest).finally(() => setPreview(null));
        else { setPreview(null); onReplace(); }
      }}
      onPointerCancel={clear} onLostPointerCapture={clear}
      onClick={event => { event.stopPropagation(); if (event.detail === 0) onReplace(); }}>
      <img src={sign.imageUrl} alt="" draggable={false}
        className="pointer-events-none absolute left-1/2 top-1/2 max-w-none select-none object-contain"
        style={{ width, height, transform: "translate(-50%,-50%)" }}
        onLoad={event => {
          const image = event.currentTarget;
          if (image.naturalWidth && image.naturalHeight) setAspect(image.naturalWidth / image.naturalHeight);
        }} />
    </button>
    {([-1, 1] as const).map(direction => <button key={direction} type="button"
      aria-label={direction < 0 ? "Decrease Exit sign size" : "Increase Exit sign size"}
      disabled={busy || (direction < 0 ? sign.size <= WORLD_EXIT_MIN_SIZE : sign.size >= WORLD_EXIT_MAX_SIZE)}
      className={`pointer-events-auto absolute -top-3 ${direction < 0 ? "-left-3" : "-right-3"} z-10 h-7 w-7 rounded-full touch-manipulation border border-[#e7ba70] bg-[#143925] text-sm font-bold text-[#f5ce73] disabled:opacity-50`}
      onPointerDown={event => event.stopPropagation()}
      onClick={event => {
        event.stopPropagation();
        void onSave({ size: stepWorldExitSize(sign.size, direction) });
      }}>{direction < 0 ? "−" : "+"}</button>)}
  </div>;
}
