import { isWorldDecorSurface, type WorldDecorSurface } from "./decorSurface";

export const HOME_DECOR_SURFACE_PREFIX = "home-decor-surface:";
export function homeDecorSurfaceKey(id: string) { return HOME_DECOR_SURFACE_PREFIX + id; }
export function readHomeDecorSurface(value: unknown): WorldDecorSurface {
  return isWorldDecorSurface(value) ? value : "barrier";
}

export function validHomeDecorName(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= 120;
}
export function validHomeDecorPrice(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 2147483647;
}
export type HomeDecorDetails = { name: string; price: number; decorSurface: WorldDecorSurface };
