import { sceneryArtworkUrl, birdDisplayParts, hasBirdFlightArtwork, birdHasBlinkFrame, type BirdView, type AnimatedScenery, type SceneryLayer } from "@shared/animatedInsects";
import { plantLayerStyle } from "./AnimatedPlantArtwork";
import PetSleepZzz from "./PetSleepZzz";
import "./AnimatedBirdArtwork.css";

export type BirdPose = "up" | "down";

/** Wings are alternate authored frames, not independently rotated images.
 * The entire head/eye assembly shares one saved neck pivot. */
export default function AnimatedBirdArtwork({
  bird,layers=bird.layers,animated=true,draftUrl,guide=false,publicArtwork=false,
  view="front",previewPose="down",previewEyes="open",motion=view==="side"?"flight":"idle",stillOnly=false,scene=false,
}:{
  bird:AnimatedScenery;layers?:SceneryLayer[];animated?:boolean;draftUrl?:string;
  guide?:boolean;publicArtwork?:boolean;view?:BirdView;motion?:"idle"|"flight";stillOnly?:boolean;scene?:boolean;
  previewPose?:BirdPose;previewEyes?:"open"|"closed";
}){
  const artwork=(layer="still")=>publicArtwork?"/api/scene-roam/artwork/bird/"+bird.id+"/"+layer:sceneryArtworkUrl("bird",bird.id,layer);
  const uploaded=stillOnly?[]:birdDisplayParts(layers,view);
  const active=uploaded.filter(layer=>{
    if(layer.part==="eye")return !uploaded.some(other=>other.part==="openEyes");
    if(layer.part==="leftWing")return !uploaded.some(other=>other.part==="leftWingUp"||other.part==="leftWingDown");
    if(layer.part==="rightWing")return !uploaded.some(other=>other.part==="rightWingUp"||other.part==="rightWingDown");
    return true;
  });
  const flightMissing=!scene&&view==="side"&&!hasBirdFlightArtwork(layers);
  const has=(part:string)=>active.some(layer=>layer.part===part);
  const head=active.find(layer=>layer.part==="head");
  const headPart=(layer:SceneryLayer)=>layer.part==="head"||layer.part==="openEyes"||layer.part==="closedEyes"||layer.part==="eye";
  const headPivot=head
    ? `${(head.x-head.width/2+head.width*(head.pivotX??.5))*100}% ${(head.y-head.height/2+head.height*(head.pivotY??.5))*100}%`
    : "50% 50%";
  const renderLayer=(layer:SceneryLayer)=>{
    const part=layer.part??"";
    const pose=part.match(/^(.*Wing)(Up|Down)$/);
    const hasPair=!!pose&&has(pose[1]+(pose[2]==="Up"?"Down":"Up"));
    const eyes=part==="openEyes"||part==="closedEyes"||part==="eye";
    const isClosed=part==="closedEyes";
    const hasEyePair=eyes&&birdHasBlinkFrame(part,has);
    const hiddenStatic=!animated&&(
      (hasPair&&pose![2].toLowerCase()!==previewPose)||
      (hasEyePair&&(isClosed?"closed":"open")!==previewEyes)
    );
    if(hiddenStatic)return null;
    const stack=part.startsWith("backWing")?0:part==="tail"?1:part==="body"?2:part.includes("Wing")?3:part==="head"?4:eyes?5:3;
    const blink=animated&&hasEyePair;
    const wing=animated&&hasPair;
    const legacyWing=animated&&(part==="leftWing"||part==="rightWing");
    return <img key={layer.id} data-bird-part={part} src={layer.id==="draft"?draftUrl:artwork(layer.id)}
      alt="" draggable={false}
      className={"absolute select-none "+(blink?"bird-eyes-"+(isClosed?"closed":"open"):wing?"bird-pose-"+(pose![2]==="Up"?"up":"down"):legacyWing?"bird-legacy-wing":animated&&part==="tail"?"bird-motion-tail":"")}
      style={{...plantLayerStyle(layer),zIndex:stack,transformOrigin:`${(layer.pivotX??.5)*100}% ${(layer.pivotY??.5)*100}%`}}/>;
  };
  return <div className={"pointer-events-none absolute inset-0 bird-artwork "+(animated?"bird-animated bird-motion-"+motion:"bird-still")} data-testid="animated-bird-artwork" data-bird-view={view} data-bird-motion={animated?motion:"static"} aria-hidden="true">
    {(!active.length||guide||flightMissing)&&<img src={artwork()} alt="" draggable={false} className={"absolute inset-0 h-full w-full object-contain "+(active.length?"opacity-25":"")}/>}
    {active.filter(layer=>!headPart(layer)).map(renderLayer)}
    {active.some(headPart)&&<div className={"absolute inset-0 "+(animated&&head?"bird-motion-head":"")} data-bird-head-group style={{zIndex:4,transformOrigin:headPivot}}>
      {active.filter(headPart).map(renderLayer)}
    </div>}
    {animated&&motion==="idle"&&<div className="bird-sleep-symbols absolute inset-0" data-bird-state="sleep"><PetSleepZzz/></div>}
  </div>;
}
