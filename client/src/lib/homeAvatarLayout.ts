import { coverArtworkPoint, viewportPointToCoverArtwork, type ArtworkPoint, type ArtworkSize, type BackdropRect } from "./artworkCoverGeometry";
import type { HomeAvatarAnchor } from "@shared/homeAvatarAnchor";

/** Home avatar and elevation stars share the same artwork-relative position. */
export function homeAvatarLandmark(anchor: HomeAvatarAnchor, artwork: ArtworkSize, backdrop: BackdropRect) {
  return coverArtworkPoint(artwork, backdrop, { x: anchor.xPct * artwork.width, y: anchor.yPct * artwork.height });
}

/** Match the shared viewport CSS size and keep the avatar/stars on-screen if
 * an admin's saved position is cropped on another device. */
export function homeAvatarPosition(landmark: ArtworkPoint | null, backdrop: BackdropRect) {
  if (!landmark || backdrop.width <= 0 || backdrop.height <= 0) return { x: null, standingY: null };
  const short = backdrop.height <= 600;
  const size = Math.max(short ? 150 : 168, Math.min(backdrop.width * (short ? .47 : .62), backdrop.height * (short ? .32 : .4), short ? 280 : 350));
  const starWidth = 5 * Math.max(41, Math.min(backdrop.width * .11, 55)) + 4 * Math.max(4, Math.min(backdrop.width * .025, 12));
  const halfWidth = Math.min(backdrop.width / 2, Math.max(size, starWidth) / 2);
  const bottomLimit = Math.max(0, backdrop.height - 228);
  const topLimit = Math.min(bottomLimit, Math.max(195, size + (short ? 112 : 60)));
  return {
    x: Math.max(halfWidth, Math.min(landmark.x - backdrop.left, backdrop.width - halfWidth)),
    standingY: Math.max(topLimit, Math.min(landmark.y - backdrop.top, bottomLimit)),
  };
}

/** Invert the very same cover transform used to display the artwork. Clamp
 * the actual display point first so dragging near an edge never jumps later. */
export function homeAvatarAnchorFromViewport(point: ArtworkPoint, artwork: ArtworkSize, backdrop: BackdropRect): HomeAvatarAnchor | null {
  const visible = homeAvatarPosition(point, backdrop);
  if (visible.x === null || visible.standingY === null) return null;
  const intrinsic = viewportPointToCoverArtwork(artwork, backdrop, {
    x: visible.x + backdrop.left, y: visible.standingY + backdrop.top,
  });
  if (!intrinsic) return null;
  return {
    xPct: Math.max(0, Math.min(1, intrinsic.x / artwork.width)),
    yPct: Math.max(0, Math.min(1, intrinsic.y / artwork.height)),
  };
}
