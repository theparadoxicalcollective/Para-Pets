import { sceneryArtworkUrl, type AnimatedScenery, type SceneryLayer } from "@shared/animatedInsects";
import { plantLayerStyle } from "./AnimatedPlantArtwork";
import "./AnimatedInsectArtwork.css";

/** Each pair shares a clock, but the wings and antennae use independent
 * periods and phase offsets. Only the uploaded moving parts are transformed. */
export default function AnimatedInsectArtwork({insect,layers=insect.layers,animated=true,draftUrl,guide=false,publicArtwork=false}:{insect:AnimatedScenery;layers?:SceneryLayer[];animated?:boolean;draftUrl?:string;guide?:boolean;publicArtwork?:boolean}){
  const artwork=(layer="still")=>publicArtwork?"/api/scene-roam/artwork/insect/"+insect.id+"/"+layer:sceneryArtworkUrl("insect",insect.id,layer);
  const still=artwork();
  return <div className="pointer-events-none absolute inset-0" data-testid="animated-insect-artwork" aria-hidden="true">
    {(!layers.length||guide)&&<img src={still} alt="" draggable={false} className={"absolute inset-0 h-full w-full object-contain "+(layers.length?"opacity-25":"")}/>}
    {layers.map(layer=><img key={layer.id} data-insect-part={layer.part} src={layer.id==="draft"?draftUrl:artwork(layer.id)} alt="" draggable={false}
      className={"absolute select-none "+(animated?"insect-motion-"+layer.part:"")}
      style={{...plantLayerStyle(layer),transformOrigin:`${(layer.pivotX??.5)*100}% ${(layer.pivotY??.5)*100}%`}}/>)}
  </div>;
}
