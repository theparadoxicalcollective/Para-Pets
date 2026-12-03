import { memo, useEffect, useRef, useState } from "react";
import PetAnimator from "@/components/PetAnimator";
import MiniPetRenderer from "@/components/MiniPetRenderer";
import { getAlphaBounds, type AlphaBounds } from "@/lib/alphaBounds";

/**
 * Player Detail companion artwork, sized for Pet Park pickers and equipped slots.
 * Mount both assembled pets and fallback hatch images only near the viewport.
 * A newly unlocked third spot can expose a large inventory list; off-screen
 * pet image decodes must not compete for mobile Safari's memory.
 */
export default memo(function PetParkPetPortrait({
  petTemplateId, petInventoryId, hatchedImageUrl = null, size = 110, access = "owner",
  className = "", mode = "static", reducedMotion = false, showMiniPet = true, grounded = false,
}: {
  petTemplateId?: string | null;
  petInventoryId: string;
  hatchedImageUrl?: string | null;
  size?: number;
  access?: "owner" | "public";
  className?: string;
  mode?: "static" | "idle" | "sleep";
  reducedMotion?: boolean;
  /** Costume shop room: the bed renders the companion separately. */
  showMiniPet?: boolean;
  /** Bottom-align the visible silhouette to the room's ground point. */
  grounded?: boolean;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [flatBounds, setFlatBounds] = useState<{ url: string; width: number; height: number; alpha: AlphaBounds } | null>(null);

  useEffect(() => {
    const element = holder.current;
    if (!element || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    // Track both entering AND leaving the visible room. A previous one-shot
    // observer kept every pet's part/costume layers mounted after the camera
    // panned past them, making a 20–25 pet interior increasingly expensive.
    const observer = new IntersectionObserver(entries => {
      const nearViewport = entries.some(entry => entry.isIntersecting);
      setVisible(current => current === nearViewport ? current : nearViewport);
    }, { rootMargin: "120px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Standalone hatch PNGs can also have large transparent margins.
  // Reuse the existing alpha scan; only room portraits opt into the fit.
  const flat = grounded && flatBounds?.url === hatchedImageUrl ? flatBounds : null;
  const scale = flat ? size * .99 / Math.max(flat.width * flat.alpha.width, flat.height * flat.alpha.height) : 1;
  const flatStyle = flat ? {
    position: "absolute" as const, width: flat.width * scale, height: flat.height * scale,
    maxWidth: "none", maxHeight: "none",
    left: size / 2 - (flat.alpha.left + flat.alpha.width / 2) * flat.width * scale,
    top: size * .995 - (flat.alpha.top + flat.alpha.height) * flat.height * scale,
  } : undefined;

  return <div ref={holder} className={`relative flex shrink-0 items-center justify-center ${className}`}
    data-testid="pet-park-pet-portrait" style={{ width: size, height: size }}>
    {visible && (petTemplateId ? (
      <PetAnimator petTemplateId={petTemplateId} petInventoryId={petInventoryId}
        costumeAccess={access} mode={reducedMotion ? "static" : mode} size={size} fillContainer fitVisible fitVisibleAnchor={grounded ? "bottom" : "center"}
        style={{ filter: "drop-shadow(0 3px 5px rgba(0,0,0,.4))" }} />
    ) : hatchedImageUrl ? (
      <img src={hatchedImageUrl} alt="" draggable={false} loading="lazy" decoding="async"
        onLoad={event => {
          const image = event.currentTarget;
          if (!hatchedImageUrl) return;
          const width = image.naturalWidth, height = image.naturalHeight;
          void getAlphaBounds(hatchedImageUrl, event.currentTarget).then(alpha => {
            if (grounded && image.isConnected && width > 0 && height > 0) setFlatBounds({url:hatchedImageUrl,width,height,alpha});
          });
        }}
        style={flatStyle}
        className={`h-full w-full object-contain ${grounded ? "object-bottom" : ""} ${mode === "sleep" && !reducedMotion ? "pet-park-rest" : ""}`} />
    ) : (
      <span aria-hidden="true" className="text-xs text-amber-200/50">Pet</span>
    ))}
    {visible && showMiniPet && <div className="pointer-events-none absolute bottom-0 left-0 h-[34%] w-[34%]">
      <MiniPetRenderer petInventoryId={petInventoryId} access={access} animated={false} />
    </div>}
  </div>;
});
