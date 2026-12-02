import type { CSSProperties } from "react";
import { chestImageForOpenState } from "@/lib/chestAssets";
import { WORLD_LOOT_JUMP_MS, type WorldCombatChest, type WorldPoint } from "@shared/worlds/worldExplorationCombat";
import "./WorldExplorationLoot.css";

export default function WorldExplorationLoot({chests,width,height,scale,depthAt,onOpen}:{
  chests:readonly WorldCombatChest[];width:number;height:number;scale:number;depthAt:(point:WorldPoint)=>number;onOpen:(chest:WorldCombatChest)=>void;
}) {
  return <>{chests.map(chest=>{
    const opened=chest.openedAt!==null;
    const elapsed=Math.max(0,Date.now()-(chest.openedAt??0));
    return <div key={chest.id} className="contents">
      <button type="button" data-testid="world-loot-chest" data-opened={opened}
        aria-label={opened?"Opened treasure chest":"Open treasure chest"} disabled={opened}
        className={"world-explore-chest absolute grid place-items-center bg-transparent "+(opened?"pointer-events-none":"pointer-events-auto touch-manipulation")}
        onClick={event=>{event.stopPropagation();onOpen(chest);}}
        style={{left:chest.position.x*width,top:chest.position.y*height,width:Math.max(44,105*scale),height:Math.max(44,105*scale),zIndex:depthAt(chest.position)}}>
        <img src={chestImageForOpenState(opened)} className="h-full w-full object-contain" alt="" draggable={false}/>
      </button>
      {opened&&chest.drops.map(drop=><div data-testid="world-ground-reward" key={drop.id} aria-hidden="true"
        className="world-explore-ground-drop absolute pointer-events-none"
        style={{left:drop.position.x*width,top:drop.position.y*height,width:54*scale,height:54*scale,zIndex:depthAt(drop.position),
          "--loot-start-x":(chest.position.x-drop.position.x)*width+"px",
          "--loot-start-y":(chest.position.y-drop.position.y)*height+"px",
          "--loot-hop":Math.max(12,44*scale)+"px",
          "--loot-delay":-Math.min(elapsed,WORLD_LOOT_JUMP_MS)+"ms",
          "--loot-duration":WORLD_LOOT_JUMP_MS+"ms"} as CSSProperties}>
        <img alt="" src={drop.imageUrl} draggable={false} className="world-explore-loot-jump h-full w-full object-contain"/>
      </div>)}
    </div>;
  })}</>;
}
