import type { CSSProperties } from "react";
import type { EnemyCombatStyle } from "@shared/enemyCombatStyle";
import "./EnemyAttackVisual.css";

/** Shared deterministic attack art for the Admin preview and actual enemy
 * strikes. SVG stays on the local attack axis, not the camera or hitbox. */
export default function EnemyAttackVisual({ style: combat, durationMs = 650, className = "", position }: {
  style: EnemyCombatStyle; durationMs?: number; className?: string; position?: CSSProperties;
}) {
  return <span aria-hidden="true" data-testid="enemy-attack-visual" data-enemy-attack-effect={combat.effect}
    className={"enemy-attack-visual pointer-events-none " + className}
    style={{ ...position, color: combat.color, "--enemy-attack-duration": durationMs + "ms" } as CSSProperties}>
    <svg viewBox="0 0 120 70" preserveAspectRatio="none" width="100%" height="100%" fill="none">
      {combat.effect === "slash" && <g className="enemy-attack-slash">
        <path d="M34 55 Q86 48 108 13 Q98 49 49 64 Z" fill="currentColor" opacity=".8"/>
        <path d="M26 41 Q71 34 90 5 Q86 35 38 48 Z" fill="currentColor" opacity=".65"/>
        <path d="M46 63 Q93 60 115 31 Q104 63 65 69 Z" fill="currentColor" opacity=".65"/>
        <path d="M35 55 Q86 48 108 13 M26 41 Q71 34 90 5 M46 63 Q93 60 115 31" stroke="white" strokeOpacity=".88" strokeWidth="1.2"/>
      </g>}
      {combat.effect === "orb_beam" && <>
        <g className="enemy-attack-charge"><circle cx="13" cy="35" r="12" fill="currentColor" opacity=".32"/><circle cx="13" cy="35" r="6.5" fill="currentColor"/><circle cx="13" cy="35" r="3" fill="white"/></g>
        <g className="enemy-attack-beam"><path d="M13 35 L108 26 L120 35 L108 44 Z" fill="currentColor" opacity=".62"/><path d="M13 35 H114" stroke="currentColor" strokeWidth="11" strokeLinecap="round"/><path d="M13 35 H114" stroke="white" strokeWidth="2.5" strokeLinecap="round"/><circle cx="109" cy="35" r="13" stroke="currentColor" strokeWidth="2"/></g>
      </>}
      {combat.effect === "shadow_burst" && <g className="enemy-attack-burst">
        <ellipse cx="93" cy="35" rx="24" ry="28" fill="currentColor" opacity=".16"/>
        <ellipse cx="93" cy="35" rx="23" ry="26" stroke="currentColor" strokeWidth="3"/>
        <ellipse cx="93" cy="35" rx="14" ry="18" stroke="white" strokeOpacity=".8" strokeWidth="1.4"/>
        {[[-20,-24],[18,-26],[24,13],[-19,23],[0,-33],[0,31]].map(([x,y],i)=><path key={i} d={`M${93+x} ${35+y-4} l3 4 -3 4 -3 -4 Z`} fill="currentColor"/>)}
        <circle cx="93" cy="35" r="7" fill="white"/>
      </g>}
      {combat.effect === "thorn_volley" && <g className="enemy-attack-thorns">
        {[20,35,50].map((y,i)=><g key={y} style={{animationDelay:`${i*45}ms`}} className="enemy-attack-thorn">
          <path d={`M18 35 Q58 ${y} 106 ${y} L91 ${y-6} L117 ${y} L91 ${y+6} L106 ${y} Q58 ${y+3} 18 35Z`} fill="currentColor"/>
          <path d={`M75 ${y} L113 ${y}`} stroke="white" strokeOpacity=".8" strokeWidth="1.3"/>
        </g>)}
      </g>}
      {combat.effect === "lightning" && <g className="enemy-attack-lightning">
        <path d="M10 34 L38 18 33 36 62 28 51 49 87 38 80 52 115 34" stroke="currentColor" strokeWidth="8" strokeLinejoin="round" strokeLinecap="round" opacity=".72"/>
        <path d="M10 34 L38 18 33 36 62 28 51 49 87 38 80 52 115 34" stroke="white" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round"/>
        <path d="M38 18 L56 6 M62 28 L77 13 M80 52 L101 61" stroke="currentColor" strokeWidth="2.5"/>
      </g>}
    </svg>
  </span>;
}
