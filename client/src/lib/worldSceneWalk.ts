import { decorAllowsWalking } from "@shared/decorSurface";
import { worldSceneRotatedSquareExtent, type WorldScenePlacement } from "@shared/worlds/worldSceneContent";
import { worldEditorClampCamera } from "./worldEditorCamera";

type Point = { x: number; y: number };
type Size = { width: number; height: number };
type Sampler = (x: number, y: number) => boolean;
export const WORLD_AVATAR_SIZE = 190;
export const WORLD_WALK_SPEED = 240; // authored units/second, independent of map tier and zoom
const CELL = 240;
const STEP = 3;
const FOOT_MARGIN = 12;
const SMALL_BARRIER_SIZE = 300;
const BARRIER_CLEARANCE = 4;
export const WORLD_WALK_SPAWN = { x: .5, y: .5 };

/** Artwork occupies a vertical billboard in the isometric scene, not a
 * solid rectangle on the ground. Infer a shallow footprint from its lowest
 * visible contour, including the sloped bases of fences and buildings.
 * This is prepared ONCE on artwork load from the existing cached square
 * alpha sampler; each movement step only looks up a column and one pixel.
 * Transparently padded and letterboxed artwork keeps its actual base. */
const FOOTPRINT_GRID = 96;
export type WorldWalkArtworkMask = { opaque: Sampler; footprint: Sampler; solid: Sampler };

export function worldWalkArtworkMask(opaque: Sampler): WorldWalkArtworkMask {
  const topByColumn = new Int16Array(FOOTPRINT_GRID).fill(-1);
  const bottomByColumn = new Int16Array(FOOTPRINT_GRID).fill(-1);
  let left = FOOTPRINT_GRID, right = -1, top = FOOTPRINT_GRID, bottom = -1;
  for (let x = 0; x < FOOTPRINT_GRID; x++) {
    for (let y = 0; y < FOOTPRINT_GRID; y++) {
      if (!opaque((x + .5) / FOOTPRINT_GRID, (y + .5) / FOOTPRINT_GRID)) continue;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
      if (topByColumn[x] < 0) topByColumn[x] = y;
      bottomByColumn[x] = y;
    }
  }
  if (bottom < 0) return { opaque, footprint: () => false, solid: () => false };
  const visibleHeight = bottom - top + 1, visibleWidth = right - left + 1;
  const depth = Math.max(2, Math.ceil(Math.min(visibleHeight * .3, visibleWidth * .25)));
  const firstContact = bottomByColumn.indexOf(bottom), lastContact = bottomByColumn.lastIndexOf(bottom);
  const starts = new Int16Array(FOOTPRINT_GRID).fill(-1);
  for (let x = left; x <= right; x++) {
    const edge = bottomByColumn[x];
    if (edge < 0) continue;
    // The far end of a 2:1 isometric fence may be higher than its near
    // end. Follow that slope but reject elevated overhangs (tree canopies,
    // roofs, etc.) that never reach the ground.
    const distance = Math.max(0, firstContact - x, x - lastContact);
    if (bottom - edge > distance * .55 + Math.max(2, visibleHeight * .08)) continue;
    starts[x] = Math.max(top, edge - depth + 1);
  }
  // Short barriers (especially rail fences) must not be crossed through
  // transparent gaps between rails or posts. Fill the vertical silhouette
  // and interpolate internal empty columns, without blocking outer padding.
  const solidTop = topByColumn.slice(), solidBottom = bottomByColumn.slice();
  for (let x = left + 1; x < right; x++) {
    if (solidTop[x] >= 0) continue;
    const before = x - 1;
    let after = x + 1;
    while (after <= right && topByColumn[after] < 0) after++;
    for (let gap = x; gap < after; gap++) {
      const t = (gap - before) / (after - before);
      solidTop[gap] = Math.floor(solidTop[before] * (1 - t) + topByColumn[after] * t);
      solidBottom[gap] = Math.ceil(solidBottom[before] * (1 - t) + bottomByColumn[after] * t);
    }
    x = after - 1;
  }
  const solid: Sampler = (u, v) => {
    if (u < 0 || u > 1 || v < 0 || v > 1) return false;
    const x = Math.min(FOOTPRINT_GRID - 1, Math.floor(u * FOOTPRINT_GRID));
    const y = Math.min(FOOTPRINT_GRID - 1, Math.floor(v * FOOTPRINT_GRID));
    return solidTop[x] >= 0 && y >= solidTop[x] && y <= solidBottom[x];
  };
  return { opaque, solid, footprint: (u, v) => {
    if (u < 0 || u > 1 || v < 0 || v > 1) return false;
    const x = Math.min(FOOTPRINT_GRID - 1, Math.floor(u * FOOTPRINT_GRID));
    const y = Math.min(FOOTPRINT_GRID - 1, Math.floor(v * FOOTPRINT_GRID));
    return starts[x] >= 0 && y >= starts[x] && y <= bottomByColumn[x] && opaque(u, v);
  } };
}

export function worldWalkBounds(world: Size) {
  return { xMin: FOOT_MARGIN / world.width, xMax: 1 - FOOT_MARGIN / world.width,
    yMin: FOOT_MARGIN / world.height, yMax: 1 - FOOT_MARGIN / world.height };
}

/** Index only traversal-affecting placements, once per scene revision. Samples
 * use authored coordinates, not DOM measurements, so panning/zooming never
 * changes the collision footprint. Until artwork loads, reserve only its
 * estimated lower ground band for tall objects and the complete square for
 * short barriers; no additional image request is made. */
export function worldWalkCollision(placements: readonly WorldScenePlacement[], world: Size,
  samplerFor: (placement: WorldScenePlacement) => WorldWalkArtworkMask | undefined) {
  type Entry = { p: WorldScenePlacement; x: number; y: number; cos: number; sin: number;
    invSize: number; clearance: number; passable: boolean; small: boolean };
  const cells = new Map<string, Entry[]>();
  const key = (x: number, y: number) => Math.floor(x / CELL) + ":" + Math.floor(y / CELL);
  for (const p of placements) {
    if (p.kind !== "building" && p.kind !== "decor" &&
        !(p.kind === "terrain" && p.effectType === "water_path")) continue;
    if (p.kind === "decor" && decorAllowsWalking(p) && p.decorSurface !== "ground") continue;
    const radius = worldSceneRotatedSquareExtent(p.size, p.rotation) / 2 + BARRIER_CLEARANCE;
    const r = (p.rotation ?? 0) * Math.PI / 180;
    const entry: Entry = { p, x: p.xPct * world.width, y: p.yPct * world.height,
      cos: Math.cos(r), sin: Math.sin(r), invSize: 1 / p.size, clearance: BARRIER_CLEARANCE / p.size,
      passable: p.kind === "decor" && decorAllowsWalking(p), small: p.kind === "decor" && p.size < SMALL_BARRIER_SIZE };
    for (let x = Math.floor((p.xPct * world.width - radius) / CELL); x <= Math.floor((p.xPct * world.width + radius) / CELL); x++)
      for (let y = Math.floor((p.yPct * world.height - radius) / CELL); y <= Math.floor((p.yPct * world.height + radius) / CELL); y++) {
        const k = x + ":" + y;
        const bucket = cells.get(k);
        if (bucket) bucket.push(entry); else cells.set(k, [entry]);
      }
  }
  const bounds = worldWalkBounds(world);
  return (point: Point) => {
    if (point.x < bounds.xMin || point.x > bounds.xMax || point.y < bounds.yMin || point.y > bounds.yMax) return true;
    const x = point.x * world.width, y = point.y * world.height;
    let water = false, ground = false;
    for (const entry of cells.get(key(x, y)) ?? []) {
      const { p, cos, sin, invSize, clearance, passable, small } = entry;
      const dx = x - entry.x, dy = y - entry.y;
      if (p.kind === "terrain") {
        if (Math.abs(dx) / (p.size / 2) + Math.abs(dy) / (p.size / 4) <= 1) water = true;
        continue;
      }
      const u = .5 + (dx * cos + dy * sin) * invSize;
      const v = .5 + (-dx * sin + dy * cos) * invSize;
      if (u < -clearance || u > 1 + clearance || v < -clearance || v > 1 + clearance) continue;
      const mask = samplerFor(p);
      const sampleX = p.flipped ? 1 - u : u;
      if (passable) {
        if (p.decorSurface === "ground" && u >= 0 && u <= 1 && v >= 0 && v <= 1 && mask?.opaque(sampleX, v)) ground = true;
      } else if (p.kind === "decor" && p.isWaterSource) {
        // Water is a ground surface, not a raised billboard. Its entire
        // opaque area remains non-traversable.
        if (u >= 0 && u <= 1 && v >= 0 && v <= 1 && (!mask || mask.opaque(sampleX, v))) return true;
      } else {
        const sample: Sampler = mask ? (small ? mask.solid : mask.footprint) :
          (x, y) => x >= 0 && x <= 1 && y <= 1 && y >= (small ? 0 : 2 / 3);
        // Give the feet a narrow clearance around barriers. Combined with
        // substeps this prevents slipping through thin rails or grazing gaps.
        if (sample(sampleX, v) || sample(sampleX - clearance, v) ||
            sample(sampleX + clearance, v) || sample(sampleX, v - clearance) ||
            sample(sampleX, v + clearance)) return true;
      }
    }
    return water && !ground;
  };
}

// Precomputed directions for sliding around a polygon/alpha-mask edge. Use
// projections of the intended step, not full-speed sideways movement.
const SLIDE_ANGLES = [Math.PI / 8, Math.PI / 4, 3 * Math.PI / 8]
  .flatMap(angle => [angle, -angle]).map(angle => ({
    cos: Math.cos(angle), sin: Math.sin(angle),
  }));

/** Small swept steps prevent crossing a thin fence after a slow frame.
 * Prefer the requested direction. If a slanted or irregular edge blocks it,
 * choose the clear direction that makes the most progress on the joystick
 * vector. A straight wall still stops forward travel; diagonal edges glide
 * rather than pinning the actor on the mask's pixel-sized corners. */
export function worldWalkStep(from: Point, attempted: Point, world: Size, blocked: (p: Point) => boolean) {
  const dx = (attempted.x - from.x) * WORLD_WALK_SPEED;
  const dy = (attempted.y - from.y) * WORLD_WALK_SPEED;
  const length = Math.hypot(dx, dy);
  if (length === 0) return from;
  const count = Math.max(1, Math.ceil(length / STEP));
  const sx = dx / count, sy = dy / count;
  // A late artwork mask or live edit can cover the current feet position.
  // Recover to nearby clear ground only if already overlapping, never to
  // bypass a barrier during normal movement. Prefer the escape direction.
  let current = from;
  if (blocked(from)) {
    current = worldWalkSpawn(world, blocked, from, 600, { x: dx, y: dy });
    if (current === from) return from;
  }
  for (let i = 0; i < count; i++) {
    const clearStep = (x: number, y: number, origin = current): Point | null => {
      const half = { x: origin.x + x / (2 * world.width), y: origin.y + y / (2 * world.height) };
      const next = { x: origin.x + x / world.width, y: origin.y + y / world.height };
      return !blocked(next) && !blocked(half) ? next : null;
    };
    const direct = clearStep(sx, sy);
    if (direct) { current = direct; continue; }
    // Use the remaining forward clearance before choosing a tangent; a
    // straight approach to a flat face shouldn't veer off to one side.
    const partial = clearStep(sx / 2, sy / 2) ?? clearStep(sx / 4, sy / 4);
    if (partial) { current = partial; continue; }

    let best: Point | null = null, progress = 0;
    const consider = (x: number, y: number) => {
      const advance = x * sx + y * sy;
      if (advance <= progress + 1e-9) return;
      const next = clearStep(x, y);
      if (next) { best = next; progress = advance; }
    };
    // Exact axis projections are best for vertical and horizontal walls.
    consider(sx, 0);
    consider(0, sy);
    // Isometric fences and irregular tree/rock bases can need a diagonal
    // tangent instead. All alternatives are no longer than the input step.
    // For a single-axis input, require evidence of a sloping edge first;
    // guessing left/right tangents lets straight input creep around fences.
    const diagonalInput = Math.abs(sx) > 1e-8 && Math.abs(sy) > 1e-8;
    if (diagonalInput) {
      for (const { cos, sin } of SLIDE_ANGLES) {
        consider((sx * cos - sy * sin) * cos, (sx * sin + sy * cos) * cos);
      }
    }
    if (!best) {
      // A stair-step in the low-resolution alpha mask can require moving
      // sideways briefly before forward progress is possible. Look a few
      // authored units along each tangent, but only move ONE input-length
      // step, and only if that route leads to a clear forward step. This
      // prevents both pixel-corner traps and drifting along flat walls.
      const stepLength = Math.hypot(sx, sy);
      const tx = -sy / stepLength, ty = sx / stepLength;
      const forwardHits = (origin: Point, distance: number) => {
        if (blocked(origin)) return true;
        let probe: Point | null = origin;
        for (let d = STEP; d <= distance && probe; d += STEP) {
          probe = clearStep(sx / stepLength * STEP, sy / stepLength * STEP, probe);
        }
        return !probe;
      };
      // Don't turn a straight joystick around the END of a solid fence:
      // a real sloping face still exists to either side of the contact.
      // Checking both nearby rays also rejects the clearance band at the
      // rounded corner of an otherwise perfectly vertical/horizontal wall.
      if (!diagonalInput && ![-1, 1].every(sign => forwardHits({
        x: current.x + sign * tx * 12 / world.width,
        y: current.y + sign * ty * 12 / world.height,
      }, 36))) break;
      const probes: (Point | null)[] = [current, current];
      for (let distance = STEP; distance <= 12 && !best; distance += STEP) {
        for (let side = 0; side < 2 && !best; side++) {
          const sign = side === 0 ? 1 : -1;
          const probe = probes[side];
          if (!probe) continue;
          probes[side] = clearStep(sign * tx * STEP, sign * ty * STEP, probe);
          const ahead = probes[side];
          if (ahead && clearStep(sx, sy, ahead)) {
            // Past the end of a flat wall, the whole forward path is open.
            // Don't automatically steer around that corner on straight input.
            // A sampled stair-step on an angled face becomes blocked again
            // shortly ahead, so the tangent nudge is appropriate there.
            if (forwardHits(ahead, 12)) {
              // Slide along the proven tangent when a diagonal step fits;
              // otherwise move only a single step sideways past the pixel.
              for (const { cos, sin } of SLIDE_ANGLES) {
                if (Math.sign(sin) === sign) consider((sx * cos - sy * sin) * cos, (sx * sin + sy * cos) * cos);
              }
              if (!best) best = clearStep(sign * tx * stepLength, sign * ty * stepLength);
            }
          }
        }
      }
    }
    if (best) current = best;
    else break; // fully blocked: wait for a different direction, not jitter
  }
  return current;
}

export function worldWalkSpawn(world: Size, blocked: (p: Point) => boolean, origin = WORLD_WALK_SPAWN,
  searchRadius = Math.hypot(world.width, world.height), preferred?: Point) {
  if (!blocked(origin)) return origin;
  // A shallow overlap should not jump a full 12 authored units. Search the
  // immediate ring first (including subpixel grazes), then expand. For equal
  // distances, try the player's input direction before either side.
  const heading = preferred ? Math.atan2(preferred.y, preferred.x) : 0;
  const angles = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8];
  const ring = (radius: number) => {
    for (const offset of angles) {
      const angle = heading + offset * Math.PI / 8;
      const point = { x: origin.x + Math.cos(angle) * radius / world.width,
        y: origin.y + Math.sin(angle) * radius / world.height };
      if (!blocked(point)) return point;
    }
    return null;
  };
  for (const radius of [1, 2, 4, 8]) {
    if (radius > searchRadius) break;
    const point = ring(radius);
    if (point) return point;
  }
  for (let radius = 12; radius <= searchRadius; radius += 12) {
    const point = ring(radius);
    if (point) return point;
  }
  return origin;
}

/** Keep the character in the central portion of the viewport; stop following
 * at world edges. No spring or second animation loop competes with walking. */
export function worldWalkCameraPan(position: Point, pan: Point,
  camera: { sceneWidth: number; sceneHeight: number; limitX: number; limitY: number }, viewport: Size) {
  const follow = (pixel: number, offset: number, extent: number) => {
    const screen = pixel + offset;
    return screen < extent * .35 ? extent * .35 - pixel :
      screen > extent * .65 ? extent * .65 - pixel : offset;
  };
  return worldEditorClampCamera({ x: follow(position.x * camera.sceneWidth, pan.x, viewport.width),
    y: follow(position.y * camera.sceneHeight, pan.y, viewport.height) }, camera, viewport);
}
