import { forwardRef, memo, useEffect, useImperativeHandle, useMemo, useReducer } from "react";
import { worldProximityIndex, worldProximityBounds } from "@/lib/worldProximityIndex";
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

const MAX_PLAYER_PAIRS = 192;
const PAIR_SPACING = 104;
const PAIR_HALF_STRIDE = 10;
const WALK_OVER_RADIUS = 22;
// A dropped frame is capped at 42 world units by the existing walk controller.
// Larger jumps (e.g. collision recovery/teleports) must not erase a trail.
const MAX_WALK_SAMPLE = 64;

type Footstep = TrailPoint & { dx: number; dy: number; side: number };
type FootstepPair = { center: TrailPoint; steps: readonly Footstep[] };

/** Small left/right footprints grouped into pairs with a generous gap.
 * Sample each foot on the ordered route, including when a pair spans a turn. */
export function playerTrailFootstepPairs(coords: readonly TrailPoint[]): FootstepPair[] {
  const segments: { start: TrailPoint; dx: number; dy: number; length: number; offset: number }[] = [];
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    const start = coords[i - 1], end = coords[i];
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    if (!length) continue;
    segments.push({ start, dx: (end.x - start.x) / length, dy: (end.y - start.y) / length, length, offset: total });
    total += length;
  }
  if (!total) return [];
  const spacing = Math.max(PAIR_SPACING, total / MAX_PLAYER_PAIRS);
  let segment = 0;
  const sample = (distance: number, side: number) => {
    while (segment < segments.length - 1 && distance > segments[segment].offset + segments[segment].length) segment++;
    const { start, dx, dy, offset } = segments[segment];
    return { x: start.x + dx * (distance - offset) - dy * side * 7,
      y: start.y + dy * (distance - offset) + dx * side * 7, dx, dy, side };
  };
  const pairs: FootstepPair[] = [];
  // Center the first pair close to the trail entrance. Keep both feet inside
  // the route even when an admin draws a very short path.
  for (let distance = Math.min(24, total / 2); distance < total && pairs.length < MAX_PLAYER_PAIRS; distance += spacing) {
    const left = sample(Math.max(0, distance - PAIR_HALF_STRIDE), -1);
    const center = sample(distance, 0);
    const right = sample(Math.min(total, distance + PAIR_HALF_STRIDE), 1);
    pairs.push({ center: { x: center.x, y: center.y }, steps: [left, right] });
  }
  return pairs;
}

/** Visit-local guide progress. Only pairs within the actual swept feet segment
 * are consumed, not everything preceding a nearby or intersecting route.
 * Reuse the world's spatial lookup; no per-frame scan of the entire route. */
export function createPlayerTrailVisit(pairs: readonly FootstepPair[], world: { width: number; height: number }) {
  const visited = new Set<number>();
  const indexed = pairs.map(({ center }, id) => ({ id, x: center.x / world.width, y: center.y / world.height }));
  const nearby = worldProximityIndex(indexed, world, point => worldProximityBounds(point, WALK_OVER_RADIUS + MAX_WALK_SAMPLE, world));
  return {
    visited,
    walkOver(from: TrailPoint, to: TrailPoint) {
      if (visited.size === pairs.length) return false;
      const dx = (to.x - from.x) * world.width, dy = (to.y - from.y) * world.height;
      const distanceSquared = dx * dx + dy * dy;
      if (distanceSquared === 0 || distanceSquared > MAX_WALK_SAMPLE * MAX_WALK_SAMPLE) return false;
      let changed = false;
      for (const pair of nearby(to)) {
        if (visited.has(pair.id)) continue;
        const px = (pair.x - from.x) * world.width, py = (pair.y - from.y) * world.height;
        const t = Math.max(0, Math.min(1, (px * dx + py * dy) / distanceSquared));
        if ((px - dx * t) ** 2 + (py - dy * t) ** 2 > WALK_OVER_RADIUS ** 2) continue;
        visited.add(pair.id);
        changed = true;
      }
      return changed;
    },
    reset() {
      if (!visited.size) return false;
      visited.clear();
      return true;
    },
  };
}

export type PlayerBuildingTrailHandle = { walkOver: (from: TrailPoint, to: TrailPoint) => void };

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
function playerFootprintPath(steps: readonly Footstep[]) {
  return steps.map(({ x, y, dx, dy, side }) => {
    const at = (forward: number, across: number) => {
      const lateral = across * side * .72;
      const along = forward * .72;
      return `${(x + dx * along - dy * lateral).toFixed(1)} ${(y + dy * along + dx * lateral).toFixed(1)}`;
    };
    return `M${at(-4, -4)} Q${at(2, -7)} ${at(9, -7)} Q${at(15, -7)} ${at(15, -1)} Q${at(15, 5)} ${at(8, 6)} Q${at(2, 6)} ${at(-4, 3)} Q${at(-6, 0)} ${at(-4, -4)} Z M${at(-8, -4)} Q${at(-15, -5)} ${at(-15, 0)} Q${at(-15, 5)} ${at(-9, 5)} Q${at(-7, 4)} ${at(-7, 0)} Q${at(-7, -3)} ${at(-8, -4)} Z`;
  }).join(" ");
}

/** Keep footprints on a camera-sized clipped surface. Geometry is prepared
 * once; only a newly visited pair changes the two batched paths. No additional
 * movement loop, network traffic, or parent world render. */
export const PlayerBuildingTrailArtwork = memo(forwardRef<PlayerBuildingTrailHandle, {
  points: readonly WorldEntryPoint[]; worldWidth: number; worldHeight: number; sceneWindow: TrailWindow; scale: number;
}>(function PlayerBuildingTrailArtwork({
  points, worldWidth, worldHeight, sceneWindow, scale,
}, ref) {
  const { paths, arrow, visit } = useMemo(() => {
    const coords = points.map(point => ({ x: point.xPct * worldWidth, y: point.yPct * worldHeight }));
    const pairs = playerTrailFootstepPairs(coords);
    return { paths: pairs.map(pair => playerFootprintPath(pair.steps)), arrow: playerTrailStartArrow(coords),
      visit: createPlayerTrailVisit(pairs, { width: worldWidth, height: worldHeight }) };
  }, [points, worldWidth, worldHeight]);
  const [revision, repaint] = useReducer((n: number) => n + 1, 0);
  useImperativeHandle(ref, () => ({
    walkOver(from, to) {
      if (visit.walkOver(from, to)) repaint();
    },
  }), [visit]);
  useEffect(() => {
    // A suspended mobile web app can reopen without reloading the route.
    const resetOnReturn = () => { if (document.hidden && visit.reset()) repaint(); };
    document.addEventListener("visibilitychange", resetOnReturn);
    return () => document.removeEventListener("visibilitychange", resetOnReturn);
  }, [visit]);
  const footprints = useMemo(() => paths.filter((_, i) => !visit.visited.has(i)).join(" "), [paths, visit, revision]);
  const remainingPairs = paths.length - visit.visited.size;
  if (!paths.length || scale <= 0) return null;
  const { x, y, width, height } = sceneWindow;
  const arrowShape = "M-17 -8 H2 V-17 L24 0 L2 17 V8 H-17 Z";
  const showArrow = !visit.visited.has(0) && arrow && arrow.x * scale >= x - 32 * scale && arrow.x * scale <= x + width + 32 * scale &&
    arrow.y * scale >= y - 32 * scale && arrow.y * scale <= y + height + 32 * scale;
  return <svg data-testid="welcome-hatchery-trail" data-point-count={points.length}
    role="img" aria-label="Follow the golden footprints to the hatchery"
    className="pointer-events-none absolute overflow-hidden"
    viewBox={`${x / scale} ${y / scale} ${width / scale} ${height / scale}`}
    style={{ left: x, top: y, width, height, zIndex: 2 }}>
    <path d={footprints} fill="none" stroke="#ffdb81" strokeWidth="3.5" opacity=".18" strokeLinejoin="round"/>
    <path data-testid="welcome-hatchery-trail-footprints" data-footstep-count={remainingPairs * 2} data-pair-count={remainingPairs} d={footprints}
      fill="#ffe3a0" stroke="#e7ab42" strokeWidth="1.2" opacity=".64" strokeLinejoin="round"/>
    {showArrow && <g data-testid="welcome-hatchery-trail-arrow" transform={`translate(${arrow.x} ${arrow.y}) rotate(${arrow.angle})`}>
      <path d={arrowShape} fill="none" stroke="#fbd875" strokeWidth="8" opacity=".2" strokeLinejoin="round"/>
      <path d={arrowShape} fill="#ffe6a4" stroke="#a36a23" strokeWidth="2" opacity=".85" strokeLinejoin="round"/>
    </g>}
  </svg>;
}));
