import { isParkWaterPath } from "@shared/petParkTerrainDetails";
import { worldDoorOpensPlacement, type WorldDoorArea } from "@shared/worlds/worldDoors";
import { decorAllowsWalking } from "@shared/decorSurface";
import { worldSceneRotatedSquareExtent, type WorldScenePlacement } from "@shared/worlds/worldSceneContent";
import { worldEditorClampCamera } from "./worldEditorCamera";
import { parkDepthIndex } from "./petParkDepth";

type Point = { x: number; y: number };
type Size = { width: number; height: number };
type Sampler = (x: number, y: number) => boolean;
type BarrierShape = "barrier" | "fence" | "archway";
// Existing boolean fence mode plus the unbridged, two-foot archway profile.
type ContactShape = boolean | "archway";
export const WORLD_AVATAR_SIZE = 180;
export const WORLD_WALK_SPEED = 168; // authored units/second, independent of map tier and zoom
const CELL = 240;
const STEP = 1.5;
const FOOT_MARGIN = 12;
const SMALL_REFILL_SIZE = 300;

export const WORLD_WALK_SPAWN = { x: .5, y: .5 };

/** Read artwork once to locate the ground edge and support visual depth
 * and tap targeting. Physical barriers use a shallow strip at ground level. */
export const WORLD_WALK_MASK_SIZE = 192;
export type WorldWalkArtworkMask = {
  opaque: Sampler; footprint: Sampler; foundation: Sampler;
  barrier: (size: number, shape: BarrierShape) => Sampler;
  /** Lowest visible ground-contact row, including rotation and mirroring. */
  groundContact: (rotation: number, flipped: boolean, solid?: ContactShape) => number | undefined;
  /** Ground edge at the actor’s horizontal position in the rotated square. */
  groundContactAt: (rotation: number, flipped: boolean, x: number, solid?: ContactShape, nearby?: number) => number | undefined;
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
  if (bottom < top) return { opaque, footprint: () => false, foundation: () => false, barrier: () => () => false, groundContact: () => undefined, groundContactAt: () => undefined };
  const base = (bottom + 1) / grid;
  // Both visual depth and collision must recognize the raised isometric
  // post, without treating hanging ornaments or the canopy as a support.
  const archwayStart = bottom - (bottom - top + 1) / 4;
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
  // A fence with raised rails or ropes has open artwork between the feet
  // of its posts. Bridge those abrupt rises at ground level, rather than
  // treating the elevated rope as a wall that the player can walk beneath.
  // Keep real, completely transparent columns as passages, and follow
  // gradual sloping edges (including angled and mirrored fence pieces).
  const fenceFloor = floor.slice();
  const postJump = Math.ceil(grid * .025);
  for (let x = 1; x < grid; x++) {
    if (floor[x - 1] < 0 || floor[x] < 0 || floor[x - 1] - floor[x] < postJump) continue;
    const left = x - 1;
    let right = x + 1;
    while (right < grid && floor[right] >= 0 && floor[right] - floor[right - 1] < postJump) right++;
    if (right >= grid || floor[right] < 0) continue;
    for (let i = x; i < right; i++) {
      const base = floor[left] + (floor[right] - floor[left]) * (i - left) / (right - left);
      fenceFloor[i] = Math.max(floor[i], Math.round(base));
    }
    x = right;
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
  let firstInk = grid, lastInk = -1;
  for (let x = 0; x < grid; x++) {
    if (floor[x] >= 0) { firstInk = Math.min(firstInk, x); lastInk = x; }
  }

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
  // Keep sorted occupied column numbers per authored transform. A depth
  // lookup from a transparent gap stays logarithmic even in dense scenery.
  const supports = new Map<string, number[]>();
  const supportColumns = (key: string, count: number, sample: (i: number) => number | undefined) => {
    let columns = supports.get(key);
    if (!columns) {
      columns = [];
      for (let i = 0; i < count; i++) if (sample(i) !== undefined) columns.push(i);
      supports.set(key, columns);
    }
    return columns;
  };
  const profile = (rotation: number, flipped: boolean, solid: ContactShape = false) => {
    const key = rotation + ':' + Number(flipped) + ':' + String(solid);
    let values = profiles.get(key);
    if (values) return values;
    values = new Float32Array(grid * 2).fill(-Infinity);
    const r = rotation * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
    const half = (Math.abs(c) + Math.abs(s)) / (2 * grid);
    // For fences, project the same authored foot line used by collision,
    // including its connected transitions, not the top of the painted rail.
    const project = (pixel: number) => {
      const x = pixel % grid, y = Math.floor(pixel / grid);
      const u = ((x + .5) / grid - .5) * (flipped ? -1 : 1), v = (y + .5) / grid - .5;
      const px = u * c - v * s, py = u * s + v * c + .5 + half;
      for (let bin = Math.max(0, Math.floor((px - half + 1) * grid));
        bin <= Math.min(values.length - 1, Math.floor((px + half + 1) * grid)); bin++) {
        values[bin] = Math.max(values[bin], py);
      }
    };
    if (solid === "archway") {
      for (let x = firstInk; x <= lastInk; x++) {
        if (floor[x] >= archwayStart) project(floor[x] * grid + x);
      }
    } else if (solid) {
      for (let x = firstInk; x <= lastInk; x++) {
        if (fenceFloor[x] < 0) continue;
        let upper = fenceFloor[x];
        if (x > 0 && fenceFloor[x - 1] >= 0) upper = Math.min(upper, fenceFloor[x - 1]);
        if (x < grid - 1 && fenceFloor[x + 1] >= 0) upper = Math.min(upper, fenceFloor[x + 1]);
        for (let y = upper; y <= fenceFloor[x]; y++) project(y * grid + x);
      }
    } else for (const pixel of contactPixels) project(pixel);
    profiles.set(key, values);
    return values;
  };
  // Each foundation sample is still an opaque pixel. A deeper lower
  // quarter is appropriate for a building's floor/walls; the shallow
  // band for elevated refill scenery retains its existing walk-behind.
  const footprintAt = (u: number, v: number, thickness: number) => {
    if (u < 0 || u > 1 || v < 0 || v > 1) return false;
    const x = Math.min(grid - 1, Math.floor(u * grid));
    const localBase = (floor[x] + 1) / grid;
    return ((v >= base - thickness && v <= base) || (grounded[x] === 1 &&
      v <= localBase && v >= localBase - thickness)) && opaque(u, v);
  };
  const barrier = (size: number, shape: BarrierShape): Sampler => {
    const followsFence = shape === "fence";
    // Include both feet on an isometric arch whose posts can end on different
    // rows. The low part of the visible silhouette picks out their bases.
    // In authored world units, keep the ground strip narrow at every zoom
    // and give flat rails enough depth to stop a walking foot consistently.
    const rows = Math.max(1, Math.ceil(Math.min(8, Math.max(4, band * size)) * grid / size));
    return (u, v) => {
      if (u < 0 || u > 1 || v < 0 || v > 1) return false;
      const x = Math.min(grid - 1, Math.floor(u * grid));
      if (floor[x] < 0) return false;
      const y = Math.min(grid - 1, Math.floor(v * grid));
      if (shape === "archway") {
        return floor[x] >= archwayStart && y <= floor[x] && y > floor[x] - rows && opaque(u, v);
      }
      if (!followsFence && !grounded[x]) return false;
      // A fence's continuous foot line can extend below an elevated rail.
      // Connect adjacent columns even on a steep diagonal; preserve authored
      // openings by never bridging a completely transparent column.
      const edge = followsFence ? fenceFloor : floor;
      let upper = edge[x];
      if (followsFence) {
        if (x > 0 && edge[x - 1] >= 0) upper = Math.min(upper, edge[x - 1]);
        if (x < grid - 1 && edge[x + 1] >= 0) upper = Math.min(upper, edge[x + 1]);
      }
      return y <= edge[x] && y > upper - rows;
    };
  };
  return {
    opaque, barrier, footprint: (u, v) => footprintAt(u, v, band),
    foundation: (u, v) => footprintAt(u, v, band * 2.5),
    groundContact: (rotation, flipped, solid: ContactShape = false) => {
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
    groundContactAt: (rotation, flipped, x, solid: ContactShape = false, nearby = 0) => {
      // The avatar has width even when its feet are in a transparent
      // column. Find the nearest actual support within that overlap,
      // rather than hiding it behind the opposite end of a long fence.
      const u = rotation ? x + .5 : flipped ? 1 - x : x;
      const count = rotation ? grid * 2 : grid;
      const column = Math.floor(u * grid);
      const projected = rotation ? profile(rotation, flipped, solid) : undefined;
      const sample = (i: number): number | undefined => {
        if (i < 0 || i >= count) return undefined;
        if (projected) {
          const y = projected[i];
          return Number.isFinite(y) ? y : undefined;
        }
        if (solid === "archway") return floor[i] >= archwayStart ? (floor[i] + 1) / grid : undefined;
        return (solid ? fenceFloor[i] >= 0 : grounded[i]) ? ((solid ? fenceFloor[i] : floor[i]) + 1) / grid : undefined;
      };
      const center = sample(u === count / grid ? count - 1 : column);
      if (center !== undefined) return center;
      if (!nearby) return undefined;
      const radius = Math.min(grid, Math.ceil(nearby * grid));
      const columns = supportColumns(rotation + ':' + Number(flipped && !!rotation) + ':' + String(solid), count, sample);
      let lo = 0, hi = columns.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (columns[mid] < column) lo = mid + 1; else hi = mid;
      }
      const left = columns[lo - 1] ?? -Infinity, right = columns[lo] ?? Infinity;
      const distanceLeft = column - left, distanceRight = right - column;
      if (Math.min(distanceLeft, distanceRight) > radius) return undefined;
      return Math.max(distanceLeft <= distanceRight ? sample(left) ?? -Infinity : -Infinity,
        distanceRight <= distanceLeft ? sample(right) ?? -Infinity : -Infinity);
    },
  };
}

/** Fences can have raised ropes between posts, so follow their entire
 * lower edge. Other obstacles use the supports nearest the ground. */
export function worldWalkBarrierHint(name: string | undefined) {
  const words = name?.replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Za-z])([0-9])/g, "$1 $2").replace(/_/g, " ");
  return !!words && /\b(?:fences?|rails?|railings?|walls?|gates?|barricades?)\b/i.test(words);
}
const usesFenceEdge = (placement: WorldScenePlacement, fence: boolean) =>
  (placement.decorSurface === "fence" || (fence && placement.decorSurface !== "archway")) &&
  placement.kind === "decor" && !decorAllowsWalking(placement) &&
  (!placement.isWaterSource || placement.size < SMALL_REFILL_SIZE);

/** Depth must agree with the decoded visible base, not an arbitrary 90%
 * of the padded square. Unknown/unreadable masks retain the prior fallback. */
export function worldWalkPlacementDepth(placement: WorldScenePlacement, worldHeight: number, mask?: WorldWalkArtworkMask, fence = false) {
  return parkDepthIndex({
    kind: placement.kind === "building" ? "building" : "item",
    yPct: placement.yPct, worldHeight, size: placement.size,
    contact: mask?.groundContact(placement.rotation ?? 0, !!placement.flipped, placement.decorSurface === "archway" ? "archway" : usesFenceEdge(placement, fence)) ?? .9,
  });
}

/** Compare the player’s feet to the contact at their own horizontal
 * position, not to the lowest opposite corner of a slanted obstacle. */
export function worldWalkPlacementDepthAt(placement: WorldScenePlacement, world: Size, actorX: number, mask?: WorldWalkArtworkMask, overlap = 0, fence = false) {
  if (!mask || !placement.size) return undefined;
  const contact = mask.groundContactAt(placement.rotation ?? 0, !!placement.flipped,
    .5 + (actorX - placement.xPct) * world.width / placement.size,
    placement.decorSurface === "archway" ? "archway" : usesFenceEdge(placement, fence), overlap / placement.size);
  return contact === undefined ? undefined : parkDepthIndex({ kind: 'item', yPct: placement.yPct,
    worldHeight: world.height, size: placement.size, contact });
}

export function worldWalkBounds(world: Size) {
  return { xMin: FOOT_MARGIN / world.width, xMax: 1 - FOOT_MARGIN / world.width,
    yMin: FOOT_MARGIN / world.height, yMax: 1 - FOOT_MARGIN / world.height };
}

/**
 * Sweep the mask's pixel grid, not a few evenly spaced world samples.
 * Clip to the artwork square first, then visit every cell the path enters.
 * This keeps thin rails solid even when one pixel is smaller than a step.
 * Crossing an exact grid corner does not invent a pixel in either side cell.
 */
export function worldWalkMaskCrosses(from: Point, to: Point, sample: Sampler) {
  const dx = to.x - from.x, dy = to.y - from.y;
  let start = 0, end = 1;
  const clip = (origin: number, delta: number) => {
    if (!delta) return origin >= 0 && origin <= 1;
    const a = -origin / delta, b = (1 - origin) / delta;
    start = Math.max(start, Math.min(a, b)); end = Math.min(end, Math.max(a, b));
    return start < end;
  };
  if (!clip(from.x, dx) || !clip(from.y, dy) || start >= end) return false;
  const grid = WORLD_WALK_MASK_SIZE;
  const nextBoundary = (origin: number, delta: number) => {
    if (!delta) return Infinity;
    const cell = (origin + delta * start) * grid;
    const boundary = delta > 0 ? Math.floor(cell + 1e-9) + 1 : Math.ceil(cell - 1e-9) - 1;
    return (boundary / grid - origin) / delta;
  };
  let tx = nextBoundary(from.x, dx), ty = nextBoundary(from.y, dy);
  const stepX = dx ? 1 / (Math.abs(dx) * grid) : Infinity;
  const stepY = dy ? 1 / (Math.abs(dy) * grid) : Infinity;
  for (let t = start; t < end - 1e-12;) {
    const next = Math.min(end, tx, ty);
    if (next > t) {
      const middle = (t + next) / 2;
      if (sample(from.x + dx * middle, from.y + dy * middle)) return true;
    }
    if (tx <= next + 1e-12) tx += stepX;
    if (ty <= next + 1e-12) ty += stepY;
    t = Math.max(t, next);
  }
  return false;
}

type TrailBounds = { left: number; right: number; top: number; bottom: number };
type WorldWalkBlocker = ((point: Point) => boolean) & {
  crosses?: (from: Point, to: Point) => boolean;
  changedIn?: (bounds: TrailBounds, since: number) => boolean;
  clearSegment?: (from: Point, to: Point) => boolean;
};

/** Index only traversal-affecting placements, once per scene revision.
 * Unknown artwork is not an invisible obstacle. Its real mask becomes
 * authoritative as soon as the nearby image has decoded. */
export function worldWalkArtworkAffectsTraversal(p: WorldScenePlacement) {
  return p.kind === "building" || (p.kind === "decor" && (!decorAllowsWalking(p) || p.decorSurface === "ground"));
}
export function worldWalkCollision(placements: readonly WorldScenePlacement[], world: Size,
  samplerFor: (placement: WorldScenePlacement) => WorldWalkArtworkMask | undefined,
  maskRevision?: () => number, barrierHint?: (p: WorldScenePlacement) => boolean | undefined,
  doors: readonly WorldDoorArea[] = []) {
  type Entry = { p: WorldScenePlacement; x: number; y: number; cos: number; sin: number;
    invSize: number; passable: boolean; shape: BarrierShape; revision?: number; changedAt?: number;
    doors: readonly WorldDoorArea[]; mask?: WorldWalkArtworkMask; physicalSample?: Sampler };
  const cells = new Map<string, Entry[]>();
  const attachedByBuilding = new Map<string, WorldDoorArea[]>();
  const legacyDoors: WorldDoorArea[] = [];
  for (const door of doors) {
    if (!door.attached) { legacyDoors.push(door); continue; }
    const owned = attachedByBuilding.get(door.buildingId);
    if (owned) owned.push(door); else attachedByBuilding.set(door.buildingId, [door]);
  }
  for (const p of placements) {
    if (!worldWalkArtworkAffectsTraversal(p) && !(p.kind === "terrain" && isParkWaterPath(p.effectType))) continue;
    const radius = worldSceneRotatedSquareExtent(p.size, p.rotation) / 2;
    const r = (p.rotation ?? 0) * Math.PI / 180;
    const entry: Entry = { p, x: p.xPct * world.width, y: p.yPct * world.height,
      cos: Math.cos(r), sin: Math.sin(r), invSize: 1 / p.size,
      // Fitted doors affect their owner. Legacy doorways can also cut through
      // overlapping scenery. Resolve those candidates once per placement.
      doors: [...(attachedByBuilding.get(p.id) ?? []), ...legacyDoors.filter(door => door.buildingId === p.id ||
        (door.right >= p.xPct - radius / world.width && door.left <= p.xPct + radius / world.width &&
        door.bottom >= p.yPct - radius / world.height && door.top <= p.yPct + radius / world.height))],
      passable: p.kind === "decor" && decorAllowsWalking(p),
      shape: p.decorSurface === "archway" ? "archway" : usesFenceEdge(p, barrierHint?.(p) ?? false) ? "fence" : "barrier" };
    for (let x = Math.floor((p.xPct * world.width - radius) / CELL); x <= Math.floor((p.xPct * world.width + radius) / CELL); x++)
      for (let y = Math.floor((p.yPct * world.height - radius) / CELL); y <= Math.floor((p.yPct * world.height + radius) / CELL); y++) {
        const k = x + ":" + y;
        const bucket = cells.get(k);
        if (bucket) bucket.push(entry); else cells.set(k, [entry]);
      }
  }
  // Ground-role artwork only changes traversal where it overlaps water.
  // Don't repeatedly sample dry path decals during ordinary walking.
  for (const [key, entries] of cells) {
    if (entries.some(entry => entry.p.kind === "terrain")) continue;
    const solid = entries.filter(entry => !entry.passable);
    if (solid.length) cells.set(key, solid); else cells.delete(key);
  }
  const bounds = worldWalkBounds(world);
  // Prove an entire segment is in empty cells, not just its endpoints.
  // Rotated footprints already cover all intersected cells. Water and real
  // obstacles still use the exact original swept solver.
  const clearSegment = (from: Point, to: Point) => {
    if ([from, to].some(p => p.x < bounds.xMin || p.x > bounds.xMax ||
        p.y < bounds.yMin || p.y > bounds.yMax)) return false;
    for (let cx = Math.floor(Math.min(from.x, to.x) * world.width / CELL);
        cx <= Math.floor(Math.max(from.x, to.x) * world.width / CELL); cx++)
      for (let cy = Math.floor(Math.min(from.y, to.y) * world.height / CELL);
          cy <= Math.floor(Math.max(from.y, to.y) * world.height / CELL); cy++)
        if (cells.has(cx + ":" + cy)) return false;
    return true;
  };
  // Consecutive swept probes usually stay in the same spatial cell.
  let lastCellX = Infinity, lastCellY = Infinity;
  let nearby: Entry[] = [];
  const maskFor = (entry: Entry, version: number | undefined) => {
    if (version === undefined || entry.revision !== version) {
      const mask = samplerFor(entry.p);
      if (entry.mask !== mask) {
        entry.mask = mask;
        entry.changedAt = version;
        entry.physicalSample = entry.passable || !mask ? undefined :
          entry.p.kind === "building" && entry.shape !== "archway" ? mask.foundation :
          entry.p.isWaterSource && entry.p.size >= SMALL_REFILL_SIZE ? mask.footprint :
          mask.barrier(entry.p.size, entry.shape);
      }
      entry.revision = version;
    }
    return entry.mask;
  };
  const local = (entry: Entry, x: number, y: number) => {
    const dx = x - entry.x, dy = y - entry.y;
    const u = .5 + (dx * entry.cos + dy * entry.sin) * entry.invSize;
    return { x: entry.p.flipped ? 1 - u : u, y: .5 + (-dx * entry.sin + dy * entry.cos) * entry.invSize };
  };
  const blocked = (point: Point) => {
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
      const mask = maskFor(entry, version);
      const sampleX = p.flipped ? 1 - u : u;
      if (passable) {
        if (p.decorSurface === "ground" && mask?.opaque(sampleX, v)) ground = true;
      } else if (entry.physicalSample?.(sampleX, v) && !entry.doors.some(door => worldDoorOpensPlacement(door, p.id, point))) return true;
    }
    return water && !ground;
  };
  const crosses = (from: Point, to: Point) => {
    const ax = from.x * world.width, ay = from.y * world.height;
    const bx = to.x * world.width, by = to.y * world.height;
    const minX = Math.floor(Math.min(ax, bx) / CELL), maxX = Math.floor(Math.max(ax, bx) / CELL);
    const minY = Math.floor(Math.min(ay, by) / CELL), maxY = Math.floor(Math.max(ay, by) / CELL);
    const version = maskRevision?.();
    // A regular step almost always stays in one spatial cell; no allocation
    // or duplicate mask work in that common case.
    const seen = minX === maxX && minY === maxY ? undefined : new Set<Entry>();
    for (let cx = minX; cx <= maxX; cx++) for (let cy = minY; cy <= maxY; cy++) {
      for (const entry of cells.get(cx + ":" + cy) ?? []) {
        if (entry.passable || entry.p.kind === "terrain" || seen?.has(entry)) continue;
        seen?.add(entry);
        const a = local(entry, ax, ay), b = local(entry, bx, by);
        if (Math.max(a.x, b.x) < 0 || Math.min(a.x,b.x) > 1 ||
            Math.max(a.y,b.y) < 0 || Math.min(a.y,b.y) > 1) continue;
        maskFor(entry, version);
        if (entry.physicalSample) {
          const sample = entry.physicalSample;
          // Swept pixels remain solid outside the exact authored doorway.
          // Transform back to world coordinates, including flipped/rotated art.
          const physical: Sampler = entry.doors.length ? (u, v) => {
            if (!sample(u, v)) return false;
            const dx = ((entry.p.flipped ? 1 - u : u) - .5) * entry.p.size;
            const dy = (v - .5) * entry.p.size;
            const point = { x: (entry.x + dx * entry.cos - dy * entry.sin) / world.width,
              y: (entry.y + dx * entry.sin + dy * entry.cos) / world.height };
            return !entry.doors.some(door => worldDoorOpensPlacement(door, entry.p.id, point));
          } : sample;
          if (worldWalkMaskCrosses(a, b, physical)) return true;
        }
      }
    }
    return false;
  };
  const changedIn = (area: TrailBounds, since: number) => {
    const version = maskRevision?.();
    if (version === undefined) return true;
    // Cells already include the full rotated extent of every obstacle.
    // A remote image decoding cannot invalidate this stretch of walked path.
    for (let cx = Math.floor(area.left * world.width / CELL); cx <= Math.floor(area.right * world.width / CELL); cx++)
      for (let cy = Math.floor(area.top * world.height / CELL); cy <= Math.floor(area.bottom * world.height / CELL); cy++) {
        for (const entry of cells.get(cx + ":" + cy) ?? []) {
          if (entry.p.kind === "terrain") continue;
          maskFor(entry, version);
          if (entry.changedAt !== undefined && entry.changedAt > since) return true;
        }
      }
    return false;
  };
  return Object.assign(blocked, { crosses, changedIn, clearSegment });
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
  stopAt?: (from: Point, to: Point) => boolean;
};

/** One resolver per published collision index. Late masks are read live;
 * remember a safe position and don't repeat hundreds of escape probes on
 * every frame when a live edit places the player inside overlapping art. */
export function createWorldWalkResolver(world: Size, blocked: WorldWalkBlocker, revision: () => number, stopAt?: (from: Point, to: Point) => boolean) {
  const recovery: WalkRecovery = { revision, stopAt };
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
      const since = seenRevision;
      seenRevision = version;
      if (blocked.changedIn) {
        const area = { left: from.x, right: from.x, top: from.y, bottom: from.y };
        for (const point of trail) {
          area.left = Math.min(area.left, point.x); area.right = Math.max(area.right, point.x);
          area.top = Math.min(area.top, point.y); area.bottom = Math.max(area.bottom, point.y);
        }
        if (!blocked.changedIn(area, since)) return worldWalkStep(from, attempted, world, blocked, recovery);
      }
      let safe: Point | undefined;
      for (let i = 0; i < trail.length; i++) {
        const point = trail[(oldest + i) % capacity];
        if (blocked(point) || (safe && blocked.crosses?.(safe, point))) {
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

export function worldWalkStep(from: Point, attempted: Point, world: Size, blocked: WorldWalkBlocker, recovery?: WalkRecovery) {
  const dx = (attempted.x - from.x) * WORLD_WALK_SPEED;
  const dy = (attempted.y - from.y) * WORLD_WALK_SPEED;
  const length = Math.hypot(dx, dy);
  if (length === 0) return from;
  const count = Math.max(1, Math.ceil(length / STEP));
  const sx = dx / count, sy = dy / count;
  const stepLength = Math.hypot(sx, sy);
  let current = from;
  const clearSegment = blocked.clearSegment?.(from, { x: from.x + dx / world.width, y: from.y + dy / world.height });
  // A decoded mask or a live edit can overlap the current feet. Escape
  // locally first; expanding rings cap exceptional recovery work.
  if (!clearSegment && blocked(from)) {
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
    return !blocked(next) && !blocked(at(origin, x / 2, y / 2)) &&
      !blocked.crosses?.(origin, next) ? next : null;
  };
  const diagonal = Math.abs(sx) > 1e-8 && Math.abs(sy) > 1e-8;
  const fx = sx / stepLength, fy = sy / stepLength;
  const tx = -fy, ty = fx;
  for (let i = 0; i < count; i++) {
    // Keep the same actual substeps for door entry and late-mask recovery,
    // but skip all three collision probes in proven empty cells.
    const direct = clearSegment ? at(current, sx, sy) : clearStep(current, sx, sy);
    if (direct) {
      recovery?.recordStep?.(current, direct);
      if (recovery?.stopAt?.(current, direct)) return direct;
      current = direct; continue;
    }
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
      const probe = (sign: number, forward: number, back = 12) => {
        const offset = at(current, sign * tx * side, sign * ty * side);
        const ahead = at(offset, fx * forward, fy * forward);
        return blocked(ahead) || blocked.crosses?.(at(offset, -fx * back, -fy * back), ahead);
      };
      if (probe(1, 18, 18) && probe(-1, 18, 18)) {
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
      // Diagonal input requires clearance for the next intended step;
      // cardinal input still requires a proven slope.
      for (const sign of diagonal ? [1, -1] : [tangent]) {
        const side = clearStep(current, sign * tx * stepLength, sign * ty * stepLength);
        if (side && (tangent || clearStep(side, sx, sy))) { best = side; break; }
      }
    }
    if (!best) break;
    recovery?.recordStep?.(current, best);
    if (recovery?.stopAt?.(current, best)) return best;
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

/** Follow the player until the viewport reaches an edge of the scene. */
export function worldWalkCameraPan(position: Point,
  camera: { sceneWidth: number; sceneHeight: number; limitX: number; limitY: number }, viewport: Size) {
  return worldEditorClampCamera({
    x: viewport.width / 2 - position.x * camera.sceneWidth,
    y: viewport.height / 2 - position.y * camera.sceneHeight,
  }, camera, viewport);
}
