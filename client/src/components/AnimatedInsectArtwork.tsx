import type { ReactNode } from "react";
import { jointAncestors, jointOrigin, resolvedJointLayers } from "@shared/artworkJoints";
import { sceneryArtworkUrl, insectLayerView, type InsectView, type AnimatedScenery, type SceneryLayer } from "@shared/animatedInsects";
import { plantLayerStyle } from "./AnimatedPlantArtwork";
import "./AnimatedInsectArtwork.css";

/** One insect catalog record can carry front and side renderings.
 * Wingless types never synthesize wing artwork. Older six-part insects
 * have no view tag and remain entirely front-facing. */
export default function AnimatedInsectArtwork({
  insect,layers=insect.layers,animated=true,draftUrl,guide=false,publicArtwork=false,view="front",
}:{
  insect:AnimatedScenery;layers?:SceneryLayer[];animated?:boolean;draftUrl?:string;guide?:boolean;publicArtwork?:boolean;view?:InsectView;
}){
  const artwork=(layer="still")=>publicArtwork?"/api/scene-roam/artwork/insect/"+insect.id+"/"+layer:sceneryArtworkUrl("insect",insect.id,layer);
  const active=resolvedJointLayers(layers.filter(layer=>insectLayerView(layer)===view));
  return <div className="pointer-events-none absolute inset-0" data-testid="animated-insect-artwork" data-insect-view={view} aria-hidden="true">
    {(!active.length||guide)&&<img src={artwork()} alt="" draggable={false} className={"absolute inset-0 h-full w-full object-contain "+(active.length?"opacity-25":"")}/>}
    {active.map(layer=>{
      const part=layer.part??"";
      const frontWing = view === "front" && (part === "leftWing" || part === "rightWing");
      const stack = part.startsWith("back") ? 0 : frontWing ? 1
        : part === "body" ? 2 : part === "head" ? 3 : part.startsWith("front") ? 5 : 4;
      const image=<img data-insect-part={part} src={layer.id==="draft"?draftUrl:artwork(layer.id)} alt="" draggable={false}
        className={"absolute select-none "+(animated?"insect-motion-"+part:"")}
        style={{...plantLayerStyle(layer),zIndex:stack,transformOrigin:`${(layer.pivotX??.5)*100}% ${(layer.pivotY??.5)*100}%`}}/>;
      const parents=animated?jointAncestors(layer,active):[];
      if(!parents.length)return <div key={layer.id} className="absolute inset-0" style={{zIndex:stack}}>{image}</div>;
      return <div key={layer.id} className="absolute inset-0" style={{zIndex:stack}}>
        {parents.reduceRight<ReactNode>((child,parent)=><div className={"absolute inset-0 insect-motion-"+parent.part} style={{transformOrigin:jointOrigin(parent)}}>{child}</div>,image)}
      </div>;
    })}
  </div>;
}
