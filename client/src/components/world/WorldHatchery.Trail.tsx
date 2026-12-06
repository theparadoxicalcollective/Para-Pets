import { memo } from "react";
import type { WorldEntryPoint } from "@shared/worlds/worldEntryPoint";

/** One bounded, static vector inside the existing scene camera. No moving
 * arrow, actor position, frame callback, per-step state, or terrain lookup.
 * Use world units so direction, spacing and scale survive device/zoom changes. */
export const BuildingTrailArtwork = memo(function BuildingTrailArtwork({
  points, worldWidth, worldHeight, editor = false,
}: { points: readonly WorldEntryPoint[]; worldWidth: number; worldHeight: number; editor?: boolean }) {
  if (!points.length) return null;
  const coords = points.map(point => ({ x: point.xPct * worldWidth, y: point.yPct * worldHeight }));
  const pad = 40;
  const left = Math.min(...coords.map(p => p.x)) - pad;
  const top = Math.min(...coords.map(p => p.y)) - pad;
  const width = Math.max(...coords.map(p => p.x)) - left + pad;
  const height = Math.max(...coords.map(p => p.y)) - top + pad;
  const line = coords.map((p, index) => `${index ? "L" : "M"}${p.x} ${p.y}`).join(" ");
  // Place fixed chevrons following the ordered segments, not nearest tiles.
  // Cap the number of markers even for unusually long authored trails.
  const lengths = coords.slice(1).map((p, i) => Math.hypot(p.x - coords[i].x, p.y - coords[i].y));
  const total = lengths.reduce((sum, n) => sum + n, 0);
  const spacing = Math.max(125, total / 48);
  let next = Math.min(spacing / 2, total / 2), walked = 0, chevrons = "";
  for (let i = 0; i < lengths.length && total > 0; i++) {
    const length = lengths[i];
    const a = coords[i], b = coords[i + 1];
    if (!length) continue;
    const dx = (b.x - a.x) / length, dy = (b.y - a.y) / length;
    while (next <= walked + length && next < total) {
      const t = next - walked, x = a.x + dx * t, y = a.y + dy * t;
      const ax = x - dx * 18, ay = y - dy * 18;
      chevrons += `M${ax - dy * 22} ${ay + dx * 22} L${x + dx * 18} ${y + dy * 18} L${ax + dy * 22} ${ay - dx * 22} `;
      next += spacing;
    }
    walked += length;
  }
  return <svg data-testid={editor ? "world-building-trail-preview" : "welcome-hatchery-trail"}
    data-point-count={points.length} role={editor ? undefined : "img"}
    aria-hidden={editor || undefined} aria-label={editor ? undefined : "Follow the golden trail to the hatchery"}
    className="pointer-events-none absolute overflow-visible"
    viewBox={`${left} ${top} ${width} ${height}`}
    style={{ left: `${left / worldWidth * 100}%`, top: `${top / worldHeight * 100}%`,
      width: `${width / worldWidth * 100}%`, height: `${height / worldHeight * 100}%`,
      zIndex: editor ? 12000002 : 2 }}>
    <path d={line} fill="none" stroke="#152c1c" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" opacity=".82"/>
    <path d={line} fill="none" stroke="#eaca72" strokeWidth="7" strokeDasharray="13 12" strokeLinecap="round" strokeLinejoin="round"/>
    <path d={chevrons} fill="none" stroke="#14291a" strokeWidth="15" strokeLinecap="round" strokeLinejoin="round"/>
    <path d={chevrons} fill="none" stroke="#ffdf86" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round"/>
    {editor && coords.map((point, index) => <circle key={index} cx={point.x} cy={point.y}
      r="14" fill={index === 0 ? "#84d6a0" : "#f8d782"} stroke="#183821" strokeWidth="4"/>)}
  </svg>;
});
