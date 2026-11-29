import { swimAreaCorners, swimShapePoint, validSwimAreas, type WorldSwimArea, type WorldSwimScene } from "./worlds/worldSwimAreas";

/** Artwork-local coordinates: the same square object-contain box used in all three scenes. */
export type DecorSwimScene = WorldSwimScene;
export type DecorSwimScope = "world" | "park" | "home";
export const DECOR_SWIM_AREA_LIMIT = 4;
export const DECOR_SWIM_FISH_LIMIT = 12;
export const decorSwimKey = (scope: DecorSwimScope, id: string) => `decor-swim-areas:${scope}:${id}`;

export function validDecorSwimAreas(value: unknown): value is WorldSwimArea[] {
  return validSwimAreas(value) && value.length <= DECOR_SWIM_AREA_LIMIT &&
    value.every(a => a.buildingId === null && a.groundLevel === 1) &&
    value.reduce((n, a) => n + a.fish.length, 0) <= DECOR_SWIM_FISH_LIMIT;
}
export function readDecorSwimAreas(value: string): WorldSwimArea[] {
  try {
    const parsed: unknown = JSON.parse(value);
    return validDecorSwimAreas(parsed) ? parsed : [];
  } catch { return []; }
}

/** All polygons on one decoration are windows into the same habitat. The
 * original nested placements hold spawn hints, not separate populations.
 * Removing a window only removes fish when it was the final window. */
export function removeDecorSwimArea(areas: WorldSwimArea[], id: string): WorldSwimArea[] {
  const removed = areas.find(a => a.id === id);
  const remaining = areas.filter(a => a.id !== id);
  if (!removed?.fish.length || !remaining.length) return remaining;
  const centers = remaining.map(a => swimShapePoint(swimAreaCorners(a,a),{x:.5,y:.5}));
  const transfers = remaining.map(() => [] as WorldSwimArea["fish"]);
  for (const fish of removed.fish) {
    const p = swimShapePoint(swimAreaCorners(removed,removed),fish);
    const distance = (i: number) => Math.hypot(p.x-centers[i].x,p.y-centers[i].y);
    const target = centers.reduce((best,_,i) => distance(i)<distance(best)?i:best,0);
    transfers[target].push({...fish,x:.5,y:.5});
  }
  return remaining.map((a,i) => transfers[i].length ? {...a,fish:[...a.fish,...transfers[i]]} : a);
}
