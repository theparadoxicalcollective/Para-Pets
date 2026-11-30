import { startTransition, useCallback, useEffect, useRef, useState } from "react";
import { parkSquareArtworkSampler } from "@/lib/petParkImageHit";
import { WORLD_WALK_MASK_SIZE, worldWalkArtworkMask, type WorldWalkArtworkMask } from "@/lib/worldSceneWalk";

/** Decoding a raster and reading its alpha channel can block mobile input.
 * Process at most one newly loaded image in an idle task, keyed by original
 * artwork URL. Keep the small prepared masks even when offscreen. */
type PendingMask = { image: HTMLImageElement; collision: boolean; priority: number };

export function useWorldArtworkMasks(inputActive: () => boolean = () => false) {
  const activeInput=useRef(inputActive);activeInput.current=inputActive;
  const masks = useRef(new Map<string, WorldWalkArtworkMask>());
  const collisionRevision = useRef(0);
  // Visual-only masks (grass/NPCs) must not trigger a walk-trail recovery.
  const collisionArtwork = useRef(new Set<string>());
  const markCollision = useCallback((url: string) => {
    if (collisionArtwork.current.has(url)) return;
    collisionArtwork.current.add(url);
    if (masks.current.has(url)) collisionRevision.current++;
  }, []);
  const pending = useRef(new Map<string, PendingMask>());
  const unreadable = useRef(new Map<string, string>());
  const scheduled = useRef<{ id: number; idle: boolean } | null>(null);
  const [revision, setRevision] = useState(0);
  const revisionTimer = useRef<number | null>(null);
  const notifyDepth = useCallback(() => {
    // A decoded mask changes collision immediately. Batch the corresponding
    // visual depth updates; never commit the entire scene for every image.
    if (revisionTimer.current !== null) return;
    const publish = () => {
      // Live collision and actor-relative contacts already read the mask ref.
      // Rebuilding the scenery during a held walk only causes frame stalls.
      if (activeInput.current()) { revisionTimer.current = window.setTimeout(publish, 200); return; }
      revisionTimer.current = null;
      startTransition(() => setRevision(value => value + 1));
    };
    revisionTimer.current = window.setTimeout(publish, 200);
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
    if (collisionArtwork.current.has(url)) collisionRevision.current++;
    unreadable.current.delete(url);
    notifyDepth();
    return mask;
  }, [notifyDepth]);
  // A tap on a just-loaded interactive image must see its alpha immediately,
  // even if the background queue has not reached it yet. No readback on drag
  // or walking frames. Reuse the same prepared mask for later collisions.
  const forTap = useCallback((url: string, image: HTMLImageElement, collision = false) => {
    if (collision) markCollision(url);
    pending.current.delete(url);
    return prepare(url, image);
  }, [prepare, markCollision]);
  const schedule = useCallback(function enqueueWork() {
    if (scheduled.current || !pending.current.size) return;
    const run = (deadline?: IdleDeadline) => {
      scheduled.current = null;
      // Traversal masks lead the queue. Tap-only NPCs and actions can wait
      // for genuine idle time (or be prepared synchronously for a real tap).
      let next: [string, PendingMask] | undefined;
      for (const candidate of pending.current) {
        const item = candidate[1];
        if (!next || (item.collision && !next[1].collision) ||
            (item.collision === next[1].collision && item.priority < next[1].priority)) next = candidate;
      }
      // Collision work MUST advance on every scheduled turn. An idle
      // callback can report a tiny remaining budget over and over, and
      // rescheduling its timeout would otherwise starve a physical barrier.
      // For optional tap-only masks, keep respecting input and idle budget.
      if (next && (next[1].collision || (!activeInput.current() &&
          (!deadline || deadline.didTimeout || deadline.timeRemaining() >= 3)))) {
        const [url, entry] = next;
        pending.current.delete(url);
        prepare(url, entry.image);
      }
      enqueueWork();
    };
    const critical=[...pending.current.values()].some(p=>p.collision);
    if(!critical && activeInput.current()) {
      scheduled.current = {idle:false,id:window.setTimeout(()=>{scheduled.current=null;enqueueWork();},100)};
    } else if (activeInput.current()) {
      // Keep collision preparation live, but avoid consecutive synchronous
      // readbacks in the small idle slices between touch/animation frames.
      scheduled.current = { idle: false, id: window.setTimeout(() => run(), 120) };
    } else if (typeof window.requestIdleCallback === "function") {
      // Don't force a non-collision readback into a walking/joystick frame.
      // Necessary barrier masks still get bounded delivery.
      scheduled.current = { idle: true, id: window.requestIdleCallback(run, critical ? { timeout: 250 } : undefined) };
    } else {
      // WebKit fallback: one readback per interval, never a burst of
      // synchronous canvases competing with input and camera RAF.
      scheduled.current = { idle: false, id: window.setTimeout(() => run(), 32) };
    }
  }, [prepare]);
  const queue = useCallback((url: string, image: HTMLImageElement, collision=false, priority=0) => {
    if (collision) markCollision(url);
    if (masks.current.has(url) || unreadable.current.get(url) === (image.currentSrc || image.src)) return;
    const previous=pending.current.get(url);
    pending.current.set(url, {image,collision:collision||!!previous?.collision,priority:Math.min(priority,previous?.priority??Infinity)});
    // If critical work arrives behind an idle-only task, give it the bounded
    // collision delivery deadline rather than waiting indefinitely.
    if(collision && scheduled.current?.idle && !previous?.collision) {
      window.cancelIdleCallback(scheduled.current.id);scheduled.current=null;
    }
    schedule();
  }, [schedule, markCollision]);
  const prune = useCallback((active: ReadonlySet<string>) => {
    for (const url of masks.current.keys()) if (!active.has(url)) {
      masks.current.delete(url);
      if (collisionArtwork.current.has(url)) collisionRevision.current++;
    }
    for (const url of collisionArtwork.current) if (!active.has(url)) collisionArtwork.current.delete(url);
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
  const isSettled = useCallback((url: string) => masks.current.has(url) || unreadable.current.has(url), []);
  const depthSettled = useCallback(() => revisionTimer.current === null, []);
  return { masks, queue, prune, forTap, revision, collisionRevision, isSettled, depthSettled };
}

