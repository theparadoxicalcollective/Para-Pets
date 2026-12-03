import { memo, useMemo } from "react";
import WorldSwimFish, { WorldFishTracks } from "./WorldSwimFish";
import { decorHabitatClip, planDecorHabitat } from "@/lib/decorFishHabitat";
import type { DecorSwimScene } from "@shared/decorSwimAreas";

/** Same square object-contain box as the artwork. The parent owns the position,
 * rotation, depth and flip. No per-fish timers or pointer targets. */
export default memo(function DecorSwimFish({scene, size, flipped = false, brightness = 1, sleeping = false}: {
  scene?: DecorSwimScene; size: number; flipped?: boolean; brightness?: number; sleeping?: boolean;
}) {
  const habitat = useMemo(() => {
    if (!scene || scene.swimAreas.length < 2) return null;
    const catalog = new Map(scene.swimFish.map(f=>[f.id,f]));
    return {tracks:planDecorHabitat(scene.swimAreas,catalog,400),clip:decorHabitatClip(scene.swimAreas,400)};
  },[scene?.swimAreas,scene?.swimFish]);
  if (!scene?.swimAreas.length || size <= 0) return null;
  return <div aria-hidden="true" data-decor-swim-fish data-world-animal-sleeping={sleeping||undefined} className="pointer-events-none absolute inset-0 overflow-hidden"
    style={{zIndex: 2, transform: flipped ? "scaleX(-1)" : undefined, filter: brightness !== 1 ? `brightness(${brightness})` : undefined}}>
    <div className="absolute left-0 top-0" style={{width:400,height:400,transformOrigin:"top left",transform:`scale(${size/400})`}}>
      {habitat ? <div data-decor-swim-habitat data-swim-profile="decor" aria-hidden="true"
        className="pointer-events-none absolute inset-0" style={{clipPath:habitat.clip}}>
        <WorldFishTracks tracks={habitat.tracks}/>
      </div> : null}
      <WorldSwimFish areas={scene.swimAreas} fish={scene.swimFish} buildingId={null} groundLevel={1} profile="decor" sleeping={sleeping} bubblesOnly={!!habitat}
        width={400} height={400} scale={1} panX={0} panY={0} viewportWidth={400} viewportHeight={400} />
    </div>
  </div>;
});
