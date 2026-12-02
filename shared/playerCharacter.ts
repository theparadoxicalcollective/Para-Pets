import { z } from "zod";

/**
 * Player-character artwork is a separate domain from pet templates, mini pets
 * and the old /api/users/avatars profile-image batch endpoint.
 * Positions are relative to a square character canvas, never to a device.
 */
/**
 * Avatar 07A: Eight animation anchors, not clothing slots.
 * "top" is the torso/base body artwork, not an equipped shirt.
 * The old 06/12 "body" and "eyes" records remain readable/archived.
 */
export const PLAYER_CHARACTER_PART_TYPES = [
  "left_leg", "right_leg", "left_foot", "right_foot",
  "top", "left_arm", "right_arm", "head",
] as const;
export type PlayerCharacterPartType = typeof PLAYER_CHARACTER_PART_TYPES[number];

/** Upload and front-to-back layering order for the simplified Masc/Fem editor.
 * Only the new Save Body flow applies these depths. Legacy saved/published
 * bodies and clothing edits keep their existing artwork-relative positions.
 */
export const SIMPLE_AVATAR_BODY_ORDER = [
  "head", "top", "left_arm", "right_arm",
  "left_leg", "right_leg", "left_foot", "right_foot",
] as const satisfies readonly PlayerCharacterPartType[];
/** Back artwork uses the same body anchor as its front counterpart. */
export function supportsPlayerCharacterBack(
  bodyName: string, type: PlayerCharacterPartType,
): boolean {
  const kind = bodyName.trim().toLowerCase();
  return (kind === "masc" || kind === "fem") &&
    (type === "head" || type === "left_arm" || type === "right_arm" ||
      type === "left_foot" || type === "right_foot" || (kind === "masc" && type === "top"));
}

export const SIMPLE_AVATAR_BODY_Z_INDEX: Record<PlayerCharacterPartType, number> = {
  head: 80, top: 70, left_arm: 60, right_arm: 50,
  left_leg: 40, right_leg: 30, left_foot: 20, right_foot: 10,
};

export const PLAYER_CHARACTER_PART_LABELS: Record<PlayerCharacterPartType, string> = {
  head: "Head",
  top: "Torso / Top",
  left_arm: "Left Arm",
  right_arm: "Right Arm",
  left_leg: "Left Leg",
  right_leg: "Right Leg",
  left_foot: "Left Foot",
  right_foot: "Right Foot",
};

export const LEGACY_PLAYER_CHARACTER_PART_TYPES = ["body", "eyes"] as const;
export type LegacyPlayerCharacterPartType = typeof LEGACY_PLAYER_CHARACTER_PART_TYPES[number];

export const playerCharacterPartTypeSchema = z.enum(PLAYER_CHARACTER_PART_TYPES);
export const playerCharacterTransformSchema = z.object({
  // x/y place the part pivot; 0–100% of the character canvas.
  xPct: z.number().finite().min(0).max(100),
  yPct: z.number().finite().min(0).max(100),
  // Width as % of canvas; natural image aspect ratio remains unchanged.
  widthPct: z.number().finite().min(2).max(150),
  pivotXPct: z.number().finite().min(0).max(100),
  pivotYPct: z.number().finite().min(0).max(100),
  rotationDeg: z.number().finite().min(-180).max(180),
  zIndex: z.number().int().min(0).max(100),
}).strict();
export type PlayerCharacterTransform = z.infer<typeof playerCharacterTransformSchema>;

/**
 * Masc/Fem artwork is authored on identical transparent 1000 × 1000 canvases.
 * Treat the whole source image as the coordinate plane, just as the finished
 * pet-part layers do: no per-part offsets, resizing, or rotation.
 *
 * This is used only for the simple body editor and its Save Body route.
 * Legacy published characters and clothing placement are not migrated.
 */
export function canvasAlignedAvatarBodyTransform(
  type: PlayerCharacterPartType,
): PlayerCharacterTransform {
  return {
    xPct: 50,
    yPct: 50,
    widthPct: 100,
    pivotXPct: 50,
    pivotYPct: 50,
    rotationDeg: 0,
    zIndex: SIMPLE_AVATAR_BODY_Z_INDEX[type],
  };
}


const processedImageUrl = z.string().regex(/^\/api\/media\/[a-zA-Z0-9-]{1,80}$/);
export const playerCharacterPartSchema = playerCharacterTransformSchema.extend({
  partType: playerCharacterPartTypeSchema,
  // A Masc torso may have back artwork without front artwork.
  imageUrl: processedImageUrl.nullable(),
  backImageUrl: processedImageUrl.optional(),
}).superRefine((part, ctx) => {
  if ((!part.imageUrl && !part.backImageUrl) ||
      (part.backImageUrl && !supportsPlayerCharacterBack("Masc", part.partType))) {
    ctx.addIssue({ code: "custom", message: "Invalid avatar body artwork" });
  }
});
export type PlayerCharacterPart = z.infer<typeof playerCharacterPartSchema>;

export type VisiblePlayerCharacterPart = PlayerCharacterPart & { imageUrl: string };

/** Project the selected facing before rendering or measuring animation joints.
 * Missing optional rear artwork falls back to the original front image. */
export function playerCharacterPartsForFacing(
  parts: readonly PlayerCharacterPart[], rearFacing: boolean,
): VisiblePlayerCharacterPart[] {
  return parts.flatMap(part => {
    const imageUrl = (rearFacing && part.backImageUrl) || part.imageUrl;
    return imageUrl ? [{ ...part, imageUrl }] : [];
  });
}

export const playerCharacterLegacyPartSchema = playerCharacterTransformSchema.extend({
  partType: z.enum(LEGACY_PLAYER_CHARACTER_PART_TYPES),
  imageUrl: processedImageUrl,
});
export type LegacyPlayerCharacterPart = z.infer<typeof playerCharacterLegacyPartSchema>;
export type StoredPlayerCharacterPart = PlayerCharacterPart | LegacyPlayerCharacterPart;

/**
 * Historic 06/12 parts remain in draft JSONB. Avoid eager data deletion:
 * the old Body is a usable Torso source until admin saves a native Top;
 * old Eyes remain archived in the draft for eventual Face clothing conversion.
 * Previously published snapshots are not rewritten by this compatibility layer.
 */
export function parseStoredPlayerCharacterParts(
  value: readonly StoredPlayerCharacterPart[],
): StoredPlayerCharacterPart[] {
  const parts = z.array(z.union([playerCharacterPartSchema, playerCharacterLegacyPartSchema]))
    .max(10).parse(value);
  const seen = new Set<string>();
  for (const part of parts) {
    if (seen.has(part.partType)) throw new Error("Duplicate player-character base part");
    seen.add(part.partType);
  }
  return parts;
}

export function resolvePlayerCharacterParts(
  stored: readonly StoredPlayerCharacterPart[],
): PlayerCharacterPart[] {
  const parts = parseStoredPlayerCharacterParts(stored);
  const modern = parts.filter((part): part is PlayerCharacterPart =>
    PLAYER_CHARACTER_PART_TYPES.some(type => type === part.partType)
  );
  const body = parts.find(part => part.partType === "body");
  if (body && !modern.some(part => part.partType === "top")) {
    modern.push(playerCharacterPartSchema.parse({ ...body, partType: "top" }));
  }
  return modern.sort((a, b) => a.zIndex - b.zIndex ||
    PLAYER_CHARACTER_PART_TYPES.indexOf(a.partType) - PLAYER_CHARACTER_PART_TYPES.indexOf(b.partType));
}

/** Add/remove rear artwork on a matching front snapshot without changing its
 * front assets, geometry, or clothing-fit version. Older, different front
 * bodies retain their own snapshot. */
export function mergeCompatiblePlayerCharacterBackParts(
  snapshot: readonly StoredPlayerCharacterPart[],
  current: readonly StoredPlayerCharacterPart[],
  bodyName: string,
): PlayerCharacterPart[] {
  const original = resolvePlayerCharacterParts(snapshot);
  const latest = resolvePlayerCharacterParts(current);
  const front = (parts: PlayerCharacterPart[]) => parts.filter(part => part.imageUrl)
    .map(({ backImageUrl: _back, ...part }) => part);
  const sameFront = JSON.stringify(front(original)) === JSON.stringify(front(latest));
  if (!sameFront) return original;
  const result = original.flatMap(part => {
    if (!supportsPlayerCharacterBack(bodyName, part.partType)) return [part];
    const { backImageUrl: _back, ...rest } = part;
    const replacement = latest.find(item => item.partType === part.partType);
    if (!part.imageUrl) return replacement?.backImageUrl ? [replacement] : [];
    return [{ ...rest, ...(replacement?.backImageUrl ? { backImageUrl: replacement.backImageUrl } : {}) }];
  });
  for (const part of latest) {
    if (!part.imageUrl && part.backImageUrl && supportsPlayerCharacterBack(bodyName, part.partType) &&
        !original.some(item => item.partType === part.partType)) result.push(part);
  }
  return resolvePlayerCharacterParts(result);
}

/** Completed saved Masc/Fem bodies work without an extra Publish action.
 * Preserve existing publication snapshots for previously fitted clothing. */
export function availablePlayerCharacterBody(base: {
  name: string;
  draftParts: readonly StoredPlayerCharacterPart[];
  publishedParts: readonly StoredPlayerCharacterPart[] | null;
  publishedAt: Date | null;
  updatedAt: Date;
}): { parts: PlayerCharacterPart[]; publishedAt: Date } | null {
  if (base.publishedAt && base.publishedParts &&
      completePlayerCharacterParts(base.publishedParts, base.name)) {
    return { parts: resolvePlayerCharacterParts(base.publishedParts), publishedAt: base.publishedAt };
  }
  const kind = base.name.trim().toLowerCase();
  if ((kind === "masc" || kind === "fem") &&
      completePlayerCharacterParts(base.draftParts, base.name)) {
    return { parts: resolvePlayerCharacterParts(base.draftParts), publishedAt: base.updatedAt };
  }
  return null;
}

export const playerCharacterNameSchema = z.object({
  name: z.string().trim().min(1).max(80),
}).strict();

export const playerCharacterPartWriteSchema = z.object({
  expectedRevision: z.number().int().min(0),
  transform: playerCharacterTransformSchema,
  // PNG/WebP with alpha; converted to bounded transparent PNG via the
  // established image processor. Never store a data URI in JSONB.
  imageData: z.string()
    .max(8_000_000)
    .regex(/^data:image\/(png|webp);base64,[A-Za-z0-9+/]+={0,2}$/)
    .optional(),
}).strict();

/**
 * One-click body save. All selected images are validated together and share
 * one revision update, so the admin never needs eight separate Save Part steps.
 * Existing untouched parts stay on the draft; no data URIs are stored in DB.
 */
export const playerCharacterBodyWriteSchema = z.object({
  expectedRevision: z.number().int().min(0),
  parts: z.array(z.object({
    partType: playerCharacterPartTypeSchema,
    imageData: playerCharacterPartWriteSchema.shape.imageData,
    backImageData: playerCharacterPartWriteSchema.shape.imageData,
    removeBackImage: z.literal(true).optional(),
  // An empty list realigns an existing saved draft without reuploading art.
  // The route rejects this form for an entirely empty body.
  }).strict()).min(0).max(8),
}).strict().superRefine(({ parts }, ctx) => {
  // Express's configured JSON limit is 50 MB; leave margin for encoding and
  // request overhead rather than letting a full front/back upload hit 413.
  if (parts.reduce((sum, part) => sum + (part.imageData?.length ?? 0) + (part.backImageData?.length ?? 0), 0) > 40_000_000) {
    ctx.addIssue({ code: "custom", path: ["parts"], message: "Body images are too large together" });
  }
  const seen = new Set<PlayerCharacterPartType>();
  for (const [index, part] of parts.entries()) {
    if ((!part.imageData && !part.backImageData && !part.removeBackImage) ||
        (part.backImageData && part.removeBackImage) ||
        ((part.backImageData || part.removeBackImage) && !supportsPlayerCharacterBack("Masc", part.partType))) {
      ctx.addIssue({ code: "custom", path: ["parts", index], message: "Invalid body artwork change" });
    }
    if (seen.has(part.partType)) {
      ctx.addIssue({ code: "custom", path: ["parts", index, "partType"], message: "Duplicate avatar body part" });
    }
    seen.add(part.partType);
  }
});

export const playerCharacterRevisionSchema = z.object({
  expectedRevision: z.number().int().min(0),
}).strict();

export const DEFAULT_PLAYER_CHARACTER_TRANSFORMS: Record<PlayerCharacterPartType, PlayerCharacterTransform> = {
  left_leg:  { xPct: 42, yPct: 72, widthPct: 24, pivotXPct: 50, pivotYPct: 12, rotationDeg: 0, zIndex: 10 },
  right_leg: { xPct: 58, yPct: 72, widthPct: 24, pivotXPct: 50, pivotYPct: 12, rotationDeg: 0, zIndex: 11 },
  left_foot: { xPct: 42, yPct: 88, widthPct: 24, pivotXPct: 50, pivotYPct: 20, rotationDeg: 0, zIndex: 15 },
  right_foot:{ xPct: 58, yPct: 88, widthPct: 24, pivotXPct: 50, pivotYPct: 20, rotationDeg: 0, zIndex: 16 },
  top:       { xPct: 50, yPct: 58, widthPct: 50, pivotXPct: 50, pivotYPct: 45, rotationDeg: 0, zIndex: 30 },
  left_arm:  { xPct: 28, yPct: 48, widthPct: 21, pivotXPct: 70, pivotYPct: 12, rotationDeg: 0, zIndex: 35 },
  right_arm: { xPct: 72, yPct: 48, widthPct: 21, pivotXPct: 30, pivotYPct: 12, rotationDeg: 0, zIndex: 36 },
  head:      { xPct: 50, yPct: 29, widthPct: 42, pivotXPct: 50, pivotYPct: 50, rotationDeg: 0, zIndex: 50 },
};

export function upsertPlayerCharacterPart(
  saved: readonly StoredPlayerCharacterPart[],
  next: PlayerCharacterPart,
): StoredPlayerCharacterPart[] {
  playerCharacterPartSchema.parse(next);
  const checked = parseStoredPlayerCharacterParts(saved);
  // Preserve old Eyes and Body source artwork, including after editing Top.
  const result = [...checked.filter(part => part.partType !== next.partType), next];
  return parseStoredPlayerCharacterParts(result).sort((a, b) => a.zIndex - b.zIndex);
}

/** Masc bodies may omit the torso/top image; Fem still requires all eight.
 * The upload slots, layering and front artwork requirements remain unchanged.
 * Unknown/legacy body names continue to use the strict eight-part contract. */
export function requiredPlayerCharacterPartsForBody(
  bodyName?: string,
): readonly PlayerCharacterPartType[] {
  return bodyName?.trim().toLowerCase() === "masc"
    ? PLAYER_CHARACTER_PART_TYPES.filter(type => type !== "top")
    : PLAYER_CHARACTER_PART_TYPES;
}

export function completePlayerCharacterParts(
  parts: readonly StoredPlayerCharacterPart[],
  bodyName?: string,
): boolean {
  try {
    const resolved = resolvePlayerCharacterParts(parts);
    const required = requiredPlayerCharacterPartsForBody(bodyName);
    // Do not reject a Masc body that DOES include the optional torso.
    return required.every(type => resolved.some(part => part.partType === type && !!part.imageUrl));
  } catch {
    return false;
  }
}
