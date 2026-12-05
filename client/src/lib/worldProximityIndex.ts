/** Immutable, conservative broad phase for movement interactions.
 * Each entry is inserted in every cell its exact interaction area overlaps;
 * a walking substep then inspects only its destination cell. Insertion order
 * preserves nearest-pickup tie breaking and the order of overlapping doors.
 */
type Point = { x: number; y: number };
type Size = { width: number; height: number };
type Rect = { left: number; right: number; top: number; bottom: number };
const CELL = 384;
// Keep exact narrow-phase boundary tolerances even at a cell edge.
const PAD = 1e-6;
export function worldProximityIndex<T>(items: readonly T[], world: Size, bounds: (item: T) => Rect) {
  const cells = new Map<string, T[]>();
  const coordinate = (value: number, extent: number) => Math.floor(value * extent / CELL);
  for (const item of items) {
    const r = bounds(item);
    for (let x = coordinate(r.left - PAD / world.width, world.width); x <= coordinate(r.right + PAD / world.width, world.width); x++)
      for (let y = coordinate(r.top - PAD / world.height, world.height); y <= coordinate(r.bottom + PAD / world.height, world.height); y++) {
        const key = x + ":" + y;
        const bucket = cells.get(key);
        if (bucket) bucket.push(item); else cells.set(key, [item]);
      }
  }
  const empty: readonly T[] = [];
  return (point: Point): readonly T[] => cells.get(coordinate(point.x, world.width) + ":" + coordinate(point.y, world.height)) ?? empty;
}
export function worldProximityBounds(point: Point, radius: number, world: Size): Rect {
  return { left: point.x - radius / world.width, right: point.x + radius / world.width,
    top: point.y - radius / world.height, bottom: point.y + radius / world.height };
}
