export type HomeDecorLamp = { x: number; y: number; size: number };
export const MAX_HOME_DECOR_LAMPS = 6;
export const MAX_HOME_TANK_FISH = 12;
export const DEFAULT_HOME_TANK_FISH = 4;
export const HOME_TANK_SLOT_PREFIX = "home-tank:";
export const homeTankSlot = (placementId: string) => HOME_TANK_SLOT_PREFIX + placementId;
export const homeDecorHabitatKey = (decorId: string) => "home-decor-habitat:" + decorId;

export type HomeDecorHabitat = {
  extraLamps: HomeDecorLamp[];
  fishCapacity: number;
};

export function validHomeTankCapacity(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= MAX_HOME_TANK_FISH;
}

export function validHomeDecorLamps(value: unknown): value is HomeDecorLamp[] {
  return Array.isArray(value) && value.length < MAX_HOME_DECOR_LAMPS && value.every(lamp =>
    lamp && Number.isFinite(lamp.x) && lamp.x >= -.5 && lamp.x <= 1.5 &&
    Number.isFinite(lamp.y) && lamp.y >= -.5 && lamp.y <= 1.5 &&
    Number.isInteger(lamp.size) && lamp.size >= 10 && lamp.size <= 220);
}

export function readHomeDecorHabitat(value?: string): HomeDecorHabitat {
  let data;
  try { data = JSON.parse(value ?? "{}"); } catch { data = {}; }
  return {
    extraLamps: validHomeDecorLamps(data?.extraLamps) ? data.extraLamps : [],
    fishCapacity: validHomeTankCapacity(data?.fishCapacity) ? data.fishCapacity : DEFAULT_HOME_TANK_FISH,
  };
}

export function homeTankTransferState(currentSlot: string, inAquarium: boolean, slot: string, action: "add" | "remove") {
  if (action === "add") return inAquarium ? currentSlot === slot ? "unchanged" : "unavailable" : "move";
  return inAquarium ? currentSlot === slot ? "move" : "unavailable" : "unchanged";
}
