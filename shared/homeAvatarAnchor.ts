/** Fractions of MainPageBackground01.png, not of any device viewport.
 * Keep this setting independent of the active pet and the Home XP bar. */
export interface HomeAvatarAnchor { xPct: number; yPct: number }

// Center of the new artwork's raised golden standing surface (1024×1536).
export const HOME_AVATAR_DEFAULT_ANCHOR: HomeAvatarAnchor = { xPct: 0.5, yPct: 0.475 };
export const HOME_AVATAR_ANCHOR_ROUTE = "/api/settings/home-avatar-anchor";
export const HOME_AVATAR_ADMIN_ANCHOR_ROUTE = "/api/admin/settings/home-avatar-anchor";

export function isHomeAvatarAnchor(value: unknown): value is HomeAvatarAnchor {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const anchor = value as Record<string, unknown>;
  return typeof anchor.xPct === "number" && Number.isFinite(anchor.xPct) && anchor.xPct >= 0 && anchor.xPct <= 1 &&
    typeof anchor.yPct === "number" && Number.isFinite(anchor.yPct) && anchor.yPct >= 0 && anchor.yPct <= 1;
}
