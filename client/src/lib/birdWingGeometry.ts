import type { SceneryLayer } from "@shared/animatedInsects";

const SIZE = 64;
type Point = { x: number; y: number };
export type BirdWingGeometry = { pivot: Point; sweep: number };

/** Only infer a joint when the two full-canvas uploads still use the
 * default center. A deliberately positioned/edited joint always wins. */
export function canInferBirdWingHinge(up: SceneryLayer, down: SceneryLayer): boolean {
  return [up, down].every(layer =>
    !layer.jointEdited && !layer.jointParentId && layer.width >= .99 && layer.height >= .99 &&
    (layer.pivotX ?? .5) === .5 && (layer.pivotY ?? .5) === .5
  ) && Math.abs(up.x - down.x) < .005 && Math.abs(up.y - down.y) < .005 &&
    Math.abs(up.width - down.width) < .005 && Math.abs(up.height - down.height) < .005;
}

/** The shared opaque patch of two posed wings is normally their shoulder.
 * Estimate the joint and the signed half-stroke from this patch to each
 * frame's free feathers. Reject ambiguous/opaque/unaligned uploads rather
 * than guessing a large rotation around the wrong point. */
export function inferBirdWingGeometry(up: Uint8Array, down: Uint8Array, size: number, aspect: number): BirdWingGeometry | null {
  if (size < 2 || up.length !== size * size || down.length !== up.length || !Number.isFinite(aspect) || aspect <= 0) return null;
  let shared = 0, ux = 0, uy = 0, un = 0, dx = 0, dy = 0, dn = 0, hx = 0, hy = 0;
  for (let i = 0; i < up.length; i++) {
    const x = (i % size + .5) / size, y = (Math.floor(i / size) + .5) / size;
    if (up[i] && down[i]) { shared++; hx += x; hy += y; }
    else if (up[i]) { un++; ux += x; uy += y; }
    else if (down[i]) { dn++; dx += x; dy += y; }
  }
  if (shared < 3 || un < 8 || dn < 8 || shared > .65 * Math.min(un + shared, dn + shared)) return null;
  const pivot = { x: hx / shared, y: hy / shared };
  const u = { x: (ux / un - pivot.x) * aspect, y: uy / un - pivot.y };
  const d = { x: (dx / dn - pivot.x) * aspect, y: dy / dn - pivot.y };
  if (Math.hypot(u.x, u.y) < .035 || Math.hypot(d.x, d.y) < .035) return null;
  const delta = ((Math.atan2(u.y, u.x) - Math.atan2(d.y, d.x)) * 180 / Math.PI + 540) % 360 - 180;
  if (Math.abs(delta) < 12) return null;
  return { pivot, sweep: Math.max(-60, Math.min(60, delta / 2)) };
}

// Only decoded, already-rendered same-origin images are sampled. No extra
// requests, per-frame canvas reads or unbounded cache growth on mobile.
const masks = new Map<string, Uint8Array | null>();
const geometries = new Map<string, BirdWingGeometry | null>();
function remember<T>(map: Map<string, T>, key: string, value: T) {
  if (map.size >= 256) map.delete(map.keys().next().value!);
  map.set(key, value);
}
export function rememberBirdWingMask(key: string, image: HTMLImageElement) {
  if (masks.has(key)) return;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = SIZE;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx || !image.naturalWidth || !image.naturalHeight) return;
    ctx.drawImage(image, 0, 0, SIZE, SIZE);
    const rgba = ctx.getImageData(0, 0, SIZE, SIZE).data;
    const mask = new Uint8Array(SIZE * SIZE);
    for (let i = 0; i < mask.length; i++) mask[i] = rgba[i * 4 + 3] >= 64 ? 1 : 0;
    remember(masks, key, mask);
  } catch {
    remember(masks, key, null);
  }
}
export function getBirdWingGeometry(upKey: string, downKey: string, aspect: number): BirdWingGeometry | null | undefined {
  const key = JSON.stringify([upKey, downKey, aspect]);
  if (geometries.has(key)) return geometries.get(key);
  const up = masks.get(upKey), down = masks.get(downKey);
  if (up === undefined || down === undefined) return undefined;
  const result = up && down ? inferBirdWingGeometry(up, down, SIZE, aspect) : null;
  remember(geometries, key, result);
  return result;
}
