import { memo, useMemo } from "react";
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

type TrailPoint = { x: number; y: number };
type TrailWindow = { x: number; y: number; width: number; height: number };

/** A single guide chosen from the ordered, authored line at a camera anchor.
 * Away from the path it points toward the line. On the path it points along
 * the next segment, never toward an automatically inferred shortcut. */
export function playerTrailArrow(coords: readonly TrailPoint[], center: TrailPoint) {
  let closest: { point: TrailPoint; index: number; t: number; distance: number } | undefined;
  for (let i = 0; i + 1 < coords.length; i++) {
    const a = coords[i], b = coords[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y, lengthSquared = dx * dx + dy * dy;
    if (!lengthSquared) continue;
    const t = Math.max(0, Math.min(1, ((center.x - a.x) * dx + (center.y - a.y) * dy) / lengthSquared));
    const point = { x: a.x + dx * t, y: a.y + dy * t };
    const distance = Math.hypot(point.x - center.x, point.y - center.y);
    if (!closest || distance < closest.distance) closest = { point, index: i, t, distance };
  }
  if (!closest) return;
  if (closest.distance > 90) {
    const dx = closest.point.x - center.x, dy = closest.point.y - center.y;
    const offset = Math.min(95, closest.distance * .55) / closest.distance;
    return { x: center.x + dx * offset, y: center.y + dy * offset, angle: Math.atan2(dy, dx) * 180 / Math.PI };
  }
  // Look ahead on the saved polyline by a short fixed world distance so the
  // arrow is in front of the player rather than hidden under their feet.
  let remaining = 75;
  for (let i = closest.index; i + 1 < coords.length; i++) {
    const a = i === closest.index ? closest.point : coords[i], b = coords[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
    if (!length) continue;
    if (remaining <= length || i === coords.length - 2) {
      const t = Math.min(remaining, length) / length;
      return { x: a.x + dx * t, y: a.y + dy * t, angle: Math.atan2(dy, dx) * 180 / Math.PI };
    }
    remaining -= length;
  }
  const a = coords[closest.index], b = coords[closest.index + 1];
  return { ...closest.point, angle: Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI };
}

/** Keep the player's trail on a camera-sized clipped surface, even for a
 * route across the whole expanded world. The underlying path remains the
 * exact saved path. Only the existing coarse camera anchor changes the
 * guide; no per-frame actor tracking, filters, layout reads or animation. */
export const PlayerBuildingTrailArtwork = memo(function PlayerBuildingTrailArtwork({
  points, worldWidth, worldHeight, sceneWindow, scale,
}: { points: readonly WorldEntryPoint[]; worldWidth: number; worldHeight: number; sceneWindow: TrailWindow; scale: number }) {
  const { coords, line } = useMemo(() => {
    const coords = points.map(point => ({ x: point.xPct * worldWidth, y: point.yPct * worldHeight }));
    return { coords, line: coords.map((p, i) => `${i ? "L" : "M"}${p.x} ${p.y}`).join(" ") };
  }, [points, worldWidth, worldHeight]);
  if (points.length < 2 || scale <= 0) return null;
  const { x, y, width, height } = sceneWindow;
  const arrow = playerTrailArrow(coords, { x: (x + width / 2) / scale, y: (y + height / 2) / scale });
  const arrowShape = "M-25 -12 H5 V-25 L33 0 L5 25 V12 H-25 Z";
  return <svg data-testid="welcome-hatchery-trail" data-point-count={points.length}
    role="img" aria-label="Follow the golden trail to the hatchery"
    className="pointer-events-none absolute overflow-hidden"
    viewBox={`${x / scale} ${y / scale} ${width / scale} ${height / scale}`}
    style={{ left: x, top: y, width, height, zIndex: 2 }}>
    <path d={line} fill="none" stroke="#a9701e" strokeWidth="12" opacity=".28" strokeLinecap="round" strokeLinejoin="round"/>
    <path data-testid="welcome-hatchery-trail-line" d={line} fill="none" stroke="#f7d67f" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/>
    {arrow && <g data-testid="welcome-hatchery-trail-arrow" transform={`translate(${arrow.x} ${arrow.y}) rotate(${arrow.angle})`}>
      <path d={arrowShape} fill="none" stroke="#fbd875" strokeWidth="14" opacity=".16" strokeLinejoin="round"/>
      <path d={arrowShape} fill="none" stroke="#ffde83" strokeWidth="7" opacity=".42" strokeLinejoin="round"/>
      <path d={arrowShape} fill="#ffe6a4" stroke="#a36a23" strokeWidth="2" strokeLinejoin="round"/>
    </g>}
  </svg>;
});
