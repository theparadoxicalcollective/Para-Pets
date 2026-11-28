import { clampFish, FISH_BOTTOM_MIN, FISH_BOTTOM_MAX, fishRarityScale, fishSchoolKey, fishSeed, isBottomFish } from "./fishSwimMotion";

export interface AqFishEntry {
  id: string;
  shopItemId: string;
  name: string;
  imageUrl: string | null;
  starRarity: number | null;
  facingDirection: string | null;
  fishSwimZone?: string | null;
  hasParts?: boolean;
  isSeaAnimal?: boolean;
}

export interface SwimmingFish extends AqFishEntry {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetVx: number;
  wobble: number;
  wobbleSpeed: number;
  facingRight: boolean;
  baseSpeed: number;
  state: "normal" | "fast" | "chasing" | "fleeing";
  stateTimer: number;
  chaseTargetId?: string;
  targetY?: number;
  targetYTimer?: number;
  schooling?: boolean;
  schoolFollowing?: boolean;
  floorHomeX?: number;
  floorHomeY?: number;
}

const BOTTOM_MIN = FISH_BOTTOM_MIN * 100;
const BOTTOM_MAX = FISH_BOTTOM_MAX * 100;
const FLOOR_ROAM = 6;
const FLOOR_SPEED = .035;
// Simulate at the original 20 ms pace, independent of the display's refresh.
export const AQUARIUM_STEP_MS = 20;
const SCHOOL_SPEED = .18;
const MAX_SCHOOL_SIZE = 5;
const SWIM_VERTICAL_SPEED = .075;
const FLOOR_VERTICAL_SPEED = .008;

export function aquariumFishSize(fish: AqFishEntry, tankWidth: number, tankHeight = Infinity) {
  // Preserve the existing bitmap and parts base sizes while ensuring even
  // the biggest fish fits narrow phones. Never depend on a reference phone.
  return Math.min(fish.hasParts ? 130 : 54, Math.max(1, tankWidth) * .32, Math.max(1, tankHeight) * .26) * fishRarityScale(fish.starRarity);
}

export function aquariumFishBounds(fish: AqFishEntry, tankWidth: number, tankHeight = Infinity) {
  const half = aquariumFishSize(fish, tankWidth, tankHeight) / Math.max(1, tankWidth) * 50;
  return { left: Math.max(5, half), right: Math.min(91, 100 - half) };
}

export function confineAquariumFish(fish: SwimmingFish, tankWidth: number, tankHeight = Infinity): SwimmingFish {
  const bounds = aquariumFishBounds(fish, tankWidth, tankHeight);
  const bottom = isBottomFish(fish);
  const x = clampFish(fish.x, bounds.left, bounds.right);
  const y = clampFish(fish.y, bottom ? BOTTOM_MIN : 22, bottom ? BOTTOM_MAX : 71);
  return { ...fish, x, y,
    floorHomeX: bottom ? clampFish(fish.floorHomeX ?? x, bounds.left, bounds.right) : undefined,
    floorHomeY: bottom ? clampFish(fish.floorHomeY ?? y, BOTTOM_MIN, BOTTOM_MAX) : undefined };
}

type SchoolTarget = {x: number; y: number; vx: number; leader?: boolean};

/** Intermittent schools, from the existing aquarium tick (20ms). Stable
 * species-specific phases prevent all schools gathering at once. */
function aquariumSchoolTargets(fish: readonly SwimmingFish[], tick: number) {
  const groups = new Map<string, SwimmingFish[]>();
  for (const swimmer of fish) {
    const key = fishSchoolKey(swimmer.shopItemId, swimmer);
    if (!key || (tick + fishSeed(key) % 1600) % 1600 >= 850) continue;
    const localKey = isBottomFish(swimmer) ? key + ":" + Math.floor((swimmer.floorHomeX ?? swimmer.x) / 12) : key;
    const group = groups.get(localKey) ?? [];
    group.push(swimmer);
    groups.set(localKey, group);
  }
  const result = new Map<string, SchoolTarget>();
  for (const group of groups.values()) {
    // A full tank of the same species should form several loose schools,
    // not all converge onto the same capped slots. Split before filtering
    // out darting/chasing fish, so the remaining groups don't reshuffle.
    for (let start = 0; start < group.length; start += MAX_SCHOOL_SIZE) {
      const members = group.slice(start, start + MAX_SCHOOL_SIZE).filter(f => f.state === "normal");
      if (members.length < 2) continue;
      const leader = members[0];
      result.set(leader.id, { x: leader.x, y: leader.y, vx: leader.vx, leader: true });
      members.slice(1).forEach((f, i) => {
        const row = Math.floor(i / 3) + 1;
        const direction = leader.facingRight ? 1 : -1;
        const gap = isBottomFish(f) ? Math.min(5, row * 2.2) + (i % 3) * .6 : Math.min(30, row * (f.hasParts ? 13 : 9)) + (i % 3) * 2.5;
        const vertical = (i % 3 - 1) * (isBottomFish(f) ? 1.4 : 4.5);
        result.set(f.id, { x: leader.x - direction * gap, y: leader.y + vertical, vx: leader.vx });
      });
    }
  }
  return result;
}

export function makeSwimmer(entry: AqFishEntry, x?: number, y?: number, random = Math.random): SwimmingFish {
  const tier = random();
  const isBottom = isBottomFish(entry);
  const speedMultiplier = isBottom ? 0.19 : 0.70;
  const rawSpeed = tier < 0.33
    ? 0.050 + random() * 0.020
    : tier < 0.67
    ? 0.085 + random() * 0.030
    : 0.130 + random() * 0.035;
  const baseSpeed = rawSpeed * speedMultiplier;
  const startsRight = entry.facingDirection !== "left";
  const defaultY = isBottom
    ? 96 + random() * 4
    : 26 + random() * 44;
  const initialVx = startsRight ? baseSpeed : -baseSpeed;
  return {
    ...entry,
    x: x ?? (random() * 80),
    y: clampFish(y ?? defaultY, isBottom ? BOTTOM_MIN : 22, isBottom ? BOTTOM_MAX : 71),
    vx: initialVx,
    vy: 0,
    targetVx: initialVx,
    wobble: random() * Math.PI * 2,
    wobbleSpeed: 0.022 + random() * 0.014,
    facingRight: startsRight,
    baseSpeed,
    state: "normal",
    stateTimer: 60 + Math.floor(random() * 120),
    targetY: isBottom
      ? BOTTOM_MIN + random() * (BOTTOM_MAX - BOTTOM_MIN)
      : undefined,
    targetYTimer: isBottom ? 200 + Math.floor(random() * 400) : undefined,
  };
}

export function stepAquariumFish(prev: readonly SwimmingFish[], tick: number, tankWidth: number, tankHeight = Infinity, random = Math.random): SwimmingFish[] {
  const posMap = new Map(prev.map(f => [f.id, { x: f.x, y: f.y }]));
  const school = aquariumSchoolTargets(prev, tick);
  let updated = prev.map(f => {
    let { x, y, vx, vy, targetVx, wobble, wobbleSpeed, facingRight, baseSpeed, state, stateTimer, chaseTargetId } = f;
    const isBottom = isBottomFish(f);
    // Floor dwellers creep, rather than darting or pursuing other fish.
    if (isBottom && state !== "normal") {
      state = "normal"; chaseTargetId = undefined;
      targetVx = (targetVx >= 0 ? 1 : -1) * baseSpeed;
    }
    stateTimer = Math.max(0, stateTimer - 1);
    if (stateTimer === 0) {
      if (state === "chasing") {
        targetVx = targetVx >= 0 ? -baseSpeed : baseSpeed;
        state = "normal"; chaseTargetId = undefined;
        stateTimer = 80 + Math.floor(random() * 120);
      } else if (state === "fleeing") {
        targetVx = (targetVx >= 0 ? 1 : -1) * baseSpeed;
        state = "normal"; chaseTargetId = undefined;
        stateTimer = 80 + Math.floor(random() * 120);
      } else if (state === "fast") {
        state = "normal";
        targetVx = (targetVx >= 0 ? 1 : -1) * baseSpeed;
        stateTimer = 80 + Math.floor(random() * 140);
      } else if (school.has(f.id)) {
        // Keep the school coordinated for its brief shared excursion.
        stateTimer = 100 + Math.floor(random() * 160);
      } else {
        if (!isBottom && random() < 0.20) {
          state = "fast";
          targetVx = (targetVx >= 0 ? 1 : -1) * baseSpeed * 1.6;
          stateTimer = 20 + Math.floor(random() * 35);
        } else {
          if (random() < .20) targetVx = -targetVx;
          stateTimer = 100 + Math.floor(random() * 160);
        }
      }
    }
    if (state === "chasing" && chaseTargetId) {
      const target = posMap.get(chaseTargetId);
      if (target) {
        const chaseSpeed = baseSpeed * 1.6;
        const dx = target.x - x;
        if (dx > 2)       { targetVx = chaseSpeed; }
        else if (dx < -2) { targetVx = -chaseSpeed; }
      }
    }
    if (state === "fleeing" && chaseTargetId) {
      const target = posMap.get(chaseTargetId);
      if (target) {
        const fleeSpeed = baseSpeed * 2;
        const dx = target.x - x;
        if (dx > 2)       { targetVx = -fleeSpeed; }
        else if (dx < -2) { targetVx = fleeSpeed; }
      }
    }
    const formation = state === "normal" ? school.get(f.id) : undefined;
    const schooling = !!formation;
    const tankBounds = aquariumFishBounds(f, tankWidth, tankHeight);
    const floorHomeX = isBottom ? clampFish(f.floorHomeX ?? x, tankBounds.left, tankBounds.right) : undefined;
    const floorHomeY = isBottom ? clampFish(f.floorHomeY ?? y, BOTTOM_MIN, BOTTOM_MAX) : undefined;
    const yMin = isBottom ? Math.max(BOTTOM_MIN, floorHomeY! - 1.25) : 22;
    const yMax = isBottom ? Math.min(BOTTOM_MAX, floorHomeY! + 1.25) : 71;
    const bounds = isBottom ? { left: Math.max(tankBounds.left, floorHomeX! - FLOOR_ROAM), right: Math.min(tankBounds.right, floorHomeX! + FLOOR_ROAM) } : tankBounds;
    const schoolFollowing = !!formation && !formation.leader;
    const turnMargin = Math.min((bounds.right - bounds.left) / 4, isBottom ? .65 : 2.5);
    // Follow an attainable slot. If the nominal slot lies outside the lane,
    // stop feeding the leader's outward velocity into the wall. Decelerate
    // rather than repeatedly bouncing off the same edge on every tick.
    if (formation && schoolFollowing) {
      const innerLeft = bounds.left + turnMargin;
      const innerRight = bounds.right - turnMargin;
      const goalX = clampFish(formation.x, innerLeft, innerRight);
      const leadVx = (formation.x <= innerLeft && formation.vx < 0) ||
        (formation.x >= innerRight && formation.vx > 0) ? 0 : formation.vx;
      const limit = isBottom ? FLOOR_SPEED : SCHOOL_SPEED;
      targetVx = clampFish(leadVx + (goalX - x) * .012, -limit, limit);
      targetVx = clampFish(targetVx, -Math.max(0, x - bounds.left) * .04, Math.max(0, bounds.right - x) * .04);
    } else {
      // Only a former follower needs its independent cruise speed restored.
      // Restoring a school's leader every tick used to undo an in-progress turn.
      if (f.schoolFollowing && state === "normal") targetVx = (facingRight ? 1 : -1) * baseSpeed;
      // Allow the existing eased velocity to slow and reverse before the wall.
      if (x <= bounds.left + turnMargin && targetVx < 0) targetVx = Math.abs(targetVx);
      if (x >= bounds.right - turnMargin && targetVx > 0) targetVx = -Math.abs(targetVx);
    }
    if (isBottom) targetVx = clampFish(targetVx, -FLOOR_SPEED, FLOOR_SPEED);
    vx += (targetVx - vx) * .08;
    if (isBottom) vx = clampFish(vx, -FLOOR_SPEED, FLOOR_SPEED);
    // Keep the previous heading when practically stationary. No pixel-sized
    // back-and-forth corrections, but any visible movement faces that way.
    x = clampFish(x + (Math.abs(vx) >= .002 ? vx : 0), bounds.left, bounds.right);
    if ((x <= bounds.left && vx < 0) || (x >= bounds.right && vx > 0)) vx = 0;

    wobble = (wobble + wobbleSpeed) % (Math.PI * 2);
    const sineY = Math.sin(wobble) * (isBottom ? .002 : .012);
    let { targetY, targetYTimer } = f;
    let desiredVy: number;
    if (formation && schoolFollowing) {
      desiredVy = (clampFish(formation.y, yMin, yMax) - y) * .012 + sineY;
    } else {
      targetYTimer = (targetYTimer ?? 0) - 1;
      if (targetY === undefined || targetYTimer <= 0 || targetY < yMin || targetY > yMax) {
        targetY = isBottom ? yMin + random() * (yMax - yMin)
          : clampFish(y + (random() - .5) * 14, yMin, yMax);
        targetYTimer = 300 + Math.floor(random() * 600);
      }
      desiredVy = (targetY - y) * (isBottom ? .012 : .006) + sineY;
    }
    // Ease into depth changes, including when a distant fish joins a school.
    // A large separation used to create an unbounded vertical jump.
    const verticalLimit = isBottom ? FLOOR_VERTICAL_SPEED : SWIM_VERTICAL_SPEED;
    vy = clampFish(vy + (clampFish(desiredVy, -verticalLimit, verticalLimit) - vy) * .08, -verticalLimit, verticalLimit);
    y = clampFish(y + vy, yMin, yMax);
    if ((y <= yMin && vy < 0) || (y >= yMax && vy > 0)) vy = 0;
    if (x !== f.x) facingRight = x > f.x;

    return { ...f, x, y, vx, vy, targetVx, wobble, wobbleSpeed, facingRight, baseSpeed, state, stateTimer, chaseTargetId, targetY, targetYTimer, schooling, schoolFollowing, floorHomeX, floorHomeY };
  });

  const activeChasers = updated.filter(f => f.state === "chasing").length;
  if (activeChasers < 1) {
    for (let i = 0; i < updated.length; i++) {
      if (updated[i].state !== "normal" || isBottomFish(updated[i])) continue;
      const iRarity = updated[i].starRarity ?? 1;
      if (iRarity < 3) continue;
      for (let j = 0; j < updated.length; j++) {
        if (i === j || updated[j].state !== "normal" || isBottomFish(updated[j])) continue;
        const jRarity = updated[j].starRarity ?? 1;
        if (iRarity < jRarity) continue;
        if (iRarity === jRarity && random() < 0.5) continue;
        const dx = updated[i].x - updated[j].x;
        const dy = (updated[i].y - updated[j].y) * 1.5;
        if (Math.hypot(dx, dy) < 12) {
          if (random() < 0.002) {
            const chaseTimer = 150 + Math.floor(random() * 100);
            updated[i] = { ...updated[i], schooling: false, state: "chasing", chaseTargetId: updated[j].id, stateTimer: chaseTimer };
            updated[j] = { ...updated[j], schooling: false, state: "fleeing",  chaseTargetId: updated[i].id, stateTimer: chaseTimer };
          }
          break;
        }
      }
    }
  }
  return updated;
}
