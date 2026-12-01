import { useEffect, useState, type RefObject } from "react";
import { getAlphaBounds, type AlphaBounds } from "@/lib/alphaBounds";
import "./PetSleepZzz.css";

type SleepAnchor = { x: number; y: number };
const DEFAULT_ANCHOR = { x: .64, y: .28 };
/** Offset from the upper-right of a visible head, rather than the full
 * transparent sprite canvas. Keep even small creatures' symbols legible. */
export function sleepAnchorForBounds(bounds: AlphaBounds, imageAspect = 1): SleepAnchor {
  const w=Math.min(1,imageAspect), h=Math.min(1,1/imageAspect);
  return { x: Math.min(.88,(1-w)/2+(bounds.left+bounds.width*.78)*w),
    y: Math.max(.08,(1-h)/2+(bounds.top+bounds.height*.16)*h) };
}

export default function PetSleepZzz({ anchor = DEFAULT_ANCHOR }: {anchor?: SleepAnchor}) {
  const zzz = [
    { text: "z", dx: 0, dy: 0, delay: "0s", size: "clamp(9px, 13cqw, 17px)" },
    { text: "Z", dx: .045, dy: -.055, delay: "0.7s", size: "clamp(10px, 16cqw, 20px)" },
    { text: "Z", dx: .085, dy: -.105, delay: "1.4s", size: "clamp(12px, 19cqw, 24px)" },
  ];
  return <div aria-hidden data-testid="pet-sleep-zzz" className="pet-sleep-zzz"
    data-sleep-anchor-x={anchor.x} data-sleep-anchor-y={anchor.y}>
    {zzz.map((item,index)=><span key={index} className="pet-sleep-zzz-letter"
      style={{left:Math.min(.94,anchor.x+item.dx)*100+"%",top:Math.max(0,anchor.y+item.dy)*100+"%",
        fontSize:item.size,animationDelay:item.delay}}>{item.text}</span>)}
  </div>;
}

/** Mini-pet head uploads contain transparent padding. Scan the existing
 * loaded image once (shared alpha cache); no per-pet ticking or layout scans. */
export function PetHeadSleepZzz({ imageUrl, imageRef }: { imageUrl?: string; imageRef: RefObject<HTMLImageElement | null> }) {
  const [resolved,setResolved]=useState<{url:string;anchor:SleepAnchor}|null>(null);
  useEffect(()=>{
    const image=imageRef.current;
    if(!imageUrl||!image)return;
    let cancelled=false;
    const scan=()=>{
      if(!image.naturalWidth||!image.naturalHeight)return;
      const aspect=image.naturalWidth/image.naturalHeight;
      void getAlphaBounds(imageUrl,image).then(bounds=>{
        if(!cancelled)setResolved({url:imageUrl,anchor:sleepAnchorForBounds(bounds,aspect)});
      });
    };
    if(image.complete)scan();
    else image.addEventListener("load",scan,{once:true});
    return ()=>{cancelled=true;image.removeEventListener("load",scan);};
  },[imageUrl,imageRef]);
  return <PetSleepZzz anchor={resolved&&resolved.url===imageUrl?resolved.anchor:undefined}/>;
}
