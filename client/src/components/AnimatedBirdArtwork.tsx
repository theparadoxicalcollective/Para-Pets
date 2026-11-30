import { sceneryArtworkUrl, birdDisplayParts, hasBirdFlightArtwork, birdHasBlinkFrame, type BirdView, type AnimatedScenery, type SceneryLayer } from "@shared/animatedInsects";
import { plantLayerStyle } from "./AnimatedPlantArtwork";
import "./AnimatedBirdArtwork.css";

export type BirdPose = "up" | "down";

/** Author-supplied pose alternatives are never shown together. Missing
 * alternatives stay visible instead of blinking out on every other beat. */
export default function AnimatedBirdArtwork({
  bird,layers=bird.layers,animated=true,draftUrl,guide=false,publicArtwork=false,
  view="front",previewPose="up",previewEyes="open",roaming=false,
}:{
  bird:AnimatedScenery;layers?:SceneryLayer[];animated?:boolean;draftUrl?:string;
  guide?:boolean;publicArtwork?:boolean;view?:BirdView;roaming?:boolean;
  previewPose?:BirdPose;previewEyes?:"open"|"closed";
}){
  const artwork=(layer="still")=>publicArtwork?"/api/scene-roam/artwork/bird/"+bird.id+"/"+layer:sceneryArtworkUrl("bird",bird.id,layer);
  const uploaded=birdDisplayParts(layers,view);
  // Existing birds can be updated gradually: modern eye and wing images take
  // over from old single-frame uploads as soon as replacements are saved.
  const active=uploaded.filter(layer=>{
    if(layer.part==="eye")return !uploaded.some(other=>other.part==="openEyes"||other.part==="closedEyes");
    if(layer.part==="leftWing")return !uploaded.some(other=>other.part==="leftWingUp"||other.part==="leftWingDown");
    if(layer.part==="rightWing")return !uploaded.some(other=>other.part==="rightWingUp"||other.part==="rightWingDown");
    return true;
  });
  const flightMissing=!roaming&&view==="side"&&!hasBirdFlightArtwork(layers);
  const has=(part:string)=>active.some(layer=>layer.part===part);
  return <div className={"pointer-events-none absolute inset-0 bird-artwork "+(animated?"bird-animated":"bird-still")} data-testid="animated-bird-artwork" data-bird-view={view} aria-hidden="true">
    {(!active.length||guide||flightMissing)&&<img src={artwork()} alt="" draggable={false} className={"absolute inset-0 h-full w-full object-contain "+(active.length?"opacity-25":"")}/>}
    {active.map(layer=>{
      const part=layer.part??"";
      const pose=part.match(/^(.*Wing)(Up|Down)$/);
      const hasPair=!!pose&&has(pose[1]+(pose[2]==="Up"?"Down":"Up"));
      const eyes=part==="openEyes"||part==="closedEyes";
      const hasEyePair=eyes&&birdHasBlinkFrame(part,has);
      const hiddenStatic=!animated&&(
        (hasPair&&pose![2].toLowerCase()!==previewPose)||
        (hasEyePair&&(part==="openEyes"?"open":"closed")!==previewEyes)
      );
      if(hiddenStatic)return null;
      // Back wings behind body; eye variants over head. Other roles retain
      // their own authored image bounds and attachment pivots.
      const stack=part.startsWith("backWing")?0:part==="tail"?1:part==="body"?2:part.includes("Wing")?3:part==="head"?4:eyes||part==="eye"?5:3;
      const blink=animated&&hasEyePair;
      const wing=animated&&hasPair;
      const legacyWing=animated&&roaming&&(part==="leftWing"||part==="rightWing");
      return <img key={layer.id} data-bird-part={part} src={layer.id==="draft"?draftUrl:artwork(layer.id)}
        alt="" draggable={false}
        className={"absolute select-none "+(blink?"bird-eyes-"+(part==="openEyes"?"open":"closed"):wing?"bird-pose-"+(pose![2]==="Up"?"up":"down"):legacyWing?"bird-legacy-"+part:animated&&part==="tail"?"bird-motion-tail":"")}
        style={{...plantLayerStyle(layer),zIndex:stack,transformOrigin:`${(layer.pivotX??.5)*100}% ${(layer.pivotY??.5)*100}%`}}/>;
    })}
  </div>;
}
