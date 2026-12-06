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

const MAX_PLAYER_FOOTSTEPS = 384;

/** Sample the authored route at a consistent distance. Keep alternating sides
 * across corners and skip zero-length segments. Even a very long route only
 * creates a bounded number of footprints, once per saved route. */
export function playerTrailFootsteps(coords: readonly TrailPoint[]) {
  const lengths = coords.slice(1).map((p, i) => Math.hypot(p.x - coords[i].x, p.y - coords[i].y));
  const total = lengths.reduce((sum, n) => sum + n, 0);
  const spacing = Math.max(36, total / MAX_PLAYER_FOOTSTEPS);
  const steps: { x: number; y: number; dx: number; dy: number; side: number }[] = [];
  let next = Math.min(spacing / 2, total / 2), walked = 0;
  for (let i = 0; i < lengths.length && total > 0; i++) {
    const length = lengths[i];
    if (!length) continue;
    const a = coords[i], b = coords[i + 1];
    const dx = (b.x - a.x) / length, dy = (b.y - a.y) / length;
    while (next <= walked + length && next < total && steps.length < MAX_PLAYER_FOOTSTEPS) {
      const side = steps.length % 2 === 0 ? -1 : 1;
      const along = next - walked;
      // Two tracks, straddling the center of the saved path.
      steps.push({ x: a.x + dx * along - dy * side * 9,
        y: a.y + dy * along + dx * side * 9, dx, dy, side });
      next += spacing;
    }
    walked += length;
  }
  return steps;
}

/** The introductory arrow stays behind the first waypoint. It never becomes
 * a compass or follows the character along the rest of the route. */
export function playerTrailStartArrow(coords: readonly TrailPoint[]) {
  const start = coords[0];
  if (!start) return;
  for (let i = 1; i < coords.length; i++) {
    const dx = coords[i].x - start.x, dy = coords[i].y - start.y;
    const length = Math.hypot(dx, dy);
    if (!length) continue;
    return { x: start.x - dx / length * 48, y: start.y - dy / length * 48,
      angle: Math.atan2(dy, dx) * 180 / Math.PI };
  }
}

/** A rounded forefoot and separate heel, mirrored for each foot. Flatten the
 * transformed outlines into a single SVG path instead of one DOM node per
 * foot. No filters, animated effects, or per-frame geometry work. */
function playerFootprintPath(steps: ReturnType<typeof playerTrailFootsteps>) {
  return steps.map(({ x, y, dx, dy, side }) => {
    const at = (forward: number, across: number) => {
      const lateral = across * side;
      return `${(x + dx * forward - dy * lateral).toFixed(1)} ${(y + dy * forward + dx * lateral).toFixed(1)}`;
    };
    return `M${at(-4, -4)} Q${at(2, -7)} ${at(9, -7)} Q${at(15, -7)} ${at(15, -1)} Q${at(15, 5)} ${at(8, 6)} Q${at(2, 6)} ${at(-4, 3)} Q${at(-6, 0)} ${at(-4, -4)} Z M${at(-8, -4)} Q${at(-15, -5)} ${at(-15, 0)} Q${at(-15, 5)} ${at(-9, 5)} Q${at(-7, 4)} ${at(-7, 0)} Q${at(-7, -3)} ${at(-8, -4)} Z`;
  }).join(" ");
}

/** Keep the player's footprints on a camera-sized clipped surface, even for
 * routes across the whole expanded world. The start arrow scrolls away with
 * its waypoint. Only the existing coarse camera window changes on movement. */
export const PlayerBuildingTrailArtwork = memo(function PlayerBuildingTrailArtwork({
  points, worldWidth, worldHeight, sceneWindow, scale,
}: { points: readonly WorldEntryPoint[]; worldWidth: number; worldHeight: number; sceneWindow: TrailWindow; scale: number }) {
  const { footsteps, footprints, arrow } = useMemo(() => {
    const coords = points.map(point => ({ x: point.xPct * worldWidth, y: point.yPct * worldHeight }));
    const footsteps = playerTrailFootsteps(coords);
    return { footsteps: footsteps.length, footprints: playerFootprintPath(footsteps), arrow: playerTrailStartArrow(coords) };
  }, [points, worldWidth, worldHeight]);
  if (!footsteps || scale <= 0) return null;
  const { x, y, width, height } = sceneWindow;
  const arrowShape = "M-17 -8 H2 V-17 L24 0 L2 17 V8 H-17 Z";
  const showArrow = arrow && arrow.x * scale >= x - 32 * scale && arrow.x * scale <= x + width + 32 * scale &&
    arrow.y * scale >= y - 32 * scale && arrow.y * scale <= y + height + 32 * scale;
  return <svg data-testid="welcome-hatchery-trail" data-point-count={points.length}
    role="img" aria-label="Follow the golden footprints to the hatchery"
    className="pointer-events-none absolute overflow-hidden"
    viewBox={`${x / scale} ${y / scale} ${width / scale} ${height / scale}`}
    style={{ left: x, top: y, width, height, zIndex: 2 }}>
    <path d={footprints} fill="none" stroke="#ffdb81" strokeWidth="5" opacity=".18" strokeLinejoin="round"/>
    <path data-testid="welcome-hatchery-trail-footprints" data-footstep-count={footsteps} d={footprints}
      fill="#ffe3a0" stroke="#e7ab42" strokeWidth="1.5" opacity=".64" strokeLinejoin="round"/>
    {showArrow && <g data-testid="welcome-hatchery-trail-arrow" transform={`translate(${arrow.x} ${arrow.y}) rotate(${arrow.angle})`}>
      <path d={arrowShape} fill="none" stroke="#fbd875" strokeWidth="8" opacity=".2" strokeLinejoin="round"/>
      <path d={arrowShape} fill="#ffe6a4" stroke="#a36a23" strokeWidth="2" opacity=".85" strokeLinejoin="round"/>
    </g>}
  </svg>;
});
