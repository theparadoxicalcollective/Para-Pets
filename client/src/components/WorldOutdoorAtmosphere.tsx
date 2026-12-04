import { useLayoutEffect, useMemo, useRef, type Ref } from "react";
import { getHouseInteriorLightCutoutStrength, isHouseInteriorLightEffectType, type HouseInteriorEffect } from "@shared/housing";
import { parkOutdoorLightRadius, type ParkFireflyField } from "@shared/petParkAtmosphere";
import { parkSceneLampMaskChannel, parkSceneFireflyMaskChannel, PARK_SCENE_FIREFLY_RADIUS, PARK_SCENE_FIREFLY_ORB_RADIUS, PARK_SCENE_FIREFLY_FALLOFF } from "@/lib/parkSceneLighting";
import { PARK_LAMP_FALLOFF_STOPS } from "./HomeOutdoorAtmosphere";
import { PARK_FIREFLY_PARTICLES, FIREFLY_PATHS } from "./ParkFireflySwarm";
import { worldOutdoorRasterBox, worldWaterGlowDiamonds, WORLD_WATER_GLOW_SPREAD } from "@/lib/worldOutdoorRaster";

const clamp01 = (n:number) => Number.isFinite(n) ? Math.max(0,Math.min(1,n)) : 0;
const FIRE_PATHS = FIREFLY_PATHS.map(path=>path.split(";").map(point=>point.split(" ").map(Number)));
const FIRE_FRAME_MS = 1000/15;
type Stops = readonly (readonly [number,number])[];
function cutout(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,stops:Stops) {
  const gradient = ctx.createRadialGradient(x,y,0,x,y,r);
  for (const [offset,alpha] of stops) gradient.addColorStop(offset / 100, `rgba(0,0,0,${clamp01(alpha)})`);
  ctx.fillStyle = gradient;
  ctx.fillRect(x-r,y-r,r*2,r*2);
}

/** Published outdoor worlds only. The SVG luminance mask used in the editor
 * is expensive to re-rasterize when its fireflies move, especially on iOS.
 * Keep the same neutral reveal, authored positions and trajectories on a
 * bounded raster; only fireflies need a redraw, never walking or panning. */
export default function WorldOutdoorAtmosphere({
  darkness,nightStrength,lampStrength,effects,fireflies,fireflyStrength,panX,panY,imgWidth,sceneHeight,
  sceneWindow,sceneMaskRef,transitionMs,zIndex=2,readMovingLamps,waterPatches,terrainScale=1,
}:{
  darkness:number;nightStrength:number;lampStrength:number;effects:HouseInteriorEffect[];
  fireflies:readonly ParkFireflyField[];fireflyStrength:number;panX:number;panY:number;imgWidth:number;sceneHeight:number;
  sceneWindow:{x:number;y:number;width:number;height:number};sceneMaskRef:Ref<HTMLDivElement>;transitionMs:number;zIndex?:number;
  readMovingLamps?:()=>HouseInteriorEffect[];
  waterPatches?: readonly { xPct:number; yPct:number; size:number }[];
  terrainScale?: number;
}) {
  const mask = useRef<HTMLCanvasElement>(null), orbs = useRef<HTMLCanvasElement>(null);
  const box = useMemo(()=>worldOutdoorRasterBox(imgWidth,sceneHeight,sceneWindow),[imgWidth,sceneHeight,sceneWindow]);
  const safeNight=clamp01(nightStrength), safeLamp=clamp01(lampStrength), safeFire=clamp01(fireflyStrength);
  // All world windows share a clock: crossing an overscan boundary doesn't
  // restart the firefly trails. No timer or drawing during full daylight.
  useLayoutEffect(()=>{
    const output=mask.current?.getContext("2d"), glow=orbs.current?.getContext("2d");
    if(!output||!glow)return;
    const {x,y,width,height,pixelWidth,pixelHeight}=box;
    const sx=pixelWidth/width, sy=pixelHeight/height;
    const base=document.createElement("canvas");
    base.width=pixelWidth;base.height=pixelHeight;
    const staticMask=base.getContext("2d");
    if(!staticMask)return;
    staticMask.fillRect(0,0,pixelWidth,pixelHeight);
    staticMask.setTransform(sx,0,0,sy,-x*sx,-y*sy);
    staticMask.globalCompositeOperation="destination-out";
    if (safeNight > 0 && waterPatches?.length) {
      const diamonds = worldWaterGlowDiamonds(waterPatches, imgWidth, sceneHeight, terrainScale, box);
      if (diamonds.length) {
        // Prepaint the bank and surface into the static darkness mask. Use
        // nested paths so overlapping tiles never accumulate brighter seams.
        const water = new Path2D();
        for (const {x, y, rx, ry} of diamonds) {
          water.moveTo(x, y - ry);
          water.lineTo(x + rx, y);
          water.lineTo(x, y + ry);
          water.lineTo(x - rx, y);
          water.closePath();
        }
        const light = document.createElement("canvas");
        light.width = pixelWidth;
        light.height = pixelHeight;
        const glowMask = light.getContext("2d");
        if (glowMask) {
          glowMask.setTransform(sx, 0, 0, sy, -x * sx, -y * sy);
          glowMask.lineJoin = "round";
          for (const [radius, strength] of [[1, .025], [.73, .045], [.46, .065], [.23, .09]]) {
            glowMask.lineWidth = 2 * WORLD_WATER_GLOW_SPREAD * radius;
            glowMask.strokeStyle = `rgba(0,0,0,${strength * safeNight})`;
            glowMask.stroke(water);
          }
          glowMask.globalCompositeOperation = "destination-out";
          glowMask.fill(water);
          glowMask.globalCompositeOperation = "source-over";
          glowMask.fillStyle = `rgba(0,0,0,${.47 * safeNight})`;
          glowMask.fill(water);
          staticMask.setTransform(1, 0, 0, 1, 0, 0);
          staticMask.drawImage(light, 0, 0);
          staticMask.setTransform(sx, 0, 0, sy, -x * sx, -y * sy);
        }
        light.width = light.height = 0;
      }
    }
    for(const effect of effects) {
      if(!isHouseInteriorLightEffectType(effect.type))continue;
      const soft=effect.type==="lamp_light"||effect.type==="candle_light";
      const radius=parkOutdoorLightRadius(effect,sceneHeight,soft);
      const baseStrength=getHouseInteriorLightCutoutStrength(effect.type==="candle_light"?"fire":effect.type);
      const strength=baseStrength*(effect.type==="warm_glow"?1-safeNight:soft?safeLamp:1);
      const stops:Stops=effect.type==="lamp_light"?
        PARK_LAMP_FALLOFF_STOPS.map(([offset,falloff])=>[offset,(255-parkSceneLampMaskChannel(safeLamp,falloff))/255] as const):
        (soft?[[0,1],[14,.96],[32,.82],[52,.59],[72,.33],[88,.10],[100,0]]:[[0,1],[38,.7],[72,.25],[100,0]])
          .map(([offset,falloff])=>[offset,strength*falloff] as const);
      cutout(staticMask,effect.x*imgWidth,effect.y*sceneHeight,radius,stops);
    }
    const motion=window.matchMedia("(prefers-reduced-motion: reduce)");
    const fields=safeFire>0?fireflies:[];
    const fireStops:Stops=PARK_SCENE_FIREFLY_FALLOFF
      .map(([offset,falloff])=>[offset,(255-parkSceneFireflyMaskChannel(safeFire,falloff))/255] as const);
    // Cache the tiny gradients once per swarm size. Animation then needs
    // only one base copy and two tiny sprite blits per particle, not hundreds
    // of radial-gradient constructions every second.
    const stamps = fields.flatMap(field=>{
      const unit=Math.max(1,field.size/100*sceneHeight)/100;
      const diameter=2*PARK_SCENE_FIREFLY_RADIUS*unit;
      const stampSize=Math.max(56,Math.min(128,Math.ceil(diameter*Math.max(sx,sy))+2));
      const center=stampSize/2, radius=center-0.5, stampUnit=radius/PARK_SCENE_FIREFLY_RADIUS;
      const hole=document.createElement("canvas"), orb=document.createElement("canvas");
      hole.width=hole.height=orb.width=orb.height=stampSize;
      const holeCtx=hole.getContext("2d"), orbCtx=orb.getContext("2d");
      if(!holeCtx||!orbCtx)return [];
      cutout(holeCtx,center,center,radius,fireStops);
      const r=PARK_SCENE_FIREFLY_ORB_RADIUS*stampUnit, gradient=orbCtx.createRadialGradient(center,center,0,center,center,r);
      gradient.addColorStop(0,"rgba(255,245,180,.48)");
      gradient.addColorStop(.45,"rgba(255,226,139,.17)");
      gradient.addColorStop(1,"rgba(255,224,139,0)");
      orbCtx.fillStyle=gradient;orbCtx.fillRect(center-r,center-r,r*2,r*2);
      for(const [r,color] of [[1.05,"rgba(255,244,163,.82)"],[.63,"#fffbd9"]] as const){
        orbCtx.fillStyle=color;orbCtx.beginPath();orbCtx.arc(center,center,r*stampUnit,0,Math.PI*2);orbCtx.fill();
      }
      return [{field,unit,diameter:diameter*center/radius,hole,orb}];
    });
    const movingLampStops:Stops=PARK_LAMP_FALLOFF_STOPS.map(([offset,falloff])=>[offset,(255-parkSceneLampMaskChannel(safeLamp,falloff))/255] as const);
    let frame=0,last=-Infinity,lastMoving="";
    const moving=()=>safeLamp>0&&readMovingLamps?readMovingLamps():[];
    const draw=(now:number,lamps:HouseInteriorEffect[])=>{
      output.setTransform(1,0,0,1,0,0);
      output.globalCompositeOperation="copy";
      output.drawImage(base,0,0);
      output.globalCompositeOperation="destination-out";
      output.setTransform(sx,0,0,sy,-x*sx,-y*sy);
      for(const lamp of lamps)cutout(output,lamp.x*imgWidth,lamp.y*sceneHeight,
        parkOutdoorLightRadius(lamp,sceneHeight,true),movingLampStops);
      glow.setTransform(1,0,0,1,0,0);
      glow.clearRect(0,0,pixelWidth,pixelHeight);
      glow.setTransform(sx,0,0,sy,-x*sx,-y*sy);
      for(const {field,unit,diameter,hole,orb} of stamps){
        for(const particle of PARK_FIREFLY_PARTICLES){
          const path=FIRE_PATHS[particle.path];
          const phase=motion.matches?0:((now/1000-particle.delay)%particle.duration)/particle.duration*4;
          const index=Math.min(3,Math.floor(phase)),fraction=phase-index;
          const dx=path[index][0]+(path[index+1][0]-path[index][0])*fraction;
          const dy=path[index][1]+(path[index+1][1]-path[index][1])*fraction;
          const px=field.x*imgWidth+(particle.x-50+dx)*unit;
          const py=field.y*sceneHeight+(particle.y-50+dy)*unit;
          output.drawImage(hole,px-diameter/2,py-diameter/2,diameter,diameter);
          glow.drawImage(orb,px-diameter/2,py-diameter/2,diameter,diameter);
        }
      }
    };
    function tick(now:number){
      if(now-last>=FIRE_FRAME_MS){
        const lamps=moving(),signature=JSON.stringify(lamps);
        if(signature!==lastMoving||(stamps.length&&!motion.matches))draw(now,lamps);
        lastMoving=signature;last=now;
      }
      frame=requestAnimationFrame(tick);
    }
    const refresh=()=>{
      cancelAnimationFrame(frame);const lamps=moving();draw(performance.now(),lamps);lastMoving=JSON.stringify(lamps);last=performance.now();
      if((stamps.length&&!motion.matches||readMovingLamps&&safeLamp>0)&&!document.hidden)frame=requestAnimationFrame(tick);
    };
    refresh();
    motion.addEventListener("change",refresh);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{
      cancelAnimationFrame(frame);
      motion.removeEventListener("change",refresh);
      document.removeEventListener("visibilitychange",refresh);
      base.width=base.height=0;
      for(const {hole,orb} of stamps){hole.width=hole.height=orb.width=orb.height=0;}
    };
  },[box,effects,fireflies,safeFire,safeLamp,safeNight,imgWidth,sceneHeight,readMovingLamps,waterPatches,terrainScale]);
  return <>
    <div data-testid="home-outdoor-night-tint" aria-hidden="true" className="absolute inset-0 pointer-events-none"
      style={{zIndex:zIndex-1,opacity:safeNight*.30,background:"radial-gradient(circle at 52% 12%, rgba(43,69,120,.38), transparent 42%), linear-gradient(180deg, rgba(7,18,45,.5), rgba(1,5,15,.78))",transition:`opacity ${transitionMs}ms linear`,contain:"paint"}}/>
    <div ref={sceneMaskRef} data-testid="home-outdoor-darkness-layer" data-mask-x={box.x} data-mask-y={box.y}
      data-world-light-raster aria-hidden="true" style={{position:"absolute",left:0,top:0,width:box.width,height:box.height,
        transform:`translate3d(${panX+box.x}px,${panY+box.y}px,0)`,zIndex,pointerEvents:"none",contain:"paint"}}>
      <canvas ref={mask} width={box.pixelWidth} height={box.pixelHeight} className="absolute inset-0 w-full h-full"
        style={{opacity:clamp01(darkness/100),transition:`opacity ${transitionMs}ms linear`}}/>
      <canvas ref={orbs} width={box.pixelWidth} height={box.pixelHeight} className="absolute inset-0 w-full h-full"
        style={{opacity:safeFire,transition:`opacity ${transitionMs}ms linear`}}/>
    </div>
  </>;
}
