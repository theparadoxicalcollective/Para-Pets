import type { HomeDecorHabitat } from "./homeDecorHabitat";
import { isDecorSurface, type DecorSurface } from "./decorSurface";

export const HOME_DECOR_SURFACE_PREFIX = "home-decor-surface:";
export function homeDecorSurfaceKey(id: string) { return HOME_DECOR_SURFACE_PREFIX + id; }
export type HomeDecorSurface = DecorSurface | "fence";
export function isHomeDecorSurface(value: unknown): value is HomeDecorSurface {
  return value === "fence" || isDecorSurface(value);
}
export function readHomeDecorSurface(value: unknown): HomeDecorSurface {
  return isHomeDecorSurface(value) ? value : "barrier";
}

export function validHomeDecorName(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= 120;
}
export function validHomeDecorPrice(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 2147483647;
}
export type HomeDecorDetails = { name: string; price: number; decorSurface: HomeDecorSurface } & Partial<HomeDecorHabitat>;
