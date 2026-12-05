import { memo, useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import "./EggRarityArtwork.css";

import { eggRarityPresentation } from "@/lib/eggRarityPresentation";

const STAR = "M10 0 12.9 6.5 20 7.4 14.7 12.3 16.2 19.4 10 15.8 3.8 19.4 5.3 12.3 0 7.4 7.1 6.5Z";
const GRAINS = [[19,23],[82,32],[27,69],[74,67],[10,51],[90,48],[39,15],[62,19],[13,76],[87,76]] as const;

/** Static for grids and in-world pickups/stock; opt in only for prominently
 * featured eggs. No RAF, timers, canvas, per-particle state or network calls. */
export const EggRarityOverlay = memo(function EggRarityOverlay({ rarity, animate = false }: {
  rarity?: number | null; animate?: boolean;
}) {
  const {stars:count,grains} = eggRarityPresentation(rarity);
  const overlay = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = overlay.current;
    if (!node || !animate || !count) return;
    let visible = typeof IntersectionObserver === "undefined";
    const sync = () => { node.dataset.eggMotionActive = String(visible && !document.hidden); };
    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer?.observe(node);
    document.addEventListener("visibilitychange", sync);
    sync();
    return () => { observer?.disconnect(); document.removeEventListener("visibilitychange", sync); node.dataset.eggMotionActive="false"; };
  }, [animate, count]);
  if (!count) return null;
  return <span ref={overlay} className="egg-rarity-overlay" data-egg-rarity={count}
    data-egg-motion={animate ? "orbit" : undefined} data-egg-motion-active="false">
    <span className="sr-only">{count} star egg</span>
    <svg viewBox="0 0 100 100" className="egg-rarity-vector" aria-hidden="true" focusable="false">
      <g fill="#fff3b4" className="egg-rarity-grains">
        {GRAINS.slice(0,grains).map(([x,y], i) =>
          <circle key={i} cx={x} cy={y} r={i%3===0?1.25:.7} opacity={i%2===0?.92:.62}/>)}
      </g>
      <g fill="#ffdc76" stroke="#62401e" strokeWidth=".85" strokeLinejoin="round">
        {Array.from({length:count},(_,i)=>{
          const angle=-Math.PI/2+2*Math.PI*i/count;
          const x=animate?50+40*Math.cos(angle):50+(i-(count-1)/2)*17;
          const y=animate?50+40*Math.sin(angle):87;
          const size=animate?13:16;
          return <path key={i} d={STAR} transform={`translate(${x-size/2} ${y-size/2}) scale(${size/20})`}/>;
        })}
      </g>
    </svg>
  </span>;
});

export default memo(function EggRarityArtwork({ src, alt, rarity, animate = false, className="", style, imageClassName="", imageStyle, children, loading }: {
  src?: string | null; alt: string; rarity?: number | null; animate?: boolean;
  className?: string; style?: CSSProperties; imageClassName?: string; imageStyle?: CSSProperties;
  children?: ReactNode; loading?: "lazy" | "eager";
}) {
  return <span className={`egg-rarity-artwork ${className}`} style={style}>
    {children ?? <img src={src || undefined} alt={alt} className={`egg-rarity-image ${imageClassName}`} style={imageStyle}
      draggable={false} decoding="async" loading={loading}/>}
    {(src||children)&&<EggRarityOverlay rarity={rarity} animate={animate}/>}
  </span>;
});
