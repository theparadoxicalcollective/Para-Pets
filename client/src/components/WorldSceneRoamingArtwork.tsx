import { DEFAULT_ENEMY_FACING, enemyFacingScale, type EnemyFacing } from "@shared/enemyArtwork";
import type { CSSProperties, ReactNode } from "react";
import "./WorldSceneRoamingArtwork.css";

/** Small local patrol around the authored outdoor anchor. No React timers,
 * movement/input listeners, or changes to saved coordinates. The visual
 * freezes at its anchor while selected and stays inside the map at edges. */
export default function WorldSceneRoamingArtwork({ id, xPct, yPct, size, worldWidth, worldHeight, animated, flipped = false, enemy = false, naturalFacing=DEFAULT_ENEMY_FACING, children }: {
  id: string; xPct: number; yPct: number; size: number; worldWidth: number; worldHeight: number;
  animated: boolean; flipped?: boolean; enemy?: boolean; naturalFacing?:EnemyFacing; children: ReactNode;
}) {
  const phase = [...id].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) % 160, 0);
  const travel = (space: number, cap: number, pixelCap: number) => `${Math.max(0, Math.min(cap, Math.min(space, pixelCap) / Math.max(1, size) * 100))}%`;
  const left = travel(xPct * worldWidth - size / 2, enemy ? 17 : 25, enemy ? 22 : 36);
  const right = travel((1 - xPct) * worldWidth - size / 2, enemy ? 17 : 25, enemy ? 22 : 36);
  const style = {
    "--roam-left": flipped ? right : left,
    "--roam-right": flipped ? left : right,
    "--roam-up": travel(yPct * worldHeight - size / 2, enemy ? 7 : 10, enemy ? 12 : 16),
    "--roam-down": travel((1 - yPct) * worldHeight - size / 2, enemy ? 7 : 10, enemy ? 12 : 16),
    animationDelay: `-${(enemy ? phase % 120 : phase) / 10}s`,
    "--enemy-face-right":enemyFacingScale(naturalFacing,"right"),
    "--enemy-face-left":enemyFacingScale(naturalFacing,"left"),
    "--enemy-roam-delay": `-${(phase % 120) / 10}s`,
  } as CSSProperties;
  return <span className={"pointer-events-none absolute inset-0 " + (animated ? enemy ? "world-scene-roaming-enemy" : "world-scene-roaming" : "")}
    data-testid={"world-roaming-" + id} style={style}>{enemy?<span className="absolute inset-0 world-enemy-facing" data-enemy-natural-facing={naturalFacing}>{children}</span>:children}</span>;
}
