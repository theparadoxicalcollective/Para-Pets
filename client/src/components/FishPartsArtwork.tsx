import { memo, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";

import { fishJointLayer, resolvedJointLayers, jointAncestors, jointOrigin, type ArtworkJoint } from "@shared/artworkJoints";

const FISH_PART_ANIM: Record<string, { anim: string; duration: string; origin: string }> = {
  tail:           { anim: "fishTailWag",    duration: "0.55s", origin: "15% 50%" },
  top_fin:        { anim: "fishTopFinSway", duration: "2.6s",  origin: "50% 95%" },
  side_fin:       { anim: "fishSideFin",    duration: "3.2s",  origin: "10% 50%" },
  bottom_fin_1:   { anim: "fishFinDown",    duration: "1.4s",  origin: "50% 5%"  },
  bottom_fin_2:   { anim: "fishFinDown",    duration: "1.6s",  origin: "50% 5%"  },
  bottom_fin:     { anim: "fishFinDown",    duration: "1.4s",  origin: "50% 5%"  },
  head_fin:       { anim: "fishHeadFin",    duration: "1.8s",  origin: "50% 50%" },
  front_arm:      { anim: "fishLimbSwayA",  duration: "1.7s",  origin: "50% 0%"  },
  front_leg:      { anim: "fishLimbSwayB",  duration: "1.9s",  origin: "50% 0%"  },
  back_arm:       { anim: "fishLimbSwayA",  duration: "2.1s",  origin: "50% 0%"  },
  back_leg:       { anim: "fishLimbSwayB",  duration: "2.3s",  origin: "50% 0%"  },
  tail_1:         { anim: "fishTailSegA",   duration: "1.8s",  origin: "50% 0%"  },
  tail_2:         { anim: "fishTailSegB",   duration: "2.0s",  origin: "50% 0%"  },
  tail_3:         { anim: "fishTailSegA",   duration: "2.4s",  origin: "50% 0%"  },
  eyes_open:      { anim: "fishBlink",      duration: "3.4s",  origin: "50% 50%" },
};

const FISH_LAYER_ORDER_NORMAL: Record<string, number> = {
  tail: 1, body: 2, bottom_fin_2: 3, bottom_fin_1: 4, bottom_fin: 4,
  accessory: 5, side_fin: 6, top_fin: 7, head: 8, eyes_open: 9, head_accessory: 10, head_fin: 9,
};
const FISH_LAYER_ORDER_SEA_ANIMAL: Record<string, number> = {
  tail_3: 1, tail_2: 2, tail_1: 3, back_accessory: 4, back_leg: 5, back_arm: 6,
  body: 7, front_leg: 8, front_arm: 9, head: 10, eyes_open: 11, head_accessory: 12, tail: 1,
};
const fishEffectiveZ = (partType: string, fallbackZ: number, isSeaAnimal: boolean): number => {
  const table = isSeaAnimal ? FISH_LAYER_ORDER_SEA_ANIMAL : FISH_LAYER_ORDER_NORMAL;
  return table[partType] ?? fallbackZ;
};

interface FishPartData extends ArtworkJoint {
  id: string;
  partType: string;
  imageUrl: string;
  posX: number;
  posY: number;
  width: number;
  height: number;
  zIndex: number;
}

/** Aquarium and scene habitats share the authored 500px canvas and layer motion. */
export default memo(function FishPartsArtwork({ fishItemId, isSeaAnimal = false, imageUrl }: {
  fishItemId: string; isSeaAnimal?: boolean; imageUrl: string | null;
}) {
  const { data: parts = [] } = useQuery<FishPartData[]>({
    queryKey: ["/api/fish-parts", fishItemId],
    queryFn: async ({ signal }) => {
      const res = await fetch(`/api/fish-parts/${fishItemId}`, { credentials: "include", signal });
      if (!res.ok) throw new Error("Failed to load fish parts");
      return res.json();
    },
    staleTime: 30_000,
  });

  if (!parts.length) {
    return imageUrl ? <img src={imageUrl} className="block h-full w-full object-contain" alt="" draggable={false} decoding="async" /> : null;
  }

  const layers=resolvedJointLayers(parts.map(fishJointLayer));
  return <div className="pointer-events-none absolute inset-0" data-fish-parts-artwork aria-hidden="true">
    {layers.map(part => {
      const anim = FISH_PART_ANIM[part.partType];
      const image=<img src={part.imageUrl} alt="" draggable={false} decoding="async"
        data-fish-part={part.partType}
        style={{
          position: "absolute",
          left: `${(part.x-part.width/2)*100}%`,
          top: `${(part.y-part.height/2)*100}%`,
          width: `${part.width*100}%`,
          height: `${part.height*100}%`,
          zIndex: fishEffectiveZ(part.partType, part.zIndex, isSeaAnimal),
          objectFit: "contain",
          userSelect: "none",
          ...(anim ? {
            animation: `${anim.anim} ${anim.duration} ease-in-out infinite${part.partType === "eyes_open" ? "" : " alternate"}`,
            transformOrigin: `${(part.pivotX??.5)*100}% ${(part.pivotY??.5)*100}%`,
            animationPlayState: "var(--aquarium-fish-play-state, running)",
          } : {}),
        }} />;
      const parents=jointAncestors(part,layers);
      return <div key={part.id} className="absolute inset-0" style={{zIndex:fishEffectiveZ(part.partType,part.zIndex,isSeaAnimal)}}>
        {parents.reduceRight<ReactNode>((child,parent)=>{
          const motion=FISH_PART_ANIM[parent.partType];
          return <div className="absolute inset-0" style={{transformOrigin:jointOrigin(parent),...(motion?{
            animation:`${motion.anim} ${motion.duration} ease-in-out infinite${parent.partType==="eyes_open"?"":" alternate"}`,
            animationPlayState:"var(--aquarium-fish-play-state, running)"}:{})}}>{child}</div>;
        },image)}
      </div>;
    })}
  </div>;
});
