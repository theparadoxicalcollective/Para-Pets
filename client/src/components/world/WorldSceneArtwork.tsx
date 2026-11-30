import { useEffect, useRef, useState, type ImgHTMLAttributes } from "react";
import type { WorldArtworkQueue } from "@/lib/worldArtworkQueue";
import { worldArtworkUrl } from "@shared/worlds/worldArtworkSize";

/** Only new player scenes use responsive copies. Editor and original gameplay
 * retain the untouched original artwork URLs. Fall back to the original if a
 * variant is temporarily unavailable (including during a rolling deployment). */
export default function WorldSceneArtwork({
  imageUrl, cssSize, onArtworkError, queue, loadPriority = 0, onLoad, style, ...props
}: Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "onError"> & { imageUrl: string; cssSize: number; onArtworkError?: () => void; queue?: WorldArtworkQueue; loadPriority?: number }) {
  const src = worldArtworkUrl(imageUrl, cssSize, typeof window === "undefined" ? 1 : window.devicePixelRatio);
  const priority = useRef(loadPriority);
  priority.current = loadPriority;
  const [grant, setGrant] = useState<{ key: string; source: string } | null>(null);
  useEffect(() => queue?.subscribe(src, () => priority.current, source => setGrant({key:src,source})), [queue,src]);
  // No src means no decode or network request. Keep the actual image node
  // stable while a nearby copy waits, rather than flashing the original PNG.
  const source = !queue ? src : grant?.key === src ? grant.source : undefined;
  const [settled, setSettled] = useState<{ key: string; error: boolean } | null>(null);
  const status = settled?.key === src ? settled.error ? "error" : "ready" : "loading";
  return <img {...props} src={source} decoding="async" data-world-artwork-status={status}
    style={{ ...style, visibility: status === "ready" ? style?.visibility : "hidden" }}
    onLoad={event => {
      if(queue && source) queue.finish(src, event.currentTarget.getAttribute("src") ?? source);
      setSettled({ key: src, error: false });
      onLoad?.(event);
    }}
    onError={event => {
      const image = event.currentTarget;
      if (image.getAttribute("src") !== imageUrl) image.src = imageUrl;
      else { if (queue && source) queue.finish(src); setSettled({ key: src, error: true }); onArtworkError?.(); }
    }} />;
}

