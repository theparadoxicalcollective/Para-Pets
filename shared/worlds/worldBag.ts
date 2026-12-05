export const WORLD_DROP_KINDS = ["coin", "eventCurrency", "essence", "potion", "egg", "miniPet", "adornment", "clothing", "item"] as const;
export type WorldDropKind = typeof WORLD_DROP_KINDS[number];
export type WorldDrop = {
  kind: WorldDropKind;
  assetId: string;
  name: string;
  imageUrl: string;
  quantity: number;
};
export type WorldOwnedItem = { id: string; table: "inventory" | "fish" | "decor" | "bundle" };
export type WorldPickup = { id: string; drops: WorldDrop[]; collectedAt?: number; owned?: WorldOwnedItem };
export type WorldBagItem = WorldDrop & { key: string; canDrop?: boolean };

export function canDropWorldPickup(pickup: WorldPickup) {
  return !!pickup.owned && pickup.owned.table !== "bundle" &&
    !["coin","eventCurrency","essence","egg","miniPet"].includes(pickup.drops[0]?.kind);
}

// A trusted pickup can contain many currency units, but individual rewards
// expand to one entry each. Reject pathological unstacked drop counts before
// they can allocate an impractically large trail. No total bag limit is set.
const MAX_INDIVIDUAL_DROP_QUANTITY = 1000;

function stacks(kind: WorldDropKind) {
  return kind === "coin" || kind === "eventCurrency" || kind === "essence" || kind === "potion";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function nonemptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function isWorldDrop(value: unknown): value is WorldDrop {
  if (!isRecord(value) || !WORLD_DROP_KINDS.some(kind => kind === value.kind) ||
      !nonemptyString(value.assetId) || !nonemptyString(value.name) || !nonemptyString(value.imageUrl) ||
      typeof value.quantity !== "number" || !Number.isSafeInteger(value.quantity) || value.quantity < 1) return false;
  return stacks(value.kind as WorldDropKind) || value.quantity <= MAX_INDIVIDUAL_DROP_QUANTITY;
}

export function isWorldPickup(value: unknown): value is WorldPickup {
  return isRecord(value) && nonemptyString(value.id) && Array.isArray(value.drops) &&
    value.drops.every(isWorldDrop) &&
    (value.owned === undefined || (isRecord(value.owned) && nonemptyString(value.owned.id) &&
      ["inventory","fish","decor","bundle"].some(table => table === (value.owned as WorldOwnedItem).table) && value.drops.length === 1)) &&
    (value.collectedAt === undefined || (typeof value.collectedAt === "number" &&
      Number.isSafeInteger(value.collectedAt) && value.collectedAt >= 0));
}

export function isWorldBagItems(value: unknown): value is WorldBagItem[] {
  if (!Array.isArray(value)) return false;
  const keys = new Set<string>();
  return value.every(item => {
    if (!isRecord(item) || !nonemptyString(item.key)) return false;
    const key = item.key;
    if ((item.canDrop !== undefined && typeof item.canDrop !== "boolean") || keys.has(key) || !isWorldDrop(item) || (!stacks(item.kind) && item.quantity !== 1)) return false;
    keys.add(key);
    return true;
  });
}

export function worldBagItems(pickups: readonly WorldPickup[]): WorldBagItem[] {
  const entries = new Map<string, WorldBagItem>();
  const seenPickups = new Set<string>();
  for (const pickup of pickups) {
    if (!isWorldPickup(pickup) || seenPickups.has(pickup.id)) throw new Error("Invalid or duplicate world pickup");
    seenPickups.add(pickup.id);
    for (const [index, drop] of pickup.drops.entries()) {
      if (stacks(drop.kind)) {
        const key = JSON.stringify([drop.kind, drop.assetId]);
        const row = entries.get(key);
        if (row) {
          const quantity = row.quantity + drop.quantity;
          if (!Number.isSafeInteger(quantity)) throw new Error("World reward quantity exceeds safe integer range");
          row.quantity = quantity;
          if (canDropWorldPickup(pickup)) row.canDrop = true;
        } else entries.set(key, { ...drop, key, ...(canDropWorldPickup(pickup) ? {canDrop:true} : {}) });
      } else {
        for (let i = 0; i < drop.quantity; i++) {
          const key = JSON.stringify([pickup.id, index, i]);
          entries.set(key, { ...drop, quantity: 1, key, ...(canDropWorldPickup(pickup) ? {canDrop:true} : {}) });
        }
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
export function sampleWorldFollowerTrail(path: TrailPoint[], position: TrailPoint,
  world: TrailSize, count: number, spacing = FOLLOWER_SPACING): Array<TrailPoint | null> {
  const distance = (a: TrailPoint, b: TrailPoint) =>
    Math.hypot((a.x - b.x) * world.width, (a.y - b.y) * world.height);
  const last = path[path.length - 1];
  // A normal catch-up frame is at most 36 world units, plus the unsampled
  // distance. Spawn/recovery jumps must not draw a chain across the map.
  if (last && distance(position, last) > 48) path.length = 0;
  if (!path.length || distance(position, path[path.length - 1]) >= SAMPLE_SPACING)
    path.push({ ...position });
  const capacity = Math.max(MIN_HISTORY_SAMPLES, Math.ceil((count + 4) * spacing / SAMPLE_SPACING) + 2);
  if (path.length > capacity) path.splice(0, path.length - capacity);

  const points: Array<TrailPoint | null> = [];
  let cursor = path.length - 1, near = position, traveled = 0;
  for (let i = 0; i < count; i++) {
    const target = (i + 1) * spacing;
    while (cursor >= 0 && traveled + distance(near, path[cursor]) < target) {
      traveled += distance(near, path[cursor]);
      near = path[cursor--];
    }
    if (cursor < 0) {
      // Not enough actual walking history: the caller can place a follower
      // near the actor until there is a resolved path.
      points.push(null);
      continue;
    }
    const far = path[cursor];
    const t = (target - traveled) / (distance(near, far) || 1);
    points.push({ x: near.x + (far.x - near.x) * t, y: near.y + (far.y - near.y) * t });
  }
  return points;
}
