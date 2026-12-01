import type { GameItemCategoryKey } from "../itemTaxonomy";

export const LOCK_BOX_CAPACITY = 13;
export type LockBoxPoint = { x: number; y: number };
export type LockBoxCorners = [LockBoxPoint, LockBoxPoint, LockBoxPoint, LockBoxPoint];
export type LockBoxTile = { number: number; corners: LockBoxCorners };
export type LockBoxLayout = { revision: number; tiles: LockBoxTile[] };
export type LockBoxSource = "inventory" | "fish" | "decor";
export type LockBoxItem = {
  id: string; source: LockBoxSource; name: string; imageUrl: string | null;
  category: GameItemCategoryKey; quantity: number; rarity?: number | null; starRarity?: number | null;
};
export type LockBoxSlot = LockBoxItem & { slot: number };
export type LockBoxSummary = { number: number; occupied: number };
export type LockBoxState = { price: number; count: number; owned: LockBoxSummary[] };
export type LockBoxContents = { number: number; slots: LockBoxSlot[] };
export type LockBoxMutation = { kind: "deposit" | "withdraw"; actionId: string; source?: LockBoxSource; itemId: string };
export const lockBoxLayoutKey = (worldId: string, buildingId: string) => "world-bank-lockbox-layout:" + worldId + ":" + buildingId;
export function validLockBoxNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 100;
}
export function defaultLockBoxTiles(count: number): LockBoxTile[] {
  const columns = Math.ceil(Math.sqrt(count)), rows = Math.ceil(count / columns);
  return Array.from({ length: count }, (_, i) => {
    const x = i % columns / columns, y = Math.floor(i / columns) / rows;
    const right = (i % columns + 1) / columns, bottom = (Math.floor(i / columns) + 1) / rows;
    return { number: i + 1, corners: [{ x, y }, { x: right, y }, { x: right, y: bottom }, { x, y: bottom }] };
  });
}
const cross = (a: LockBoxPoint, b: LockBoxPoint, c: LockBoxPoint) =>
  (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
function validCorners(corners: unknown): corners is LockBoxCorners {
  return Array.isArray(corners) && corners.length === 4 && corners.every(p =>
    p && Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.y >= 0 && p.x <= 1 && p.y <= 1) &&
    corners.every((p, i) => cross(p, corners[(i + 1) % 4], corners[(i + 2) % 4]) > 0.000001);
}
// Convex polygons may touch but cannot cover one another's interactive area.
function overlaps(a: LockBoxCorners, b: LockBoxCorners): boolean {
  for (const polygon of [a, b]) for (let i = 0; i < 4; i++) {
    const p = polygon[i], q = polygon[(i + 1) % 4];
    const x = p.y - q.y, y = q.x - p.x;
    const pa = a.map(v => v.x * x + v.y * y), pb = b.map(v => v.x * x + v.y * y);
    if (Math.max(...pa) <= Math.min(...pb) + 1e-8 || Math.max(...pb) <= Math.min(...pa) + 1e-8) return false;
  }
  return true;
}
export function parseLockBoxTiles(value: unknown, count: number): LockBoxTile[] | null {
  if (!Array.isArray(value) || value.length !== count || !validLockBoxNumber(count)) return null;
  const tiles: LockBoxTile[] = [];
  for (let i = 0; i < count; i++) {
    const tile = value[i];
    if (!tile || tile.number !== i + 1 || !validCorners(tile.corners) ||
      tiles.some(other => overlaps(other.corners, tile.corners))) return null;
    tiles.push({ number: i + 1, corners: tile.corners.map((p: LockBoxPoint) => ({ x: p.x, y: p.y })) as LockBoxCorners });
  }
  return tiles;
}
export function lockBoxPolygon(corners: LockBoxCorners): string {
  return corners.map(p => (p.x * 100) + "% " + (p.y * 100) + "%").join(", ");
}
export function lockBoxTileBounds(corners: LockBoxCorners) {
  const x = Math.min(...corners.map(p => p.x)), y = Math.min(...corners.map(p => p.y));
  const width = Math.max(...corners.map(p => p.x)) - x, height = Math.max(...corners.map(p => p.y)) - y;
  const relative = corners.map(p => ({ x: (p.x - x) / width, y: (p.y - y) / height })) as LockBoxCorners;
  return { x, y, width, height, polygon: lockBoxPolygon(relative) };
}

/** A convex box's average vertex position is always inside the target;
 * use the same center for the numbered drag handle and sizing operation. */
export function lockBoxCenter(corners: LockBoxCorners): LockBoxPoint {
  return { x: corners.reduce((n, p) => n + p.x, 0) / 4, y: corners.reduce((n, p) => n + p.y, 0) / 4 };
}
/** Move the entire authored polygon, preserving its perspective and size,
 * and keep all four corners inside the parent Lock Boxes button. */
export function translateLockBoxCorners(corners: LockBoxCorners, dx: number, dy: number): LockBoxCorners {
  const { x, y, width, height } = lockBoxTileBounds(corners);
  const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
  const shiftX = clamp(dx, -x, 1 - x - width), shiftY = clamp(dy, -y, 1 - y - height);
  return corners.map(p => ({ x: clamp(p.x + shiftX, 0, 1), y: clamp(p.y + shiftY, 0, 1) })) as LockBoxCorners;
}
/** Free some room between a tightly packed default grid's buttons without
 * replacing its numbering, centers or authored perspective. */
export function insetLockBoxCorners(corners: LockBoxCorners): LockBoxCorners {
  const center = lockBoxCenter(corners);
  const smaller = corners.map(p => ({ x: center.x + (p.x - center.x) * .72, y: center.y + (p.y - center.y) * .72 })) as LockBoxCorners;
  return validCorners(smaller) ? smaller : corners;
}
