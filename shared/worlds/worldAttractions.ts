import { PET_PARK_MAX_GROUND_LEVEL } from "../petParkGround";
import { isKnownWorldId, type WorldId } from "./worldRegistry";

// A placement, not its reusable artwork, owns one independent miniature
// world. Keep IDs outside the registered world/map namespace. No new tables,
// global registry entries, or client-selected ownership mappings are needed.
export const ATTRACTION_MAX_GROUND_LEVEL = 2;
export type AttractionSceneId = `attraction--${WorldId}--${string}`;
export type WorldSceneId = WorldId | AttractionSceneId;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export function attractionSceneId(parentWorldId: string, buildingId: string): AttractionSceneId | null {
  return isKnownWorldId(parentWorldId) && UUID.test(buildingId)
    ? `attraction--${parentWorldId}--${buildingId}` : null;
}
export function parseAttractionSceneId(value: unknown): { sceneId: AttractionSceneId; parentWorldId: WorldId; buildingId: string } | null {
  if (typeof value !== "string") return null;
  const parts = value.split("--");
  if (parts.length !== 3 || parts[0] !== "attraction") return null;
  const [, parentWorldId, buildingId] = parts;
  const sceneId = attractionSceneId(parentWorldId, buildingId);
  return sceneId && isKnownWorldId(parentWorldId) ? { sceneId, parentWorldId, buildingId } : null;
}
export function isWorldSceneId(value: string): value is WorldSceneId {
  return isKnownWorldId(value) || !!parseAttractionSceneId(value);
}
export function sceneRootWorldId(value: string): WorldId | null {
  return isKnownWorldId(value) ? value : parseAttractionSceneId(value)?.parentWorldId ?? null;
}
export function worldSceneMaxGroundLevel(value: string): number {
  return parseAttractionSceneId(value) ? ATTRACTION_MAX_GROUND_LEVEL : PET_PARK_MAX_GROUND_LEVEL;
}
/** Roaming uses the existing world scene key, or worldId-buildingId inside a room. */
export function attractionRoamSceneId(value: string): AttractionSceneId | null {
  const outdoor = parseAttractionSceneId(value);
  if (outdoor) return outdoor.sceneId;
  const roomId = value.slice(-36);
  if (value.at(-37) !== "-" || !UUID.test(roomId)) return null;
  return parseAttractionSceneId(value.slice(0, -37))?.sceneId ?? null;
}

/** Local outdoor dimmer, independent of the scene's ground and room artwork. */
export const attractionLightingKey = (sceneId: string) => "attraction-lighting:" + sceneId;
export function parseAttractionDimmer(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 100 ? value : null;
}
