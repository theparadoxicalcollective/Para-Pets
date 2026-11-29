import { memo } from "react";
import WorldSwimFish from "./WorldSwimFish";
import type { DecorSwimScene } from "@shared/decorSwimAreas";

/** Same square object-contain box as the artwork. The parent owns the position,
 * rotation, depth and flip. No per-fish timers or pointer targets. */
export default memo(function DecorSwimFish({scene, size, flipped = false, brightness = 1}: {
  scene?: DecorSwimScene; size: number; flipped?: boolean; brightness?: number;
}) {
  if (!scene?.swimAreas.some(a => a.fish.length) || size <= 0) return null;
  return <div aria-hidden="true" data-decor-swim-fish className="pointer-events-none absolute inset-0 overflow-hidden"
    style={{zIndex: 2, transform: flipped ? "scaleX(-1)" : undefined, filter: brightness !== 1 ? `brightness(${brightness})` : undefined}}>
    <div className="absolute left-0 top-0" style={{width:400,height:400,transformOrigin:"top left",transform:`scale(${size/400})`}}>
      <WorldSwimFish areas={scene.swimAreas} fish={scene.swimFish} buildingId={null} groundLevel={1} profile="decor"
        width={400} height={400} scale={1} panX={0} panY={0} viewportWidth={400} viewportHeight={400} />
    </div>
  </div>;
});
