import type { PlayerCharacterPart } from "@shared/playerCharacter";
import { clothingImageForFacing } from "@shared/playerCharacterClothing";
import type { AvatarClothingLayer } from "@/lib/playerAvatarWardrobe";
import { worldArtworkUrl } from "@shared/worlds/worldArtworkSize";
import { getAlphaBounds } from "@/lib/alphaBounds";

export type FacingArtworkJob = { url: string; geometry: boolean };
export type FacingArtworkPlan = readonly FacingArtworkJob[];

/** Only prepare artwork that changes at a turn. Shared sprites already stay
 * mounted; duplicate URLs (e.g. two sleeves) need just one decoder. */
export function worldFacingArtworkPlan(parts: readonly PlayerCharacterPart[], layers: readonly AvatarClothingLayer[]): FacingArtworkPlan {
  const jobs = new Map<string, boolean>();
  const add = (url: string | null | undefined, geometry = false) => {
    if (url) jobs.set(url, geometry || jobs.get(url) === true);
  };
  for (const part of parts) {
    if (!part.backImageUrl || part.backImageUrl === part.imageUrl) continue;
    const joint = part.partType === "head" || /^(left|right)_(arm|leg|foot)$/.test(part.partType);
    add(part.backImageUrl, joint); add(part.imageUrl, joint);
  }
  for (const { category, segments } of layers) for (const segment of segments) {
    const front = clothingImageForFacing(category, segment, false);
    const rear = clothingImageForFacing(category, segment, true);
    if (front !== rear) { add(rear); add(front); }
  }
  return [...jobs].map(([url, geometry]) => ({ url, geometry }));
}

/** Include the mounted front layers even when they have no server derivative
 * or alternate facing. Their geometry must be ready before the rig mounts. */
export function worldWalkArtworkPlan(parts: readonly PlayerCharacterPart[], layers: readonly AvatarClothingLayer[]) {
  const facing = worldFacingArtworkPlan(parts, layers);
  const jobs = new Map(facing.map(job => [job.url, job.geometry]));
  const variants = new Map<string, string>();
  const add = (url: string | null | undefined, geometry = false) => {
    if (!url) return;
    jobs.set(url, geometry || jobs.get(url) === true);
    const variant = worldArtworkUrl(url, 512);
    if (variant !== url) variants.set(url, variant);
  };
  for (const part of parts) add(part.imageUrl, part.partType === "head" || /^(left|right)_(arm|leg|foot)$/.test(part.partType));
  for (const { segments } of layers) for (const segment of segments) add(segment.imageUrl);
  for (const job of facing) add(job.url, job.geometry);
  return { plan: [...jobs].map(([url, geometry]) => ({ url, geometry })), variants, parts, layers };
}

/** Two decoders at a time instead of starting the entire outfit's full-size
 * raster decode in one animation frame. Keeps decoded alternate images alive
 * for the lifetime of this world rig, not in an unbounded global cache. */
export async function prepareWorldFacingArtwork<T>(plan: FacingArtworkPlan, signal: AbortSignal,
  load: (job: FacingArtworkJob, signal: AbortSignal) => Promise<T | null>): Promise<Map<string, T>> {
  const result = new Map<string, T>();
  let index = 0;
  const worker = async () => {
    while (!signal.aborted && index < plan.length) {
      const job = plan[index++];
      try {
        const image = await load(job, signal);
        if (image !== null && !signal.aborted) result.set(job.url, image);
      } catch { /* A missing optional rear sprite falls back to the front. */ }
    }
  };
  await Promise.all([worker(), worker()]);
  return result;
}

export async function decodeWorldFacingArtwork(job: FacingArtworkJob, signal: AbortSignal): Promise<HTMLImageElement | null> {
  if (signal.aborted) return null;
  const img = new Image();
  const loaded = await new Promise<boolean>(resolve => {
    const finish = (ok: boolean) => {
      window.clearTimeout(timer);
      img.onload = null; img.onerror = null;
      signal.removeEventListener("abort", abort);
      resolve(ok);
    };
    const abort = () => { img.removeAttribute("src"); finish(false); };
    const timer = window.setTimeout(abort, 12_000);
    signal.addEventListener("abort", abort, { once: true });
    img.onload = () => finish(img.naturalWidth > 0);
    img.onerror = () => finish(false);
    img.src = job.url;
    if (img.complete && img.naturalWidth > 0) finish(true);
  });
  if (!loaded || signal.aborted) return null;
  if (typeof img.decode === "function") {
    // WebKit can reject decode on an otherwise loaded SVG. A usable image
    // is still preferable to removing its sprite from the character.
    try { await img.decode(); } catch { if (!img.complete || !img.naturalWidth) return null; }
  }
  if (signal.aborted) return null;
  if (job.geometry) await getAlphaBounds(job.url, img);
  return signal.aborted ? null : img;
}
