import { memo, useState, type SyntheticEvent } from "react";
import type { HouseInteriorEffect } from "@shared/housing";
import { WORLD_INTERIOR_NIGHT_BRIGHTNESS, worldInteriorNightLightMask } from "@/lib/worldInteriorLighting";
import WorldSceneArtwork from "./WorldSceneArtwork";

const artworkClass = "absolute inset-0 h-full w-full object-fill select-none pointer-events-none";

/** The nighttime art is already dark before the saved room mask dims it.
 * Reuse the loaded source (including the player's responsive variant or its
 * fallback) for one locally brightened copy. Lights never paint opaque tinted
 * discs or reveal the daytime windows. No canvas reads, per-light image
 * copies, animation loops or extra artwork URL variants. */
export default memo(function WorldInteriorNightArtwork({ imageUrl, visible, width, height, effects, testId, cssSize, onArtworkLoad, onArtworkError }: {
  imageUrl: string; visible: boolean; width: number; height: number;
  effects: readonly HouseInteriorEffect[]; testId: string; cssSize?: number;
  onArtworkLoad?: (event: SyntheticEvent<HTMLImageElement>) => void; onArtworkError?: () => void;
}) {
  const [loaded, setLoaded] = useState<{ imageUrl: string; source: string } | null>(null);
  const mask = visible ? worldInteriorNightLightMask(effects, width, height) : null;
  const onLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    onArtworkLoad?.(event);
    const image = event.currentTarget;
    const source = image.currentSrc || image.src;
    if (image.naturalWidth > 0 && source) setLoaded(previous =>
      previous?.imageUrl === imageUrl && previous.source === source ? previous : { imageUrl, source });
  };
  const common = {
    alt: "", "aria-hidden": true as const, draggable: false as const,
    "data-testid": testId, className: artworkClass, onLoad,
    style: { display: visible ? "block" : "none" },
  };

  return <>
    {cssSize === undefined
      ? <img key={imageUrl} src={imageUrl} {...common} />
      : <WorldSceneArtwork key={imageUrl} imageUrl={imageUrl} cssSize={cssSize} fetchPriority="high" onArtworkError={onArtworkError} {...common} />}
    {mask && loaded?.imageUrl === imageUrl && <img
      aria-hidden="true" alt="" draggable={false} decoding="async"
      data-testid="world-interior-night-light"
      src={loaded.source}
      className={artworkClass}
      style={{
        filter: `brightness(${WORLD_INTERIOR_NIGHT_BRIGHTNESS})`,
        maskImage: mask, maskMode: "alpha", maskRepeat: "no-repeat",
        maskComposite: "add",
        WebkitMaskImage: mask, WebkitMaskRepeat: "no-repeat",
        WebkitMaskComposite: "source-over",
      }}
    />}
  </>;
});
