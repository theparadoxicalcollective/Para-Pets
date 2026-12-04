import { useId, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ParkGroundTheme } from "@shared/petParkGround";
import { PARK_GROUND_PALETTES, type ParkGroundPalette } from "@/lib/petParkGroundPalette";
import {
  parkTerrainCellWindow, parkTerrainNoise, parkVisibleTerrainBounds,
  parkTerrainPreviewCoversViewport, parkTerrainPreviewTransform, type ParkTerrainViewport,
  parkTerrainRasterTileWindow, parkTerrainWarmTileWindow, PARK_TERRAIN_TILE_PIXELS, PARK_TERRAIN_TILE_GUTTER, PARK_TERRAIN_TILE_LIMIT,
} from "@/lib/petParkTerrain";

import { waterCenterKey, waterFlowDirections, type WaterFlow } from "@/lib/petParkWaterFlow";
import { PARK_WATER_APPEARANCE, parkWaterImage, type ParkWaterStyle } from "@/lib/petParkWaterTexture";

export type ParkDirtPatch = { xPct: number; yPct: number; size: number };

// Use the same normalized item coordinates and 2.5D ground footprint as the editor.
export function dirtPatchWorldRect(patch: ParkDirtPatch, width: number, height: number) {
  return {
    x: patch.xPct * width - patch.size / 2,
    y: patch.yPct * height - patch.size / 4,
    width: patch.size,
    height: patch.size / 2,
  };
}

type TerrainBounds = ReturnType<typeof parkVisibleTerrainBounds>;

// A newly exposed raster tile needs only its own stamps and nearby banks.
// Preserve paint order for overlapping stamps and antialiased shore edges.
export function terrainRegionIndex<T>(items: readonly T[], boundsOf: (item: T) => TerrainBounds) {
  if (items.length < 48) return (_region: TerrainBounds) => items;
  const cell = 384;
  const buckets = new Map<string, number[]>();
  const visit = (bounds: TerrainBounds, visitCell: (key: string) => void) => {
    for (let x = Math.floor(bounds.left / cell); x <= Math.floor(bounds.right / cell); x++)
      for (let y = Math.floor(bounds.top / cell); y <= Math.floor(bounds.bottom / cell); y++)
        visitCell(x + ":" + y);
  };
  items.forEach((item, i) => visit(boundsOf(item), key => {
    const bucket = buckets.get(key);
    if (bucket) bucket.push(i); else buckets.set(key, [i]);
  }));
  return (region: TerrainBounds) => {
    const ids = new Set<number>();
    visit(region, key => { for (const id of buckets.get(key) ?? []) ids.add(id); });
    return Array.from(ids).sort((a, b) => a - b).map(id => items[id]);
  };
}

export type DirtExposedEdge = {
  ax: number; ay: number; bx: number; by: number;
  cx: number; cy: number; size: number;
  inwardX: number; inwardY: number;
};

const WATER_CORNER_FRACTION = .30;
const pointKey = (x: number, y: number) => Math.round(x * 1000) + ":" + Math.round(y * 1000);
type WaterGeometry = { edges: DirtExposedEdge[]; roundedCorners: Set<string> };
type Point = readonly [number, number];
const towards = (from: Point, to: Point, t: number): Point =>
  [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
const diamondPoints = (cx: number, cy: number, halfW: number, halfH: number): Point[] =>
  [[cx, cy - halfH], [cx + halfW, cy], [cx, cy + halfH], [cx - halfW, cy]];

type WaterPathSink = Pick<CanvasRenderingContext2D, "moveTo" | "lineTo" | "quadraticCurveTo" | "closePath">;
function traceWaterDiamond(sink: WaterPathSink, points: Point[], geometry: WaterGeometry) {
  for (let i = 0; i < 4; i++) {
    const vertex = points[i];
    const rounded = geometry.roundedCorners.has(pointKey(...vertex));
    const incoming = rounded ? towards(vertex, points[(i + 3) % 4], WATER_CORNER_FRACTION) : vertex;
    if (i === 0) sink.moveTo(...incoming); else sink.lineTo(...incoming);
    if (rounded) sink.quadraticCurveTo(...vertex, ...towards(vertex, points[(i + 1) % 4], WATER_CORNER_FRACTION));
  }
  sink.closePath();
}

export function waterSurfaceTiles(stamps: readonly ParkDirtPatch[], width: number, height: number, geometry: WaterGeometry) {
  const tiles = stamps.filter(p => Number.isFinite(p.xPct) && Number.isFinite(p.yPct) && Number.isFinite(p.size) && p.size > 0)
    .map(p => ({ x: p.xPct * width, y: p.yPct * height, size: p.size }));
  const flows = waterFlowDirections(tiles);
  return tiles.map(p => {
    const {x, y} = p;
    const flow = flows.get(waterCenterKey(x, y, p.size)) ?? "pond";
    let path = "";
    traceWaterDiamond({
      moveTo: (a, b) => { path += `M${a} ${b}`; },
      lineTo: (a, b) => { path += `L${a} ${b}`; },
      quadraticCurveTo: (a, b, c, d) => { path += `Q${a} ${b} ${c} ${d}`; },
      closePath: () => { path += "Z"; },
    }, diamondPoints(x, y, p.size / 2, p.size / 4), geometry);
    return { x, y, size: p.size, flow, path };
  });
}

type WaterSurfaceTile = ReturnType<typeof waterSurfaceTiles>[number];
const waterTileBounds = (tile: WaterSurfaceTile) => ({
  left: tile.x - tile.size / 2, right: tile.x + tile.size / 2,
  top: tile.y - tile.size / 4, bottom: tile.y + tile.size / 4,
});

const shoreEdgeBounds = (edge: DirtExposedEdge) => ({
  left: Math.min(edge.ax, edge.bx) - 16, right: Math.max(edge.ax, edge.bx) + 16,
  top: Math.min(edge.ay, edge.by) - 16, bottom: Math.max(edge.ay, edge.by) + 16,
});

/** Only exposed, non-channel banks get shoreward waves. Shared tile seams
 * never enter this list, and legacy overlapping stamps use the rounded union. */
export function pondShoreEdges(tiles: readonly WaterSurfaceTile[], geometry: WaterGeometry) {
  const ponds = new Set(tiles.filter(tile => tile.flow === "pond").map(tile => waterCenterKey(tile.x, tile.y, tile.size)));
  return geometry.edges.filter(e => ponds.has(waterCenterKey(e.cx, e.cy, e.size)));
}

const flowOffset: Record<Exclude<WaterFlow, "pond">, readonly [number, number]> = {
  east: [20, 10], west: [-20, 10], "north-east": [20, -10], "north-west": [-20, -10],
};
const shoreOffset = [[-3,-6], [3,-6], [-3,6], [3,6]] as const;
const rippleColors: Record<ParkWaterStyle, string> = {
  teal: "#92e5da", haunted: "#b9a5f3", volcanic: "#f6a178",
};

/** Batch visible water into a handful of shared texture and shore layers.
 * The static night illumination is clipped to the terrain itself, before
 * characters and other artwork are drawn. It never cuts the scene mask. */
function WaterSurface({ view, queryTiles, queryShore, image, nightStrength, waterStyle }: {
  view: ParkTerrainViewport; queryTiles: (bounds: TerrainBounds) => readonly WaterSurfaceTile[];
  queryShore: (bounds: TerrainBounds) => readonly DirtExposedEdge[];
  image: HTMLImageElement; nightStrength: number; waterStyle: ParkWaterStyle;
}) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const night = Math.max(0, Math.min(1, nightStrength));
  const needsNightTexture = night > 0;
  // Safari/WebKit does not reliably paint CSS-filtered SVG pattern images.
  // Load a pre-brightened version once per theme, only when night needs it.
  // Until it loads (or if it fails), the regular surface remains visible.
  const [loadedNight, setLoadedNight] = useState<{ style: ParkWaterStyle; image: HTMLImageElement }>();
  const nightTexture = needsNightTexture && loadedNight?.style === waterStyle ? loadedNight.image : undefined;
  useEffect(() => {
    if (!needsNightTexture) return;
    const texture = parkWaterImage(waterStyle, true);
    const ready = () => setLoadedNight({ style: waterStyle, image: texture });
    if (texture.complete) { if (texture.naturalWidth) ready(); return; }
    texture.addEventListener("load", ready);
    return () => texture.removeEventListener("load", ready);
  }, [needsNightTexture, waterStyle]);
  const { left, top, right, bottom } = parkVisibleTerrainBounds(view);
  const visible = useMemo(() => {
    const groups = new Map<WaterFlow, { paths: string[]; bounds: TerrainBounds }>();
    for (const tile of queryTiles({ left, top, right, bottom })) {
      const bounds = waterTileBounds(tile);
      if (bounds.right < left || bounds.left > right || bounds.bottom < top || bounds.top > bottom) continue;
      const group = groups.get(tile.flow);
      if (!group) { groups.set(tile.flow, { paths: [tile.path], bounds }); continue; }
      group.paths.push(tile.path);
      group.bounds.left = Math.min(group.bounds.left, bounds.left);
      group.bounds.top = Math.min(group.bounds.top, bounds.top);
      group.bounds.right = Math.max(group.bounds.right, bounds.right);
      group.bounds.bottom = Math.max(group.bounds.bottom, bounds.bottom);
    }
    const waves = ["", "", "", ""];
    if (groups.has("pond")) for (const edge of queryShore({left, top, right, bottom})) {
      const bounds = shoreEdgeBounds(edge);
      if (bounds.right < left || bounds.left > right || bounds.bottom < top || bounds.top > bottom) continue;
      const {ax, ay, bx, by, inwardX, inwardY} = edge;
      // Project a short reflection a little inside the bank, then translate
      // it towards shore. Fade it before the boundary; the pond clip is an
      // extra guard around rounded corners and shared edges.
      const i = (inwardX < 0 ? 1 : 0) + (inwardY < 0 ? 2 : 0);
      const inset = Math.min(10, edge.size * .12);
      const a = towards([ax, ay], [bx, by], .12), b = towards([ax, ay], [bx, by], .88);
      waves[i] += `M${a[0] + inwardX * inset} ${a[1] + inwardY * inset}L${b[0] + inwardX * inset} ${b[1] + inwardY * inset}`;
    }
    return {groups, waves};
  }, [queryTiles, queryShore, left, top, right, bottom]);
  if (!visible.groups.size) return null;
  const allPaths = Array.from(visible.groups.values(), g => g.paths.join("")).join("");
  return <svg aria-hidden="true" className="park-water-surface absolute left-0 top-0 pointer-events-none"
    width={view.viewportWidth} height={view.viewportHeight} style={{ overflow: "hidden" }}>
    <style>{`
      @keyframes parkWaterCurrent {
        0% { transform:translate(0,0); opacity:0 }
        25%,70% { opacity:.45 }
        100% { transform:translate(var(--water-dx),var(--water-dy)); opacity:0 }
      }
      @keyframes parkPondDrift { to { transform:translate(4px,-2px) } }
      @keyframes parkShoreRipple {
        0% { transform:translate(0,0); opacity:0 }
        30%,55% { opacity:.50 }
        100% { transform:translate(var(--water-dx),var(--water-dy)); opacity:0 }
      }
      .park-current-east,.park-current-west,.park-current-north-east,.park-current-north-west {
        animation:parkWaterCurrent 3.8s linear -1.2s infinite
      }
      .park-current-pond { opacity:.19; animation:parkPondDrift 8s ease-in-out infinite alternate }
      .park-shore-ripple { animation:parkShoreRipple 4.2s ease-out -1.3s infinite }
      @media (prefers-reduced-motion: reduce) { .park-moving-water { display:none } }
    `}</style>
    <defs>
      <pattern id={id+"-texture"} patternUnits="userSpaceOnUse" width={image.naturalWidth} height={image.naturalHeight}>
        {(!nightTexture || night < 1) && <image href={image.src} width={image.naturalWidth} height={image.naturalHeight}/>}
        {nightTexture && <image href={nightTexture.src} width={image.naturalWidth} height={image.naturalHeight} opacity={night}/>}
      </pattern>
      {nightTexture && <pattern id={id+"-night-texture"} patternUnits="userSpaceOnUse" width={image.naturalWidth} height={image.naturalHeight}>
        <image href={nightTexture.src} width={image.naturalWidth} height={image.naturalHeight}/>
      </pattern>}
      <clipPath id={id+"-world"}><rect width={view.worldWidth} height={view.worldHeight}/></clipPath>
      <clipPath id={id+"-pond"}><path d={visible.groups.get("pond")?.paths.join("") ?? ""}/></clipPath>
    </defs>
    <g transform={`translate(${view.panX} ${view.panY}) scale(${view.scale})`} clipPath={`url(#${id}-world)`}>
      {nightTexture && <path data-testid="park-water-night-surface" d={allPaths} fill={`url(#${id}-night-texture)`} opacity={night}/>}
      <g className="park-moving-water">
        {Array.from(visible.groups, ([flow, { paths, bounds }]) => {
          const x = Math.max(left, bounds.left) - 24, y = Math.max(top, bounds.top) - 14;
          const offset = flow === "pond" ? undefined : flowOffset[flow];
          return <g key={flow}>
            <defs><clipPath id={id+flow}><path d={paths.join("")}/></clipPath></defs>
            <g clipPath={`url(#${id}${flow})`}><rect className={"park-current-"+flow}
              style={offset ? {"--water-dx": offset[0]+"px", "--water-dy": offset[1]+"px"} as React.CSSProperties : undefined}
              x={x} y={y} width={Math.min(right, bounds.right)-x+24} height={Math.min(bottom, bounds.bottom)-y+14}
              fill={`url(#${id}-texture)`}/></g>
          </g>;
        })}
        <g clipPath={`url(#${id}-pond)`}>
          {visible.waves.map((path, i) => path && <path key={i} className="park-shore-ripple" d={path}
            fill="none" stroke={rippleColors[waterStyle]} strokeWidth={1.5} strokeLinecap="round"
            style={{"--water-dx": shoreOffset[i][0]+"px", "--water-dy": shoreOffset[i][1]+"px"} as React.CSSProperties}/>)}
        </g>
      </g>
    </g>
  </svg>;
}

/** Calculate rounded water corners and exposed banks in the same spatial pass.
 * A corner is rounded only if its entire cutaway is clear of other stamps.
 * Shared sides, point contacts and legacy overlapping stamps remain intact. */
export function waterPathGeometry(stamps: readonly ParkDirtPatch[], width: number, height: number): WaterGeometry {
  const roundedCorners = new Set<string>();
  const edges = exposedDirtEdges(stamps, width, height, undefined, roundedCorners);
  return { edges, roundedCorners };
}

/** A shared diamond side has two owners and must never fade. Calculate in
 * world space so zoom/pan, newly painted strokes and existing stamps agree.
 * Offscreen neighbors count too, preventing seams at the viewport boundary.
 */
export function exposedDirtEdges(
  stamps: readonly ParkDirtPatch[],
  worldWidth: number,
  worldHeight: number,
  visible?: { left: number; top: number; right: number; bottom: number },
  roundedCorners?: Set<string>,
): DirtExposedEdge[] {
  const edges = new Map<string, { edge: DirtExposedEdge; count: number }>();
  const tilesByCell = new Map<string, Array<{ cx: number; cy: number; halfW: number; halfH: number }>>();
  const waterTiles: Array<{ cx: number; cy: number; halfW: number; halfH: number }> = [];
  const cellSize = 200;
  const cellKey = (x: number, y: number) => x + ":" + y;
  const seen = new Set<string>();
  const quantize = (value: number) => Math.round(value * 1000);
  for (const stamp of stamps) {
    if (!(Number.isFinite(stamp.xPct) && Number.isFinite(stamp.yPct) &&
          Number.isFinite(stamp.size) && stamp.size > 0)) continue;
    const cx = stamp.xPct * worldWidth;
    const cy = stamp.yPct * worldHeight;
    const halfW = stamp.size / 2, halfH = stamp.size / 4;
    const tileKey = [quantize(cx), quantize(cy), quantize(stamp.size)].join(":");
    if (seen.has(tileKey)) continue;
    seen.add(tileKey);
    const tile = { cx, cy, halfW, halfH };
    if (roundedCorners) waterTiles.push(tile);
    // A sparse world-space lookup keeps exposed-edge tests local even after
    // administrators paint hundreds of strokes across expanded park ground.
    for (let cellY = Math.floor((cy - halfH) / cellSize); cellY <= Math.floor((cy + halfH) / cellSize); cellY++) {
      for (let cellX = Math.floor((cx - halfW) / cellSize); cellX <= Math.floor((cx + halfW) / cellSize); cellX++) {
        const key = cellKey(cellX, cellY);
        const bin = tilesByCell.get(key);
        if (bin) bin.push(tile); else tilesByCell.set(key, [tile]);
      }
    }
    const points = diamondPoints(cx, cy, halfW, halfH);
    for (let i = 0; i < 4; i++) {
      const [ax, ay] = points[i], [bx, by] = points[(i + 1) % 4];
      const a = quantize(ax) + ":" + quantize(ay);
      const b = quantize(bx) + ":" + quantize(by);
      const key = a < b ? a + "|" + b : b + "|" + a;
      const previous = edges.get(key);
      if (previous) previous.count += 1;
      else {
        const midpointX = (ax + bx) / 2, midpointY = (ay + by) / 2;
        const inwardX = cx - midpointX, inwardY = cy - midpointY;
        const normalLength = Math.hypot(inwardX, inwardY) || 1;
        edges.set(key, { edge: { ax, ay, bx, by, cx, cy, size: stamp.size,
          inwardX: inwardX / normalLength, inwardY: inwardY / normalLength }, count: 1 });
      }
    }
  }
  const exposed: DirtExposedEdge[] = [];
  for (const { edge, count } of edges.values()) {
    if (count !== 1) continue;
    const { ax, ay, bx, by, cx, cy, size } = edge;
    if (visible && (Math.max(ax, bx) < visible.left - 16 || Math.min(ax, bx) > visible.right + 16 ||
        Math.max(ay, by) < visible.top - 16 || Math.min(ay, by) > visible.bottom + 16)) continue;
    const { inwardX, inwardY } = edge;
    // A legacy offset stamp can overlap only *part* of a diamond side.
    // Sample short spans and fade its exposed pieces; a full shared side
    // above has already been removed from consideration.
    const segments = 6;
    let openedAt = -1;
    for (let span = 0; span <= segments; span++) {
      let covered = span === segments;
      if (!covered) {
        const t = (span + 0.5) / segments;
        const outerX = ax + (bx - ax) * t - inwardX * 2;
        const outerY = ay + (by - ay) * t - inwardY * 2;
        const candidates = tilesByCell.get(cellKey(Math.floor(outerX / cellSize), Math.floor(outerY / cellSize))) ?? [];
        covered = candidates.some(tile => {
          if (tile.cx === cx && tile.cy === cy && tile.halfW * 2 === size) return false;
          return Math.abs(outerX - tile.cx) / tile.halfW +
            Math.abs(outerY - tile.cy) / tile.halfH < 1 - 1e-5;
        });
      }
      if (!covered && openedAt === -1) openedAt = span;
      if (covered && openedAt !== -1) {
        const t0 = openedAt / segments, t1 = span / segments;
        exposed.push({
          ...edge,
          ax: ax + (bx - ax) * t0, ay: ay + (by - ay) * t0,
          bx: ax + (bx - ax) * t1, by: ay + (by - ay) * t1,
        });
        openedAt = -1;
      }
    }
  }
  if (!roundedCorners) return exposed;

  const curved: DirtExposedEdge[] = [];
  for (const tile of waterTiles) {
    const { cx, cy, halfW, halfH } = tile;
    const points = diamondPoints(cx, cy, halfW, halfH);
    const rx = halfW * WATER_CORNER_FRACTION + .002;
    const ry = halfH * WATER_CORNER_FRACTION + .002;
    for (let i = 0; i < 4; i++) {
      const vertex = points[i];
      const [vx, vy] = vertex;
      let joined = false;
      // Test intersection with the entire possible cutaway, conservatively
      // including close or differently sized neighboring diamonds.
      for (let y = Math.floor((vy - ry) / cellSize); !joined && y <= Math.floor((vy + ry) / cellSize); y++) {
        for (let x = Math.floor((vx - rx) / cellSize); !joined && x <= Math.floor((vx + rx) / cellSize); x++) {
          joined = (tilesByCell.get(cellKey(x, y)) ?? []).some(other => other !== tile &&
            Math.max(0, Math.abs(vx - other.cx) - rx) / other.halfW +
            Math.max(0, Math.abs(vy - other.cy) - ry) / other.halfH <= 1 + 1e-5);
        }
      }
      if (joined) continue;
      roundedCorners.add(pointKey(vx, vy));
      const start = towards(vertex, points[(i + 3) % 4], WATER_CORNER_FRACTION);
      const end = towards(vertex, points[(i + 1) % 4], WATER_CORNER_FRACTION);
      // Follow the same quadratic curve with short feathering spans.
      let a = start;
      for (let j = 1; j <= 4; j++) {
        const t = j / 4;
        const b = towards(towards(start, vertex, t), towards(vertex, end, t), t);
        const nx = cx - (a[0] + b[0]) / 2, ny = cy - (a[1] + b[1]) / 2;
        const length = Math.hypot(nx, ny) || 1;
        curved.push({ ax: a[0], ay: a[1], bx: b[0], by: b[1], cx, cy, size: halfW * 2,
          inwardX: nx / length, inwardY: ny / length });
        a = b;
      }
    }
  }
  for (const edge of exposed) {
    const a: Point = [edge.ax, edge.ay], b: Point = [edge.bx, edge.by];
    const length = Math.hypot(edge.bx - edge.ax, edge.by - edge.ay);
    const trim = edge.size * Math.sqrt(5) / 4 * WATER_CORNER_FRACTION;
    const start = roundedCorners.has(pointKey(...a)) ? trim : 0;
    const end = roundedCorners.has(pointKey(...b)) ? trim : 0;
    if (length <= start + end) continue;
    const [ax, ay] = towards(a, b, start / length);
    const [bx, by] = towards(b, a, end / length);
    curved.push({ ...edge, ax, ay, bx, by });
  }
  return curved;
}

/**
 * One camera-aligned visual canvas; there is no second game stage or placement
 * surface. Viewport-sized backing pixels avoid enormous canvases on level 4.
 * Organic washes and restrained 2:1 diamond highlights create a painterly,
 * isometric-inspired ground, not a new projection of gameplay coordinates.
 */
export default function PetParkTerrain(view: ParkTerrainViewport & {
  groundTheme?: ParkGroundTheme;
  /** Optional world-only appearance override; omitted for all Pet Park scenes. */
  groundPalette?: ParkGroundPalette;
  dirtPatches?: readonly ParkDirtPatch[];
  stonePatches?: readonly ParkDirtPatch[];
  waterPatches?: readonly ParkDirtPatch[];
  waterStyle?: ParkWaterStyle;
  /** Water illumination is authored terrain art, not a scene-mask hole. */
  waterNightStrength?: number;
  /** Published worlds reuse static ground rasters. Editors keep the direct
   * paint path so live brush strokes are never cached. */
  cacheRasterTiles?: boolean;
  suspended?: boolean;
  rasterPixelRatioCap?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hasWater = !!view.waterPatches?.length;
  const waterStyle = view.waterStyle ?? "teal";
  const [loadedWater, setLoadedWater] = useState<{ style: ParkWaterStyle; image: HTMLImageElement }>();
  const waterTexture = loadedWater?.style === waterStyle ? loadedWater.image : undefined;
  const [failedWaterStyle, setFailedWaterStyle] = useState<ParkWaterStyle>();
  useEffect(() => {
    if (!hasWater) return;
    const image = parkWaterImage(waterStyle);
    const ready = () => setLoadedWater({ style: waterStyle, image });
    const failed = () => setFailedWaterStyle(waterStyle);
    if (image.complete) { if (image.naturalWidth) ready(); else failed(); return; }
    image.addEventListener("load", ready);
    image.addEventListener("error", failed);
    return () => { image.removeEventListener("load", ready); image.removeEventListener("error", failed); };
  }, [hasWater, waterStyle]);
  const rasterCache = useRef({ scale: 0, ratio: 0, tiles: new Map<string, HTMLCanvasElement>(), speculative: new Set<string>() });
  const clearRasterCache = () => {
    // Explicitly release backing stores instead of leaving WebKit to retain
    // abandoned large canvases until an unpredictable garbage collection.
    for (const tile of rasterCache.current.tiles.values()) tile.width = tile.height = 1;
    rasterCache.current.tiles.clear();
    rasterCache.current.speculative.clear();
  };
  useEffect(() => () => clearRasterCache(), []);
  // Camera movement used to re-run all watercolor and connected-path loops
  // on *every pinch frame*. Keep the last raster and reproject it with a cheap
  // GPU transform during gestures; repaint at full resolution once the camera
  // settles. The modest overscan keeps the viewport covered while moving.
  const painted = useRef<null | {
    view: ParkTerrainViewport & { groundTheme?: ParkGroundTheme; groundPalette?: ParkGroundPalette;
      dirtPatches?: readonly ParkDirtPatch[]; stonePatches?: readonly ParkDirtPatch[];
      waterPatches?: readonly ParkDirtPatch[]; waterStyle?: ParkWaterStyle; cacheRasterTiles?: boolean; rasterPixelRatioCap?: number };
    marginX: number; marginY: number; waterTexture?: HTMLImageElement;
  }>(null);
  // The exposed path edges depend only on saved stamps and world geometry.
  // Reuse them when the camera outruns its raster overscan; rebuilding the
  // adjacency map for every repaint is particularly expensive in dense maps.
  const dirtEdges = useMemo(() => exposedDirtEdges(view.dirtPatches ?? [], view.worldWidth, view.worldHeight),
    [view.dirtPatches, view.worldWidth, view.worldHeight]);
  const stoneEdges = useMemo(() => exposedDirtEdges(view.stonePatches ?? [], view.worldWidth, view.worldHeight),
    [view.stonePatches, view.worldWidth, view.worldHeight]);
  const waterGeometry = useMemo(() => waterPathGeometry(view.waterPatches ?? [], view.worldWidth, view.worldHeight),
    [view.waterPatches, view.worldWidth, view.worldHeight]);
  const rasterRegions = useMemo(() => {
    if (!view.cacheRasterTiles) return;
    const stamps = (patches: readonly ParkDirtPatch[] = []) => terrainRegionIndex(patches, p => {
      const { x, y, width, height } = dirtPatchWorldRect(p, view.worldWidth, view.worldHeight);
      return { left: x, top: y, right: x + width, bottom: y + height };
    });
    const banks = (edges: readonly DirtExposedEdge[]) => terrainRegionIndex(edges, e => ({
      left: Math.min(e.ax, e.bx) - 16, right: Math.max(e.ax, e.bx) + 16,
      top: Math.min(e.ay, e.by) - 16, bottom: Math.max(e.ay, e.by) + 16,
    }));
    return { dirt: stamps(view.dirtPatches), stone: stamps(view.stonePatches), water: stamps(view.waterPatches),
      dirtEdges: banks(dirtEdges), stoneEdges: banks(stoneEdges), waterEdges: banks(waterGeometry.edges) };
  }, [view.cacheRasterTiles, view.worldWidth, view.worldHeight, view.dirtPatches, view.stonePatches,
    view.waterPatches, dirtEdges, stoneEdges, waterGeometry]);
  const surfaceTiles = useMemo(() => waterSurfaceTiles(view.waterPatches ?? [], view.worldWidth, view.worldHeight, waterGeometry),
    [view.waterPatches, view.worldWidth, view.worldHeight, waterGeometry]);
  const querySurfaceTiles = useMemo(() => terrainRegionIndex(surfaceTiles, waterTileBounds), [surfaceTiles]);
  const queryShoreEdges = useMemo(() => terrainRegionIndex(pondShoreEdges(surfaceTiles, waterGeometry), shoreEdgeBounds),
    [surfaceTiles, waterGeometry]);
  // Reproject the existing bitmap in the same commit as the artwork layer.
  // A passive effect could leave terrain and scenery one displayed frame apart.
  // New raster generation still uses the existing overscan/idle schedule.
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || view.suspended || view.viewportWidth < 2 || view.viewportHeight < 2) return;
    const marginX = view.viewportWidth * 0.18;
    const marginY = view.viewportHeight * 0.18;
    const expanded: typeof view = {
      ...view,
      viewportWidth: view.viewportWidth + 2 * marginX,
      viewportHeight: view.viewportHeight + 2 * marginY,
      panX: view.panX + marginX,
      panY: view.panY + marginY,
    };
    let frame: number | undefined;
    let timer: number | undefined;
    let warmWork: number|undefined;
    const drawRaster = (ctx: CanvasRenderingContext2D, rasterView: typeof view, ratio: number) => {
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      paintTerrain(ctx, rasterView);
      const theme = view.groundTheme ?? "grass";
      const bounds = parkVisibleTerrainBounds(rasterView);
      if (view.dirtPatches?.length) paintConnectedPaths(ctx, rasterView, rasterRegions?.dirt(bounds) ?? view.dirtPatches,
        "dirt_path", theme, view.groundPalette, rasterRegions?.dirtEdges(bounds) ?? dirtEdges);
      if (view.stonePatches?.length) paintConnectedPaths(ctx, rasterView, rasterRegions?.stone(bounds) ?? view.stonePatches,
        "stone_path", theme, view.groundPalette, rasterRegions?.stoneEdges(bounds) ?? stoneEdges);
      if (view.waterPatches?.length) paintConnectedPaths(ctx, rasterView, rasterRegions?.water(bounds) ?? view.waterPatches,
        "water_path", theme, view.groundPalette, rasterRegions?.waterEdges(bounds) ?? waterGeometry.edges, waterTexture, waterStyle, waterGeometry);
    };
    const makeTile = (position:{x:number;y:number},ratio:number) => {
      const tileSize=PARK_TERRAIN_TILE_PIXELS,gutter=PARK_TERRAIN_TILE_GUTTER;
      const tile=document.createElement("canvas");
      tile.width=tile.height=tileSize+2*gutter;
      const ctx=tile.getContext("2d",{alpha:false});
      if(!ctx){tile.width=tile.height=1;return;}
      drawRaster(ctx,{...view,viewportWidth:tile.width/ratio,viewportHeight:tile.height/ratio,
        panX:-(position.x-gutter)/ratio,panY:-(position.y-gutter)/ratio},ratio);
      return tile;
    };
    const warmAdjacent = () => {
      if(!view.cacheRasterTiles||warmWork!==undefined||typeof window.requestIdleCallback!=="function"||!previous||staticChanged)return;
      // Without an idle budget (older mobile WebKit), avoid optional
      // synchronous painting entirely instead of interrupting a gesture.
      const dx=previous.view.panX-view.panX,dy=previous.view.panY-view.panY;
      if(Math.hypot(dx,dy)<1)return;
      const cache=rasterCache.current,ratio=cache.ratio;
      if(!ratio||cache.scale!==view.scale||!cache.tiles.size)return;
      const width=Math.ceil(expanded.viewportWidth*ratio),height=Math.ceil(expanded.viewportHeight*ratio);
      const originX=Math.round(-expanded.panX*ratio),originY=Math.round(-expanded.panY*ratio);
      const visible=parkTerrainRasterTileWindow(originX,originY,width,height);
      // Don't consume memory on a screen which already requires the full
      // bounded cache. Reserve every actual painted tile first.
      if(visible.length>=PARK_TERRAIN_TILE_LIMIT)return;
      const candidates=parkTerrainWarmTileWindow(originX,originY,width,height,
        dx,dy);
      const wanted=candidates.slice(0,Math.min(4,PARK_TERRAIN_TILE_LIMIT-visible.length));
      const needed=wanted.filter(p=>!cache.tiles.has(p.x+":"+p.y));
      const schedule = () => {
        if(!needed.length||cache.tiles.size>=PARK_TERRAIN_TILE_LIMIT)return;
        const run=(deadline?:IdleDeadline)=>{
          warmWork=undefined;
          if(deadline&&deadline.timeRemaining()<10){schedule();return;}
          const p=needed.shift()!,key=p.x+":"+p.y;
          if(!cache.tiles.has(key)){
            // Speculative tiles must never evict real previously visited
            // terrain. Only fill spare slots; real paints reclaim these first.
            if(cache.tiles.size>=PARK_TERRAIN_TILE_LIMIT)return;
            const tile=makeTile(p,ratio);
            if(tile){cache.tiles.set(key,tile);cache.speculative.add(key);}
          }
          schedule();
        };
        // Optional warm work never gets a forced animation-frame deadline.
        warmWork=window.requestIdleCallback(run);
      };
      schedule();
    };
    const paint = () => {
      const ctx = canvas.getContext("2d", { alpha: false });
      if (!ctx) return;
      // Keep raster size bounded on large tablets and high-DPI phones.
      const ratio = Math.min(window.devicePixelRatio || 1, view.rasterPixelRatioCap ?? 1.5);
      const width = Math.max(1, Math.ceil(expanded.viewportWidth * ratio));
      const height = Math.max(1, Math.ceil(expanded.viewportHeight * ratio));
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      canvas.style.left = -marginX + "px";
      canvas.style.top = -marginY + "px";
      canvas.style.width = expanded.viewportWidth + "px";
      canvas.style.height = expanded.viewportHeight + "px";
      canvas.style.transform = "";
      canvas.dataset.parkCameraPreview = "false";
      canvas.dataset.parkWaterTexture = waterTexture ? "ready" : "fallback";
      const cache = rasterCache.current;
      if (staticChanged || cache.scale !== view.scale || cache.ratio !== ratio || !view.cacheRasterTiles) {
        clearRasterCache();
        cache.scale = view.scale;
        cache.ratio = ratio;
      }
      // A pinch changes the scale continuously. Keep the existing direct
      // raster/preview path until scale stabilizes instead of filling a cache
      // with short-lived zoom variants.
      const originX = Math.round(-expanded.panX * ratio);
      const originY = Math.round(-expanded.panY * ratio);
      const tiles = view.cacheRasterTiles ? parkTerrainRasterTileWindow(originX, originY, width, height) : [];
      const useTiles = view.cacheRasterTiles && tiles.length <= PARK_TERRAIN_TILE_LIMIT &&
        (!previous || previous.view.scale === view.scale);
      if (!useTiles) {
        clearRasterCache();
        drawRaster(ctx, expanded, ratio);
        painted.current = { view, marginX, marginY, waterTexture };
        delete canvas.dataset.parkTerrainTileHits;
        delete canvas.dataset.parkTerrainTileMisses;
        return;
      }

      const tileSize = PARK_TERRAIN_TILE_PIXELS, gutter = PARK_TERRAIN_TILE_GUTTER;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const visibleKeys = new Set(tiles.map(position => position.x + ":" + position.y));
      let hits = 0, misses = 0;
      for (const position of tiles) {
        const key = position.x + ":" + position.y;
        let tile = cache.tiles.get(key);
        if (tile) {
          hits++;
          // Refresh the LRU order without replacing the raster.
          cache.tiles.delete(key);
        } else {
          misses++;
          tile = makeTile(position,ratio);
          if (!tile) {
            // A constrained browser may refuse another canvas. Fall back to
            // the original renderer rather than exposing an incomplete map.
            clearRasterCache();
            delete canvas.dataset.parkTerrainTileHits;
            delete canvas.dataset.parkTerrainTileMisses;
            drawRaster(ctx, expanded, ratio);
            painted.current = { view, marginX, marginY, waterTexture };
            return;
          }
        }
        cache.tiles.set(key, tile);
        cache.speculative.delete(key);
        ctx.drawImage(tile, gutter, gutter, tileSize, tileSize,
          position.x - originX, position.y - originY, tileSize, tileSize);
        if (cache.tiles.size > PARK_TERRAIN_TILE_LIMIT) {
          const oldest = [...cache.speculative].find(key => !visibleKeys.has(key)) ??
            [...cache.tiles.keys()].find(key => !visibleKeys.has(key));
          if (oldest !== undefined) {
            const discarded = cache.tiles.get(oldest)!;
            discarded.width = discarded.height = 1;
            cache.tiles.delete(oldest);
            cache.speculative.delete(oldest);
          }
        }
      }
      // The backing-pixel origin is snapped only for raster copying. Apply
      // the subpixel remainder to the canvas, never to authored coordinates.
      const rasterView = { ...view, panX: -originX / ratio - marginX, panY: -originY / ratio - marginY };
      canvas.style.transformOrigin = "0 0";
      canvas.style.transform = `translate(${view.panX - rasterView.panX}px, ${view.panY - rasterView.panY}px)`;
      canvas.dataset.parkTerrainTileHits = String(hits);
      canvas.dataset.parkTerrainTileMisses = String(misses);
      painted.current = { view: rasterView, marginX, marginY, waterTexture };
      warmAdjacent();
    };
    const previous = painted.current;
    const staticChanged = !previous ||
      previous.waterTexture !== waterTexture ||
      previous.view.viewportWidth !== view.viewportWidth ||
      previous.view.viewportHeight !== view.viewportHeight ||
      previous.view.worldWidth !== view.worldWidth ||
      previous.view.worldHeight !== view.worldHeight ||
      previous.view.groundTheme !== view.groundTheme ||
      previous.view.groundPalette !== view.groundPalette ||
      previous.view.waterStyle !== view.waterStyle ||
      previous.view.rasterPixelRatioCap !== view.rasterPixelRatioCap ||
      previous.view.dirtPatches !== view.dirtPatches ||
      previous.view.stonePatches !== view.stonePatches ||
      previous.view.waterPatches !== view.waterPatches ||
      previous.view.cacheRasterTiles !== view.cacheRasterTiles;
    if (staticChanged) {
      // Persisted art / map geometry changes always draw immediately.
      frame = window.requestAnimationFrame(paint);
    } else {
      const { ratio, dx, dy } = parkTerrainPreviewTransform(
        previous.view, view, previous.marginX, previous.marginY);
      if (!parkTerrainPreviewCoversViewport(previous.view, view,
        view.viewportWidth, view.viewportHeight, previous.marginX, previous.marginY)) {
        // Overscan was exhausted by a long/fast pan (or zoom-out). The
        // old bitmap would leave an obvious rectangular green/dark gap.
        // Immediately repaint camera-visible world art instead of waiting
        // for the 110ms idle debounce, which is continuously reset by drag.
        paint();
      } else if (Math.abs(dx) < .1 && Math.abs(dy) < .1 && Math.abs(ratio - 1) < .0001) {
        canvas.style.transform = `translate(${dx}px, ${dy}px)`;
        canvas.dataset.parkCameraPreview = "false";
      } else {
        canvas.style.transformOrigin = "0 0";
        canvas.style.transform = `translate(${dx}px, ${dy}px) scale(${ratio})`;
        canvas.dataset.parkCameraPreview = "true";
        // At the same zoom a translated world raster is already exact.
        // Published worlds used to repaint/copy all terrain tiles after
        // every small camera commit (110ms later, mid-walk). Retain that
        // bitmap until overscan runs out; rebuild at settled zoom only.
        // Editor/Park rendering retains its existing debounce.
        if(view.cacheRasterTiles && Math.abs(ratio-1)<.0001) warmAdjacent();
        if (!view.cacheRasterTiles || Math.abs(ratio - 1) >= .0001) {
          timer = window.setTimeout(() => {
            frame = window.requestAnimationFrame(paint);
          }, 110);
        }
      }
    }
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      if (frame !== undefined) window.cancelAnimationFrame(frame);
      if(warmWork!==undefined)window.cancelIdleCallback(warmWork);
    };
  }, [view.viewportWidth, view.viewportHeight, view.worldWidth, view.worldHeight,
      view.scale, view.panX, view.panY, view.suspended, view.dirtPatches, view.stonePatches,
      view.waterPatches, view.groundTheme, view.groundPalette, view.cacheRasterTiles, view.rasterPixelRatioCap, rasterRegions, dirtEdges, stoneEdges, waterGeometry, waterTexture, waterStyle]);

  return <><canvas ref={canvasRef} aria-hidden="true" data-testid="pet-park-painterly-terrain"
    data-entry-water-ready={!hasWater || !!waterTexture || failedWaterStyle === waterStyle}
    className="pointer-events-none absolute" style={{ backgroundColor: (view.groundPalette ?? PARK_GROUND_PALETTES[view.groundTheme ?? "grass"]).base }} />
    {!view.suspended && waterTexture && surfaceTiles.length > 0 && <WaterSurface view={view} queryTiles={querySurfaceTiles} queryShore={queryShoreEdges}
      image={waterTexture} nightStrength={view.waterNightStrength ?? 0} waterStyle={waterStyle}/>}
  </>;
}

function paintTerrain(ctx: CanvasRenderingContext2D, view: ParkTerrainViewport & {
  groundTheme?: ParkGroundTheme; groundPalette?: ParkGroundPalette;
}) {
  const palette = view.groundPalette ?? PARK_GROUND_PALETTES[view.groundTheme ?? "grass"];
  const bounds = parkVisibleTerrainBounds(view);
  ctx.clearRect(0, 0, view.viewportWidth, view.viewportHeight);
  ctx.fillStyle = palette.base;
  ctx.fillRect(0, 0, view.viewportWidth, view.viewportHeight);
  if (bounds.left >= bounds.right || bounds.top >= bounds.bottom) return;

  ctx.save();
  ctx.translate(view.panX, view.panY);
  ctx.scale(view.scale, view.scale);
  ctx.beginPath();
  ctx.rect(0, 0, view.worldWidth, view.worldHeight);
  ctx.clip();

  const eachCell = (stepX: number, stepY: number, pad: number, visit: (x: number, y: number) => void) => {
    const window = parkTerrainCellWindow(bounds, stepX, stepY, pad);
    for (let y = window.minY; y <= window.maxY; y++) {
      for (let x = window.minX; x <= window.maxX; x++) visit(x, y);
    }
  };

  // World-anchored watercolor washes: soft irregular scales instead of the
  // previous four repeating CSS gradient tiles and their visible pattern.
  eachCell(380, 330, 2, (x, y) => {
    const cx = (x + 0.22 + parkTerrainNoise(x, y, 1) * 0.55) * 380;
    const cy = (y + 0.19 + parkTerrainNoise(x, y, 2) * 0.58) * 330;
    const rx = 180 + parkTerrainNoise(x, y, 3) * 170;
    const ry = 95 + parkTerrainNoise(x, y, 4) * 120;
    const warm = parkTerrainNoise(x, y, 5) > 0.5;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.35 + parkTerrainNoise(x, y, 6) * 0.45);
    ctx.scale(rx, ry);
    const wash = ctx.createRadialGradient(0, 0, 0.06, 0, 0, 1);
    wash.addColorStop(0, warm ? palette.washLight : palette.washDark);
    wash.addColorStop(0.55, warm ? palette.washLightMid : palette.washDarkMid);
    wash.addColorStop(1, `rgba(${palette.rgb.join(",")},0)`);
    ctx.fillStyle = wash;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  // An occasional softened 2:1 diagonal facet suggests an angled ground plane
  // without drawing a continuous checkerboard or imposing an isometric grid.
  eachCell(144, 36, 2, (col, row) => {
    const rand = parkTerrainNoise(col, row, 11);
    if (rand < 0.77) return;
    const cx = (col + ((row & 1) ? 0.5 : 0)) * 144;
    const cy = row * 36;
    ctx.fillStyle = rand > 0.91 ? palette.facetLight : palette.facetDark;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 36);
    ctx.lineTo(cx + 72, cy);
    ctx.lineTo(cx, cy + 36);
    ctx.lineTo(cx - 72, cy);
    ctx.closePath();
    ctx.fill();
  });

  // Brush-shaped grass patches and diagonal dabs use distinct coordinates
  // for every world cell; zooming and expanding never reseed the terrain.
  eachCell(120, 112, 1, (col, row) => {
    const seed = parkTerrainNoise(col, row, 12);
    const x = (col + 0.1 + parkTerrainNoise(col, row, 13) * 0.8) * 120;
    const y = (row + 0.1 + parkTerrainNoise(col, row, 14) * 0.8) * 112;
    const length = 15 + seed * 27;
    ctx.fillStyle = seed > 0.55 ? palette.patchLight : palette.patchDark;
    ctx.beginPath();
    ctx.ellipse(x, y, length, 5 + seed * 6, -0.45, 0, Math.PI * 2);
    ctx.fill();
  });

  // Fine grass is made of short angled strokes, not repeated square textures.
  eachCell(55, 57, 1, (col, row) => {
    const seed = parkTerrainNoise(col, row, 21);
    if (seed < 0.23) return;
    const x = (col + 0.1 + parkTerrainNoise(col, row, 22) * 0.8) * 55;
    const y = (row + 0.1 + parkTerrainNoise(col, row, 23) * 0.8) * 57;
    const length = 3 + parkTerrainNoise(col, row, 24) * 7;
    ctx.lineCap = "round";
    ctx.lineWidth = 1.1 + seed * 0.8;
    ctx.strokeStyle = seed > 0.52 ? palette.strokeLight : palette.strokeDark;
    ctx.beginPath();
    ctx.moveTo(x - 3, y + 2);
    ctx.quadraticCurveTo(x - 1, y - length * 0.5, x + 3, y - length);
    ctx.moveTo(x + 1, y + 2);
    ctx.quadraticCurveTo(x + 4, y - length * 0.3, x + 8, y - length * 0.7);
    ctx.stroke();
  });

  ctx.restore();
}

/**
 * Dirt stamps form ONE path in the existing viewport canvas. Their rectangles
 * are filled once and the world-space grain is clipped to their union. Painting
 * the old translucent DOM stamps separately caused the stacked oval artifacts.
 * No new stage, stored stroke format, asset URL or hit-testing layer is needed.
 */
export function paintDirtPaths(ctx: CanvasRenderingContext2D, view: ParkTerrainViewport,
  stamps: readonly ParkDirtPatch[], groundTheme: ParkGroundTheme = "grass", groundPalette?: ParkGroundPalette) {
  return paintConnectedPaths(ctx, view, stamps, "dirt_path", groundTheme, groundPalette);
}

export type ParkConnectedPathKind = "dirt_path" | "stone_path" | "water_path";
/** Unified path fill, clipping, world grain, and exposed-edge feathering.
 * All materials use the identical 2:1 snapped diamond union, never separate
 * translucent DOM tiles or an additional map interaction layer. */
export function paintConnectedPaths(ctx: CanvasRenderingContext2D, view: ParkTerrainViewport,
  stamps: readonly ParkDirtPatch[], kind: ParkConnectedPathKind, groundTheme: ParkGroundTheme = "grass", groundPalette?: ParkGroundPalette,
  cachedEdges?: readonly DirtExposedEdge[], waterTexture?: HTMLImageElement,
  waterStyle: ParkWaterStyle = "teal", cachedWaterGeometry?: WaterGeometry) {
  const waterGeometry = kind === "water_path"
    ? cachedWaterGeometry ?? waterPathGeometry(stamps, view.worldWidth, view.worldHeight)
    : undefined;
  const waterAppearance = PARK_WATER_APPEARANCE[waterStyle];
  const visible = parkVisibleTerrainBounds(view);
  if (visible.left >= visible.right || visible.top >= visible.bottom) return;

  ctx.save();
  ctx.translate(view.panX, view.panY);
  ctx.scale(view.scale, view.scale);
  ctx.beginPath();
  ctx.rect(0, 0, view.worldWidth, view.worldHeight);
  ctx.clip();

  ctx.beginPath();
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  let count = 0;
  for (const patch of stamps) {
    if (!Number.isFinite(patch.size) || patch.size <= 0) continue;
    const rect = dirtPatchWorldRect(patch, view.worldWidth, view.worldHeight);
    if (rect.x > visible.right || rect.x + rect.width < visible.left ||
        rect.y > visible.bottom || rect.y + rect.height < visible.top) continue;
    if (waterGeometry) {
      const points = diamondPoints(patch.xPct * view.worldWidth, patch.yPct * view.worldHeight, patch.size / 2, patch.size / 4);
      traceWaterDiamond(ctx, points, waterGeometry);
    } else {
      ctx.moveTo(rect.x + rect.width / 2, rect.y);
      ctx.lineTo(rect.x + rect.width, rect.y + rect.height / 2);
      ctx.lineTo(rect.x + rect.width / 2, rect.y + rect.height);
      ctx.lineTo(rect.x, rect.y + rect.height / 2);
      ctx.closePath();
    }
    left = Math.min(left, rect.x);
    top = Math.min(top, rect.y);
    right = Math.max(right, rect.x + rect.width);
    bottom = Math.max(bottom, rect.y + rect.height);
    count++;
  }
  if (!count) { ctx.restore(); return; }

  // One opaque, softly shadowed fill means overlapping tiles are seamless.
  // Adjacent stamps can overlap freely without dark or bright rings.
  ctx.fillStyle = kind === "dirt_path" ? "#624832" : kind === "stone_path" ? "#747671" : waterAppearance.base;
  ctx.shadowColor = kind === "water_path" ? waterAppearance.shadow : "rgba(32, 36, 21, .33)";
  ctx.shadowBlur = 6;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.clip();

  // Grain is sampled in WORLD space; panning, zooming and expanding ground
  // never change the texture's origin or reveal per-stamp seams.
  const grainBounds = {
    left: Math.max(visible.left, left), top: Math.max(visible.top, top),
    right: Math.min(visible.right, right), bottom: Math.min(visible.bottom, bottom),
  };
  if (kind === "water_path") {
    // A single seamless static texture covers the entire clipped union. The
    // repeated pattern is anchored at world (0,0), never at a stamp or camera.
    const pattern = waterTexture ? ctx.createPattern(waterTexture, "repeat") : null;
    if (pattern) {
      ctx.fillStyle = pattern;
      ctx.fillRect(grainBounds.left, grainBounds.top,
        grainBounds.right - grainBounds.left, grainBounds.bottom - grainBounds.top);
    }
  } else {
    const cellSize = kind === "stone_path" ? 34 : 29;
    const rowSize = kind === "stone_path" ? 30 : 25;
    const grain = parkTerrainCellWindow(grainBounds, cellSize, rowSize, 1);
    for (let row = grain.minY; row <= grain.maxY; row++) {
      for (let col = grain.minX; col <= grain.maxX; col++) {
        const tone = parkTerrainNoise(col, row, 41);
        if (tone < (kind === "dirt_path" ? 0.18 : 0.11)) continue;
        const x = (col + 0.15 + parkTerrainNoise(col, row, 42) * 0.7) * cellSize;
        const y = (row + 0.12 + parkTerrainNoise(col, row, 43) * 0.7) * rowSize;
        const size = 2 + parkTerrainNoise(col, row, 44) * 9;
        if (kind === "dirt_path") {
          ctx.fillStyle = tone > 0.59 ? "rgba(171, 132, 88, .18)" : "rgba(37, 27, 21, .20)";
          ctx.beginPath();
          ctx.ellipse(x, y, size, Math.max(1, size * 0.33), -0.3, 0, Math.PI * 2);
          ctx.fill();
        } else if (kind === "stone_path") {
          // Irregular weathered slate, rounded corners, mineral flecks and
          // hairline grout; all marks are globally anchored across tile seams.
          const radius = 5 + tone * 10;
          ctx.fillStyle = tone > .58 ? "rgba(204,203,186,.20)" : "rgba(36,47,50,.21)";
          ctx.beginPath();
          ctx.moveTo(x - radius, y - radius * .32);
          ctx.lineTo(x - radius * .15, y - radius * .65);
          ctx.lineTo(x + radius, y - radius * .35);
          ctx.lineTo(x + radius * .76, y + radius * .55);
          ctx.lineTo(x - radius * .68, y + radius * .65);
          ctx.closePath();
          ctx.fill();
          if (tone > .70) {
            ctx.strokeStyle = "rgba(40,50,48,.24)";
            ctx.lineWidth = .7;
            ctx.beginPath();
            ctx.moveTo(x - radius * .63, y + radius * .38);
            ctx.lineTo(x + radius * .65, y - radius * .15);
            ctx.stroke();
          }
        }
      }
    }
  }
  // Narrow, uneven watercolor feathering on the union's EXPOSED edges.
  // The grass is already on this one opaque scene canvas, so a translucent
  // grass tint blends the outer few pixels without extra stages or any
  // per-tile alpha (which would create seams at adjoining diamonds).
  // All randomness is world-anchored: dragging or zooming never reshuffles it.
  const ground = groundPalette ?? PARK_GROUND_PALETTES[groundTheme];
  for (const edge of cachedEdges ?? waterGeometry?.edges ?? exposedDirtEdges(stamps, view.worldWidth, view.worldHeight, visible)) {
    if (Math.max(edge.ax, edge.bx) < visible.left - 16 || Math.min(edge.ax, edge.bx) > visible.right + 16 ||
        Math.max(edge.ay, edge.by) < visible.top - 16 || Math.min(edge.ay, edge.by) > visible.bottom + 16) continue;
    const dx = edge.bx - edge.ax, dy = edge.by - edge.ay;
    const segmentCount = Math.max(2, Math.ceil(Math.hypot(dx, dy) / 24));
    const seedX = Math.round(edge.ax * 5), seedY = Math.round(edge.ay * 5);
    const jitterAt = (i: number) => (parkTerrainNoise(seedX + i, seedY, 47) - 0.5) * 2.5;
    for (let i = 0; i < segmentCount; i++) {
      const t0 = i / segmentCount, t1 = (i + 1) / segmentCount;
      const jitter0 = jitterAt(i), jitter1 = jitterAt(i + 1);
      const x0 = edge.ax + dx * t0 - edge.inwardX * jitter0;
      const y0 = edge.ay + dy * t0 - edge.inwardY * jitter0;
      const x1 = edge.ax + dx * t1 - edge.inwardX * jitter1;
      const y1 = edge.ay + dy * t1 - edge.inwardY * jitter1;
      const variation = parkTerrainNoise(seedX + i, seedY, 49);
      const width = Math.min(8, edge.size * 0.055) * (0.65 + variation * 0.35);
      const alpha = (0.50 + parkTerrainNoise(seedX + i, seedY, 51) * 0.19).toFixed(3);
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
      const gradient = ctx.createLinearGradient(mx, my, mx + edge.inwardX * width, my + edge.inwardY * width);
      gradient.addColorStop(0, `rgba(${ground.rgb.join(",")},${alpha})`);
      gradient.addColorStop(0.46, `rgba(${ground.rgb.join(",")},.20)`);
      gradient.addColorStop(1, `rgba(${ground.rgb.join(",")},0)`);
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x1 + edge.inwardX * width, y1 + edge.inwardY * width);
      ctx.lineTo(x0 + edge.inwardX * width, y0 + edge.inwardY * width);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}
