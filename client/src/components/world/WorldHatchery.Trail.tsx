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

const MAX_PLAYER_PAIRS = 192;
const PAIR_SPACING = 104;
const PAIR_HALF_STRIDE = 10;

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

// Bake only the tiny footprint artwork into bounded, immutable image tiles.
// The actual scene, terrain, collision and camera remain untouched.
const TRAIL_TILE_SIZE = 512;
const FOOT_PAD = 20;
const FOOT_PATH = "M-4 -4 Q2 -7 9 -7 Q15 -7 15 -1 Q15 5 8 6 Q2 6 -4 3 Q-6 0 -4 -4Z M-8 -4 Q-15 -5 -15 0 Q-15 5 -9 5 Q-7 4 -7 0 Q-7 -3 -8 -4Z";

export function playerTrailImageTiles(pairs: readonly FootstepPair[]) {
  const groups = new Map<string, FootstepPair[]>();
  for (const pair of pairs) {
    const key = `${Math.floor(pair.center.x / TRAIL_TILE_SIZE)}:${Math.floor(pair.center.y / TRAIL_TILE_SIZE)}`;
    const group = groups.get(key);
    if (group) group.push(pair); else groups.set(key, [pair]);
  }
  return Array.from(groups, ([key, group]) => {
    const steps = group.flatMap(pair => pair.steps);
    const left = Math.floor(Math.min(...steps.map(s => s.x))) - FOOT_PAD;
    const top = Math.floor(Math.min(...steps.map(s => s.y))) - FOOT_PAD;
    const width = Math.ceil(Math.max(...steps.map(s => s.x))) + FOOT_PAD - left;
    const height = Math.ceil(Math.max(...steps.map(s => s.y))) + FOOT_PAD - top;
    const marks = steps.map(s => `<path transform="translate(${s.x-left} ${s.y-top}) rotate(${Math.atan2(s.dy,s.dx)*180/Math.PI}) scale(.72 ${s.side < 0 ? -.72 : .72})" d="${FOOT_PATH}" opacity=".72"/>`).join("");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><g fill="#ffe3a0" stroke="#d99a39" stroke-width="1.5" stroke-linejoin="round">${marks}</g></svg>`;
    return { key, left, top, width, height, pairCount: group.length, src: "data:image/svg+xml," + encodeURIComponent(svg) };
  });
}

/** Stationary marks inside the actual world camera. Walking never changes
 * their count, visibility or geometry; the quest's existing stage gate
 * owns their lifetime. No movement subscription, second surface or timer. */
export const PlayerBuildingTrailArtwork = memo(function PlayerBuildingTrailArtwork({
  points, worldWidth, worldHeight, scale,
}: { points: readonly WorldEntryPoint[]; worldWidth: number; worldHeight: number; scale: number }) {
  const { pairs, tiles, arrow } = useMemo(() => {
    const coords = points.map(point => ({ x: point.xPct * worldWidth, y: point.yPct * worldHeight }));
    const pairs = playerTrailFootstepPairs(coords);
    return { pairs, tiles: playerTrailImageTiles(pairs), arrow: playerTrailStartArrow(coords) };
  }, [points, worldWidth, worldHeight]);
  if (!pairs.length || scale <= 0) return null;
  return <div data-testid="welcome-hatchery-trail" data-point-count={points.length}
    role="img" aria-label="Follow the golden footprints to the hatchery" className="contents pointer-events-none">
    <div className="contents" data-testid="welcome-hatchery-trail-footprints"
      data-footstep-count={pairs.length * 2} data-pair-count={pairs.length}>
      {tiles.map(tile => <img key={tile.key} data-testid="welcome-hatchery-trail-tile" aria-hidden="true" alt="" draggable={false}
        className="welcome-trail-tile" src={tile.src} data-pair-count={tile.pairCount}
        style={{left: tile.left * scale, top: tile.top * scale, width: tile.width * scale, height: tile.height * scale}}/>)}
    </div>
    {arrow && <span data-testid="welcome-hatchery-trail-arrow" aria-hidden="true"
      className="welcome-trail-start" style={{
        left: (arrow.x - 32) * scale, top: (arrow.y - 32) * scale,
        width: 64 * scale, height: 64 * scale, transform: `rotate(${arrow.angle}deg)`,
      }}/>}
  </div>;
});
