import type { ComponentPropsWithoutRef } from "react";
import MiniPetRenderer from "@/components/MiniPetRenderer";
import type { CostumeBedConfig } from "@shared/worlds/worldCostumeShop";
import { bankerSceneStyle } from "./WorldBankerArtwork";
import WorldSceneArtwork from "./WorldSceneArtwork";
import WorldInteriorSparkle from "./WorldInteriorSparkle";

/** Same world-unit geometry as room NPCs and decor; use the actual uploaded
 * artwork in both admin and player views, never a generic button. */
export default function WorldCostumeBedArtwork({bed,width,height,editor=false,enabled=false,petInventoryId,onClick,dragProps}:{
  bed:CostumeBedConfig; width:number; height:number; editor?:boolean; enabled?:boolean; petInventoryId?:string; onClick?:()=>void;
  dragProps?:Pick<ComponentPropsWithoutRef<"div">,"onPointerDown"|"onPointerMove"|"onPointerUp"|"onPointerCancel"|"onLostPointerCapture">;
}) {
  const style = bankerSceneStyle(bed.position,width,height);
  const imageClass="pointer-events-none h-full w-full select-none object-contain";
  const artwork=<WorldSceneArtwork imageUrl={bed.imageUrl} cssSize={Number(style.width)} alt="" draggable={false} className={imageClass}/>;
  if (editor) return <div data-testid="world-editor-costume-bed" aria-label="Mini Pet bed artwork" role="img"
    className={"absolute "+(dragProps?"pointer-events-auto cursor-move touch-none":"pointer-events-none")}
    style={{...style,zIndex:9}} {...dragProps}>
    <img src={bed.imageUrl} alt="" draggable={false} className={imageClass}/>
  </div>;
  return <button type="button" data-testid="world-costume-bed" data-world-interior-action="costume"
    aria-label="Equip Mini Pet" disabled={!enabled} onClick={onClick}
    className="pointer-events-auto absolute touch-none rounded-lg bg-transparent disabled:pointer-events-none focus-visible:outline focus-visible:outline-amber-200"
    style={{...style,zIndex:19}}>
    {artwork}
    {enabled && petInventoryId && <span key={petInventoryId} data-testid="world-costume-bed-companion"
      className="pointer-events-none absolute bottom-[45%] left-1/2 aspect-square w-[58%] -translate-x-1/2">
      <MiniPetRenderer petInventoryId={petInventoryId}/>
    </span>}
    {enabled && <WorldInteriorSparkle id={bed.imageUrl} edge/>}
  </button>;
}
