export type WorldDrop = {
  kind: "coin" | "essence" | "potion" | "egg" | "miniPet" | "adornment" | "clothing" | "item";
  assetId: string;
  name: string;
  imageUrl: string;
  quantity: number;
};
export type WorldPickup = { id: string; drops: WorldDrop[]; collectedAt?: number };
export type WorldBagItem = WorldDrop & { key: string };

export function worldBagItems(pickups: WorldPickup[]): WorldBagItem[] {
  const entries = new Map<string, WorldBagItem>();
  for (const pickup of pickups) for (const [index, drop] of pickup.drops.entries()) {
    if (["coin", "essence", "potion"].includes(drop.kind)) {
      const key = JSON.stringify([drop.kind, drop.assetId]);
      const row = entries.get(key);
      if (row) row.quantity += drop.quantity;
      else entries.set(key, { ...drop, key });
    } else {
      for (let i = 0; i < drop.quantity; i++) {
        const key = JSON.stringify([pickup.id, index, i]);
        entries.set(key, { ...drop, quantity: 1, key });
      }
    }
  }
  return [...entries.values()];
}


type TrailPoint = { x: number; y: number };
type TrailSize = { width: number; height: number };
const FOLLOWER_SPACING = 38;
const SAMPLE_SPACING = 6;
// Keep a short movement history even before the very first pickup.
const MIN_HISTORY_SAMPLES = 256;

/** Walk backwards through resolved world feet positions, never screen or
 * joystick coordinates. New followers reuse the walk already taken. Retain
 * enough history for the current chain plus a small buffer for new pickups. */
export function sampleWorldRewardTrail(path: TrailPoint[], position: TrailPoint,
  world: TrailSize, count: number): Array<TrailPoint | null> {
  const distance = (a: TrailPoint, b: TrailPoint) =>
    Math.hypot((a.x - b.x) * world.width, (a.y - b.y) * world.height);
  const last = path[path.length - 1];
  // A normal catch-up frame is at most 36 world units, plus the unsampled
  // distance. Spawn/recovery jumps must not draw a chain across the map.
  if (last && distance(position, last) > 48) path.length = 0;
  if (!path.length || distance(position, path[path.length - 1]) >= SAMPLE_SPACING)
    path.push({ ...position });
  const capacity = Math.max(MIN_HISTORY_SAMPLES, Math.ceil((count + 4) * FOLLOWER_SPACING / SAMPLE_SPACING) + 2);
  if (path.length > capacity) path.splice(0, path.length - capacity);

  const points: Array<TrailPoint | null> = [];
  let cursor = path.length - 1, near = position, traveled = 0;
  for (let i = 0; i < count; i++) {
    const target = (i + 1) * FOLLOWER_SPACING;
    while (cursor >= 0 && traveled + distance(near, path[cursor]) < target) {
      traveled += distance(near, path[cursor]);
      near = path[cursor--];
    }
    if (cursor < 0) {
      // Not enough actual walking history: let the follower emerge as the
      // player moves rather than piling every reward directly on their feet.
      points.push(null);
      continue;
    }
    const far = path[cursor];
    const t = (target - traveled) / (distance(near, far) || 1);
    points.push({ x: near.x + (far.x - near.x) * t, y: near.y + (far.y - near.y) * t });
  }
  return points;
}
