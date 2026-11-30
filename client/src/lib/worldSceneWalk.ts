import { decorAllowsWalking } from "@shared/decorSurface";
import { worldSceneRotatedSquareExtent, type WorldScenePlacement } from "@shared/worlds/worldSceneContent";
import { worldEditorClampCamera } from "./worldEditorCamera";
import { parkDepthIndex } from "./petParkDepth";

type Point = { x: number; y: number };
type Size = { width: number; height: number };
type Sampler = (x: number, y: number) => boolean;
export const WORLD_AVATAR_SIZE = 180;
export const WORLD_WALK_SPEED = 112; // authored units/second, independent of map tier and zoom
const CELL = 240;
const STEP = 1.5;
const FOOT_MARGIN = 12;
const SMALL_BARRIER_SIZE = 300;

export const WORLD_WALK_SPAWN = { x: .5, y: .5 };

/** Sample the actual visible alpha bounds, not the enclosing square or a
 * guessed lower third. The bottom tenth and its continuous sloping ground
 * edge form the footprint; transparent pixels never obstruct the feet. */
export const WORLD_WALK_MASK_SIZE = 192;
export type WorldWalkArtworkMask = {
  opaque: Sampler; footprint: Sampler; wideBarrier: boolean;
  /** Lowest visible ground-contact row, including rotation and mirroring. */
  groundContact: (rotation: number, flipped: boolean, solid?: boolean) => number | undefined;
  /** Ground edge at the actor’s horizontal position in the rotated square. */
  groundContactAt: (rotation: number, flipped: boolean, x: number, solid?: boolean) => number | undefined;
};

export function worldWalkArtworkMask(opaque: Sampler): WorldWalkArtworkMask {
  const grid = WORLD_WALK_MASK_SIZE;
  const rowHasInk = (y: number) => {
    for (let x = 0; x < grid; x++) {
      if (opaque((x + .5) / grid, (y + .5) / grid)) return true;
    }
    return false;
  };
  let top = 0, bottom = grid - 1;
  while (top < grid && !rowHasInk(top)) top++;
  while (bottom >= top && !rowHasInk(bottom)) bottom--;
  if (bottom < top) return { opaque, wideBarrier:false, footprint: () => false, groundContact: () => undefined, groundContactAt: () => undefined };
  const base = (bottom + 1) / grid;
  const start = base - (bottom - top + 1) / grid * .1;
  // Trace a continuous ground edge sideways from the lowest row. A sloping
  // fence has contact along its length. An abrupt jump to a raised canopy
  // ends the trace, and transparent openings remain walkable.
  const floor = new Int16Array(grid).fill(-1);
  for (let x = 0; x < grid; x++) {
    for (let y = bottom; y >= top; y--) {
      if (opaque((x + .5) / grid, (y + .5) / grid)) { floor[x] = y; break; }
    }
  }
  const grounded = new Uint8Array(grid);
  for (const direction of [1, -1]) {
    for (let i = 0; i < grid; i++) {
      const x = direction === 1 ? i : grid - i - 1;
      const previous = x - direction;
      if (floor[x] >= 0 && ((floor[x] + 1) / grid >= start ||
          (grounded[previous] && Math.abs(floor[previous] - floor[x]) <= 2))) grounded[x] = 1;
    }
  }
  let firstInk = grid, lastInk = -1, firstSupport = grid, lastSupport = -1;
  for (let x = 0; x < grid; x++) {
    if (floor[x] >= 0) { firstInk = Math.min(firstInk, x); lastInk = x; }
    if (grounded[x]) { firstSupport = Math.min(firstSupport, x); lastSupport = x; }
  }
  const inkWidth = lastInk - firstInk + 1;
  const supportSpan = lastSupport - firstSupport + 1;
  // A broad fence/wall with ground contact across its width remains a solid
  // barrier when uploaded at any scale. Narrow trunks and overhanging
  // canopies keep the walk-behind ground footprint.
  const wideBarrier = inkWidth >= (bottom - top + 1) * .85 && supportSpan >= inkWidth * .55;

  // Index the same ground bands used by collision, including the raised
  // ends of sloped rails. Row extrema are enough to project the footprint
  // under rotation/mirroring without scanning the artwork in the walk loop.
  const rowMin = new Int16Array(grid).fill(grid);
  const rowMax = new Int16Array(grid).fill(-1);
  const band = base - start;
  const contactPixels: number[] = [];
  for (let x = 0; x < grid; x++) {
    if (floor[x] < 0) continue;
    const localBase = (floor[x] + 1) / grid;
    const columnStart = grounded[x] ? Math.min(start, localBase - band) : start;
    for (let y = Math.max(top, Math.floor(columnStart * grid)); y <= floor[x]; y++) {
      if (!opaque((x + .5) / grid, (y + .5) / grid)) continue;
      contactPixels.push(y * grid + x);
      rowMin[y] = Math.min(rowMin[y], x);
      rowMax[y] = Math.max(rowMax[y], x);
    }
  }
  const edges: Array<{ min: number; max: number; y: number }> = [];
  for (let y = top; y <= bottom; y++) {
    if (rowMax[y] >= rowMin[y]) edges.push({
      min: rowMin[y] / grid, max: (rowMax[y] + 1) / grid, y: (y + 1) / grid,
    });
  }
  // A sloped fence cannot use its lowest corner for the full width. Build
  // projected column contacts once per authored transform, outside the RAF.
  // Retain gaps and the global base fallback for overhanging tree canopies.
  const profiles = new Map<string, Float32Array>();
  const profile = (rotation: number, flipped: boolean, solid = false) => {
    const key = rotation + ':' + Number(flipped) + ':' + Number(solid);
    let values = profiles.get(key);
    if (values) return values;
    values = new Float32Array(grid * 2).fill(-Infinity);
    const r = rotation * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
    const half = (Math.abs(c) + Math.abs(s)) / (2 * grid);
    // The full silhouette profile uses visible pixels, not the base band.
    // Build only when a rotated solid barrier needs it.
    const project = (pixel: number) => {
      const x = pixel % grid, y = Math.floor(pixel / grid);
      const u = ((x + .5) / grid - .5) * (flipped ? -1 : 1), v = (y + .5) / grid - .5;
      const px = u * c - v * s, py = u * s + v * c + .5 + half;
      for (let bin = Math.max(0, Math.floor((px - half + 1) * grid));
        bin <= Math.min(values.length - 1, Math.floor((px + half + 1) * grid)); bin++) {
        values[bin] = Math.max(values[bin], py);
      }
    };
    if (solid) {
      for (let y = top; y <= bottom; y++) {
        for (let x = firstInk; x <= lastInk; x++) {
          if (opaque((x+.5)/grid,(y+.5)/grid)) project(y*grid+x);
        }
      }
    } else for (const pixel of contactPixels) project(pixel);
    profiles.set(key, values);
    return values;
  };
  return {
    opaque, wideBarrier, footprint: (u, v) => {
      if (u < 0 || u > 1 || v < 0 || v > 1) return false;
      const x = Math.min(grid - 1, Math.floor(u * grid));
      const localBase = (floor[x] + 1) / grid;
      return ((v >= start && v <= base) || (grounded[x] === 1 &&
        v <= localBase && v >= localBase - band)) && opaque(u, v);
    },
    groundContact: (rotation, flipped, solid = false) => {
      // Warm projected contacts outside the walk loop.
      if (rotation) {
        const projected = profile(rotation, flipped, solid);
        if (solid) return projected.reduce((max, y) => Math.max(max,y), -Infinity);
      }
      if (!rotation) return base;
      if (!edges.length) return undefined;
      const r = rotation * Math.PI / 180, c = Math.cos(r), s = Math.sin(r) * (flipped ? -1 : 1);
      return .5 + Math.max(...edges.map(({min, max, y}) => ((s < 0 ? min : max) - .5) * s + (y - (c < 0 ? 1 / grid : 0) - .5) * c));
    },
    groundContactAt: (rotation, flipped, x, solid = false) => {
      if (!rotation) {
        const u = flipped ? 1 - x : x;
        if (u < 0 || u > 1) return undefined;
        const column = Math.min(grid - 1, Math.floor(u * grid));
        return (solid ? floor[column] >= 0 : grounded[column]) ? (floor[column] + 1) / grid : undefined;
      }
      const y = profile(rotation, flipped, solid)[Math.floor((x + .5) * grid)];
      return Number.isFinite(y) ? y : undefined;
    },
  };
}

/** One classification for both collision and visual depth. Resizing a broad
 * fence no longer converts its upper rails into walkable artwork. */
export function worldWalkSolidBarrier(placement: WorldScenePlacement, mask?: WorldWalkArtworkMask) {
  return placement.kind === "decor" && !decorAllowsWalking(placement) &&
    (placement.size < SMALL_BARRIER_SIZE || (!placement.isWaterSource && !!mask?.wideBarrier));
}

/** Depth must agree with the decoded visible base, not an arbitrary 90%
 * of the padded square. Unknown/unreadable masks retain the prior fallback. */
export function worldWalkPlacementDepth(placement: WorldScenePlacement, worldHeight: number, mask?: WorldWalkArtworkMask) {
  return parkDepthIndex({
    kind: placement.kind === "building" ? "building" : "item",
    yPct: placement.yPct, worldHeight, size: placement.size,
    contact: mask?.groundContact(placement.rotation ?? 0, !!placement.flipped, worldWalkSolidBarrier(placement, mask)) ?? .9,
  });
}

/** Compare the player’s feet to the contact at their own horizontal
 * position, not to the lowest opposite corner of a slanted obstacle. */
export function worldWalkPlacementDepthAt(placement: WorldScenePlacement, world: Size, actorX: number, mask?: WorldWalkArtworkMask) {
  if (!mask || !placement.size) return undefined;
  const contact = mask.groundContactAt(placement.rotation ?? 0, !!placement.flipped,
    .5 + (actorX - placement.xPct) * world.width / placement.size,
    worldWalkSolidBarrier(placement, mask));
  return contact === undefined ? undefined : parkDepthIndex({ kind: 'item', yPct: placement.yPct,
    worldHeight: world.height, size: placement.size, contact });
}

export function worldWalkBounds(world: Size) {
  return { xMin: FOOT_MARGIN / world.width, xMax: 1 - FOOT_MARGIN / world.width,
    yMin: FOOT_MARGIN / world.height, yMax: 1 - FOOT_MARGIN / world.height };
}

/** Index only traversal-affecting placements, once per scene revision.
 * Unknown artwork is not an invisible obstacle. Its real mask becomes
 * authoritative as soon as the nearby image has decoded. */
export function worldWalkArtworkAffectsTraversal(p: WorldScenePlacement) {
  return p.kind === "building" || (p.kind === "decor" && (!decorAllowsWalking(p) || p.decorSurface === "ground"));
}
export function worldWalkCollision(placements: readonly WorldScenePlacement[], world: Size,
  samplerFor: (placement: WorldScenePlacement) => WorldWalkArtworkMask | undefined,
  maskRevision?: () => number) {
  type Entry = { p: WorldScenePlacement; x: number; y: number; cos: number; sin: number;
    invSize: number; passable: boolean; solid?: boolean; revision?: number; mask?: WorldWalkArtworkMask };
  const cells = new Map<string, Entry[]>();
  for (const p of placements) {
    if (!worldWalkArtworkAffectsTraversal(p) && !(p.kind === "terrain" && p.effectType === "water_path")) continue;
    const radius = worldSceneRotatedSquareExtent(p.size, p.rotation) / 2;
    const r = (p.rotation ?? 0) * Math.PI / 180;
    const entry: Entry = { p, x: p.xPct * world.width, y: p.yPct * world.height,
      cos: Math.cos(r), sin: Math.sin(r), invSize: 1 / p.size,
      passable: p.kind === "decor" && decorAllowsWalking(p) };
    for (let x = Math.floor((p.xPct * world.width - radius) / CELL); x <= Math.floor((p.xPct * world.width + radius) / CELL); x++)
      for (let y = Math.floor((p.yPct * world.height - radius) / CELL); y <= Math.floor((p.yPct * world.height + radius) / CELL); y++) {
        const k = x + ":" + y;
        const bucket = cells.get(k);
        if (bucket) bucket.push(entry); else cells.set(k, [entry]);
      }
  }
  const bounds = worldWalkBounds(world);
  // Consecutive swept probes usually stay in the same spatial cell.
  let lastCellX = Infinity, lastCellY = Infinity;
  let nearby: Entry[] = [];
  return (point: Point) => {
    if (point.x < bounds.xMin || point.x > bounds.xMax || point.y < bounds.yMin || point.y > bounds.yMax) return true;
    const x = point.x * world.width, y = point.y * world.height;
    let water = false, ground = false;
    const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
    if (cx !== lastCellX || cy !== lastCellY) {
      lastCellX = cx; lastCellY = cy;
      nearby = cells.get(cx + ":" + cy) ?? [];
    }
    const version = maskRevision?.();
    for (const entry of nearby) {
      const { p, cos, sin, invSize, passable } = entry;
      const dx = x - entry.x, dy = y - entry.y;
      if (p.kind === "terrain") {
        if (Math.abs(dx * cos + dy * sin) / (p.size / 2) + Math.abs(-dx * sin + dy * cos) / (p.size / 4) <= 1) water = true;
        continue;
      }
      const u = .5 + (dx * cos + dy * sin) * invSize;
      const v = .5 + (-dx * sin + dy * cos) * invSize;
      if (u < 0 || u > 1 || v < 0 || v > 1) continue;
      if (version === undefined || entry.revision !== version) {
        entry.mask = samplerFor(p);
        entry.solid = worldWalkSolidBarrier(p, entry.mask);
        entry.revision = version;
      }
      const mask = entry.mask;
      const sampleX = p.flipped ? 1 - u : u;
      if (passable) {
        if (p.decorSurface === "ground" && mask?.opaque(sampleX, v)) ground = true;
      } else if (mask) {
        // All short or broad, grounded barrier art blocks visible pixels,
        // independent of a fence's authored size. Tall scenery and water
        // sources retain the ground-contact rule.
        const sample = entry.solid ? mask.opaque : mask.footprint;
        if (sample(sampleX, v)) return true;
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

/** Swept substeps prevent skipping thin pixel masks in a slow frame.
 * Each obstructed step takes a small, bounded set of collision probes:
 * forward, axis projections, and short tangent slides. No long ray marches
 * or repeated searches around the whole obstacle in the animation loop. */
type WalkRecovery = {
  lastClear?: Point;
  failed?: { point: Point; revision: number };
  revision: () => number;
  recordStep?: (from: Point, to: Point) => void;
};

/** One resolver per published collision index. Late masks are read live;
 * remember a safe position and don't repeat hundreds of escape probes on
 * every frame when a live edit places the player inside overlapping art. */
export function createWorldWalkResolver(world: Size, blocked: (p: Point) => boolean, revision: () => number) {
  const recovery: WalkRecovery = { revision };
  // Keep a short trail so a newly decoded rail can stop a crossing even
  // when both the previous and current frame ended on transparent pixels.
  const trail: Point[] = [];
  const capacity = 768;
  let oldest = 0;
  let seenRevision = revision();
  const remember = (point: Point) => {
    if (trail.length < capacity) trail.push(point);
    else { trail[oldest] = point; oldest = (oldest + 1) % capacity; }
  };
  recovery.recordStep = (start, end) => {
    remember({ x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 });
    remember(end);
  };
  return (from: Point, attempted: Point) => {
    const last = trail[(oldest + trail.length - 1) % capacity];
    if (!last || last.x !== from.x || last.y !== from.y) {
      trail.length = 0;
      oldest = 0;
      recovery.lastClear = undefined;
      recovery.failed = undefined;
      remember(from);
    }
    const version = revision();
    if (version !== seenRevision) {
      seenRevision = version;
      let safe: Point | undefined;
      for (let i = 0; i < trail.length; i++) {
        const point = trail[(oldest + i) % capacity];
        if (blocked(point)) {
          if (safe) {
            trail.length = 0;
            oldest = 0;
            remember(safe);
            recovery.lastClear = safe;
            return safe;
          }
        } else safe = point;
      }
    }
    return worldWalkStep(from, attempted, world, blocked, recovery);
  };
}

export function worldWalkStep(from: Point, attempted: Point, world: Size, blocked: (p: Point) => boolean, recovery?: WalkRecovery) {
  const dx = (attempted.x - from.x) * WORLD_WALK_SPEED;
  const dy = (attempted.y - from.y) * WORLD_WALK_SPEED;
  const length = Math.hypot(dx, dy);
  if (length === 0) return from;
  const count = Math.max(1, Math.ceil(length / STEP));
  const sx = dx / count, sy = dy / count;
  const stepLength = Math.hypot(sx, sy);
  let current = from;
  // A decoded mask or a live edit can overlap the current feet. Escape
  // locally first; expanding rings cap exceptional recovery work.
  if (blocked(from)) {
    const revision = recovery?.revision();
    const failed = recovery?.failed;
    if (failed && failed.revision === revision && failed.point.x === from.x && failed.point.y === from.y) return from;
    current = worldWalkSpawn(world, blocked, from, 600, { x: dx, y: dy });
    if (current === from && recovery) {
      // Beyond the normal local escape distance, fall back to the last
      // clear feet or a bounded, wider search. Only for actual overlap,
      // never a regular collision with a wall or water.
      if (recovery.lastClear && !blocked(recovery.lastClear)) current = recovery.lastClear;
      else current = worldWalkSpawn(world, blocked, from, Math.hypot(world.width, world.height), { x: dx, y: dy });
      if (current === from) recovery.failed = { point: from, revision: revision! };
    }
    if (current === from) return from;
  }
  if (recovery) {
    recovery.lastClear = current;
    recovery.failed = undefined;
  }
  const at = (origin: Point, x: number, y: number): Point => ({
    x: origin.x + x / world.width, y: origin.y + y / world.height,
  });
  const clearStep = (origin: Point, x: number, y: number): Point | null => {
    const next = at(origin, x, y);
    return !blocked(next) && !blocked(at(origin, x / 2, y / 2)) ? next : null;
  };
  const diagonal = Math.abs(sx) > 1e-8 && Math.abs(sy) > 1e-8;
  const fx = sx / stepLength, fy = sy / stepLength;
  const tx = -fy, ty = fx;
  for (let i = 0; i < count; i++) {
    const direct = clearStep(current, sx, sy);
    if (direct) { recovery?.recordStep?.(current, direct); current = direct; continue; }
    let best = clearStep(current, sx / 2, sy / 2);
    let progress = best ? stepLength * stepLength / 2 : 0;
    const consider = (x: number, y: number) => {
      const advance = x * sx + y * sy;
      if (advance <= progress + 1e-9) return;
      const next = clearStep(current, x, y);
      if (next) { best = next; progress = advance; }
    };
    if (diagonal) {
      consider(sx, 0); consider(0, sy);
    }
    // Cardinal input into a flat wall should stop, not steer around its
    // ends. A sloping edge has obstruction farther ahead on BOTH sides
    // but more immediate clearance on one tangent. A fixed number of
    // probes detects that case without walking a long ray each frame.
    let tangent = 0;
    if (!diagonal) {
      const side = 5;
      const probe = (sign: number, forward: number) =>
        blocked(at(current, fx * forward + sign * tx * side, fy * forward + sign * ty * side));
      if (probe(1, 18) && probe(-1, 18)) {
        const plus = probe(1, 1), minus = probe(-1, 1);
        tangent = plus === minus ? 0 : plus ? -1 : 1;
      }
    }
    if (diagonal || tangent) {
      for (const { cos, sin } of SLIDE_ANGLES) {
        if (diagonal || Math.sign(sin) === tangent) {
          consider((sx * cos - sy * sin) * cos, (sx * sin + sy * cos) * cos);
        }
      }
    }
    if (!best && (diagonal || tangent)) {
      // Pixel stairs and adjoining mask edges can block every projected
      // step even when a tiny lateral adjustment leads to open ground.
      // Never take a side step unless it enables the next intended step;
      // cardinal input still requires a proven slope.
      for (const sign of diagonal ? [1, -1] : [tangent]) {
        const side = clearStep(current, sign * tx * stepLength, sign * ty * stepLength);
        if (side && clearStep(side, sx, sy)) { best = side; break; }
      }
    }
    if (!best) break;
    recovery?.recordStep?.(current, best);
    current = best;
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
  // Initial spawn retains close rings. Overlap recovery while walking
  // instead expands geometrically, bounding the exceptional per-frame work.
  for (let radius = 12; radius <= searchRadius; radius = preferred ? radius * 2 : radius + 12) {
    const point = ring(radius);
    if (point) return point;
  }
  if (preferred && searchRadius > 8) {
    const point = ring(searchRadius);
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

