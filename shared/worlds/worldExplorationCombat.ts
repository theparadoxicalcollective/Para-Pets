import { isWorldDrop, type WorldDrop, type WorldBagItem } from "./worldBag";

export type WorldPoint = { x: number; y: number };
export type WorldSize = { width: number; height: number };
export const WORLD_ATTACK_COOLDOWN_MS = 700;
export const WORLD_ATTACK_MOTION_MS = 460;
export const WORLD_WEAPON_REQUIRED_MESSAGE = "Equip a weapon first";
export const WORLD_ATTACK_RADIUS = 105;
export const WORLD_CHEST_OPEN_RADIUS = 55;
export const WORLD_LOOT_PICKUP_RADIUS = 38;
export const WORLD_LOOT_JUMP_MS = 520;
export const WORLD_ENEMY_RESPAWN_MS = 60_000;
export const WORLD_LOOT_LIFETIME_MS = 5 * 60_000;

export type WorldCombatEnemy = { health: number; defeated: boolean };
export type WorldCombatDrop = WorldDrop & { id: string; position: WorldPoint };
export type WorldCombatChest = { id: string; position: WorldPoint; openedAt: number | null; drops: WorldCombatDrop[] };
export type WorldCombatView = { enemies: Record<string, WorldCombatEnemy>; chests: WorldCombatChest[] };
export type WorldCombatCommand =
  | { action: "attack"; placementId: string; position: WorldPoint }
  | { action: "open"; chestId: string; position: WorldPoint }
  | { action: "pickup"; chestId: string; dropId: string; position: WorldPoint };

export const EMPTY_WORLD_COMBAT: WorldCombatView = { enemies: {}, chests: [] };

export function worldDistance(a: WorldPoint, b: WorldPoint, world: WorldSize) {
  return Math.hypot((a.x - b.x) * world.width, (a.y - b.y) * world.height);
}

export function worldEnemyFeet(p: {xPct: number; yPct: number; size: number}, world: WorldSize): WorldPoint {
  return { x: p.xPct, y: Math.max(12 / world.height, Math.min(1 - 12 / world.height, p.yPct + p.size * .25 / world.height)) };
}

export function worldEnemyInReach(position: WorldPoint, p: {xPct:number; yPct:number; size:number}, world: WorldSize) {
  // Include the small authored patrol and a modest allowance for wide artwork.
  return worldDistance(position, worldEnemyFeet(p, world), world) <= WORLD_ATTACK_RADIUS + Math.min(80, p.size * .25);
}

// Authored enemy placements define the combat zones; defeated enemies still
// mark the area while their chest is collected / their spawn recovers.
export const WORLD_PARTY_ENTER_RADIUS = 290;
export const WORLD_PARTY_EXIT_RADIUS = 370;
export const WORLD_PARTY_PET_SCALE = .68;
export const WORLD_PARTY_TRAIL_SPACING = 82;
export function worldPartyNearEnemies(position:WorldPoint,placements:readonly {xPct:number;yPct:number;size:number}[],
  world:WorldSize,wasNearby=false){
  const radius=wasNearby?WORLD_PARTY_EXIT_RADIUS:WORLD_PARTY_ENTER_RADIUS;
  return placements.some(p=>worldDistance(position,worldEnemyFeet(p,world),world)<=radius+Math.min(80,p.size*.25));
}

export function nearestWorldEnemy<T extends {id:string; xPct:number; yPct:number; size:number}>(
  position: WorldPoint, placements: readonly T[], enemies: WorldCombatView["enemies"], world: WorldSize,
): T | undefined {
  return placements.filter(p => !enemies[p.id]?.defeated && worldEnemyInReach(position, p, world))
    .sort((a,b) => worldDistance(position, worldEnemyFeet(a,world),world) - worldDistance(position,worldEnemyFeet(b,world),world))[0];
}

// Fixed landing points in authored world units; opening never distributes
// rewards around the player or asks the client to choose their coordinates.
export function worldLootLanding(origin: WorldPoint, index: number, count: number, world: WorldSize): WorldPoint {
  const angle = index * 2 * Math.PI / Math.max(1,count) - Math.PI / 3;
  const radius = 70 + (index % 2) * 22;
  const clamp = (value:number, size:number) => Math.max(14 / size, Math.min(1 - 14 / size, value));
  // At a map edge, reflect outward scatter inward instead of stacking
  // multiple items at the same clamped coordinate.
  const reflect = (start:number, delta:number, size:number) => {
    const next = start + delta / size;
    return clamp(next < 14/size || next > 1-14/size ? start - delta/size : next, size);
  };
  return { x:reflect(origin.x,Math.cos(angle)*radius,world.width),
    y:reflect(origin.y,Math.sin(angle)*radius,world.height) };
}

export function nearbyWorldLoot(chests: readonly WorldCombatChest[], position: WorldPoint, world: WorldSize, now: number): WorldCombatCommand | undefined {
  for (const chest of chests) {
    if (chest.openedAt === null) continue;
    if (now < chest.openedAt + WORLD_LOOT_JUMP_MS) continue;
    const drop = chest.drops.find(drop => worldDistance(position,drop.position,world) <= WORLD_LOOT_PICKUP_RADIUS);
    if (drop) return {action:"pickup",chestId:chest.id,dropId:drop.id,position};
  }
}

export function orderWorldBag(items: readonly WorldBagItem[], order: readonly string[]) {
  const byKey = new Map(items.map(item=>[item.key,item]));
  const sorted: WorldBagItem[] = [];
  for (const key of order) {
    const item = byKey.get(key);
    if (item) { sorted.push(item); byKey.delete(key); }
  }
  return [...sorted,...byKey.values()];
}

export function moveWorldBagItem(items: readonly WorldBagItem[], from: string, to: string): string[] {
  const keys = items.map(item=>item.key);
  const start=keys.indexOf(from), end=keys.indexOf(to);
  if (start<0 || end<0 || start===end) return keys;
  keys.splice(start,1);
  keys.splice(end,0,from);
  return keys;
}

function isPoint(value:unknown):value is WorldPoint {
  if(!value||typeof value!=="object"||!("x" in value)||!("y" in value))return false;
  return [value.x,value.y].every(v=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=1);
}
export function isWorldCombatView(value:unknown):value is WorldCombatView {
  if(!value||typeof value!=="object"||!("enemies" in value)||!value.enemies||typeof value.enemies!=="object"||
    Array.isArray(value.enemies)||!("chests" in value)||!Array.isArray(value.chests))return false;
  return Object.values(value.enemies).every(e=>e&&typeof e==="object"&&Number.isSafeInteger(e.health)&&e.health>=0&&typeof e.defeated==="boolean")&&
    value.chests.every(c=>c&&typeof c.id==="string"&&isPoint(c.position)&&
      (c.openedAt===null||Number.isSafeInteger(c.openedAt)&&c.openedAt>=0)&&Array.isArray(c.drops)&&
      c.drops.every((d:unknown)=>isWorldDrop(d)&&"id" in d&&typeof d.id==="string"&&"position" in d&&isPoint(d.position)));
}
