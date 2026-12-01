import { swimShapePoint, type SwimCorners, type WorldSwimFish, type WorldFishCatalogEntry } from "@shared/worlds/worldSwimAreas";
import { clampFish, FISH_BOTTOM_MIN, fishArtFacingScale, fishRandom, fishRarityScale, fishSchoolKey, isBottomFish } from "./fishSwimMotion";

type Point = { x: number; y: number };
export type WorldFishMotionProfile = "scene" | "decor";

/** Work in artwork-local units, not screen pixels, so an authored layout
 * retains the same proportions across preview, player camera and linked copies.
 * Roomy areas can have a showcase fish; each new species and extra specimen
 * reserves more room for swimming. Tiny water patches never get that boost. */
function decorFishBase(width: number, height: number, scale: number, species: number, population: number, maxHalf: number) {
  const roomy = clampFish((Math.min(width, height) / scale - 36) / 104, 0, 1);
  const spacious = Math.min(width * (.20 + .14 * roomy), height * (.30 + .16 * roomy), 112 * scale, maxHalf * 1.05 / fishRarityScale(5));
  const speciesFactor = species <= 1 ? 1 : species === 2 ? .82 : .62;
  const populationFactor = population <= 1 ? 1 : population === 2 ? .88 : .76 * Math.sqrt(3 / population);
  return spacious * Math.min(speciesFactor, populationFactor);
}
/** Clip a requested center only when its square sprite would cross an
 * authored edge. Each edge is shifted inward by the sprite's support
 * radius along that edge's normal. Unlike a uniform center inset, this
 * preserves all reachable water, including the long ends of shallow tanks. */
function fitFishCenter(polygon: SwimCorners, center: Point, target: Point, size: number): Point {
  let t = 1;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i], b = polygon[(i + 1) % polygon.length];
    const dx = b.x - a.x, dy = b.y - a.y;
    const required = size * (.5 + 1e-8) * (Math.abs(dx) + Math.abs(dy));
    const clearance = (p: Point) => dx * (p.y - a.y) - dy * (p.x - a.x);
    const atTarget = clearance(target);
    if (atTarget < required) {
      const atCenter = clearance(center);
      t = Math.min(t, (atCenter - required) / (atCenter - atTarget));
    }
  }
  t = clampFish(t, 0, 1);
  return { x: center.x + (target.x - center.x) * t - size / 2,
    y: center.y + (target.y - center.y) * t - size / 2 };
}

type FishTrack = {
  id: string; entry: WorldFishCatalogEntry; size: number; duration: number;
  points: Point[]; facing: (1 | -1)[];
};

/** Eight intervals with a loose schooling phase between independent trips.
 * The compositor interpolates one transform per fish, without simulation timers.
 * Decor uses a shorter, artwork-relative cycle and an earlier schooling phase.
 * All waypoints are inside the authored area (including the sprite size).
 */
export function planWorldFishMotion(fish: readonly WorldSwimFish[], catalog: ReadonlyMap<string, WorldFishCatalogEntry>,
  width: number, height: number, scale: number, corners?: SwimCorners, profile: WorldFishMotionProfile = "scene"): FishTrack[] {
  if (width <= 0 || height <= 0 || scale <= 0) return [];
  const candidates = fish.flatMap(placement => {
    const entry = catalog.get(placement.fishId);
    if (!entry?.imageUrl) return [];
    const speciesKey = fishSchoolKey(entry.id, entry);
    // Floor dwellers only school with nearby fish: they should never cross
    // the rectangle just to catch up to a distant member of their species.
    const key = speciesKey && isBottomFish(entry) ? speciesKey + ":" + Math.floor(placement.x / .12) : speciesKey;
    return [{ placement, entry, key }];
  });
  const groups = new Map<string, WorldSwimFish[]>();
  for (const { placement, key } of candidates) {
    if (!key) continue;
    const group = groups.get(key) ?? [];
    group.push(placement);
    groups.set(key, group);
  }
  const decor = profile === "decor";
  const species = new Set(candidates.map(({entry}) => entry.id)).size;
  // One decor cycle is deliberately shorter than a full building's, but
  // wider ponds swim at a more relaxed pace than tiny bowl-sized spaces.
  const pace = clampFish(Math.sqrt(Math.max(width,height) / scale / 180), .70, 1.30);
  const polygon = corners?.map(p=>({x:p.x*width,y:p.y*height})) as SwimCorners | undefined;
  const center = polygon ? swimShapePoint(polygon,{x:.5,y:.5}) : undefined;
  const maxHalf = polygon && center ? Math.min(...polygon.map((a,i)=>{
    const b=polygon[(i+1)%4], dx=b.x-a.x,dy=b.y-a.y;
    return (dx*(center.y-a.y)-dy*(center.x-a.x))/(Math.abs(dx)+Math.abs(dy));
  })) : Infinity;
  // Reserve room for excursions even in shallow/skewed water, retaining
  // the rarity ladder rather than independently truncating larger fish.
  // Five or more fish in one shaped area get a little extra swim room.
  const maxRarity = Math.max(1, ...candidates.map(({entry}) => fishRarityScale(entry.starRarity)));
  const base = decor ? decorFishBase(width, height, scale, species, candidates.length, maxHalf)
    : Math.min(width * .28, height * .45, 100 * scale, maxHalf * (candidates.length > 4 ? 1 : 1.25) / maxRarity);
  return candidates.map(({ placement, entry, key }) => {
    const random = fishRandom(placement.id);
    const allMembers = key ? groups.get(key)! : [];
    // Like the live aquarium, use small loose schools, not one stack of
    // every common fish. Balance partitions to avoid a lone last member.
    const groupSize = Math.ceil(allMembers.length / Math.max(1, Math.ceil(allMembers.length / 5)));
    const groupIndex = allMembers.findIndex(f => f.id === placement.id);
    const groupStart = groupSize ? Math.floor(groupIndex / groupSize) * groupSize : 0;
    const group = allMembers.slice(groupStart, groupStart + groupSize);
    const schools = group.length > 1;
    // The base already reserves space for higher rarities in slanted ponds,
    // so even constrained areas retain the same size and population ladder.
    const size = base * fishRarityScale(entry.starRarity);
    const travel = width - size, verticalTravel = height - size;
    const bottom = isBottomFish(entry);
    const point = (x: number, y: number): Point => ({
      x: clampFish(x, 0, 1) * travel,
      y: bottom
        // y is the lower edge of the sprite within the bottom 10%, not
        // its centre. Even the largest artwork stays entirely inside.
        ? clampFish(height * (FISH_BOTTOM_MIN + .10 * clampFish(y, 0, 1)) - size, 0, verticalTravel)
        : clampFish(y, 0, 1) * verticalTravel,
    });
    const start = {
      x: clampFish(placement.x * width - size / 2, 0, travel),
      y: bottom ? clampFish(placement.y * height - size, Math.max(0, height * FISH_BOTTOM_MIN - size), verticalTravel)
        : clampFish(placement.y * height - size / 2, 0, verticalTravel),
    };
    // Independent excursions alternate between different sides, depths and
    // distances. IDs yield different durations and routes, not one uniform loop.
    const rightFirst = random() < .5;
    const upperFirst = !decor && !bottom && random() < .5;
    let excursionIndex = 0;
    const excursion = (right: boolean) => {
      if (bottom) return {
        x: clampFish(start.x + (right ? 1 : -1) * width * (decor ? .035 + random() * .055 : .025 + random() * .045), 0, travel),
        y: clampFish(start.y + height * (random() - .5) * .025, Math.max(0, height * FISH_BOTTOM_MIN - size), verticalTravel),
      };
      if (decor) return point(right ? .58 + random() * .42 : random() * .42, random());
      // Visit both sides in each depth band, rather than following just
      // one diagonal across a sloping tank. IDs vary the lanes and timing.
      const upper = [0,1,4].includes(excursionIndex++) === upperFirst;
      return point(right ? .82 + random() * .18 : random() * .18,
        upper ? .04 + random() * .19 : .77 + random() * .19);
    };
    const points = [start, excursion(rightFirst), excursion(!rightFirst), excursion(rightFirst),
      excursion(!rightFirst), excursion(rightFirst), excursion(!rightFirst), excursion(rightFirst), start];
    let duration = decor
      ? (bottom ? 45 + random() * 12 : 28 + random() * 9) * pace
      : bottom ? 65 + random() * 20 : 68 + random() * 20;
    if (schools) {
      const schoolRandom = fishRandom(key! + ":" + group[0].id);
      duration = decor ? (bottom ? 47 + schoolRandom() * 10 : 30 + schoolRandom() * 8) * pace
        : 70 + schoolRandom() * 18;
      const right = schoolRandom() < .5;
      const centerY = .35 + schoolRandom() * .30;
      const index = group.findIndex(f => f.id === placement.id);
      // Stagger the members, not their clocks. They swim in a loose formation
      // for the middle of the cycle, then disperse along their own routes.
      const columns = Math.min(4, group.length);
      const spacing = Math.min(.15, Math.max(.09, size / Math.max(1, travel) * .7));
      const xOffset = ((index % columns) - (columns - 1) / 2) * spacing;
      const yOffset = (Math.floor(index / columns) - (Math.ceil(group.length / columns) - 1) / 2) * .14
        + (index % 2 ? .045 : -.045);
      const joinAt = decor ? 1 : 3;
      const groupX = decor ? (right ? [.12,.37,.63,.88] : [.88,.63,.37,.12])
        : right ? [.25, .50, .75] : [.75, .50, .25];
      if (bottom) {
        const center = clampFish(group.reduce((sum, f) => sum + clampFish(f.x * width - size / 2, 0, travel), 0) / group.length, 0, travel);
        const offset = ((index % columns) - (columns - 1) / 2) * Math.min(width * .025, size * .4);
        groupX.forEach((x, i) => {
          points[joinAt + i] = {
            x: clampFish(center + (x - .5) * width * .12 + offset, Math.max(0, start.x - width * .11), Math.min(travel, start.x + width * .11)),
            y: clampFish(start.y + height * ((index % 2 ? .005 : -.005) + (i === 1 ? -.004 : .004)), Math.max(0, height * FISH_BOTTOM_MIN - size), verticalTravel),
          };
        });
      } else if (decor) {
        // Keep formation spacing in actual sprite units and reserve the
        // offset at both ends. A school can cross the pond together without
        // clamping everyone onto an identical point or turning before peers.
        const cols = Math.min(3,group.length), rows = Math.ceil(group.length/cols);
        const row = Math.floor(index/cols), rowCount = Math.min(cols,group.length-row*cols);
        const gapX = Math.min(.26,Math.max(.10,size/Math.max(1,travel)*.95));
        const gapY = Math.min(.26,Math.max(.10,size/Math.max(1,verticalTravel)*.85));
        const dx = ((index%cols)-(rowCount-1)/2)*gapX;
        const dy = (row-(rows-1)/2)*gapY + (index%2 ? .045 : -.045);
        const margin = (cols-1)*gapX/2 + .03;
        const yMargin = (rows-1)*gapY/2 + .09;
        const laneY = clampFish(centerY,yMargin,1-yMargin);
        groupX.forEach((x,i) => {
          points[joinAt+i] = point(margin+x*(1-2*margin)+dx,laneY+dy+(i%2 ? -.025 : .025));
        });
      } else {
        // Cruise through more of the tank together, reserving each member's
        // space near the edges; then split for the independent excursions.
        const margin = (columns - 1) * spacing / 2 + .035;
        const cruise = right ? [0, .5, 1] : [1, .5, 0];
        cruise.forEach((x, i) => {
          points[3 + i] = point(margin + x * (1 - 2 * margin) + xOffset, centerY + yOffset + (i === 1 ? -.045 : .045));
        });
      }
    }
    // The decor habitat compositor relies on its existing uniform inset.
    // Scene tanks instead clip each center only as much as its own edges
    // require. Convexity keeps every interpolated sprite inside as well.
    if (polygon && center) {
      if (decor) {
        const inset = 1 - size / (2 * maxHalf);
        points.forEach((p,i) => {
          const mapped = swimShapePoint(polygon, {x:p.x/travel,y:p.y/verticalTravel});
          points[i] = {x:center.x+(mapped.x-center.x)*inset-size/2,
            y:center.y+(mapped.y-center.y)*inset-size/2};
        });
      } else {
        points.forEach((p,i) => {
          const anchor = i === 0 || i === points.length - 1;
          const q = bottom
            ? {x:anchor ? placement.x : (p.x+size/2)/width,
                y:anchor ? clampFish(placement.y,FISH_BOTTOM_MIN,1) : (p.y+size)/height}
            : anchor ? {x:placement.x,y:placement.y} : {x:p.x/travel,y:p.y/verticalTravel};
          const target = swimShapePoint(polygon,q);
          if (bottom) target.y -= size/2; // floor coordinates refer to the fish's feet
          points[i] = fitFishCenter(polygon,center,target,size);
        });
      }
    }
    const facing = points.slice(0, -1).map((p, i) => {
      const dx = points[i + 1].x - p.x;
      // For a vertical/stationary segment preserve the previous heading.
      return fishArtFacingScale(entry.facingDirection, dx === 0 ? (i > 0 ? p.x >= points[i - 1].x : entry.facingDirection !== "left") : dx > 0);
    });
    return { id: placement.id, entry, size, duration, points, facing };
  });
}
