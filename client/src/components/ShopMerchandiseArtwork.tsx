import { memo, useEffect, useRef } from "react";
import { MiniPetArtwork } from "@/components/MiniPetRenderer";
import { sceneShopArtworkMotion, sceneShopItemArt, type SceneShopStockArtwork } from "@shared/sceneShopCatalog";
import "./ShopMerchandiseArtwork.css";

const imageClass = "pointer-events-none h-full w-full select-none object-contain";

/** Animate only the placed art, never its button, price tag, authored
 * rotation/flip, editor handles or the surrounding room camera. */
export default memo(function ShopMerchandiseArtwork({ item, transform, testId, paused = false }: {
  item: SceneShopStockArtwork; transform: string; testId: string; paused?: boolean;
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

  const style = { transform, transformOrigin: "center center" };
  if (motion === "none") return art
    ? <img src={art} alt="" draggable={false} loading="lazy" data-testid={testId}
        className={imageClass} style={style} />
    : <span aria-hidden="true" className="text-xl text-[#f3d58d]" style={style}>✦</span>;

  // Stagger all eggs without timers or random re-renders; moving an existing
  // placement does not restart its motion. A flat Mini Pet preview can still
  // breathe if its older catalog entry has no authored eye layers.
  const phase = `-${[...item.id].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) % 80, 0) / 10}s`;
  return <span ref={visual} data-testid={testId} data-shop-artwork-motion={motion}
    data-shop-motion-paused={paused ? "true" : undefined} aria-hidden="true"
    className="pointer-events-none relative block h-full w-full select-none" style={style}>
    {motion === "egg" && art ? <img src={art} alt="" draggable={false} loading="lazy"
      className={imageClass + " shop-egg-wiggle"} style={{ animationDelay: phase }} />
      : motion === "mini_pet" && <MiniPetArtwork shopDisplay placementId={item.id} pet={item.miniPet ?? {
          shopItemId: item.id, name: item.name, imageUrl: art, animationStyle: "breath", parts: [],
        }} />}
  </span>;
});
