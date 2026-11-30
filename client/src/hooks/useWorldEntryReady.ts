import { useEffect, useRef, useState, type RefObject } from "react";

/** The scene stays laid out behind its cover. Wait for the actual mounted
 * entry viewport and overscan, not the world's entire distant asset set. */
export function useWorldEntryReady(root: RefObject<HTMLDivElement | null>, key: string,
  enabled: boolean, extraReady: (root: HTMLDivElement) => boolean) {
  const [readyKey, setReadyKey] = useState<string | null>(null);
  const checkExtra = useRef(extraReady);
  checkExtra.current = extraReady;
  const ready = readyKey === key;
  useEffect(() => {
    if (!enabled || ready) return;
    let cancelled = false, timer = 0, quietSince = 0;
    const decoded = new WeakMap<HTMLImageElement, { source: string; done: boolean }>();
    const check = () => {
      if (cancelled) return;
      const node = root.current;
      let complete = !!node;
      if (node) {
        for (const img of node.querySelectorAll<HTMLImageElement>('img')) {
          const status = img.dataset.worldArtworkStatus;
          if (status === 'error') continue; // terminal failure: never display a broken tile
          const source = img.currentSrc || img.getAttribute('src');
          if (status === 'loading' || (source && !img.complete)) { complete = false; continue; }
          if (!source) continue; // non-queued intentional empty image
          if (!img.naturalWidth) continue; // failed raw/legacy raster — allow the rest of the scene
          let record = decoded.get(img);
          if (!record || record.source !== source) {
            record = { source, done: false };
            decoded.set(img, record);
            const current = record;
            // A loaded image may still need a decode on mobile. Some engines
            // reject decode for otherwise usable SVGs; load is then enough.
            if (typeof img.decode === 'function') void img.decode().catch(() => {}).then(() => { current.done = true; });
            else current.done = true;
          }
          if (!record.done) complete = false;
        }
        if (complete && !checkExtra.current(node)) complete = false;
      }
      if (complete) {
        if (!quietSince) quietSince = performance.now();
        // Allow camera spawn, query children, canvas paint and batched mask
        // depth commits to settle; this is not a timeout that reveals art.
        if (performance.now() - quietSince >= 180) { setReadyKey(key); return; }
      } else quietSince = 0;
      timer = window.setTimeout(check, 60);
    };
    timer = window.setTimeout(check, 0);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [root, key, enabled, ready]);
  return ready;
}
