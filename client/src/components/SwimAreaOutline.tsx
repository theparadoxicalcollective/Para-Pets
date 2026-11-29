import { swimAreaCorners, type WorldSwimArea } from "@shared/worlds/worldSwimAreas";
import type { CSSProperties, ReactNode, PointerEvent } from "react";

/** Only mounted by an open admin fish editor. Corner hits are separate from
 * the polygon so the surface still receives selection and fish placement. */
export default function SwimAreaOutline({area, style, selected, editable, accent="#83e0cb", onCornerDown, children, testId}: {
  area: WorldSwimArea; style: CSSProperties; selected: boolean; editable: boolean; accent?: string;
  onCornerDown: (e: PointerEvent<HTMLButtonElement>, index: number)=>void;
  children?: ReactNode; testId?: string;
}) {
  const corners=swimAreaCorners(area);
  return <div data-testid={testId} className="pointer-events-none absolute" style={{...style,zIndex:selected?4:3}}>
    <svg aria-hidden="true" className="absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
      <polygon points={corners.map(p=>`${p.x*100},${p.y*100}`).join(" ")} fill={accent} fillOpacity=".1"
        stroke={accent} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeDasharray={selected?undefined:"5 4"}/>
    </svg>
    {children}
    {selected && editable && corners.map((p,index)=><button key={index} type="button" aria-label={`Adjust swim area corner ${index+1}`}
      data-testid={`swim-corner-${index}`} className="pointer-events-auto absolute flex h-9 w-9 touch-none cursor-grab items-center justify-center active:cursor-grabbing"
      style={{left:`${p.x*100}%`,top:`${p.y*100}%`,transform:"translate(-50%,-50%)"}}
      onPointerDown={e=>onCornerDown(e,index)} onClick={e=>e.stopPropagation()}>
      <span className="h-3.5 w-3.5 rounded-full border-2 border-[#10291d] shadow" style={{background:accent}}/>
    </button>)}
  </div>;
}
