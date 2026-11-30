import { memo, useMemo, type CSSProperties } from "react";
import { enemyPartRect, orderedEnemyArtworkParts, type EnemyArtworkPart } from "@shared/enemyArtwork";
import { mouthFrameVisible } from "@shared/faceFrames";
import "./EnemyPartArtwork.css";

const mirrored = new Set(["wing","ear","arm","leg","accessory_front"]);
function motion(part: EnemyArtworkPart, canBlink:boolean, hasLegacyPair:boolean) {
  if(part.partType==="eyes" && canBlink)return "eyes-open";
  if(part.partType==="closed_eyes" && hasLegacyPair)return "eyes-closed";
  if(part.partType==="tail")return "tail";
  if(part.partType==="head_accessory")return "head-accessory";
  const match=part.partType.match(/^(left|right)_(.+)$/);
  return match && mirrored.has(match[2]) ? `${match[2]}-${match[1]}` : undefined;
}

/** A fixed artwork canvas; motion never touches the containing placement,
 * camera, hit area or the authoritative character/world coordinates. */
export default memo(function EnemyPartArtwork({parts, animated=false, mouthOpen=false, className="", style}:{
  parts: readonly EnemyArtworkPart[]; animated?: boolean; mouthOpen?: boolean; className?:string; style?:CSSProperties;
}) {
  const ordered=useMemo(()=>orderedEnemyArtworkParts(parts),[parts]);
  const types = useMemo(() => new Set(ordered.map(part => part.partType)), [ordered]);
  const hasLegacyPair = types.has("eyes") && types.has("closed_eyes");
  // New eyes blink away to reveal the closed eyes painted on the head.
  const canBlink = types.has("eyes") && (types.has("head") || hasLegacyPair);
  return <span data-testid="enemy-part-artwork" data-enemy-animated={animated?"true":"false"}
    className={"enemy-part-artwork absolute inset-0 block pointer-events-none overflow-hidden "+className} style={style}>
    {ordered.map(part=> <img key={part.id} data-enemy-part={part.partType} data-enemy-part-id={part.id}
      data-enemy-part-motion={animated?motion(part,canBlink,hasLegacyPair):undefined}
      src={part.imageUrl} alt="" draggable={false} decoding="async"
      className="absolute object-contain pointer-events-none"
      style={{...enemyPartRect(part),opacity:(part.partType==="closed_eyes"&&hasLegacyPair || !mouthFrameVisible(part.partType,types,mouthOpen))?0:undefined}} />)}
  </span>;
});
