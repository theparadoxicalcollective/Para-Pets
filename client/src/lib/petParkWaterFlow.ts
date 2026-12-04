/** Water currents live in authored isometric grid coordinates, not the camera.
 * Each tile has four edge-sharing neighbors at (±size/2, ±size/4). */
export type WaterFlow = "pond" | "east" | "west" | "north-east" | "north-west";
type Tile = { x: number; y: number; size: number };
export const waterCenterKey = (x: number, y: number, size: number) =>
  [Math.round(size * 1000), Math.round(x * 1000), Math.round(y * 1000)].join(":");

export function waterFlowDirections(tiles: readonly Tile[]): Map<string, WaterFlow> {
  const lookup = new Map(tiles.map(tile => [waterCenterKey(tile.x, tile.y, tile.size), tile]));
  const directions = [[1, 1], [-1, -1], [-1, 1], [1, -1]] as const;
  const flows = new Map<string, WaterFlow>();
  const axes = new Map<string, number>();
  const neighbors = new Map<string, (string | undefined)[]>();
  const tied = new Set<string>();
  for (const [key, tile] of lookup) {
    const adjacent = directions.map(([dx, dy]) => {
      const candidate = waterCenterKey(tile.x + dx * tile.size / 2, tile.y + dy * tile.size / 4, tile.size);
      return lookup.has(candidate) ? candidate : undefined;
    });
    neighbors.set(key, adjacent);
    // Four is enough to distinguish three-tile channels from broad water.
    const span = (axis: number) => {
      let count = 1;
      for (let dir = axis; dir < axis + 2; dir++) {
        const [dx, dy] = directions[dir];
        for (let n = 1; count < 4; n++) {
          if (!lookup.has(waterCenterKey(tile.x + n * dx * tile.size / 2, tile.y + n * dy * tile.size / 4, tile.size))) break;
          count++;
        }
      }
      return count;
    };
    const u = span(0), v = span(2);
    if (u > v && v <= 3) axes.set(key, 0);
    else if (v > u && u <= 3) axes.set(key, 2);
    else if (u === v && u <= 3) tied.add(key);
    flows.set(key, "pond");
  }
  // A tied corner of a channel can follow an adjoining long section. Don't
  // turn an isolated compact pond or the interior of a broad pool into a river.
  const bends = [...tied].flatMap(key => {
    const adjacent = neighbors.get(key)!;
    const alongU = adjacent.slice(0, 2).some(n => n !== undefined && axes.get(n) === 0);
    const alongV = adjacent.slice(2).some(n => n !== undefined && axes.get(n) === 2);
    return alongU || alongV ? [[key, alongU ? 0 : 2] as const] : [];
  });
  bends.forEach(([key, axis]) => axes.set(key, axis));

  // Orient connected narrow sections from a stable upstream endpoint. This
  // also lets an uphill-facing leg of a winding channel flow away from its
  // previous leg instead of forcing every tile towards the bottom of screen.
  const seen = new Set<string>();
  const directionNames: WaterFlow[] = ["east", "north-west", "west", "north-east"];
  const sorted = [...axes.keys()].sort((a, b) => lookup.get(a)!.y - lookup.get(b)!.y ||
    lookup.get(a)!.x - lookup.get(b)!.x || a.localeCompare(b));
  for (const key of sorted) {
    if (seen.has(key)) continue;
    const component = [key];
    seen.add(key);
    for (let i = 0; i < component.length; i++) {
      for (const neighbor of neighbors.get(component[i])!) {
        if (neighbor !== undefined && axes.has(neighbor) && !seen.has(neighbor)) {
          seen.add(neighbor);
          component.push(neighbor);
        }
      }
    }
    const members = new Set(component);
    const endpoints = component.filter(k => {
      const axis = axes.get(k)!;
      return neighbors.get(k)!.slice(axis, axis + 2).filter(n => n !== undefined && members.has(n)).length === 1;
    });
    const upstream = (endpoints.length ? endpoints : component).reduce((a, b) =>
      lookup.get(a)!.y < lookup.get(b)!.y || (lookup.get(a)!.y === lookup.get(b)!.y && lookup.get(a)!.x <= lookup.get(b)!.x) ? a : b);
    const distances = new Map([[upstream, 0]]);
    const queue = [upstream];
    for (let i = 0; i < queue.length; i++) {
      for (const next of neighbors.get(queue[i])!) {
        if (next !== undefined && members.has(next) && !distances.has(next)) {
          distances.set(next, distances.get(queue[i])! + 1);
          queue.push(next);
        }
      }
    }
    for (const k of component) {
      const axis = axes.get(k)!;
      const adjacent = neighbors.get(k)!;
      const distance = distances.get(k)!;
      const forward = adjacent[axis], backward = adjacent[axis + 1];
      // At an endpoint, use the direction in which the current arrived.
      const forwardDistance = forward === undefined ? undefined : distances.get(forward);
      const backwardDistance = backward === undefined ? undefined : distances.get(backward);
      const reverse = backwardDistance !== undefined && backwardDistance > distance ||
        forwardDistance !== undefined && forwardDistance < distance;
      flows.set(k, directionNames[axis + (reverse ? 1 : 0)]);
    }
  }
  return flows;
}
