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
    className="absolute inset-0 z-[200] flex items-center justify-center overflow-hidden px-6 text-center font-fantasy text-[#f5d77b]"
    style={{
      background: "radial-gradient(ellipse at 50% 38%, #254936 0%, #10291e 44%, #050f0a 100%)",
      paddingTop: "max(16px, env(safe-area-inset-top))",
      paddingBottom: "max(16px, env(safe-area-inset-bottom))",
      opacity: ready ? 0 : 1, transition: "opacity 180ms ease-out",
    }}>
    <div aria-hidden="true" className="pointer-events-none absolute inset-4 rounded-[2rem] border border-[#bc9748]/25" />
    <div className="relative flex w-full max-w-[360px] flex-col items-center gap-5 px-3">
      <div data-testid="world-loading-emblem" aria-hidden="true" className="relative grid h-24 w-24 shrink-0 place-items-center sm:h-28 sm:w-28">
        {/* Small inline vector, not another artwork download/decoder or canvas. */}
        <svg viewBox="0 0 112 112" className="absolute inset-0 h-full w-full">
          <circle cx="56" cy="56" r="50" fill="#10291e" stroke="#a8894c" strokeWidth="1"/>
          <circle cx="56" cy="56" r="43" fill="none" stroke="#d6b76d" strokeOpacity=".55" strokeWidth=".8" strokeDasharray="1 5"/>
          <path d="M56 5 62 16 56 22 50 16ZM107 56 96 62 90 56 96 50ZM56 107 50 96 56 90 62 96ZM5 56 16 50 22 56 16 62Z" fill="#c6a45e"/>
          <path d="M56 22 66 46 90 56 66 66 56 90 46 66 22 56 46 46Z" fill="#244d35" stroke="#bf9a50" strokeWidth="1"/>
          <path d="M56 26 63 49 86 56 63 63 56 86 49 63 26 56 49 49Z" fill="#b48b41"/>
          <path d="M56 26 63 49 56 56 49 49ZM86 56 63 63 56 56 63 49ZM56 86 49 63 56 56 63 63ZM26 56 49 49 56 56 49 63Z" fill="#f0d58b"/>
          <circle cx="56" cy="56" r="7" fill="#17392a" stroke="#ffdf86" strokeWidth="1.5"/>
          <circle cx="56" cy="56" r="2.5" fill="#ffe6a0"/>
        </svg>
        <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-[#ffe4a1] motion-safe:animate-spin"/>
      </div>
      <div className="space-y-2">
        <p className="text-[11px] uppercase tracking-[.32em] text-[#d5b973]">Entering</p>
        <h1 className="text-[clamp(1.55rem,6vw,2.25rem)] leading-tight text-[#f7df9e]">{name}</h1>
      </div>
      <div className="flex w-full items-center gap-2" aria-hidden="true">
        <span className="h-px flex-1 bg-gradient-to-r from-transparent to-[#b99a4c]"/>
        <span className="h-1.5 w-1.5 rotate-45 border border-[#f4d68c]"/>
        <span className="h-1.5 w-1.5 rotate-45 bg-[#d5b973]"/>
        <span className="h-1.5 w-1.5 rotate-45 border border-[#f4d68c]"/>
        <span className="h-px flex-1 bg-gradient-to-l from-transparent to-[#b99a4c]"/>
      </div>
      <div className="w-full space-y-2">
        <p className="text-xs tracking-wide text-[#f5d77b]">{slow ? "Still preparing the world…" : "Preparing scenery and character…"}</p>
        <p className="text-[11px] leading-relaxed text-[#c7ba8b]">Your journey is about to begin.</p>
      </div>
      {slow && !ready && onCancel && <button type="button" onClick={onCancel}
        className="pointer-events-auto min-h-11 rounded-full border border-[#b99a4c]/70 bg-[#153528] px-5 py-2 text-xs">{parseAttractionSceneId(worldId) ? "Back to parent world" : "Back to Map"}</button>}
    </div>
  </div>;
}
