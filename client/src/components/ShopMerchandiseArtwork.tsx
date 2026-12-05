import EggRarityArtwork from "@/components/EggRarityArtwork";
import { memo, useEffect, useRef, type ReactNode } from "react";
import { MiniPetArtwork } from "@/components/MiniPetRenderer";
import { sceneShopArtworkMotion, sceneShopItemArt, type SceneShopStockArtwork } from "@shared/sceneShopCatalog";
import type { ParkShopPlacement } from "@shared/petParkShopPlacements";
import "./ShopMerchandiseArtwork.css";

const imageClass = "pointer-events-none h-full w-full select-none object-contain";

/** Animate the egg and its attached price marker together, but never the
 * placement/hit box, editor handles or surrounding room camera. */
export default memo(function ShopMerchandiseArtwork({ item, placement, priceTag, testId, paused = false }: {
  item: SceneShopStockArtwork; placement: Pick<ParkShopPlacement, "rotation" | "flippedX">;
  priceTag: ReactNode; testId: string; paused?: boolean;
}) {
  const art = sceneShopItemArt(item);
  const motion = sceneShopArtworkMotion(item);
  const visual = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const node = visual.current;
    if (!node || motion === "none" || typeof IntersectionObserver === "undefined") return;
    // No frame-by-frame state or layout measurement while players pan around
    // large rooms. Off-screen merchandise stops its decorative CSS motion.
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) node.dataset.shopMotionVisible = String(entry.isIntersecting);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [motion]);

  const rotation = placement.rotation ?? 0;
  const flip = placement.flippedX ? -1 : 1;
  const style = { transform: `rotate(${rotation}deg) scaleX(${flip})`, transformOrigin: "center center" };
  if (motion === "none") return <>
    {art ? <img src={art} alt="" draggable={false} loading="lazy" data-testid={testId}
        className={imageClass} style={style} />
      : <span aria-hidden="true" className="text-xl text-[#f3d58d]" style={style}>✦</span>}
    {priceTag}
  </>;

  // Stagger all eggs without timers or random re-renders; moving an existing
  // placement does not restart its motion. A flat Mini Pet preview can still
  // breathe if its older catalog entry has no authored eye layers.
  const phase = `-${[...item.id].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) % 80, 0) / 10}s`;
  return <>
    <span ref={visual} data-testid={testId} data-shop-artwork-motion={motion}
      data-shop-motion-paused={paused ? "true" : undefined} aria-hidden="true"
      className="pointer-events-none relative block h-full w-full select-none" style={style}>
      {motion === "egg" && art ? <span className="shop-egg-wiggle relative block h-full w-full"
        style={{ animationDelay: phase }}>
        <EggRarityArtwork src={art} alt="" rarity={item.rarity} loading="lazy" className="h-full w-full" imageClassName={imageClass}/>
        {/* The tag is authored in placement coordinates and has its own
            rotation/size. Cancel only the static artwork transform (inverse
            order) so the neutral tag stays put even on a mirrored/rotated
            egg; the shared wiggle still carries it along with the artwork. */}
        <span className="pointer-events-none absolute inset-0" style={{
          transform: `scaleX(${flip}) rotate(${-rotation}deg)`, transformOrigin: "center center",
        }}>{priceTag}</span>
      </span> : motion === "mini_pet" && <MiniPetArtwork shopDisplay placementId={item.id} pet={item.miniPet ?? {
            shopItemId: item.id, name: item.name, imageUrl: art, animationStyle: "breath", parts: [],
          }} />}
    </span>
    {motion !== "egg" && priceTag}
  </>;
});
