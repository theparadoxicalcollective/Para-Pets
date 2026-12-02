import type { CSSProperties, ReactNode } from "react";
import green from "@assets/uploads/GreenCostumeBar.png";
import red from "@assets/uploads/RedCostumeBar.png";
import purple from "@assets/uploads/PurpleCostumeBar.png";
import blue from "@assets/uploads/BlueCostumeBar.png";
import { COSTUME_BAR_ARTWORK_SIZE, COSTUME_BAR_SLOT_RECTS, type CostumeBarConfig } from "@shared/worlds/worldCostumeShop";

const artwork = { green, red, purple, blue };
export function costumeBarSlotStyle(slot: number): CSSProperties {
  const rect = COSTUME_BAR_SLOT_RECTS[slot - 1];
  return {
    position: "absolute",
    left: rect.x / COSTUME_BAR_ARTWORK_SIZE.width * 100 + "%",
    top: rect.y / COSTUME_BAR_ARTWORK_SIZE.height * 100 + "%",
    width: rect.width / COSTUME_BAR_ARTWORK_SIZE.width * 100 + "%",
    height: rect.height / COSTUME_BAR_ARTWORK_SIZE.height * 100 + "%",
  };
}

/** One proportional artwork surface for the editor preview and the actual
 * shop. The slot hit areas use this same coordinate system on every screen. */
export default function WorldCostumeBarArtwork({ config, children, fill = false }: { config: CostumeBarConfig; children?: ReactNode; fill?: boolean }) {
  return <div data-testid="world-costume-bar" data-color={config.color} data-size={config.size}
    className="relative mx-auto pointer-events-none select-none"
    style={{ width: fill ? "100%" : config.size + "%", aspectRatio: "3 / 1", containerType: "inline-size" }}>
    <img src={artwork[config.color]} alt="" draggable={false} className="absolute inset-0 h-full w-full object-fill"/>
    {children}
  </div>;
}
