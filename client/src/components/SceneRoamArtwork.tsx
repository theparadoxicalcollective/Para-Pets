import {useQuery} from "@tanstack/react-query";
import {apiRequest} from "@/lib/queryClient";
import type {CSSProperties} from "react";
import { roamArtworkView, roamInsectFlightViews, type RoamPayload, type RoamScope } from "@shared/sceneRoam";
import { insectVariant } from "@shared/animatedInsects";
import AnimatedBirdArtwork from "./AnimatedBirdArtwork";
import AnimatedInsectArtwork from "./AnimatedInsectArtwork";
import "./SceneRoamArtwork.css";

type Props={scope:RoamScope;sceneId:string;data?:RoamPayload;admin?:boolean};
/** Drop into the existing camera-transformed, scene-relative art layer. */
export default function SceneRoamArtwork({scope,sceneId,data,admin=false}:Props){
  const url=(admin?"/api/admin":"/api")+ "/scene-roam/"+scope+"/"+sceneId;
  const result=useQuery<RoamPayload>({queryKey:[url],queryFn:async()=>(await apiRequest("GET",url)).json(),enabled:!data&&!!sceneId,staleTime:30_000,refetchOnWindowFocus:false});
  const scene=data??result.data;
  if(!Array.isArray(scene?.areas)||!scene.areas.length||!scene.catalog)return null;
  return <div className="pointer-events-none absolute inset-0" data-testid="scene-roam-artwork" aria-hidden="true">
    {scene.areas.map(area=><div key={area.id} data-roam-area={area.id} className="scene-roam-area pointer-events-none absolute overflow-hidden"
      style={{left:(area.x*100)+"%",top:(area.y*100)+"%",width:(area.width*100)+"%",height:(area.height*100)+"%"}}>
      {area.creatures.map(c=>{
        const asset=scene.catalog[c.kind+":"+c.assetId];
        if(!asset)return null;
        const flying = c.kind === "insect" && insectVariant(asset) === "flying";
        const flightViews = flying ? roamInsectFlightViews(asset) : null;
        const view = flightViews?.airborne ?? roamArtworkView(c.kind, asset);
        const phase=[...c.id].reduce((a,ch)=>(a*33+ch.charCodeAt(0))%250,0);
        const clockwise = phase % 2 === 0;
        const aspect = Number.isFinite(asset.aspect) && asset.aspect > 0 ? asset.aspect : 1;
        // Front insects are authored upright, side poses face along the sprite.
        // A stable direction and phase keep multiple moths from flying in sync.
        const heading = view === "front" ? (clockwise ? 180 : 0) : (clockwise ? 90 : -90);
        const travel=Math.max(0,(46-c.size/2)/c.size*100);
        // Percentages on the track are relative to the sprite itself; a capped
        // 2D travel distance keeps it within the authored clip polygon.
        const travelY=Math.max(0,(46-c.size/2)/c.size*100);
        const style={
          left:"50%",top:"50%",width:flying ? undefined : c.size+"%",aspectRatio:aspect,
          ...(flying ? {
            "--flight-size":`${c.size}cqw`,
            "--flight-diagonal":Math.hypot(1,1/aspect),
            "--orbit-half":clockwise?"180deg":"-180deg",
            "--orbit-turn":clockwise?"360deg":"-360deg",
            "--orbit-heading":`${heading}deg`,
          } : {}),
          "--travel-x":travel+"%","--travel-y":travelY+"%",
          "--roam-duration":(c.kind==="bird"?12:flying?15:8)/c.speed+"s",
          "--roam-phase":"-"+(phase/17)+"s",
        } as CSSProperties;
        return <div key={c.id} data-roam-creature={c.id} data-roam-kind={c.kind}
          className={"pointer-events-none absolute "+(c.kind==="bird"?"roam-bird":flying?"roam-flying-insect":"roam-insect")}
          style={style}>
          {c.kind==="bird"?<AnimatedBirdArtwork roaming bird={asset} view={view} publicArtwork={!admin}/>:
            flightViews ? <>
              <div className="roam-insect-airborne absolute inset-0" data-roam-pose="airborne">
                <AnimatedInsectArtwork insect={asset} view={flightViews.airborne} publicArtwork={!admin}/>
              </div>
              <div className={"roam-insect-landed absolute inset-0 "+(flightViews.firstLanding===flightViews.secondLanding?"roam-insect-land-both":"roam-insect-land-first")}
                data-roam-pose={flightViews.firstLanding===flightViews.secondLanding?"land-both":"land-first"}>
                <AnimatedInsectArtwork insect={asset} view={flightViews.firstLanding} publicArtwork={!admin}/>
              </div>
              {flightViews.firstLanding!==flightViews.secondLanding &&
                <div className="roam-insect-landed roam-insect-land-second absolute inset-0" data-roam-pose="land-second">
                  <AnimatedInsectArtwork insect={asset} view={flightViews.secondLanding} publicArtwork={!admin}/>
                </div>}
            </> : <AnimatedInsectArtwork insect={asset} view={view} publicArtwork={!admin}/>}
        </div>;
      })}
    </div>)}
  </div>;
}
