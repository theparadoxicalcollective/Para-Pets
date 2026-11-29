import { validSwimAreas, type WorldSwimArea, type WorldSwimScene } from "./worlds/worldSwimAreas";

/** Artwork-local coordinates: the same square object-contain box used in all three scenes. */
export type DecorSwimScene = WorldSwimScene;
export type DecorSwimScope = "world" | "park" | "home";
export const DECOR_SWIM_AREA_LIMIT = 4;
export const DECOR_SWIM_FISH_LIMIT = 12;
export const decorSwimKey = (scope: DecorSwimScope, id: string) => `decor-swim-areas:${scope}:${id}`;

export function validDecorSwimAreas(value: unknown): value is WorldSwimArea[] {
  return validSwimAreas(value) && value.length <= DECOR_SWIM_AREA_LIMIT &&
    value.every(a => a.buildingId === null && a.groundLevel === 1) &&
    value.reduce((n, a) => n + a.fish.length, 0) <= DECOR_SWIM_FISH_LIMIT;
}
export function readDecorSwimAreas(value: string): WorldSwimArea[] {
  try {
    const parsed: unknown = JSON.parse(value);
    return validDecorSwimAreas(parsed) ? parsed : [];
  } catch { return []; }
}
