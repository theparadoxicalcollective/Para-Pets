import { sceneNpcIdleClass } from "@/components/MiniPetRenderer";
import type { BankerPosition } from "@shared/worlds/worldBanks";
import type { CSSProperties, ComponentPropsWithoutRef } from "react";
import WorldSceneArtwork from "./WorldSceneArtwork";

export function bankerSceneStyle(position: BankerPosition, width: number, height: number): CSSProperties {
  const size = position.size * width / 850;
  return { left: position.xPct * width, top: position.yPct * height, width: size, height: size,
    transform: "translate(-50%, -50%)", zIndex: Math.round(position.yPct * 10000) };
}

/** Shared by the room editor and player room, aligned with the existing
 * 850px-authored interior decor plane. Animation is on the image so it never
 * changes the position, hit targets, or mirrored facing. */
export default function WorldBankerArtwork({ banker, position, width, height, editor = false, dragProps, onTalk }: {
  banker: { name: string; imageUrl: string }; position: BankerPosition; width: number; height: number; editor?: boolean;
  onTalk?: () => void;
  dragProps?: Pick<ComponentPropsWithoutRef<"div">,"onPointerDown"|"onPointerMove"|"onPointerUp"|"onPointerCancel"|"onLostPointerCapture">;
}) {
  const style = bankerSceneStyle(position, width, height);
  const className = "pointer-events-none absolute inset-0 h-full w-full select-none object-contain " + sceneNpcIdleClass("breath");
  const artwork = <div className="pointer-events-none absolute inset-0" style={{ transform: position.flipped ? "scaleX(-1)" : undefined }}>
      {editor ? <img src={banker.imageUrl} alt={banker.name} className={className} draggable={false}/>
        : <WorldSceneArtwork imageUrl={banker.imageUrl} cssSize={Number(style.width)} alt={banker.name} className={className} draggable={false}/>}
    </div>;
  if (onTalk) return <button type="button" data-testid="world-player-hatchery-npc" data-world-interior-action="hatchery"
    aria-label={"Talk to " + banker.name} onClick={onTalk}
    className="pointer-events-auto absolute touch-none rounded-md bg-transparent focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-200"
    style={style}>{artwork}</button>;
  return <div data-testid={editor ? "world-editor-banker-artwork" : "world-player-banker-artwork"}
    className={dragProps ? "pointer-events-auto absolute cursor-move touch-none" : "pointer-events-none absolute"} style={style}
    {...dragProps}>{artwork}</div>;
}
