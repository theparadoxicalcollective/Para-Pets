import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type CSSProperties } from "react";
import { getAlphaBounds, getAlphaBoundsSync } from "@/lib/alphaBounds";
import { worldGaitHip, worldHeadJoint, worldFeetAnchor, worldArmJoint, worldArmLocalPoint, type WorldAttackArm } from "@/lib/worldWalkGait";
import { WORLD_ATTACK_MOTION_MS } from "@shared/worlds/worldExplorationCombat";
import { playerCharacterCssTint } from "@/lib/playerCharacterCssTint";
import { playerCharacterPartsForFacing, type PlayerCharacterPart, type PlayerCharacterPartType, type VisiblePlayerCharacterPart } from "@shared/playerCharacter";
import {
  PLAYER_CLOTHING_CATEGORIES,
  clothingLayerDepth,
  clothingImageForFacing,
  clothingSegmentKey,
  type PlayerClothingCategory,
  type PlayerClothingSegment,
} from "@shared/playerCharacterClothing";
import type { AvatarClothingLayer } from "@/lib/playerAvatarWardrobe";
import { armorLayerDepth } from "@shared/playerArmor";
import type { ClearingEquipmentSlot } from "@shared/clearingEquipment";
import { mouthFrameVisible } from "@shared/faceFrames";
import { pickupHoldingArm, type CarriedPickup } from "@shared/worlds/worldQuestItems";
import WorldDecorEffects from "@/components/world-editor/WorldDecorEffects";
import "./PlayerCharacterRenderer.css";

/** Existing body motion stays intact. New clothing uses the same part-motion
 * class but sits on the SHARED 1000×1000 canvas at global category depth.
 * Legacy published clothing without canvasAligned retains part-local fitting.
 */
export type PlayerCharacterMotion = "static" | "idle" | "walk" | "attack";

export interface PlayerCharacterRendererProps {
  parts: readonly PlayerCharacterPart[];
  clothingSegments?: readonly PlayerClothingSegment[];
  clothingLayers?: readonly AvatarClothingLayer[];
  previewClothingCategory?: PlayerClothingCategory;
  /** Temporary editor-only swatch; never saved onto the clothing catalog art. */
  previewClothingTint?: string | null;
  previewEyesClosed?: boolean;
  previewMouthOpen?: boolean;
  /** Optional artist-friendly tint; null retains the original source pixels. */
  skinTone?: string | null;
  /** Player-owned tuck option: only changes Tops versus Bottoms depth. */
  topTucked?: boolean;
  motion?: PlayerCharacterMotion;
  /** Rear artwork is used by walking scenes and facing-aware previews. */
  rearFacing?: boolean;
  /** Distance-based outdoor locomotion; never applied to Home previews. */
  worldGait?: boolean;
  /** Decoded alternate sprites owned by the outdoor rig. */
  preparedImages?: ReadonlyMap<string, HTMLImageElement>;
  /** Only the outdoor rig initiates an attack with its equipped weapon arm. */
  worldAttackArm?: WorldAttackArm;
  carriedPickup?: CarriedPickup | null;
  /** Admin-only drag handle, inside the actual rigid item drawing plane. */
  pickupEditor?: ReactNode;
  pickupLampStrength?: number;
  /** One shared head motion/pivot for animated character previews. */
  synchronizedIdleHead?: boolean;
  selectedPartType?: PlayerCharacterPartType | null;
  ariaLabel?: string;
}

export default function PlayerCharacterRenderer({
  parts: bodyParts,
  clothingSegments = [],
  clothingLayers = [],
  previewClothingCategory = "top",
  previewClothingTint = null,
  previewEyesClosed = false,
  previewMouthOpen = false,
  skinTone = null,
  topTucked = false,
  motion = "static",
  rearFacing = false,
  worldGait = false,
  preparedImages,
  worldAttackArm,
  carriedPickup,
  pickupEditor,
  pickupLampStrength = 1,
  synchronizedIdleHead = true,
  selectedPartType = null,
  ariaLabel = "Player character",
}: PlayerCharacterRendererProps) {
  const parts = useMemo(() => playerCharacterPartsForFacing(bodyParts, rearFacing), [bodyParts, rearFacing]);
  // Read authored head and foot geometry once on image load, never in a
  // movement frame. The same real feet anchor controls depth and contact.
  const [, refreshGeometry] = useState(0);
  const rigRef = useRef<HTMLDivElement>(null);
  const [partGeometry, setPartGeometry] = useState<Record<string, number>>({});
  const hasPreparedGeometry = useCallback((part: VisiblePlayerCharacterPart) =>
    !!preparedImages?.get(part.imageUrl)?.naturalWidth && !!getAlphaBoundsSync(part.imageUrl), [preparedImages]);
  const readPartGeometry = useCallback((part: VisiblePlayerCharacterPart, image: HTMLImageElement) => {
    if (hasPreparedGeometry(part)) return;
    const stable = preparedImages?.get(part.imageUrl) ?? image;
    if (!stable.complete || stable.naturalWidth <= 0) return;
    const aspect = stable.naturalHeight / stable.naturalWidth;
    setPartGeometry(old => old[part.imageUrl] === aspect ? old : { ...old, [part.imageUrl]: aspect });
    if (!getAlphaBoundsSync(part.imageUrl))
      void getAlphaBounds(part.imageUrl, stable).then(() => refreshGeometry(value => value + 1));
  }, [preparedImages, hasPreparedGeometry]);
  const readIdleHead = synchronizedIdleHead && motion === "idle" && !worldGait;
  useLayoutEffect(() => {
    if (!worldGait && !readIdleHead) return;
    // Cached parts may be complete when the rig mounts (or is remounted
    // after entering a room). Do not rely only on a later load event.
    for (const part of parts) {
      if (part.partType !== "head" && !(worldGait && /^(left|right)_(arm|leg|foot)$/.test(part.partType))) continue;
      if (hasPreparedGeometry(part)) continue;
      const img = rigRef.current?.querySelector<HTMLImageElement>(`[data-character-part="${part.partType}"] .player-character-renderer__image`);
      if (img) readPartGeometry(part, img);
    }
  }, [worldGait, readIdleHead, parts, readPartGeometry, hasPreparedGeometry]);
  const sorted = [...parts].sort((a, b) => a.zIndex - b.zIndex);
  const layers = [
    ...clothingSegments.map(segment => ({
      segment,
      key: `draft:${clothingSegmentKey(segment)}`,
      category: previewClothingCategory,
      armorSlot: undefined as ClearingEquipmentSlot | undefined,
      colorTint: previewClothingTint,
      itemKey: `draft:${previewClothingCategory}`,
      categoryOrder: 0,
    })),
    ...clothingLayers.flatMap(outfit => outfit.segments.map(segment => ({
      segment,
      key: `${outfit.category}:${outfit.inventoryId}:${clothingSegmentKey(segment)}`,
      category: outfit.category,
      armorSlot: outfit.armorSlot,
      // Server and wardrobe gate opt-in recoloring by catalog SKU.
      // Non-recolorable garments never receive a tint from old saved data.
      colorTint: outfit.colorTint ?? null,
      itemKey: `${outfit.category}:${outfit.inventoryId}`,
      categoryOrder: PLAYER_CLOTHING_CATEGORIES.indexOf(outfit.category),
    }))),
  ].flatMap(layer => {
    const imageUrl = clothingImageForFacing(layer.category, layer.segment, rearFacing);
    return imageUrl ? [{ ...layer, segment: { ...layer.segment, imageUrl } }] : [];
  });
  const faceSlotsByItem = new Map<string, Set<string>>();
  for (const layer of layers) {
    if (layer.category !== "face" || !layer.segment.slot) continue;
    const slots = faceSlotsByItem.get(layer.itemKey) ?? new Set<string>();
    slots.add(layer.segment.slot);
    faceSlotsByItem.set(layer.itemKey, slots);
  }
  const eyeFrameClass = (layer: (typeof layers)[number]) => {
    if (layer.category !== "face") return "";
    if (layer.segment.slot === "face_closed_eyes") return " player-character-renderer__eyes-closed";
    if (layer.segment.slot === "face_open_eyes" && faceSlotsByItem.get(layer.itemKey)?.has("face_closed_eyes"))
      return " player-character-renderer__eyes-open";
    return "";
  };
  const hiddenMouthFrame = (layer: (typeof layers)[number]) =>
    layer.category === "face" && !mouthFrameVisible(layer.segment.slot,
      faceSlotsByItem.get(layer.itemKey) ?? new Set<string>(), previewMouthOpen,
      "face_open_mouth", "face_mouth");
  const oldPartLocal = layers.filter(layer => !layer.segment.canvasAligned);
  const partByType = new Map(parts.map(part => [part.partType, part]));
  const head = partByType.get("head");
  const syncIdleHead = readIdleHead && !!head;
  const geometryFor = (part: PlayerCharacterPart) => {
    if (!part.imageUrl) return undefined;
    const prepared = preparedImages?.get(part.imageUrl);
    const aspect = prepared?.naturalWidth ? prepared.naturalHeight / prepared.naturalWidth : partGeometry[part.imageUrl];
    const bounds = getAlphaBoundsSync(part.imageUrl);
    return aspect && bounds ? { bounds, aspect } : undefined;
  };
  const headGeometry=head&&geometryFor(head);
  const neck = worldHeadJoint(head, headGeometry?.bounds, headGeometry?.aspect);
  const headPivot = `${neck.x}% ${neck.y}%`;
  const feetAnchor=worldGait?worldFeetAnchor(parts,geometryFor):94;
  useLayoutEffect(()=>{
    if (!worldGait) return;
    const actor=rigRef.current?.parentElement;
    if (!actor?.classList.contains("world-scene-player-avatar")) return;
    actor.style.setProperty("--world-foot-anchor",feetAnchor+"%");
    actor.dataset.worldFootAnchor=String(feetAnchor/100);
  },[worldGait,feetAnchor]);
  // Base parts have their own z-indices (the torso can reach 70).
  // Never compare a clothing category depth directly with those part values:
  // that incorrectly puts Bottoms (55) behind the torso. Give clothing its
  // own foreground/background bands while preserving category ordering.
  const bodyMaxDepth = Math.max(0, ...parts.map(part => part.zIndex));
  const bodyMinDepth = Math.min(0, ...parts.map(part => part.zIndex));
  const heldItemDepth = rearFacing ? bodyMinDepth - 1 : bodyMaxDepth + 500;
  const isBackArtwork = (layer: (typeof layers)[number]) =>
    !rearFacing && (layer.category === "back" ||
    (layer.category === "hair" && layer.segment.renderPlane === "behind_character"));
  const garmentDepth = (layer: (typeof layers)[number]) => {
    if (rearFacing && layer.armorSlot === "weapon") return heldItemDepth;
    if (layer.armorSlot) return bodyMaxDepth + 140 + armorLayerDepth(layer.armorSlot);
    if (rearFacing && layer.category === "hair") return bodyMaxDepth + 140 + clothingLayerDepth("hair");
    // Back accessories (capes, packs, wings) cover the outfit when viewed from behind.
    if (rearFacing && layer.category === "back") return bodyMaxDepth + 140 + 90;
    const slot = layer.category === "hair" && isBackArtwork(layer)
      ? "hair_back" : layer.segment.slot;
    return (isBackArtwork(layer) ? bodyMinDepth - 140 : bodyMaxDepth + 140)
      + clothingLayerDepth(layer.category, slot, layer.segment.shoesLayer, topTucked);
  };
  const fullCanvas = layers.filter(layer => layer.segment.canvasAligned)
    .sort((a,b) => clothingLayerDepth(a.category, a.category === "hair" &&
        a.segment.renderPlane === "behind_character" ? "hair_back" : a.segment.slot, a.segment.shoesLayer, topTucked)
      - clothingLayerDepth(b.category, b.category === "hair" &&
        b.segment.renderPlane === "behind_character" ? "hair_back" : b.segment.slot, b.segment.shoesLayer, topTucked));
  // Apply the same native CSS color filter to an already-flattened silhouette.
  // iOS WebKit can ignore CSS url(#svg-filter) on accelerated HTML layers.
  const tintFilter = (color: string | null) =>
    color ? playerCharacterCssTint(color) : undefined;
  // A colored Top or Bottom is ONE tinted material even when made from
  // independently moving sleeve/torso or leg sprites. Group only those two
  // categories: Hair Back and other high/low-depth accessories must retain
  // their existing scene stacking and blink/motion behavior.
  const compositedGarments = [...new Set(layers
    .filter(layer => (layer.category === "top" || layer.category === "bottom") && !!layer.colorTint)
    .map(layer => layer.itemKey))].map(itemKey => {
      const pieces = layers.filter(layer => layer.itemKey === itemKey);
      return { itemKey, pieces, color: pieces[0].colorTint!, depth: garmentDepth(pieces[0]) };
    });
  const compositeKeys = new Set(compositedGarments.map(item => item.itemKey));

  // Use a common character-space hip pivot, not the individual image
  // bounds. Full-canvas legs have centered authored transforms, so their
  // anatomical hip is below that center. Cropped legacy legs use their
  // saved joint. An identical wrapper moves the shin, foot, trousers and
  // shoes without opening seams or changing their authored layer order.
  const lampArm = pickupHoldingArm(carriedPickup);
  const worldArmPose = (partType: WorldAttackArm) => {
    const arm = partByType.get(partType), geometry = arm && geometryFor(arm);
    const shoulder = worldArmJoint(arm, partType, geometry?.bounds, geometry?.aspect);
    const onLeft = shoulder.x < 50;
    const angle = lampArm
      ? (onLeft ? 1 : -1) * (partType === lampArm ? 42 : -3)
      : rearFacing && motion === "walk" ? (onLeft ? -5 : 5) : 0;
    return {shoulder, onLeft, angle};
  };
  const pickupPose = worldGait && lampArm ? carriedPickup?.fit.carryPose : undefined;
  const pickupArmPose = pickupPose && lampArm ? worldArmPose(lampArm) : undefined;
  const pickupPosition = pickupPose && pickupArmPose
    ? worldArmLocalPoint(pickupPose, pickupArmPose.shoulder, pickupArmPose.angle)
    : carriedPickup?.fit;
  const pickupRotation = pickupPose?.rotationDeg ?? carriedPickup?.fit.rotationDeg ?? 0;
  const gaitLayer = (partType: PlayerCharacterPartType, key: string, depth: number, child: ReactNode, preserveHead = partType === "head") => {
    // Keep every head-attached layer in its existing depth and coordinate
    // plane while compensating for the shared world body squash.
    if (worldGait && preserveHead) return <div key={key} className="player-character-renderer__world-head"
      style={{ zIndex: depth, transformOrigin: headPivot }}>{child}</div>;
    // Separate drawing planes (including back hair) share the same animated
    // angle and authored head pivot in the complete character coordinate space.
    // Newly equipped artwork inherits the current phase immediately.
    if (syncIdleHead && head && preserveHead) return <div key={key}
      className="player-character-renderer__synced-head"
      style={{ zIndex: depth, transformOrigin: headPivot }}>{child}</div>;
    // All drawing planes rotate around one shoulder in character space.
    // A padded sleeve or weapon must NOT rotate around its own image center.
    if (worldGait && (partType === "left_arm" || partType === "right_arm")) {
      const {shoulder, onLeft, angle} = worldArmPose(partType);
      const attacking = !carriedPickup && motion === "attack" && worldAttackArm === partType;
      const walkRotation = angle ? `rotate(${angle}deg)` : undefined;
      return <div key={key} className="player-character-renderer__world-arm"
        data-world-attack-arm={partType} data-attacking={attacking || undefined}
        style={{ zIndex: depth, transformOrigin: `${shoulder.x}% ${shoulder.y}%`,
          transform: walkRotation, "--pc-pickup-arm-undo": `${-angle}deg`,
          animationDuration: WORLD_ATTACK_MOTION_MS + "ms", animationName: attacking
            ? onLeft ? "pc-world-swing-left" : "pc-world-swing-right" : undefined } as CSSProperties}>{child}</div>;
    }
    if (!worldGait || !/^(left|right)_(leg|foot)$/.test(partType)) return child;
    const side = partType.startsWith("left") ? "left" : "right";
    const leg = partByType.get(side === "left" ? "left_leg" : "right_leg");
    const hip = worldGaitHip(leg, leg ? getAlphaBoundsSync(leg.imageUrl) : null);
    return <div key={key} data-world-gait-side={side} className="player-character-renderer__gait-layer"
      style={{ zIndex: depth, transformOrigin: `50% ${hip}%` }}>{child}</div>;
  };

  // Keep both legacy local-fit and new 1000px-canvas pieces in the exact
  // same rig. A nested colored piece receives NO independent filter; the
  // garment group's final composited alpha is recolored only once.
  const renderLegacy = (layer: (typeof layers)[number], grouped = false) => {
    const part = partByType.get(layer.segment.partType);
    if (!part) return null;
    const depth = grouped ? 1 : garmentDepth(layer);
    return gaitLayer(layer.segment.partType, layer.key, depth,
      <div key={layer.key} data-clothing-part={layer.segment.partType}
        data-clothing-slot={layer.segment.slot ?? layer.segment.partType}
        data-clothing-plane={layer.segment.renderPlane}
        data-clothing-key={layer.key}
        data-legacy-clothing-overlay="true"
        className="player-character-renderer__anchor"
        style={{
          left: `${part.xPct}%`, top: `${part.yPct}%`,
          width: `${part.widthPct}%`,
          zIndex: depth,
          transformOrigin: `${part.pivotXPct}% ${part.pivotYPct}%`,
          transform: `translate(-${part.pivotXPct}%, -${part.pivotYPct}%) rotate(${part.rotationDeg}deg)`,
        }}>
        <div data-character-motion-part={layer.segment.partType}
          className={`player-character-renderer__motion player-character-renderer__motion--${motion}`}
          style={{ transformOrigin: `${part.pivotXPct}% ${part.pivotYPct}%` }}>
          {/* Intrinsic part image keeps legacy fit coordinates aligned. */}
          <img src={part.imageUrl} alt="" aria-hidden="true" draggable={false}
            className="player-character-renderer__image" style={{ visibility: "hidden" }}/>
          <div className="player-character-renderer__clothing"
            style={{
              left: `${layer.segment.fit.xPct}%`,
              top: `${layer.segment.fit.yPct}%`,
              width: `${layer.segment.fit.widthPct}%`,
              transformOrigin: `${layer.segment.fit.pivotXPct}% ${layer.segment.fit.pivotYPct}%`,
              transform: `translate(-${layer.segment.fit.pivotXPct}%, -${layer.segment.fit.pivotYPct}%) rotate(${layer.segment.fit.rotationDeg}deg)`,
              zIndex: 1,
              filter: grouped ? undefined : tintFilter(layer.colorTint),
            }}>
            <img src={layer.segment.imageUrl} alt="" aria-hidden="true"
              draggable={false} className={`player-character-renderer__legacy-image${eyeFrameClass(layer)}`}
              style={{ opacity: hiddenMouthFrame(layer) ? 0 : undefined }} />
          </div>
        </div>
      </div>, layer.segment.partType === "head" || layer.category === "hair" || layer.category === "face"
    );
  };
  const renderCanvas = (layer: (typeof layers)[number], grouped = false) => {
    const attachment = partByType.get(layer.segment.partType);
    const depth = grouped ? 1 : garmentDepth(layer);
    const armorScale = layer.armorSlot ? layer.segment.fit.widthPct / 100 : 1;
    const artBounds = armorScale !== 1 ? getAlphaBoundsSync(layer.segment.imageUrl) : null;
    const armorOrigin = artBounds ? `${(artBounds.left + artBounds.width / 2) * 100}% ${(artBounds.top + artBounds.height / 2) * 100}%` : undefined;
    return gaitLayer(layer.segment.partType, layer.key, depth,
      <div key={layer.key}
        data-character-motion-part={layer.segment.partType}
        data-clothing-part={layer.segment.partType}
        data-armor-slot={layer.armorSlot}
        data-clothing-slot={layer.segment.slot ?? layer.segment.partType}
        data-clothing-plane={layer.segment.renderPlane}
        data-clothing-key={layer.key}
        className={`player-character-renderer__canvas-motion player-character-renderer__motion--${motion}`}
        style={{
          transformOrigin: attachment ? `${attachment.xPct}% ${attachment.yPct}%` : "50% 50%",
          zIndex: depth,
          filter: grouped ? undefined : tintFilter(layer.colorTint),
        }}>
        <img src={layer.segment.imageUrl} alt="" aria-hidden="true" draggable={false}
          onLoad={layer.armorSlot ? event => {
            if (!getAlphaBoundsSync(layer.segment.imageUrl))
              void getAlphaBounds(layer.segment.imageUrl, event.currentTarget).then(() => refreshGeometry(value => value + 1));
          } : undefined}
          style={{ opacity: hiddenMouthFrame(layer) ? 0 : undefined,
            transform: armorScale !== 1 ? `scale(${armorScale})` : undefined,
            transformOrigin: armorOrigin }}
          className={`player-character-renderer__canvas-image${eyeFrameClass(layer)}`}/>
      </div>, layer.segment.partType === "head" || layer.category === "hair" || layer.category === "face"
    );
  };
  const renderClothingPiece = (layer: (typeof layers)[number], grouped = false) =>
    layer.segment.canvasAligned ? renderCanvas(layer, grouped) : renderLegacy(layer, grouped);
  return (
    <div ref={rigRef} data-testid="player-character-renderer"
      data-coordinate-space="character-relative"
      data-character-motion={motion}
      data-rear-facing={rearFacing || undefined}
      data-world-gait={worldGait || undefined}
      data-world-carry-lamp={worldGait ? lampArm ?? undefined : undefined}
      data-synchronized-idle-head={syncIdleHead || undefined}
      data-preview-eyes-closed={previewEyesClosed}
      role={pickupEditor ? "group" : "img"} aria-label={ariaLabel}
      className="player-character-renderer">
      {/* Filter the COMPLETE body silhouette, after all eight sprites are
          composited. Original alpha overlaps and painted light/dark shading
          remain intact. No per-limb mask or independent tint surfaces. */}
      <div className={`player-character-renderer__body${skinTone ? " player-character-renderer__skin-tint" : ""}`}
        data-testid={skinTone ? "avatar-skin-tint" : undefined}
        style={{ filter: tintFilter(skinTone) }}>
      {sorted.map(part => gaitLayer(part.partType, part.partType, part.zIndex,
        <div key={part.partType} data-character-part={part.partType}
          className="player-character-renderer__anchor"
          style={{
            left: `${part.xPct}%`, top: `${part.yPct}%`,
            width: `${part.widthPct}%`, zIndex: part.zIndex,
            transformOrigin: `${part.pivotXPct}% ${part.pivotYPct}%`,
            transform: `translate(-${part.pivotXPct}%, -${part.pivotYPct}%) rotate(${part.rotationDeg}deg)`,
          }}>
          <div data-character-motion-part={part.partType}
            className={`player-character-renderer__motion player-character-renderer__motion--${motion}`}
            style={{ transformOrigin: `${part.pivotXPct}% ${part.pivotYPct}%` }}>
            <img src={part.imageUrl} alt="" aria-hidden="true" draggable={false}
              onLoad={!hasPreparedGeometry(part) && (((worldGait || readIdleHead) && part.partType === "head") || (worldGait && /^(left|right)_(arm|leg|foot)$/.test(part.partType)))
                ? event => readPartGeometry(part, event.currentTarget) : undefined}
              className="player-character-renderer__image"
              style={{
                position: "relative", zIndex: 1,
                filter: part.partType === selectedPartType ? "drop-shadow(0 0 4px #f3d08e)" : undefined,
                opacity: part.partType === selectedPartType ? 0.96 : 1,
              }}/>
          </div>
        </div>
      ))}
      </div>
      {/* Untinted or non-garment art keeps its original per-segment depth.
          This includes Back Hair and any uncolored sleeves or pants. */}
      {oldPartLocal.filter(layer => !compositeKeys.has(layer.itemKey)).map(layer => renderLegacy(layer))}
      {fullCanvas.filter(layer => !compositeKeys.has(layer.itemKey)).map(layer => renderCanvas(layer))}
      {/* Colored Tops and Bottoms are flattened before the shared hue/luma
          CSS tint runs. This avoids duplicate tint pixels at seams while
          preserving each piece's independent animation/attachment. */}
      {compositedGarments.map(garment => (
        <div key={garment.itemKey} className="player-character-renderer__garment-composite"
          data-testid="avatar-clothing-composite"
          data-clothing-category={garment.pieces[0].category}
          data-clothing-item={garment.itemKey}
          style={{ zIndex: garment.depth, filter: tintFilter(garment.color) }}>
          {garment.pieces.map(piece => renderClothingPiece(piece, true))}
        </div>
      ))}
      {carriedPickup && pickupPosition && gaitLayer(lampArm??carriedPickup.fit.partType,"carried-pickup",heldItemDepth,
        <div key="carried-pickup" data-testid="world-carried-pickup"
          data-attachment-part={lampArm??carriedPickup.fit.partType}
          className="player-character-renderer__anchor"
          style={{left:`${pickupPosition.xPct}%`,top:`${pickupPosition.yPct}%`,
            width:`${carriedPickup.fit.widthPct}%`,zIndex:heldItemDepth,transform:"translate(-50%,-50%)"}}>
          <div className="player-character-renderer__pickup-art relative aspect-square"
            style={{transform:`var(--pc-pickup-correction, scaleY(1)) rotate(${pickupRotation}deg) scaleX(${carriedPickup.flipped?-1:1})`}}>
            {carriedPickup.imageUrl ? <img src={carriedPickup.imageUrl} alt="" draggable={false} className="absolute inset-0 h-full w-full object-contain"/>
              : <div className="absolute inset-0 grid place-items-center text-[10px] text-amber-100">{carriedPickup.name}</div>}
            <WorldDecorEffects effects={carriedPickup.decorEffects??[]} sunlightStrength={1-pickupLampStrength}
              lampStrength={pickupLampStrength} reducedMotion={false}/>
            {pickupEditor}
          </div>
        </div>)}
    </div>
  );
}
