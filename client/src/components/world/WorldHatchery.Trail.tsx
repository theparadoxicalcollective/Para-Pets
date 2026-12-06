import { forwardRef, memo, useEffect, useImperativeHandle, useMemo, useRef, type CSSProperties } from "react";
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
    walkOver(from: TrailPoint, to: TrailPoint, onVisit?: (id: number) => void) {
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
        onVisit?.(pair.id);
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

// Each pair has a small, fixed world-space paint box. The two footprints
// sample the route independently at corners. Their artwork is a single shared
// CSS image, not a route-sized SVG that has to be rasterized again when walking.
const STAMP_BOX = 64;
const STAMP_WIDTH = 34;
const STAMP_HEIGHT = 18;

export function playerTrailPairStyle(pair: FootstepPair, scale: number): CSSProperties {
  const [left, right] = pair.steps;
  const px = (value: number) => `${value * scale}px`;
  const stampX = (step: Footstep) => px(step.x - pair.center.x + (STAMP_BOX - STAMP_WIDTH) / 2);
  const stampY = (step: Footstep) => px(step.y - pair.center.y + (STAMP_BOX - STAMP_HEIGHT) / 2);
  const angle = (step: Footstep) => `${Math.atan2(step.dy, step.dx) * 180 / Math.PI}deg`;
  return {
    left: (pair.center.x - STAMP_BOX / 2) * scale,
    top: (pair.center.y - STAMP_BOX / 2) * scale,
    width: STAMP_BOX * scale, height: STAMP_BOX * scale,
    "--stamp-width": px(STAMP_WIDTH), "--stamp-height": px(STAMP_HEIGHT),
    "--left-x": stampX(left), "--left-y": stampY(left), "--left-angle": angle(left),
    "--right-x": stampX(right), "--right-y": stampY(right), "--right-angle": angle(right),
  } as CSSProperties;
}

/** World-anchored stamps are layout children of the existing artwork camera.
 * No second camera surface, viewBox, path rebuild, extra frame loop or parent
 * render. A crossed pair hides only its own small paint box; its siblings and
 * the authored route remain untouched. The existing viewport clips the scene. */
export const PlayerBuildingTrailArtwork = memo(forwardRef<PlayerBuildingTrailHandle, {
  points: readonly WorldEntryPoint[]; worldWidth: number; worldHeight: number; scale: number;
}>(function PlayerBuildingTrailArtwork({
  points, worldWidth, worldHeight, scale,
}, ref) {
  const { pairs, arrow, visit } = useMemo(() => {
    const coords = points.map(point => ({ x: point.xPct * worldWidth, y: point.yPct * worldHeight }));
    const pairs = playerTrailFootstepPairs(coords);
    return { pairs, arrow: playerTrailStartArrow(coords),
      visit: createPlayerTrailVisit(pairs, { width: worldWidth, height: worldHeight }) };
  }, [points, worldWidth, worldHeight]);
  const marksRef = useRef<HTMLDivElement>(null);
  const arrowRef = useRef<HTMLSpanElement>(null);
  const updateCounts = () => {
    const remaining = pairs.length - visit.visited.size;
    const marks = marksRef.current;
    if (marks) {
      marks.dataset.pairCount = String(remaining);
      marks.dataset.footstepCount = String(remaining * 2);
    }
  };
  useImperativeHandle(ref, () => ({
    walkOver(from, to) {
      if (visit.walkOver(from, to, id => {
        const stamp = marksRef.current?.children[id] as HTMLElement | undefined;
        if (stamp) stamp.style.visibility = "hidden";
        if (id === 0 && arrowRef.current) arrowRef.current.style.visibility = "hidden";
      })) updateCounts();
    },
  }), [visit, pairs]);
  useEffect(() => {
    // A suspended mobile web app can reopen without reloading the route.
    const resetOnReturn = () => {
      if (!document.hidden || !visit.reset()) return;
      for (const stamp of Array.from(marksRef.current?.children ?? [])) (stamp as HTMLElement).style.visibility = "";
      if (arrowRef.current) arrowRef.current.style.visibility = "";
      updateCounts();
    };
    document.addEventListener("visibilitychange", resetOnReturn);
    return () => document.removeEventListener("visibilitychange", resetOnReturn);
  }, [visit, pairs]);
  if (!pairs.length || scale <= 0) return null;
  const remaining = pairs.length - visit.visited.size;
  return <div data-testid="welcome-hatchery-trail" data-point-count={points.length}
    role="img" aria-label="Follow the golden footprints to the hatchery" className="contents pointer-events-none">
    <div ref={marksRef} className="contents" data-testid="welcome-hatchery-trail-footprints"
      data-footstep-count={remaining * 2} data-pair-count={remaining}>
      {pairs.map((pair, id) => <span key={id} data-testid="welcome-hatchery-trail-pair" aria-hidden="true"
        className="welcome-trail-stamp" style={{ ...playerTrailPairStyle(pair, scale),
          visibility: visit.visited.has(id) ? "hidden" : undefined }}/>)}
    </div>
    {arrow && <span ref={arrowRef} data-testid="welcome-hatchery-trail-arrow" aria-hidden="true"
      className="welcome-trail-start" style={{
        left: (arrow.x - 32) * scale, top: (arrow.y - 32) * scale,
        width: 64 * scale, height: 64 * scale, transform: `rotate(${arrow.angle}deg)`,
        visibility: visit.visited.has(0) ? "hidden" : undefined,
      }}/>}
  </div>;
}));
