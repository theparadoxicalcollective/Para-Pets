/** Low-frequency scenery lighting should not allocate a device-pixel-ratio
 * sized surface on a phone. Cap the entire overscan backing canvas. */
export function worldOutdoorRasterBox(sceneWidth: number, sceneHeight: number, window: {x:number;y:number;width:number;height:number}) {
  const x = Math.max(0, window.x), y = Math.max(0, window.y);
  const width = Math.max(1, Math.min(sceneWidth, window.x + window.width) - x);
  const height = Math.max(1, Math.min(sceneHeight, window.y + window.height) - y);
  const resolution = Math.min(1, Math.sqrt(480_000 / (width * height)), 1024 / Math.max(width,height));
  return { x, y, width, height, pixelWidth:Math.max(1,Math.floor(width*resolution)), pixelHeight:Math.max(1,Math.floor(height*resolution)) };
}

type WaterTile = { xPct: number; yPct: number; size: number };
export const WORLD_WATER_GLOW_SPREAD = 12;

/** The light uses the authored terrain diamonds. A tile just outside the
 * raster can still cast light onto its bank inside the current window. */
export function worldWaterGlowDiamonds(tiles: readonly WaterTile[], sceneWidth: number, sceneHeight: number,
  scale: number, box: { x: number; y: number; width: number; height: number }) {
  const spread = WORLD_WATER_GLOW_SPREAD;
  return tiles.flatMap(tile => {
    const x = tile.xPct * sceneWidth, y = tile.yPct * sceneHeight;
    const rx = tile.size * scale / 2, ry = rx / 2;
    if (rx <= 0 || x + rx < box.x - spread || x - rx > box.x + box.width + spread ||
        y + ry < box.y - spread || y - ry > box.y + box.height + spread) return [];
    return [{ x, y, rx, ry }];
  });
}
