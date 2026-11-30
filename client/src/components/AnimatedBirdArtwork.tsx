import { sceneryArtworkUrl, birdDisplayParts, hasBirdFlightArtwork, type BirdView, type AnimatedScenery, type SceneryLayer } from "@shared/animatedInsects";
import { plantLayerStyle } from "./AnimatedPlantArtwork";
import "./AnimatedBirdArtwork.css";

export type BirdPose = "up" | "down";
export const birdPoseVisible = (part:string|undefined,view:BirdView,pose:BirdPose):boolean=>{
  if(!part)return true;
  if(view==="front"){
    if(part==="leftWingUp"||part==="rightWingUp")return pose==="up";
    if(part==="leftWingDown"||part==="rightWingDown")return pose==="down";
    return true;
  }
  if(part==="backWingUp"||part==="frontWingUp")return pose==="up";
  if(part==="backWingDown"||part==="frontWingDown")return pose==="down";
  return true;
};

/** Two distinct view sets; pose-alternative images never stack together.
 * Legacy single-wing and single-eye layers remain visible in front mode.
 * The eye swaps happen on the same clock, ensuring no blank eyelids. */
export default function AnimatedBirdArtwork({bird,layers=bird.layers,animated=true,draftUrl,guide=false,publicArtwork=false,view="front"}:{
  bird:AnimatedScenery;layers?:SceneryLayer[];animated?:boolean;draftUrl?:string;guide?:boolean;publicArtwork?:boolean;view?:BirdView;
}){
  const artwork=(layer="still")=>publicArtwork?"/api/scene-roam/artwork/bird/"+bird.id+"/"+layer:sceneryArtworkUrl("bird",bird.id,layer);
  const active=birdDisplayParts(layers,view);
  const flightMissing=view==="side"&&!hasBirdFlightArtwork(layers);
  const hasClosed=active.some(l=>l.part==="closedEyes");
  const hasOpen=active.some(l=>l.part==="openEyes");
  return <div className={"pointer-events-none absolute inset-0 bird-artwork "+(animated?"bird-animated":"bird-still")} data-testid="animated-bird-artwork" data-bird-view={view} aria-hidden="true">
    {(!active.length||guide||flightMissing)&&<img src={artwork()} alt="" draggable={false} className={"absolute inset-0 h-full w-full object-contain "+(active.length?"opacity-25":"")}/>}
    {active.map(layer=>{
      const part=layer.part??"";
      // Force the back wing behind the body and eyes over the head,
      // independent of author upload/reorder order.
      const stack=part.startsWith("backWing")?0:part==="tail"?1:part==="body"?2:part.includes("Wing")?3:part==="head"?4:part==="openEyes"||part==="closedEyes"||part==="eye"?5:3;
      const blink=animated&&hasClosed&&hasOpen&&(part==="openEyes"||part==="closedEyes");
      const wing=animated&&(part.endsWith("WingUp")||part.endsWith("WingDown"));
      return <img key={layer.id} data-bird-part={part} src={layer.id==="draft"?draftUrl:artwork(layer.id)}
        alt="" draggable={false}
        className={"absolute select-none "+(blink?"bird-eyes-"+(part==="openEyes"?"open":"closed"):wing?"bird-pose-"+(part.endsWith("Up")?"up":"down"):animated&&part==="tail"?"bird-motion-tail":"")}
        style={{...plantLayerStyle(layer),zIndex:stack,transformOrigin:`${(layer.pivotX??.5)*100}% ${(layer.pivotY??.5)*100}%`}}/>;
    })}
  </div>;
}
