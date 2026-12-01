import { useState, type CSSProperties, type ReactNode } from "react";
import { jointAncestors, jointOrigin, resolvedJointLayers } from "@shared/artworkJoints";
import { canInferBirdWingHinge, getBirdWingGeometry, rememberBirdWingMask } from "@/lib/birdWingGeometry";
import { sceneryArtworkUrl, birdDisplayParts, birdLayerDepth, birdWingMotion, hasBirdFlightArtwork, birdHasBlinkFrame, type BirdView, type AnimatedScenery, type SceneryLayer } from "@shared/animatedInsects";
import { plantLayerStyle } from "./AnimatedPlantArtwork";
import PetSleepZzz from "./PetSleepZzz";
import "./AnimatedBirdArtwork.css";

export type BirdPose = "up" | "down";

/** Front-facing open wings flap around their saved shoulder joints; side
 * flight switches between the two authored stroke poses. The head/eye assembly shares one neck pivot,
 * and the entire rig breathes around its fixed bottom-center perch. */
export default function AnimatedBirdArtwork({
  bird,layers=bird.layers,animated=true,draftUrl,guide=false,publicArtwork=false,
  view="front",previewPose="down",previewEyes="open",motion=view==="side"?"flight":"idle",stillOnly=false,scene=false,sleeping=false,
}:{
  bird:AnimatedScenery;layers?:SceneryLayer[];animated?:boolean;draftUrl?:string;
  guide?:boolean;publicArtwork?:boolean;view?:BirdView;motion?:"idle"|"flight";stillOnly?:boolean;scene?:boolean;
  previewPose?:BirdPose;previewEyes?:"open"|"closed";sleeping?:boolean;
}){
  const [, refreshGeometry]=useState(0);
  // Overnight sleep chooses the actual folded-wing and closed-eye pose,
  // rather than pausing an arbitrary moment of a flight/blink animation.
  if(sleeping){animated=false;previewPose="down";previewEyes="closed";}

  const artwork=(layer="still")=>publicArtwork?"/api/scene-roam/artwork/bird/"+bird.id+"/"+layer:sceneryArtworkUrl("bird",bird.id,layer);
  const uploaded=stillOnly?[]:resolvedJointLayers(birdDisplayParts(layers,view));
  const active=uploaded.filter(layer=>{
    if(layer.part==="eye")return !uploaded.some(other=>other.part==="openEyes");
    if(layer.part==="leftWing"||layer.part==="rightWing")return !uploaded.some(other=>
      other.part===layer.part+"Up"||(!(animated&&motion==="flight")&&other.part===layer.part+"Down"));
    return true;
  });
  const flightMissing=!scene&&view==="side"&&!hasBirdFlightArtwork(layers);
  const has=(part:string)=>active.some(layer=>layer.part===part);
  const head=active.find(layer=>layer.part==="head");
  const body=active.find(layer=>layer.part==="body");
  // Full-canvas uploads follow the editor's left-facing side guide. A
  // cropped right-facing composition can instead infer its direction.
  const sideSweep=head&&body&&head.x>body.x+.025?"42deg":"-42deg";
  const headPart=(layer:SceneryLayer)=>layer.part==="head"||layer.part==="openEyes"||layer.part==="closedEyes"||layer.part==="eye";
  const headPivot=head
    ? `${(head.x-head.width/2+head.width*(head.pivotX??.5))*100}% ${(head.y-head.height/2+head.height*(head.pivotY??.5))*100}%`
    : "50% 50%";
  const sleepAnchor=head ? {x:Math.min(.88,head.x+head.width*.28),y:Math.max(.08,head.y-head.height*.34)} : undefined;
  const explicit=active.some(layer=>layer.jointParentId);
  const stackFor=(part:string)=>birdLayerDepth(view,part);
  const renderLayer=(layer:SceneryLayer)=>{
    const part=layer.part??"";
    const pose=part.match(/^(.*Wing)(Up|Down)$/);
    const hasPair=!!pose&&has(pose[1]+(pose[2]==="Up"?"Down":"Up"));
    const eyes=part==="openEyes"||part==="closedEyes"||part==="eye";
    const isClosed=part==="closedEyes";
    const hasEyePair=eyes&&birdHasBlinkFrame(part,has);
    const hiddenStatic=!animated&&(
      (pose&&(hasPair||view==="front")&&pose[2].toLowerCase()!==previewPose)||
      (hasEyePair&&(isClosed?"closed":"open")!==previewEyes)
    );
    if(hiddenStatic)return null;
    const stack=stackFor(part);
    const blink=animated&&hasEyePair;
    const wingClass=animated?birdWingMotion(view,part,has):"";
    // Front wings sweep in opposite directions; both side wings travel
    // together. Never mirror the authored images or displace their pivots.
    const sweep=part.startsWith("leftWing")?38:part.startsWith("rightWing")?-38:Number.parseFloat(sideSweep);
    const up=pose&&active.find(other=>other.part===pose[1]+"Up");
    const down=pose&&active.find(other=>other.part===pose[1]+"Down");
    const auto=animated&&hasPair&&up&&down&&canInferBirdWingHinge(up,down);
    const maskKey=(item:SceneryLayer)=>bird.id+":"+item.id;
    const aspect=(Number.isFinite(bird.aspect)&&bird.aspect>0?bird.aspect:1)*layer.width/layer.height;
    const inferred=auto?getBirdWingGeometry(maskKey(up),maskKey(down),aspect):undefined;
    // If two padded images have no reliable common opaque shoulder,
    // make the fallback sweep modest rather than swing them off the body.
    const angle=inferred?.sweep??(auto?sweep*.24:sweep);
    const pivotX=inferred?.pivot.x??layer.pivotX??.5,pivotY=inferred?.pivot.y??layer.pivotY??.5;
    // The down frame may already have loaded in the static editor.
    const sample=auto&&inferred===undefined?(image:HTMLImageElement)=>{
      if(!image.complete||!image.naturalWidth)return;
      rememberBirdWingMask(maskKey(layer),image);
      if(getBirdWingGeometry(maskKey(up),maskKey(down),aspect)!==undefined)refreshGeometry(n=>n+1);
    }:undefined;
    const image=<img key={layer.id} data-bird-part={part} src={layer.id==="draft"?draftUrl:artwork(layer.id)}
      alt="" draggable={false}
      ref={sample?image=>{if(image)sample(image);}:undefined}
      onLoad={sample?event=>sample(event.currentTarget):undefined}
      className={"absolute select-none "+(blink?"bird-eyes-"+(isClosed?"closed":"open"):wingClass|| (animated&&part==="tail"?"bird-motion-tail":""))}
      style={{...plantLayerStyle(layer),zIndex:stack,...(wingClass?{"--bird-wing-sweep":angle+"deg"}:{}),transformOrigin:`${pivotX*100}% ${pivotY*100}%`} as CSSProperties}/>;
    if(!explicit)return image;
    // Use a full-canvas ancestor transform for explicit joint chains; preserve
    // the existing automatic head/eye pairing for unlinked eyes.
    let ancestors=jointAncestors(layer,active);
    if(eyes&&!layer.jointParentId&&head)ancestors=[...jointAncestors(head,active),head];
    if(part==="head")ancestors=[...ancestors,layer];
    const motionClass=(p:SceneryLayer)=>{
      const role=p.part??"";
      if(role==="head")return "bird-motion-head";
      if(role==="tail")return "bird-motion-tail";
      return birdWingMotion(view,role,has);
    };
    const wrapped=animated?ancestors.reduceRight<ReactNode>((child,p)=><div className={"absolute inset-0 "+motionClass(p)}
      style={{transformOrigin:jointOrigin(p),"--bird-wing-sweep":(p.part?.startsWith("leftWing")?38:p.part?.startsWith("rightWing")?-38:Number.parseFloat(sideSweep))+"deg"} as CSSProperties}>{child}</div>,image):image;
    return <div key={layer.id} className="absolute inset-0" style={{zIndex:stack}}>{wrapped}</div>;
  };
  return <div className={"pointer-events-none absolute inset-0 bird-artwork "+(animated?"bird-animated bird-motion-"+motion:"bird-still")} data-testid="animated-bird-artwork" data-bird-view={view} data-bird-motion={animated?motion:"static"} data-bird-sleeping={sleeping||undefined} aria-hidden="true">
    {(guide||flightMissing)&&active.length>0&&<img src={artwork()} alt="" draggable={false} className="absolute inset-0 h-full w-full object-contain opacity-25"/>}
    <div className="bird-rig absolute inset-0" data-bird-rig>
      {!active.length&&<img src={artwork()} alt="" draggable={false} className="absolute inset-0 h-full w-full object-contain"/>}
      {explicit?active.map(renderLayer):active.filter(layer=>!headPart(layer)).map(renderLayer)}
      {!explicit&&active.some(headPart)&&<div className={"absolute inset-0 "+(animated&&head?"bird-motion-head":"")} data-bird-head-group style={{zIndex:stackFor("head"),transformOrigin:headPivot}}>
        {active.filter(headPart).map(renderLayer)}
      </div>}
    </div>
    {sleeping?<PetSleepZzz anchor={sleepAnchor}/>:animated&&motion==="idle"&&<div className="bird-sleep-symbols absolute inset-0" data-bird-state="sleep"><PetSleepZzz anchor={sleepAnchor}/></div>}
  </div>;
}
