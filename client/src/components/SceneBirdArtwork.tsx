import {enclosureStyle,type RoamEnclosure} from "@/lib/roamContainment";
import type { CSSProperties } from "react";
import { birdPerch, roamBirdMotion, roamBirdViews, type RoamCreature } from "@shared/sceneRoam";
import { hasBirdFrontFlightArtwork, type AnimatedScenery } from "@shared/animatedInsects";
import AnimatedBirdArtwork from "./AnimatedBirdArtwork";
import "./SceneBirdArtwork.css";

/** Position the bottom center of the bird at its saved perch. A single
 * positive-delay CSS clock drives the resting poses, sleep and flight.
 * All movement is relative to the authored area, with no per-frame React. */
export default function SceneBirdArtwork({creature,bird,admin=false,enclosure,sleeping=false}:{creature:RoamCreature;bird:AnimatedScenery;admin?:boolean;enclosure?:RoamEnclosure;sleeping?:boolean}){
  const perch=birdPerch(creature), motion=roamBirdMotion(creature.id,creature.speed,perch.x), views=roamBirdViews(bird);
  const aspect=Number.isFinite(bird.aspect)&&bird.aspect>0?bird.aspect:1;
  const perchOnly=creature.perchOnly===true||sleeping;
  // A front-only bird keeps its simple flight. Side flight circles and
  // reuses the two poses on alternating legs, facing the travel direction.
  const frontFlightLayered=hasBirdFrontFlightArtwork(bird.layers);
  const sameFlight=views.outbound==="front"&&views.returning==="front";
  const swirl=views.outbound==="side";
  const facing=(view:"front"|"side",direction:number)=>view==="front"?"front":direction>0?"right":"left";
  const style={
    aspectRatio:aspect,
    "--bird-size":creature.size+"cqw",
    "--bird-aspect":aspect,
    "--bird-perch-x":perch.x*100+"cqw",
    "--bird-perch-y":perch.y*100+"cqh",
    "--bird-cycle":motion.duration+"s",
    "--bird-delay":motion.delay+"s",
    "--bird-wing-duration":motion.wingDuration+"s",
    "--bird-tail-duration":motion.tailDuration+"s",
    "--bird-out-x":motion.outboundX,
    "--bird-out-y":motion.outboundY,
    "--bird-turn-y":motion.turnY,
    "--bird-return-y":motion.returnY,
    "--bird-bank":motion.bank+"deg",
    "--bird-loop-near-x":motion.loopNearX,
    "--bird-loop-far-x":motion.loopFarX,
    "--bird-loop-low-y":motion.loopLowY,
  } as CSSProperties;
  const safeStyle=enclosureStyle(enclosure,aspect,creature.size,plan=>[
    plan.waypoint(perch.x,perch.y,true),
    plan.waypoint(motion.outboundX,motion.turnY),
    plan.waypoint((perch.x+motion.outboundX)/2,motion.outboundY),
    plan.waypoint(.5,motion.loopLowY),
    plan.waypoint(motion.loopNearX,motion.returnY),
    plan.waypoint(motion.loopFarX,motion.turnY),
    plan.waypoint((perch.x+motion.loopFarX)/2,motion.returnY),
  ]);
  return <div className={"scene-bird pointer-events-none absolute "+(perchOnly?"scene-bird-perch-only":"scene-bird-roaming")}
    data-roam-kind="bird" data-roam-creature={creature.id} data-bird-perch-only={creature.perchOnly===true} data-world-animal-sleeping={sleeping||undefined} data-bird-swirl={swirl||undefined} data-roam-large={creature.size>40||undefined} data-roam-contained={!!safeStyle||undefined} style={{...style,...safeStyle}}>
    <div className="scene-bird-track absolute inset-0" data-bird-track>
    <div className="scene-bird-perched absolute inset-0" data-bird-pose="perched">
      <AnimatedBirdArtwork bird={bird} view={views.perched} motion="idle" sleeping={sleeping} stillOnly={!views.frontLayered} publicArtwork={!admin} scene/>
    </div>
    {!perchOnly&&<>
      <div className={"scene-bird-flight absolute inset-0 "+(sameFlight?"scene-bird-flight-both":"scene-bird-flight-out")} data-bird-pose="flight-out" data-bird-facing={facing(views.outbound,motion.direction)}>
        <div className="scene-bird-direction absolute inset-0"><AnimatedBirdArtwork bird={bird} view={views.outbound} motion="flight" stillOnly={views.outbound==="front"&&!frontFlightLayered} publicArtwork={!admin} scene/></div>
      </div>
      {!sameFlight&&<div className="scene-bird-flight scene-bird-flight-return absolute inset-0" data-bird-pose="flight-return" data-bird-facing={facing(views.returning,-motion.direction)}>
        <div className="scene-bird-direction absolute inset-0"><AnimatedBirdArtwork bird={bird} view={views.returning} motion="flight" stillOnly={views.returning==="front"&&!frontFlightLayered} publicArtwork={!admin} scene/></div>
      </div>}
    </>}
    </div>
  </div>;
}
