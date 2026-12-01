import {useQuery} from "@tanstack/react-query";
import {apiRequest} from "@/lib/queryClient";
import {useLayoutEffect,useRef,useState,type CSSProperties} from "react";
import {enclosureStyle} from "@/lib/roamContainment";
import { roamArtworkView, roamInsectFlightViews, roamInsectFlightMotion, roamInsectHeading, roamIsContained, type RoamPayload, type RoamScope } from "@shared/sceneRoam";
import PetSleepZzz from "./PetSleepZzz";
import { insectVariant, insectLayerView } from "@shared/animatedInsects";
import SceneBirdArtwork from "./SceneBirdArtwork";
import AnimatedInsectArtwork from "./AnimatedInsectArtwork";
import "./SceneRoamArtwork.css";
import { worldRoamAreaNearby, type WorldRoamWindow } from "@/lib/worldRoamVisibility";

type Props={scope:RoamScope;sceneId:string;data?:RoamPayload;admin?:boolean;editing?:boolean;worldWindow?:WorldRoamWindow;sleeping?:boolean};
/** Drop into the existing camera-transformed, scene-relative art layer. */
export default function SceneRoamArtwork({scope,sceneId,data,admin=false,editing=false,worldWindow,sleeping=false}:Props){
  const url=(admin?"/api/admin":"/api")+ "/scene-roam/"+scope+"/"+sceneId;
  const result=useQuery<RoamPayload>({queryKey:[url],queryFn:async()=>(await apiRequest("GET",url)).json(),enabled:!data&&!!sceneId,staleTime:30_000,refetchOnWindowFocus:false});
  const scene=data??result.data;
  const root=useRef<HTMLDivElement>(null);
  const [layout,setLayout]=useState({width:0,height:0});
  const hasAreas=!!scene?.areas?.length;
  const hasEnclosures=!!scene?.areas?.some(a=>scope==="world"||roamIsContained(a));
  useLayoutEffect(()=>{
    if(!hasAreas||!hasEnclosures||!root.current)return;
    const el=root.current;
    const measure=()=>{const width=el.clientWidth,height=el.clientHeight;setLayout(old=>old.width===width&&old.height===height?old:{width,height});};
    measure();
    const observer=new ResizeObserver(measure);observer.observe(el);
    return ()=>observer.disconnect();
  },[hasAreas,hasEnclosures]);
  if(!Array.isArray(scene?.areas)||!scene.areas.length||!scene.catalog)return null;
  return <div ref={root} className="pointer-events-none absolute inset-0" data-testid="scene-roam-artwork" data-roam-editing={editing||undefined} aria-hidden="true">
    {scene.areas.filter(area=>!worldWindow||admin||editing||worldRoamAreaNearby(area,scene.catalog,worldWindow)).map(area=>{
      const contained=scope==="world"||roamIsContained(area);
      const enclosure=contained?{area,width:layout.width*area.width,height:layout.height*area.height}:undefined;
      if(contained&&(!layout.width||!layout.height))return null;
      return <div key={area.id} data-roam-area={area.id} className="scene-roam-area pointer-events-none absolute"
      style={{left:(area.x*100)+"%",top:(area.y*100)+"%",width:(area.width*100)+"%",height:(area.height*100)+"%",...(contained?{clipPath:area.corners?"polygon("+area.corners.map(p=>p.x*100+"% "+p.y*100+"%").join(",")+")":"inset(0)"}:{})}}>
      {area.creatures.filter(c=>c.kind==="bird").map(c=>{
        const asset=scene.catalog["bird:"+c.assetId];
        return asset?<SceneBirdArtwork key={c.id+":"+(c.perchOnly===true)+":"+(c.perch?.x??.5)+":"+(c.perch?.y??.5)} creature={c} bird={asset} admin={admin} enclosure={enclosure} sleeping={sleeping}/>:null;
      })}
      <div className={"pointer-events-none absolute inset-0 "+(area.creatures.some(c=>c.kind==="insect"&&(c.start||c.size>40))?"overflow-visible":"overflow-hidden")}>
      {area.creatures.filter(c=>c.kind==="insect").map(c=>{
        const asset=scene.catalog[c.kind+":"+c.assetId];
        if(!asset)return null;
        const flying = insectVariant(asset) === "flying";
        const flightViews = flying ? roamInsectFlightViews(asset) : null;
        const view = flightViews?.airborne ?? roamArtworkView(c.kind, asset);
        const phase=[...c.id].reduce((a,ch)=>(a*33+ch.charCodeAt(0))%250,0);
        const motion = flying ? roamInsectFlightMotion(c.id, c.speed, c.start?.x) : null;
        const heading=motion?Math.sign(motion.x):roamInsectHeading(phase%2?1:-1,c.start?.x);
        const facing=(pose:"front"|"side",direction:number)=>pose==="front"?"front":direction>0?"right":"left";
        const sameAir=flightViews?.airborne==="front"&&flightViews?.returnAirborne==="front";
        const sameLand=flightViews?.firstLanding==="front"&&flightViews?.secondLanding==="front";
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
          "--ground-end-x":heading*travel+"%","--ground-end-y":(phase%3===0?1:-1)*travelY*.8+"%",
          "--roam-duration":(motion?.duration ?? 8/c.speed)+"s",
          // A newly placed flying insect begins visibly perched at its authored
          // starting point (the return landing), not already in motion.
          "--roam-phase":c.start?(motion?"-"+(motion.duration*.87)+"s":"0s"):"-"+(motion?.phase ?? phase/17)+"s",
          ...(c.start?{"--roam-start-x":(c.start.x-.5)*100+"cqw","--roam-start-y":(c.start.y-.5)*100+"cqh"}:{}),
        } as CSSProperties;
        const safeStyle=enclosureStyle(enclosure,aspect,c.size,plan=>{
          const start=c.start??{x:.5,y:.5},end={x:heading>0?.93:.07,y:motion?.y&&motion.y>0?.42:.58};
          const p0=plan.waypoint(start.x,start.y),p1=plan.waypoint(end.x,end.y);
          if(!motion)return [p0,p1];
          const at=(t:number,y:number)=>plan.waypoint(start.x+(end.x-start.x)*t,y);
          const high=motion.y>0?.08:.92,low=motion.y>0?.92:.08;
          return [p0,p1,at(.22,high),at(.60,high),at(.78,end.y),at(.73,low),at(.38,low),at(.15,start.y)];
        });
        const sleepView=flightViews?.secondLanding??view;
        const head=asset.layers.find(l=>l.part==="head"&&insectLayerView(l)===sleepView);
        const sleepAnchor=head?{x:Math.min(.88,head.x+head.width*.28),y:Math.max(.08,head.y-head.height*.34)}:undefined;
        return <div key={c.id} data-world-animal-sleeping={sleeping||undefined} data-roam-contained={!!safeStyle||undefined} data-roam-creature={c.id} data-roam-kind={c.kind} data-roam-large={c.size>40||undefined}
          className={"pointer-events-none absolute "+(flying?"roam-flying-insect":"roam-insect")}
          style={{...style,...safeStyle}}>
          {
            sleeping?<><AnimatedInsectArtwork insect={asset} view={sleepView} animated={false} publicArtwork={!admin}/><PetSleepZzz anchor={sleepAnchor}/></>:
            flightViews ? <div className="roam-insect-flight-track absolute inset-0" data-roam-flight-track>
              <div className={"roam-insect-airborne absolute inset-0 "+(sameAir?"roam-insect-air-both":"roam-insect-air-first")}
                data-roam-pose="airborne" data-flight-view={flightViews.airborne} data-roam-facing={facing(flightViews.airborne,heading)}>
                <div className="roam-insect-direction absolute inset-0"><AnimatedInsectArtwork insect={asset} view={flightViews.airborne} publicArtwork={!admin}/></div>
              </div>
              {!sameAir&&
                <div className="roam-insect-airborne roam-insect-air-second absolute inset-0" data-roam-pose="airborne-return" data-flight-view={flightViews.returnAirborne} data-roam-facing={facing(flightViews.returnAirborne,-heading)}>
                  <div className="roam-insect-direction absolute inset-0"><AnimatedInsectArtwork insect={asset} view={flightViews.returnAirborne} publicArtwork={!admin}/></div>
                </div>}
              <div className={"roam-insect-landed absolute inset-0 "+(sameLand?"roam-insect-land-both":"roam-insect-land-first")}
                data-roam-pose={sameLand?"land-both":"land-first"} data-roam-facing={facing(flightViews.firstLanding,heading)}>
                <div className="roam-insect-direction absolute inset-0"><AnimatedInsectArtwork insect={asset} view={flightViews.firstLanding} publicArtwork={!admin}/></div>
              </div>
              {!sameLand&&
                <div className="roam-insect-landed roam-insect-land-second absolute inset-0" data-roam-pose="land-second" data-roam-facing={facing(flightViews.secondLanding,-heading)}>
                  <div className="roam-insect-direction absolute inset-0"><AnimatedInsectArtwork insect={asset} view={flightViews.secondLanding} publicArtwork={!admin}/></div>
                </div>}
            </div> : view==="side"?<>
              <div className="roam-ground-out absolute inset-0" data-roam-facing={facing(view,heading)}>
                <div className="roam-insect-direction absolute inset-0"><AnimatedInsectArtwork insect={asset} view={view} publicArtwork={!admin}/></div>
              </div>
              <div className="roam-ground-return absolute inset-0" data-roam-facing={facing(view,-heading)}>
                <div className="roam-insect-direction absolute inset-0"><AnimatedInsectArtwork insect={asset} view={view} publicArtwork={!admin}/></div>
              </div>
            </>:<AnimatedInsectArtwork insect={asset} view={view} publicArtwork={!admin}/>}
        </div>;
      })}
      </div>
    </div>;})}
  </div>;
}
