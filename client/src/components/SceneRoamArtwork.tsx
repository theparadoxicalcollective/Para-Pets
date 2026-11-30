import {useQuery} from "@tanstack/react-query";
import {apiRequest} from "@/lib/queryClient";
import type {CSSProperties} from "react";
import { roamArtworkView, roamInsectFlightViews, roamInsectFlightMotion, type RoamPayload, type RoamScope } from "@shared/sceneRoam";
import { insectVariant } from "@shared/animatedInsects";
import SceneBirdArtwork from "./SceneBirdArtwork";
import AnimatedInsectArtwork from "./AnimatedInsectArtwork";
import "./SceneRoamArtwork.css";

type Props={scope:RoamScope;sceneId:string;data?:RoamPayload;admin?:boolean;editing?:boolean};
/** Drop into the existing camera-transformed, scene-relative art layer. */
export default function SceneRoamArtwork({scope,sceneId,data,admin=false,editing=false}:Props){
  const url=(admin?"/api/admin":"/api")+ "/scene-roam/"+scope+"/"+sceneId;
  const result=useQuery<RoamPayload>({queryKey:[url],queryFn:async()=>(await apiRequest("GET",url)).json(),enabled:!data&&!!sceneId,staleTime:30_000,refetchOnWindowFocus:false});
  const scene=data??result.data;
  if(!Array.isArray(scene?.areas)||!scene.areas.length||!scene.catalog)return null;
  return <div className="pointer-events-none absolute inset-0" data-testid="scene-roam-artwork" data-roam-editing={editing||undefined} aria-hidden="true">
    {scene.areas.map(area=><div key={area.id} data-roam-area={area.id} className="scene-roam-area pointer-events-none absolute"
      style={{left:(area.x*100)+"%",top:(area.y*100)+"%",width:(area.width*100)+"%",height:(area.height*100)+"%"}}>
      {area.creatures.filter(c=>c.kind==="bird").map(c=>{
        const asset=scene.catalog["bird:"+c.assetId];
        return asset?<SceneBirdArtwork key={c.id+":"+(c.perchOnly===true)+":"+(c.perch?.x??.5)+":"+(c.perch?.y??.5)} creature={c} bird={asset} admin={admin}/>:null;
      })}
      <div className={"pointer-events-none absolute inset-0 "+(area.creatures.some(c=>c.kind==="insect"&&(c.start||c.size>40))?"overflow-visible":"overflow-hidden")}>
      {area.creatures.filter(c=>c.kind==="insect").map(c=>{
        const asset=scene.catalog[c.kind+":"+c.assetId];
        if(!asset)return null;
        const flying = insectVariant(asset) === "flying";
        const flightViews = flying ? roamInsectFlightViews(asset) : null;
        const view = flightViews?.airborne ?? roamArtworkView(c.kind, asset);
        const phase=[...c.id].reduce((a,ch)=>(a*33+ch.charCodeAt(0))%250,0);
        const motion = flying ? roamInsectFlightMotion(c.id, c.speed) : null;
        const aspect = Number.isFinite(asset.aspect) && asset.aspect > 0 ? asset.aspect : 1;
        const travel=Math.max(c.size>40?10/c.size*100:0,(46-c.size/2)/c.size*100);
        // Percentages on the track are relative to the sprite itself; a capped
        // 2D travel distance keeps it within the authored clip polygon.
        const travelY=Math.max(c.size>40?10/c.size*100:0,(46-c.size/2)/c.size*100);
        const style={
          left:"50%",top:"50%",width:flying ? undefined : c.size+"%",aspectRatio:aspect,
          ...(motion ? {
            "--flight-size":`${c.size}cqw`,
            "--flight-diagonal":Math.hypot(1,1/aspect),
            "--wander-x-factor":motion.x,
            "--wander-y-factor":motion.y,
            "--wander-bend":motion.bend,
            "--wander-return-bend":motion.returnBend,
            "--flight-bank":`${motion.bank}deg`,
            "--flight-wing-duration":`${motion.wingDuration}s`,
          } : {}),
          "--travel-x":travel+"%","--travel-y":travelY+"%",
          "--roam-duration":(motion?.duration ?? 8/c.speed)+"s",
          "--roam-phase":c.start?"0s":"-"+(motion?.phase ?? phase/17)+"s",
          ...(c.start?{"--roam-start-x":(c.start.x-.5)*100+"cqw","--roam-start-y":(c.start.y-.5)*100+"cqh"}:{}),
        } as CSSProperties;
        return <div key={c.id} data-roam-creature={c.id} data-roam-kind={c.kind} data-roam-large={c.size>40||undefined}
          className={"pointer-events-none absolute "+(flying?"roam-flying-insect":"roam-insect")}
          style={style}>
          {
            flightViews ? <div className="roam-insect-flight-track absolute inset-0" data-roam-flight-track>
              <div className={"roam-insect-airborne absolute inset-0 "+(flightViews.airborne===flightViews.returnAirborne?"roam-insect-air-both":"roam-insect-air-first")}
                data-roam-pose="airborne" data-flight-view={flightViews.airborne}>
                <AnimatedInsectArtwork insect={asset} view={flightViews.airborne} publicArtwork={!admin}/>
              </div>
              {flightViews.airborne!==flightViews.returnAirborne &&
                <div className="roam-insect-airborne roam-insect-air-second absolute inset-0" data-roam-pose="airborne-return" data-flight-view={flightViews.returnAirborne}>
                  <AnimatedInsectArtwork insect={asset} view={flightViews.returnAirborne} publicArtwork={!admin}/>
                </div>}
              <div className={"roam-insect-landed absolute inset-0 "+(flightViews.firstLanding===flightViews.secondLanding?"roam-insect-land-both":"roam-insect-land-first")}
                data-roam-pose={flightViews.firstLanding===flightViews.secondLanding?"land-both":"land-first"}>
                <AnimatedInsectArtwork insect={asset} view={flightViews.firstLanding} publicArtwork={!admin}/>
              </div>
              {flightViews.firstLanding!==flightViews.secondLanding &&
                <div className="roam-insect-landed roam-insect-land-second absolute inset-0" data-roam-pose="land-second">
                  <AnimatedInsectArtwork insect={asset} view={flightViews.secondLanding} publicArtwork={!admin}/>
                </div>}
            </div> : <AnimatedInsectArtwork insect={asset} view={view} publicArtwork={!admin}/>}
        </div>;
      })}
      </div>
    </div>)}
  </div>;
}
