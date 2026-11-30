import { plantArtworkUrl, type AnimatedPlant, type PlantLayer } from "@shared/animatedPlants";
import "./AnimatedPlantArtwork.css";

export function plantLayerStyle(layer:PlantLayer) {
  return {left:(layer.x-layer.width/2)*100+"%",top:(layer.y-layer.height/2)*100+"%",width:layer.width*100+"%",height:layer.height*100+"%"};
}

/** Layers are intentionally rendered in array order (back to front).
 * No duplicated still artwork under a partially assembled animated plant. */
export default function AnimatedPlantArtwork({plant,layers=plant.layers,animated=true,draftUrl,guide=false}:{plant:AnimatedPlant;layers?:PlantLayer[];animated?:boolean;draftUrl?:string;guide?:boolean}){
  return <div className="pointer-events-none absolute inset-0" data-testid="animated-plant-artwork" aria-hidden="true">
    {guide&&layers.length>0&&<img src={plantArtworkUrl(plant.id)} alt="" draggable={false} className="absolute inset-0 h-full w-full object-contain opacity-25"/>}
    <div data-testid="animated-plant-sway" className={"absolute inset-0 "+(animated&&layers.length>0?"animated-plant-sway":"")}>
      {!layers.length?<img src={plantArtworkUrl(plant.id)} alt="" draggable={false} className="absolute inset-0 h-full w-full object-contain"/>:
        layers.map(layer=><img key={layer.id} data-plant-layer={layer.id} src={layer.id==="draft"?draftUrl:plantArtworkUrl(plant.id,layer.id)}
          alt="" draggable={false} className="absolute select-none" style={plantLayerStyle(layer)}/>)}
    </div>
  </div>;
}
