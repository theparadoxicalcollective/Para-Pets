import { parseAttractionSceneId } from "@shared/worlds/worldAttractions";
import { useEffect, useRef, useState } from "react";
import { WORLD_DEFINITION_LIST } from "@shared/worlds/worldRegistry";

/** Actual new world is mounted underneath this overlay. Never download an
 * original-map background or impose the old cinematic minimum duration.
 * Keep the cover opaque until the entry rasters and masks are prepared. */
export default function NewWorldLoadingOverlay({ worldId, ready, onReady, onCancel }: {
  worldId: string; ready: boolean; onReady: () => void; onCancel?: () => void;
}) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (ready) return;
    const timer = window.setTimeout(() => setSlow(true), 12000);
    return () => window.clearTimeout(timer);
  }, [ready]);
  const callback = useRef(onReady);
  callback.current = onReady;
  useEffect(() => {
    if (!ready) return;
    const timer = window.setTimeout(() => callback.current(), 180);
    return () => window.clearTimeout(timer);
  }, [ready]);
  const name = WORLD_DEFINITION_LIST.find(world => world.id === worldId)?.defaultName ?? (parseAttractionSceneId(worldId) ? "Attraction" : "World");
  return <div data-testid={`new-world-loading-${worldId}`} role="status" aria-live="polite"
    className="absolute inset-0 z-[200] flex flex-col items-center justify-center gap-4 overflow-hidden text-center font-fantasy text-[#f5d77b]"
    style={{
      background: "radial-gradient(ellipse at 50% 45%, #204332 0%, #10291e 42%, #050f0a 100%)",
      opacity: ready ? 0 : 1, transition: "opacity 180ms ease-out",
    }}>
    <p className="text-xs uppercase tracking-[.25em]">Entering</p>
    <h1 className="text-2xl text-[#f7df9e]">{name}</h1>
    <div aria-hidden className="h-8 w-8 animate-spin rounded-full border-2 border-[#b99a4c]/30 border-t-[#f5d77b]" />
    <div aria-hidden className="h-px w-44 bg-gradient-to-r from-transparent via-[#b99a4c] to-transparent" />
    <p className="text-xs tracking-wide">{slow ? "Still preparing the world…" : "Preparing scenery and character…"}</p>
    {slow && !ready && onCancel && <button type="button" onClick={onCancel}
      className="pointer-events-auto rounded-full border border-[#b99a4c]/70 px-4 py-2 text-xs">{parseAttractionSceneId(worldId) ? "Back to parent world" : "Back to Map"}</button>}
  </div>;
}

