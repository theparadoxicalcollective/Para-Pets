import { sceneryArtworkUrl, type AnimatedScenery, type SceneryLayer } from "@shared/animatedInsects";
import { plantLayerStyle } from "./AnimatedPlantArtwork";
import "./AnimatedBirdArtwork.css";

/** Bird layers use independently phased animation clocks. The back-to-front
 * stack stays exactly as authored; wings hinge at their editable joints. */
export default function AnimatedBirdArtwork({bird,layers=bird.layers,animated=true,draftUrl,guide=false,publicArtwork=false}:{
  bird:AnimatedScenery;layers?:SceneryLayer[];animated?:boolean;draftUrl?:string;guide?:boolean;publicArtwork?:boolean;
}){
  const artwork=(layer="still")=>publicArtwork?"/api/scene-roam/artwork/bird/"+bird.id+"/"+layer:sceneryArtworkUrl("bird",bird.id,layer);
  return <div className="pointer-events-none absolute inset-0" data-testid="animated-bird-artwork" aria-hidden="true">
    {(!layers.length||guide)&&<img src={artwork()} alt="" draggable={false} className={"absolute inset-0 h-full w-full object-contain "+(layers.length?"opacity-25":"")}/>}
    {layers.map(layer=><img key={layer.id} data-bird-part={layer.part} src={layer.id==="draft"?draftUrl:artwork(layer.id)}
      alt="" draggable={false} className={"absolute select-none "+(animated?"bird-motion-"+layer.part:"")}
      style={{...plantLayerStyle(layer),transformOrigin:`${(layer.pivotX??.5)*100}% ${(layer.pivotY??.5)*100}%`}}/>)}
  </div>;
}
