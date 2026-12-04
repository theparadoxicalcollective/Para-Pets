import { useId } from "react";
import { isParkDirtPath, isParkStonePath, isParkWaterPath, type ParkTerrainDetailType } from "@shared/petParkTerrainDetails";
import { PARK_WATER_APPEARANCE, parkWaterStyleForType, type ParkWaterStyle } from "@/lib/petParkWaterTexture";

import { PARK_DIRT_APPEARANCE, PARK_STONE_APPEARANCE } from "@/lib/petParkPathAppearance";

// Same 30% corner cutaway as the shared terrain renderer, for standalone
// brush previews. The saved union keeps connecting corners intact.
const ROUND_DIAMOND = "M84 18 Q120 0 156 18 L204 42 Q240 60 204 78 L156 102 Q120 120 84 102 L36 78 Q0 60 36 42 Z";

/**
 * A soft-edged terrain preview stamp in the existing 2.5D park scene.
 * The parent owns normalized placement, scaling, editing and stacking.
 */
export default function PetParkTerrainDetail({ type, tilled = false, waterStyle = "teal" }: { type: ParkTerrainDetailType; tilled?: boolean; waterStyle?: ParkWaterStyle }) {
  const base = "pointer-events-none absolute inset-0 overflow-hidden rounded-[50%]";
  const clipId = useId().replace(/[^a-zA-Z0-9_-]/g, "") + "-terrain";
  if (isParkDirtPath(type) || isParkStonePath(type) || isParkWaterPath(type)) {
    const dirt = isParkDirtPath(type) ? PARK_DIRT_APPEARANCE[type] : undefined;
    const stone = isParkStonePath(type) ? PARK_STONE_APPEARANCE[type] : undefined;
    const water = isParkWaterPath(type) ? PARK_WATER_APPEARANCE[parkWaterStyleForType(type, waterStyle)] : undefined;
    return <svg aria-hidden="true" viewBox="0 0 240 120" preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 h-full w-full">
      <defs><clipPath id={clipId}><path d={ROUND_DIAMOND} /></clipPath></defs>
      <g clipPath={`url(#${clipId})`}>
        <rect width="240" height="120" fill={dirt?.base ?? stone?.base ?? water?.base} />
        {water && <image href={water.textureUrl} width="500" height="333" x="-100" y="-100" />}
        {dirt && [[40,54],[80,37],[112,77],[151,42],[180,68],[96,56],[130,27],[64,79],[161,93]].map(([x,y],i) =>
          <ellipse key={i} cx={x} cy={y} rx={i%2 ? 11 : 7} ry={i%2 ? 4 : 2.5} fill={i%2 ? dirt.light : dirt.dark} />)}
        {stone && [[57,45],[101,40],[144,45],[187,63],[77,72],[123,76],[159,84]].map(([x,y],i) =>
          stone.rounded ? <ellipse key={i} cx={x} cy={y} rx="19" ry="11" fill={i%2 ? stone.light : stone.dark} stroke={stone.grout} /> :
          <path key={i} d={`M${x-24} ${y-6} l17 -10 29 8 -6 20 -29 4 Z`} fill={i%2 ? stone.light : stone.dark} stroke={stone.grout} strokeWidth="2" />)}
      </g>
    </svg>;
  }
  // Brush ghosts use the same 2:1 footprint as the saved union canvas. Only
  // the preview is a DOM stamp; saved material uses one seamless canvas.
  if (type === "garden_plot") return <div aria-hidden="true"
    data-testid={tilled ? "pet-park-tilled-soil" : "pet-park-untilled-soil"}
    className="pointer-events-none absolute inset-0 overflow-hidden"
    >
    <svg className="absolute inset-0 h-full w-full" viewBox="0 0 240 120" preserveAspectRatio="none">
      <defs><clipPath id={clipId}><path d="M106 7 Q120 0 134 7 L226 53 Q240 60 226 67 L134 113 Q120 120 106 113 L14 67 Q0 60 14 53 Z" /></clipPath>
      <radialGradient id={clipId+"-soil"}><stop stopColor={tilled ? "#493024" : "#684a34"} /><stop offset="1" stopColor={tilled ? "#36261d" : "#5b412e"} /></radialGradient></defs>
      <g clipPath={`url(#${clipId})`}>
      <rect width="240" height="120" fill={`url(#${clipId}-soil)`} />
      {/* A distinct edge on every side is intentional; neighboring plots
          retain their own border instead of dissolving into the path union. */}
      <path d="M106 10 Q120 3 134 10 L223 53 Q237 60 223 67 L134 110 Q120 117 106 110 L17 67 Q3 60 17 53 Z" fill="none"
        stroke={tilled ? "#281a14" : "#3d2b20"} strokeWidth="5" strokeLinejoin="round" />
      <path d="M106 14 Q120 7 134 14 L216 53 Q230 60 216 67 L134 105 Q120 112 106 105 L24 67 Q10 60 24 53 Z" fill="none"
        stroke={tilled ? "#8c6245" : "#997452"} strokeWidth="2" strokeOpacity={tilled ? ".48" : ".55"} />
      {/* Smooth dark tilled earth: softly graded browns and scattered soil
          flecks only. No curved/striped furrows; the four individual diamond
          borders remain intact even beside another snapped plot. */}
      {tilled && [[51,48,2.1,1.0],[79,65,1.7,1.0],[101,75,2.5,1.3],
        [131,41,1.9,.9],[168,58,2.3,1.1],[148,82,1.5,.8],
        [119,55,1.6,.8],[189,67,1.5,.8],[63,73,1.8,.8]].map(([x,y,rx,ry],i) =>
        <ellipse key={`grain-${i}`} cx={x} cy={y} rx={rx} ry={ry}
          fill={i%4===0 ? "#8c694a" : "#261c17"} opacity={i%4===0 ? ".28" : ".22"} />)}
      {[[36,60,4,2],[62,53,7,3],[85,82,4,2],[112,29,5,2],[156,75,7,3],
        [190,60,5,2],[120,91,4,2],[145,49,5,2],[91,50,3,2],[178,84,3,2]].map(([x,y,rx,ry],i) =>
        <ellipse key={i} cx={x} cy={y} rx={rx} ry={ry}
          fill={tilled ? (i%3===0 ? "#936946" : "#201912") : (i%3===0 ? "#967453" : "#35271c")}
          opacity={tilled ? ".33" : ".25"} />)}
      </g>
    </svg>
  </div>;
  if (type === "stone_patch") return <div aria-hidden="true" className={base}>
    <div className="absolute inset-[6%] rounded-[50%]" style={{ background: "radial-gradient(ellipse,rgba(74,96,61,.22),transparent 70%)" }} />
    <svg viewBox="0 0 240 125" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" fill="none">
      {[[53,59,25,13],[101,42,22,12],[141,80,27,14],[187,50,21,11],[105,97,14,7]].map(([x,y,rx,ry],i) =>
        <g key={i}><ellipse cx={x} cy={y+5} rx={rx+4} ry={ry+2} fill="#27382b" opacity=".24"/>
          <ellipse cx={x} cy={y} rx={rx} ry={ry} fill={i%2 ? "#8a8d78" : "#a09e87"}/>
          <path d={`M${x-rx*0.65} ${y-2} Q${x} ${y-ry*1.2} ${x+rx*0.58} ${y-ry*0.32}`} stroke="#d2cdb3" strokeWidth="2" opacity=".65"/></g>)}
    </svg>
  </div>;
  if (type === "wildflowers") return <div aria-hidden="true" className={base}>
    <div className="absolute inset-0 rounded-[50%]" style={{ background: "radial-gradient(ellipse,rgba(84,133,65,.32),transparent 75%)" }} />
    <svg viewBox="0 0 240 125" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
      {[[35,60],[61,30],[89,77],[125,40],[148,91],[187,55],[215,85],[116,104],[167,26],[60,99]].map(([x,y],i)=>
        <g key={i}><path d={`M${x} ${y+10} q-2 -12 3 -18`} stroke="#385b37" strokeWidth="2" fill="none"/>
          {[0,72,144,216,288].map(deg=><ellipse key={deg} cx={x} cy={y-4} rx="3.1" ry="6"
            transform={`rotate(${deg} ${x} ${y})`} fill={i%3===0?"#edd7ae":i%3===1?"#e3bd84":"#dbbdcc"} opacity=".9"/>)}
          <circle cx={x} cy={y} r="2.5" fill="#bd9b49"/></g>)}
    </svg>
  </div>;
  return <div aria-hidden="true" className={base}
    style={{ background: "radial-gradient(ellipse,rgba(47,100,49,.32),rgba(70,125,54,.11) 55%,transparent 78%)" }}>
    <svg viewBox="0 0 240 125" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
      {[[37,80],[65,47],[92,83],[119,35],[150,74],[178,48],[202,93],[119,101],[69,106]].map(([x,y],i)=>
        <g key={i} stroke={i%2?"#9ab66b":"#3b703e"} fill="none" strokeWidth="3" strokeLinecap="round" opacity=".72">
          <path d={`M${x} ${y+9} Q${x-12} ${y-4} ${x-7} ${y-13} M${x} ${y+9} Q${x+7} ${y-7} ${x+12} ${y-10} M${x} ${y+9} Q${x+1} ${y-3} ${x} ${y-17}`}/>
        </g>)}
    </svg>
  </div>;
}
