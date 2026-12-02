import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { DEFAULT_COSTUME_BAR_POSITION, type CostumeBarConfig } from "@shared/worlds/worldCostumeShop";
import WorldCostumeBarArtwork from "./WorldCostumeBarArtwork";

export default function WorldCostumeBarHud({config,children,dragProps,editor=false}: {
  config: CostumeBarConfig; children?: ReactNode; editor?: boolean;
  dragProps?: Pick<ComponentPropsWithoutRef<"div">,"onPointerDown"|"onPointerMove"|"onPointerUp"|"onPointerCancel"|"onLostPointerCapture">;
}) {
  const {xPct,yPct}=config.position ?? DEFAULT_COSTUME_BAR_POSITION;
  return <div className={"pointer-events-none absolute inset-x-0 " + (editor ? "z-10" : "z-30")} style={{top:8,bottom:"max(8px, env(safe-area-inset-bottom, 0px))"}}>
    <div data-testid="world-costume-bar-hud" {...dragProps}
      className={"absolute " + (dragProps ? "pointer-events-auto cursor-move touch-none" : "pointer-events-none")}
      style={{left:xPct*100+"%",top:yPct*100+"%",width:config.size+"%",transform:`translate(${-xPct*100}%,${-yPct*100}%)`}}>
      {children ?? <>
        <p className="mx-auto w-fit max-w-full rounded-full bg-black/75 px-2 py-1 text-center text-[10px] font-fantasy text-[#ffe1a0]">Select a pet to view adornments</p>
        <WorldCostumeBarArtwork config={config} fill/>
      </>}
    </div>
  </div>;
}
