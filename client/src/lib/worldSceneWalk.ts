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
  const cells = new Map<string, WorldScenePlacement[]>();
  const key = (x: number, y: number) => Math.floor(x / CELL) + ":" + Math.floor(y / CELL);
  for (const p of placements) {
    if (p.kind !== "building" && p.kind !== "decor" &&
        !(p.kind === "terrain" && p.effectType === "water_path")) continue;
    if (p.kind === "decor" && decorAllowsWalking(p) && p.decorSurface !== "ground") continue;
    const radius = worldSceneRotatedSquareExtent(p.size, p.rotation) / 2 + BARRIER_CLEARANCE;
    for (let x = Math.floor((p.xPct * world.width - radius) / CELL); x <= Math.floor((p.xPct * world.width + radius) / CELL); x++)
      for (let y = Math.floor((p.yPct * world.height - radius) / CELL); y <= Math.floor((p.yPct * world.height + radius) / CELL); y++) {
        const k = x + ":" + y;
        const bucket = cells.get(k);
        if (bucket) bucket.push(p); else cells.set(k, [p]);
      }
  }
  const bounds = worldWalkBounds(world);
  return (point: Point) => {
    if (point.x < bounds.xMin || point.x > bounds.xMax || point.y < bounds.yMin || point.y > bounds.yMax) return true;
    const x = point.x * world.width, y = point.y * world.height;
    let water = false, ground = false;
    for (const p of cells.get(key(x, y)) ?? []) {
      const dx = x - p.xPct * world.width, dy = y - p.yPct * world.height;
      if (p.kind === "terrain") {
        if (Math.abs(dx) / (p.size / 2) + Math.abs(dy) / (p.size / 4) <= 1) water = true;
        continue;
      }
      const r = (p.rotation ?? 0) * Math.PI / 180;
      const u = .5 + (dx * Math.cos(r) + dy * Math.sin(r)) / p.size;
      const v = .5 + (-dx * Math.sin(r) + dy * Math.cos(r)) / p.size;
      const clearance = BARRIER_CLEARANCE / p.size;
      if (u < -clearance || u > 1 + clearance || v < -clearance || v > 1 + clearance) continue;
      const mask = samplerFor(p);
      const sampleX = p.flipped ? 1 - u : u;
      const passable = p.kind === "decor" && decorAllowsWalking(p);
      if (passable) {
        if (p.decorSurface === "ground" && u >= 0 && u <= 1 && v >= 0 && v <= 1 && mask?.opaque(sampleX, v)) ground = true;
      } else if (p.kind === "decor" && p.isWaterSource) {
        // Water is a ground surface, not a raised billboard. Its entire
        // opaque area remains non-traversable.
        if (u >= 0 && u <= 1 && v >= 0 && v <= 1 && (!mask || mask.opaque(sampleX, v))) return true;
      } else {
        const small = p.kind === "decor" && p.size < SMALL_BARRIER_SIZE;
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

/** Small intermediate steps prevent crossing a thin fence after a slow frame.
 * Axis sliding lets a diagonal drag glide along an edge instead of sticking. */
export function worldWalkStep(from: Point, attempted: Point, world: Size, blocked: (p: Point) => boolean) {
  const dx = (attempted.x - from.x) * WORLD_WALK_SPEED;
  const dy = (attempted.y - from.y) * WORLD_WALK_SPEED;
  const count = Math.max(1, Math.ceil(Math.hypot(dx, dy) / STEP));
  // Artwork masks and live admin placements can resolve after spawning.
  // A player already caught inside a newly solid footprint otherwise cannot
  // take even one step out. Recover to the nearest clear ground on input.
  let current = blocked(from) ? worldWalkSpawn(world, blocked, from, 600) : from;
  for (let i = 0; i < count; i++) {
    const x = dx / count / world.width, y = dy / count / world.height;
    const next = { x: current.x + x, y: current.y + y };
    if (!blocked(next)) current = next;
    else {
      const horizontal = { x: next.x, y: current.y };
      if (!blocked(horizontal)) current = horizontal;
      const vertical = { x: current.x, y: next.y };
      if (!blocked(vertical)) current = vertical;
    }
  }
  return current;
}

export function worldWalkSpawn(world: Size, blocked: (p: Point) => boolean, origin = WORLD_WALK_SPAWN, searchRadius = Math.hypot(world.width, world.height)) {
  if (!blocked(origin)) return origin;
  // Search rings around the original spawn or an actor caught in a newly
  // loaded obstacle. Only run when the original position is actually blocked.
  for (let radius = 12; radius < searchRadius + 12; radius += 12) {
    for (let angle = 0; angle < 16; angle++) {
      const point = { x: origin.x + Math.cos(angle * Math.PI / 8) * radius / world.width,
        y: origin.y + Math.sin(angle * Math.PI / 8) * radius / world.height };
      if (!blocked(point)) return point;
    }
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
