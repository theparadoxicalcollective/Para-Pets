import { useCallback, useEffect, useRef, useState } from "react";
import { parkSquareArtworkSampler } from "@/lib/petParkImageHit";
import { WORLD_WALK_MASK_SIZE, worldWalkArtworkMask, type WorldWalkArtworkMask } from "@/lib/worldSceneWalk";

/** Decoding a raster and reading its alpha channel can block mobile input.
 * Process at most one newly loaded image in an idle task, keyed by original
 * artwork URL. Keep the small prepared masks even when offscreen. */
export function useWorldArtworkMasks() {
  const masks = useRef(new Map<string, WorldWalkArtworkMask>());
  const pending = useRef(new Map<string, HTMLImageElement>());
  const unreadable = useRef(new Map<string, string>());
  const scheduled = useRef<{ id: number; idle: boolean } | null>(null);
  const [revision, setRevision] = useState(0);
  const revisionTimer = useRef<number | null>(null);
  const notifyDepth = useCallback(() => {
    // A decoded mask changes collision immediately. Batch the corresponding
    // visual depth updates; never commit the entire scene for every image.
    if (revisionTimer.current !== null) return;
    revisionTimer.current = window.setTimeout(() => {
      revisionTimer.current = null;
      setRevision(value => value + 1);
    }, 200);
  }, []);
  const prepare = useCallback((url: string, image: HTMLImageElement) => {
    const existing = masks.current.get(url);
    if (existing) return existing;
    if (!image.complete || !image.naturalWidth || unreadable.current.get(url) === (image.currentSrc || image.src)) return;
    const opaque = parkSquareArtworkSampler(image, WORLD_WALK_MASK_SIZE);
    if (!opaque) {
      unreadable.current.set(url, image.currentSrc || image.src);
      return;
    }
    const mask = worldWalkArtworkMask(opaque);
    masks.current.set(url, mask);
    unreadable.current.delete(url);
    notifyDepth();
    return mask;
  }, [notifyDepth]);
  // A tap on a just-loaded interactive image must see its alpha immediately,
  // even if the background queue has not reached it yet. No readback on drag
  // or walking frames. Reuse the same prepared mask for later collisions.
  const forTap = useCallback((url: string, image: HTMLImageElement) => {
    pending.current.delete(url);
    return prepare(url, image);
  }, [prepare]);
  const schedule = useCallback(function enqueueWork() {
    if (scheduled.current || !pending.current.size) return;
    const run = () => {
      scheduled.current = null;
      const next = pending.current.entries().next().value;
      if (next) {
        const [url, image] = next;
        pending.current.delete(url);
        prepare(url, image);
      }
      enqueueWork();
    };
    if (typeof window.requestIdleCallback === "function") {
      scheduled.current = { idle: true, id: window.requestIdleCallback(run, { timeout: 250 }) };
    } else {
      // Safari may not expose requestIdleCallback. Do not run several canvas
      // readbacks within a single 16ms display frame on that fallback.
      scheduled.current = { idle: false, id: window.setTimeout(run, 24) };
    }
  }, [prepare]);
  const queue = useCallback((url: string, image: HTMLImageElement) => {
    if (masks.current.has(url) || unreadable.current.get(url) === (image.currentSrc || image.src)) return;
    // The visible image can be replaced during zoom/culling before its idle
    // task runs. Always use the most recent loaded element for this URL.
    pending.current.set(url, image);
    schedule();
  }, [schedule]);
  const prune = useCallback((active: ReadonlySet<string>) => {
    for (const url of masks.current.keys()) if (!active.has(url)) masks.current.delete(url);
    for (const url of pending.current.keys()) if (!active.has(url)) pending.current.delete(url);
    for (const url of unreadable.current.keys()) if (!active.has(url)) unreadable.current.delete(url);
  }, []);
  useEffect(() => () => {
    const work = scheduled.current;
    if (work) {
      if (work.idle) window.cancelIdleCallback(work.id);
      else window.clearTimeout(work.id);
    }
    scheduled.current = null;
    if (revisionTimer.current !== null) window.clearTimeout(revisionTimer.current);
    revisionTimer.current = null;
    pending.current.clear();
  }, []);
  return { masks, queue, prune, forTap, revision };
}
