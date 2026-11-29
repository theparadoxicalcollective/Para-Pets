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
  const base = decor ? decorFishBase(width, height, scale, species, candidates.length, maxHalf)
    : Math.min(width * .28, height * .45, 100 * scale);
  return candidates.map(({ placement, entry, key }) => {
    const random = fishRandom(placement.id);
    const allMembers = key ? groups.get(key)! : [];
    // Like the live aquarium, use small loose schools, not one stack of
    // every common fish. Balance partitions to avoid a lone last member.
    const groupSize = Math.ceil(allMembers.length / Math.max(1, Math.ceil(allMembers.length / 5)));
    const groupIndex = allMembers.findIndex(f => f.id === placement.id);
    const groupStart = groupSize ? Math.floor(groupIndex / groupSize) * groupSize : 0;
    const group = decor ? allMembers.slice(groupStart, groupStart + groupSize) : allMembers;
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
    const excursion = (right: boolean) => bottom ? {
      x: clampFish(start.x + (right ? 1 : -1) * width * (decor ? .035 + random() * .055 : .025 + random() * .045), 0, travel),
      y: clampFish(start.y + height * (random() - .5) * .025, Math.max(0, height * FISH_BOTTOM_MIN - size), verticalTravel),
    } : point(right ? .58 + random() * .42 : random() * .42, random());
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
        groupX.forEach((x, i) => { points[3 + i] = point(x + xOffset, centerY + yOffset + (i === 1 ? -.045 : .045)); });
      }
    }
    // Map the rectangular swim cycle into the authored quadrilateral, then
    // inset every waypoint enough to keep the complete upright sprite inside.
    // Convexity guarantees the straight compositor segments stay inside too.
    let spriteSize = size;
    if (polygon && center) {
      spriteSize = decor ? size : Math.min(size,maxHalf*1.6);
      const inset = 1-spriteSize/(2*maxHalf);
      points.forEach((p,i)=>{
        // Decor paths use the full available parametric travel, then apply
        // the safe polygon inset once; the old double inset left fish
        // swimming in a tiny circle near the center of a slanted area.
        const mapped=swimShapePoint(polygon,decor ? {x:p.x/travel,y:p.y/verticalTravel}
          : {x:(p.x+size/2)/width,y:(p.y+size/2)/height});
        points[i]={x:center.x+(mapped.x-center.x)*inset-spriteSize/2,
          y:center.y+(mapped.y-center.y)*inset-spriteSize/2};
      });
    }
    const facing = points.slice(0, -1).map((p, i) => {
      const dx = points[i + 1].x - p.x;
      // For a vertical/stationary segment preserve the previous heading.
      return fishArtFacingScale(entry.facingDirection, dx === 0 ? (i > 0 ? p.x >= points[i - 1].x : entry.facingDirection !== "left") : dx > 0);
    });
    return { id: placement.id, entry, size: spriteSize, duration, points, facing };
  });
}
