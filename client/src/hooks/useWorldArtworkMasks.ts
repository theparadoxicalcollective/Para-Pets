import { useCallback, useEffect, useRef } from "react";
import { parkSquareArtworkSampler } from "@/lib/petParkImageHit";
import { worldWalkArtworkMask, type WorldWalkArtworkMask } from "@/lib/worldSceneWalk";

/** Decoding a raster and reading its alpha channel can block mobile input.
 * Process at most one newly loaded image in an idle task, keyed by original
 * artwork URL. Keep the small prepared masks even when offscreen. */
export function useWorldArtworkMasks() {
  const masks = useRef(new Map<string, WorldWalkArtworkMask>());
  const pending = useRef(new Map<string, HTMLImageElement>());
  const scheduled = useRef<{ id: number; idle: boolean } | null>(null);
  const schedule = useCallback(function enqueueWork() {
    if (scheduled.current || !pending.current.size) return;
    const run = () => {
      scheduled.current = null;
      const next = pending.current.entries().next().value;
      if (next) {
        const [url, image] = next;
        pending.current.delete(url);
        if (!masks.current.has(url) && image.complete && image.naturalWidth) {
          masks.current.set(url, worldWalkArtworkMask(parkSquareArtworkSampler(image)));
        }
      }
      enqueueWork();
    };
    if (typeof window.requestIdleCallback === "function") {
      scheduled.current = { idle: true, id: window.requestIdleCallback(run, { timeout: 220 }) };
    } else {
      scheduled.current = { idle: false, id: window.setTimeout(run, 24) };
    }
  }, []);
  const queue = useCallback((url: string, image: HTMLImageElement) => {
    if (masks.current.has(url) || pending.current.has(url)) return;
    pending.current.set(url, image);
    schedule();
  }, [schedule]);
  const prune = useCallback((active: ReadonlySet<string>) => {
    for (const url of masks.current.keys()) if (!active.has(url)) masks.current.delete(url);
    for (const url of pending.current.keys()) if (!active.has(url)) pending.current.delete(url);
  }, []);
  useEffect(() => () => {
    const work = scheduled.current;
    if (work) {
      if (work.idle) window.cancelIdleCallback(work.id);
      else window.clearTimeout(work.id);
    }
    scheduled.current = null;
    pending.current.clear();
  }, []);
  return { masks, queue, prune };
}
