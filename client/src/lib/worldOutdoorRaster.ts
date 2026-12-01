/** Low-frequency scenery lighting should not allocate a device-pixel-ratio
 * sized surface on a phone. Cap the entire overscan backing canvas. */
export function worldOutdoorRasterBox(sceneWidth: number, sceneHeight: number, window: {x:number;y:number;width:number;height:number}) {
  const x = Math.max(0, window.x), y = Math.max(0, window.y);
  const width = Math.max(1, Math.min(sceneWidth, window.x + window.width) - x);
  const height = Math.max(1, Math.min(sceneHeight, window.y + window.height) - y);
  const resolution = Math.min(1, Math.sqrt(480_000 / (width * height)), 1024 / Math.max(width,height));
  return { x, y, width, height, pixelWidth:Math.max(1,Math.floor(width*resolution)), pixelHeight:Math.max(1,Math.floor(height*resolution)) };
}
