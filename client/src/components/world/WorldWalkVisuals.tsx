import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import PlayerCharacterRenderer, { type PlayerCharacterRendererProps } from "@/components/PlayerCharacterRenderer";
import { decodeWorldFacingArtwork, prepareWorldFacingArtwork, worldFacingArtworkPlan } from "@/lib/worldFacingArtwork";
import { worldArtworkUrl } from "@shared/worlds/worldArtworkSize";
import type { AvatarClothingLayer } from "@/lib/playerAvatarWardrobe";
import FloatingWalkJoystick from "@/components/FloatingWalkJoystick";
import { WORLD_ATTACK_COOLDOWN_MS, WORLD_ATTACK_MOTION_MS } from "@shared/worlds/worldExplorationCombat";
import type { WorldAttackArm } from "@/lib/worldWalkGait";
type Point = { x: number; y: number };
const EMPTY_LAYERS: readonly AvatarClothingLayer[] = [];
/** A prepared network image may be requested again when an <img> changes
 * direction (e.g. after the browser evicts its HTTP cache). Keep the small,
 * decoded artwork as a visit-local object URL instead. Both facing swaps and
 * renderer geometry use that same raster, without a second network request. */
async function decodeWalkSprite(job: {url:string;geometry:boolean}, source: string, signal: AbortSignal,
  own: Set<string>): Promise<HTMLImageElement | null> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener("abort", abort, {once:true});
  const timer = window.setTimeout(abort, 12_000);
  let objectUrl: string | undefined;
  try {
    if(signal.aborted) return null;
    const response = await fetch(source, {signal:controller.signal});
    if(!response.ok) return null;
    const blob = await response.blob();
    if(signal.aborted) return null;
    objectUrl = URL.createObjectURL(blob);
    const decoded = await decodeWorldFacingArtwork({...job,url:objectUrl},signal);
    if(decoded && !signal.aborted) {
      own.add(objectUrl);
      objectUrl = undefined;
      return decoded;
    }
    return null;
  } catch { return null; }
  finally {
    window.clearTimeout(timer);
    signal.removeEventListener("abort", abort);
    if(objectUrl) URL.revokeObjectURL(objectUrl);
  }
}
export type WorldWalkRigHandle = { setMoving: (moving: boolean) => void; setRearFacing: (rear: boolean) => void; playAttack: (arm: WorldAttackArm) => boolean };
/** Movement changes only this rig, never the terrain/scenery React tree. */
export const WorldWalkRig=forwardRef<WorldWalkRigHandle,PlayerCharacterRendererProps>(function WorldWalkRig(props,ref) {
  const [moving,setMoving]=useState(false);
  const [rearFacing,setRearFacing]=useState(false);
  const [attackArm,setAttackArm]=useState<WorldAttackArm|null>(null);
  const lastAttack=useRef(-Infinity);
  const attackTimer=useRef<number|null>(null);
  useImperativeHandle(ref,()=>({setMoving,setRearFacing,playAttack:arm=>{
    const now=performance.now();
    if(now-lastAttack.current<WORLD_ATTACK_COOLDOWN_MS)return false;
    lastAttack.current=now;
    setAttackArm(arm);
    if(attackTimer.current!==null)window.clearTimeout(attackTimer.current);
    attackTimer.current=window.setTimeout(()=>{attackTimer.current=null;setAttackArm(null);},WORLD_ATTACK_MOTION_MS);
    return true;
  }}),[]);
  useEffect(()=>()=>{if(attackTimer.current!==null)window.clearTimeout(attackTimer.current);},[]);
  const layers = props.clothingLayers ?? EMPTY_LAYERS;
  const artwork = useMemo(() => {
    // The avatar is only a small sprite in the published world. Unlike
    // home/wardrobe previews it never needs the full 1000px uploaded canvas.
    // Use the existing immutable derivatives, retaining all padding, alpha
    // and proportions. 512px covers the world rig even on high-DPI tablets.
    const facing = worldFacingArtworkPlan(props.parts, layers);
    const jobs = new Map(facing.map(job => [job.url, job.geometry]));
    const variants = new Map<string, string>();
    const add = (url: string | null | undefined, geometry = false) => {
      if (!url) return;
      const variant = worldArtworkUrl(url, 512);
      if (variant === url) return;
      variants.set(url, variant);
      jobs.set(url, geometry || jobs.get(url) === true);
    };
    for (const part of props.parts) add(part.imageUrl, part.partType === "head" || /^(left|right)_(arm|leg|foot)$/.test(part.partType));
    for (const {segments} of layers) for (const segment of segments) add(segment.imageUrl);
    // Only prefetch rear artwork that the facing rules can actually show.
    for (const job of facing) add(job.url, job.geometry);
    return { plan: [...jobs].map(([url, geometry]) => ({url, geometry})), variants, parts: props.parts, layers };
  }, [props.parts, layers]);
  const [prepared, setPrepared] = useState<{ artwork: typeof artwork; images: Map<string, HTMLImageElement>; objectUrls: Set<string> } | null>(null);
  const liveObjectUrls = useRef(new Set<string>());
  useEffect(() => () => {
    for(const url of liveObjectUrls.current) URL.revokeObjectURL(url);
    liveObjectUrls.current.clear();
  }, []);
  useEffect(() => () => {
    for(const url of prepared?.objectUrls ?? []) {
      URL.revokeObjectURL(url);
      liveObjectUrls.current.delete(url);
    }
  }, [prepared]);
  useEffect(() => {
    const controller = new AbortController();
    const objectUrls = new Set<string>();
    let published = false;
    void prepareWorldFacingArtwork(artwork.plan, controller.signal, async (job, signal) => {
      const variant = artwork.variants.get(job.url);
      // If an older server cannot serve a derivative, use the original
      // rather than losing a body part, garment or alternate direction.
      if (!variant) return decodeWorldFacingArtwork(job, signal);
      const copy = await decodeWalkSprite(job, variant, signal, objectUrls);
      return copy || (signal.aborted ? null : await decodeWalkSprite(job, job.url, signal, objectUrls));
    }).then(images => {
      if (!controller.signal.aborted) {
        for(const url of objectUrls) liveObjectUrls.current.add(url);
        published = true;
        setPrepared({ artwork, images, objectUrls });
      }
    });
    return () => {
      controller.abort();
      if (!published) for(const url of objectUrls) URL.revokeObjectURL(url);
    };
  }, [artwork]);
  const ready = prepared?.artwork === artwork;
  const waitingForVariants = artwork.variants.size > 0 && !ready;
  // During an outfit change keep the last complete pose visible. On entry,
  // the existing loader recognizes the loading status and waits for the
  // bounded preparation rather than requesting original layers in parallel.
  const renderArtwork = waitingForVariants && prepared ? prepared.artwork : artwork;
  const loaded = waitingForVariants ? prepared?.images : ready ? prepared.images : undefined;
  const plan = renderArtwork.plan;
  const { alternatives, images } = useMemo(() => {
    if (!loaded) return { alternatives: {parts: renderArtwork.parts, layers: renderArtwork.layers}, images: undefined };
    const source = (url: string) => loaded.get(url)?.getAttribute("src") || url;
    const usable = (url: string | undefined, front: string | null) =>
      !url ? undefined : url === front || loaded.has(url) ? source(url) : undefined;
    return {
      alternatives: {
        parts: renderArtwork.parts.map(part => ({ ...part, imageUrl: part.imageUrl ? source(part.imageUrl) : null,
          backImageUrl: usable(part.backImageUrl, part.imageUrl) })),
        layers: renderArtwork.layers.map(layer => ({ ...layer, segments: layer.segments.map(segment => ({
          ...segment, imageUrl: source(segment.imageUrl), backImageUrl: usable(segment.backImageUrl, segment.imageUrl),
        })) })),
      },
      images: new Map([...loaded].map(([url, img]) => [source(url), img])),
    };
  }, [loaded, renderArtwork]);
  if (waitingForVariants && !prepared) return <img aria-hidden="true" alt="" hidden data-world-artwork-status="loading" />;
  // The entire direction and its fitted clothing change together. Outside
  // the walking rig, all catalog/wardrobe media URLs remain unmodified.
  return <PlayerCharacterRenderer {...props} parts={alternatives.parts} clothingLayers={alternatives.layers}
    preparedImages={images} motion={attackArm?"attack":moving?"walk":"idle"} worldAttackArm={attackArm??undefined}
    rearFacing={!attackArm && moving && rearFacing && (plan.length === 0 || !!images)} worldGait/>;
});
export type WorldJoystickHandle = { show: (center: Point|null) => void; paintThumb: (offset: Point) => void };
/** The small HUD updates independently of the world and owns its own thumb
 * DOM sink. Release and the very next press never await a scenery commit. */
export const WorldJoystick=forwardRef<WorldJoystickHandle,{worldId:string}>(function WorldJoystick({worldId},ref) {
  // Keep the visual mounted. React reconciliation of nearby scenery is
  // no longer on the critical path between pointerdown and joystick paint.
  const root = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref,()=>({
    show: center => {
      const node = root.current;
      if (!node) return;
      if (center) {
        node.style.left = center.x + "px";
        node.style.top = center.y + "px";
        node.style.display = "";
      } else {
        node.style.display = "none";
      }
    },
    paintThumb: offset => {
      if (thumb.current) thumb.current.style.transform = `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`;
    },
  }),[]);
  return <div className="absolute inset-0 z-20 pointer-events-none"><FloatingWalkJoystick
    worldId={worldId} center={{x:0,y:0}} offset={{x:0,y:0}}
    rootRef={root} thumbRef={thumb} managedVisibility /></div>;
});
