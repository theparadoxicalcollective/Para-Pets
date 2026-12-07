import assert from "node:assert/strict";
import sharp from "sharp";
import { createServer } from "vite";
import { chromium, webkit } from "playwright";

// Real terrain and lighting components, with a large authored scene and no
// account or backend. Compare the existing full raster to the cached version.
const fixtureId = "/__world-scene-raster-fixture.tsx";
const fixture = `
import React,{useState} from "react";
import {createRoot} from "react-dom/client";
import PetParkTerrain from "@/components/PetParkTerrain";
import WorldOutdoorAtmosphere from "@/components/WorldOutdoorAtmosphere";
import {HomeOutdoorAtmosphereLayer} from "@/components/HomeOutdoorAtmosphere";
import {parkSceneDarkness} from "@/lib/parkSceneLighting";
import {MiniPetArtwork,SceneCharacterMotionStyles,sceneNpcIdleClass} from "@/components/MiniPetRenderer";
import "@/index.css";
const width=innerWidth,height=innerHeight, worldWidth=5400, worldHeight=8100;
const art="data:image/svg+xml,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle cx="50" cy="50" r="35" fill="#cfb75a"/></svg>');
const miniPet={shopItemId:"test",name:"Wisp",imageUrl:art,animationStyle:"breath",parts:[
  {id:"body",partType:"body",imageUrl:art},{id:"eyes",partType:"eyes",imageUrl:art},{id:"closed",partType:"closed_eyes",imageUrl:art}]};
const paths=[[],[],[]];
for(let row=0;row<32;row++) for(let col=0;col<20;col++){
  const group=Math.floor(col/7);
  const grasses=["grass_path_meadow","grass_path_moss","grass_path_pebbles","dirt_path"];
  paths[group].push({xPct:(col*100+900+(row%2)*50)/worldWidth,yPct:(row*25+1200)/worldHeight,size:100,
    ...(group===0?{effectType:grasses[row%grasses.length]}:{})});
}
// One isolated diamond and a pair sharing an entire edge, at fixed world
// coordinates that are visible on both phone and tablet viewports.
const shore=[{xPct:100/worldWidth,yPct:100/worldHeight,size:160},
 {xPct:150/worldWidth,yPct:300/worldHeight,size:160},
 {xPct:230/worldWidth,yPct:340/worldHeight,size:160}];
// A broad connected water body exposes four beach directions.
const pool=Array.from({length:30},(_,i)=>({xPct:(180+(i%6-Math.floor(i/6))*40)/worldWidth,
  yPct:(200+(i%6+Math.floor(i/6))*20)/worldHeight,size:80}));
const empty=[];
const lamps=[{id:"a",type:"lamp_light",x:(720+width/2)/3240,y:(900+height/2)/4860,size:5},
  {id:"b",type:"lamp_light",x:(720+width+35)/3240,y:(900+height/2)/4860,size:5}];
function Fixture(){
 const [state,setState]=useState({mode:new URLSearchParams(location.search).get("mode")||"direct",panX:-720,panY:-900,scale:.6,revision:0,waterStyle:"teal"});
 window.setRasterState=patch=>setState(s=>({...s,...patch}));
 const {mode,panX,panY,scale,revision,waterStyle}=state;
 const shoreMode=mode.startsWith("shore");
 const cell=96, x=-Math.floor(panX/cell)*cell-cell,y=-Math.floor(panY/cell)*cell-cell;
 return <div data-testid="raster-fixture" data-mode={mode} data-pan={panX} data-revision={revision}
 style={{position:"absolute",inset:0,overflow:"hidden",background:"#91be9d"}}>
 {mode==="characters"?<><SceneCharacterMotionStyles/>
   <div data-testid="npc-placement" style={{position:"absolute",left:20,top:100,width:100,height:100}}>
     <img className={sceneNpcIdleClass("float")} src={art} style={{width:"100%",height:"100%"}}/>
   </div>
   <div data-testid="mini-pet-placement" style={{position:"absolute",left:150,top:100,width:100,height:100}}>
     <MiniPetArtwork pet={miniPet} scene placementId="webkit" idleAnimation="breath"/>
   </div>
 </>:mode.startsWith("water-light") ? <>
  <PetParkTerrain viewportWidth={width} viewportHeight={height} worldWidth={worldWidth} worldHeight={worldHeight}
    scale={1} panX={panX} panY={panY} waterStyle={waterStyle} waterPatches={shore}
    waterNightStrength={mode==="water-light-night"?1:mode==="water-light-twilight"?.5:0}/>
  <div data-testid="water-light-character" style={{position:"absolute",left:80+panX,top:70+panY,
    width:40,height:90,background:"#f0c8b0",zIndex:1}}/>
  <div style={{position:"absolute",inset:0,zIndex:2,pointerEvents:"none"}}>
    <WorldOutdoorAtmosphere darkness={mode==="water-light-day"?0:parkSceneDarkness(1)}
      nightStrength={mode==="water-light-day"?0:1} lampStrength={0} fireflyStrength={0} fireflies={empty} effects={empty}
      panX={panX} panY={panY} imgWidth={worldWidth} sceneHeight={worldHeight}
      sceneWindow={{x:-panX,y:-panY,width,height}} sceneMaskRef={null} transitionMs={0}/>
  </div>
 </> : mode.startsWith("mask") ? <HomeOutdoorAtmosphereLayer parkLampFalloff darkness={parkSceneDarkness(1)}
   nightStrength={1} lampStrength={1} effects={lamps} panX={panX} panY={panY} imgWidth={3240} sceneHeight={4860}
   sceneWindow={mode==="mask-window"?{x,y,width:width+2*cell,height:height+2*cell}:undefined}
   transitionMs={0} zIndex={2}/> :
 <PetParkTerrain viewportWidth={width} viewportHeight={height} worldWidth={worldWidth} worldHeight={worldHeight}
   scale={scale} panX={panX} panY={panY} groundTheme={revision?"swamp":"grass"} cacheRasterTiles={mode==="cached"||mode==="shore-cached"} waterStyle={waterStyle}
   dirtPatches={shoreMode?empty:paths[0]} stonePatches={shoreMode?empty:paths[1]} waterPatches={mode==="shore-pool"?pool:shoreMode?shore:paths[2]}/>}
 </div>
}
createRoot(document.getElementById("root")).render(<Fixture/>);
`;
const server=await createServer({server:{host:"127.0.0.1",port:4291,strictPort:true},plugins:[{
 name:"world-scene-raster-fixture",
 resolveId(id){return id===fixtureId?id:null;},
 load(id){return id===fixtureId?fixture:null;},
 configureServer(server){server.middlewares.use(async(req,res,next)=>{
   if(!req.headers.accept?.includes("text/html")) return next();
   res.setHeader("Content-Type","text/html");
   res.end(await server.transformIndexHtml(req.url,'<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0"><div id="root"></div><script type="module" src="'+fixtureId+'"></script></body></html>'));
 });}
}]});
await server.listen();
const engine=process.env.SCENE_LIGHT_BROWSER==="webkit"?webkit:chromium;
const browser=await engine.launch({headless:true,
 ... (engine===chromium && process.env.CHROMIUM_EXECUTABLE_PATH
   ? {executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]} : {})});
async function diff(a,b){
 const [aPixels,bPixels]=await Promise.all([a,b].map(p=>sharp(p).removeAlpha().raw().toBuffer()));
 assert.equal(aPixels.length,bPixels.length);
 let sum=0, large=0;
 for(let i=0;i<aPixels.length;i++){const d=Math.abs(aPixels[i]-bPixels[i]);sum+=d;if(d>24)large++;}
 return {mean:sum/aPixels.length,large:large/aPixels.length};
}
try{
 for(const [width,height] of [[390,844],[834,1194]]){
  const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  const page=await context.newPage();
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  if(width===390){
   const cold=await context.newPage();
   let release;
   const textureGate=new Promise(resolve=>{release=resolve;});
   await cold.route("**/park-path-earth.webp",async route=>{
    await textureGate;
    await route.continue();
   });
   try{
    await Promise.all([
     cold.waitForRequest("**/park-path-earth.webp"),
     cold.goto("http://127.0.0.1:4291/raster-fixture?mode=cached",{waitUntil:"domcontentloaded",timeout:45000})
    ]);
    const pending=cold.getByTestId("pet-park-painterly-terrain");
    await pending.waitFor();
    await cold.waitForFunction(()=>document.querySelector('[data-testid="pet-park-painterly-terrain"]')?.dataset.entryWaterReady==="true");
    assert.equal(await pending.getAttribute("data-park-camera-preview"),null,
     "initial world raster waits for the final path texture rather than painting a provisional tile set");
    release();
    await cold.waitForFunction(()=>document.querySelector('[data-testid="pet-park-painterly-terrain"]')?.dataset.parkLandTexturesReady==="true");
    assert.ok(Number(await pending.getAttribute("data-park-terrain-tile-misses"))>0);
   }finally{release();await cold.close();}
  }
  await page.goto("http://127.0.0.1:4291/raster-fixture");
  const canvas=page.getByTestId("pet-park-painterly-terrain");
  const scene=page.getByTestId("raster-fixture");
  const snapshot=()=>scene.screenshot({animations:"disabled"});
  const set=async patch=>{
   await page.evaluate(p=>window.setRasterState(p),patch);
   if(patch.mode) await page.waitForFunction(m=>document.querySelector('[data-testid="raster-fixture"]')?.dataset.mode===m,patch.mode);
   if(patch.panX!==undefined) await page.waitForFunction(x=>document.querySelector('[data-testid="raster-fixture"]')?.dataset.pan===String(x),patch.panX);
   // Wait for debounce and the actual painted canvas, not just React's state.
   await page.waitForTimeout(250);
   if(await canvas.count()) await page.waitForFunction(()=>document.querySelector('[data-testid="pet-park-painterly-terrain"]')?.dataset.parkCameraPreview==="false");
  };
  await canvas.waitFor();
  await page.waitForFunction(()=>document.querySelector('[data-testid="pet-park-painterly-terrain"]')?.dataset.parkWaterTexture==="ready");
  await page.waitForFunction(()=>document.querySelector('[data-testid="pet-park-painterly-terrain"]')?.dataset.parkLandTexturesReady==="true");
  await page.waitForFunction(()=>document.querySelector('[data-testid="pet-park-painterly-terrain"]')?.dataset.parkCameraPreview==="false");
  const original=await snapshot();
  await set({mode:"cached"});
  assert.equal(await canvas.getAttribute("data-park-terrain-presentation"),"tiles");
  await canvas.evaluate(surface=>{
    window.firstTerrainTiles=new Map(Array.from(surface.querySelectorAll("[data-terrain-tile]"),cell=>[cell.dataset.terrainTile,cell.firstElementChild]));
  });
  const initial=await canvas.evaluate(c=>({hits:+c.dataset.parkTerrainTileHits,misses:+c.dataset.parkTerrainTileMisses}));
  assert.ok(initial.misses>0&&initial.hits===0);
  const terrainDiff=await diff(original,await snapshot());
  assert.ok(terrainDiff.mean<3&&terrainDiff.large<.025,JSON.stringify(terrainDiff));
  await set({panX:-940});
  const moved=await canvas.evaluate(c=>({hits:+c.dataset.parkTerrainTileHits,misses:+c.dataset.parkTerrainTileMisses}));
  assert.ok(moved.hits>0&&moved.misses>0,JSON.stringify(moved));
  assert.ok(await canvas.evaluate(surface=>Array.from(surface.querySelectorAll("[data-terrain-tile]")).some(cell=>
    window.firstTerrainTiles.get(cell.dataset.terrainTile)===cell.firstElementChild)),
    "a camera-window change presents existing canvas nodes rather than copying every tile");
  assert.equal(await canvas.evaluate(surface=>surface.querySelector(":scope > canvas").width),1,
    "tiled worlds release the redundant viewport-sized backing canvas");
  const movedCached=await snapshot();
  await set({panX:-720});
  const returned=await canvas.evaluate(c=>({hits:+c.dataset.parkTerrainTileHits,misses:+c.dataset.parkTerrainTileMisses}));
  // One extra column on a tablet may exceed the bounded LRU by a tile.
  assert.ok(returned.hits>=initial.misses-1 && returned.misses<=1,JSON.stringify(returned));
  // A same-scale camera commit entirely inside the current overscan
  // must not schedule the old 110ms full-canvas redraw. Verify both the
  // retained bitmap and its actual pixels against the direct renderer.
  await page.evaluate(()=>window.setRasterState({panX:-748,panY:-916}));
  await page.waitForFunction(()=>document.querySelector('[data-testid="pet-park-painterly-terrain"]')?.dataset.parkCameraPreview==="true");
  await page.waitForTimeout(350);
  assert.equal(await canvas.getAttribute("data-park-camera-preview"),"true",
   "covered same-scale walking reuses the existing terrain raster after the old debounce interval");
  assert.deepEqual(await canvas.evaluate(c=>({hits:+c.dataset.parkTerrainTileHits,misses:+c.dataset.parkTerrainTileMisses})),returned);
  const retained=await snapshot();
  await set({mode:"direct"});
  const retainedDiff=await diff(retained,await snapshot());
  assert.ok(retainedDiff.mean<3&&retainedDiff.large<.025,JSON.stringify(retainedDiff));
  await set({mode:"cached",panX:-720,panY:-900});
  await set({revision:1});
  assert.equal(await canvas.getAttribute("data-park-terrain-tile-hits"),"0");
  await set({mode:"direct",revision:0,panX:-940});
  const movedDiff=await diff(movedCached,await snapshot());
  assert.ok(movedDiff.mean<3&&movedDiff.large<.025,JSON.stringify(movedDiff));
  // The original pan places most water offscreen on a phone. Move the
  // actual connected water union into view, then compare the direct editor
  // raster with the published-world cache on both mobile viewport sizes.
  await set({mode:"direct",panX:-1320,panY:-650});
  const waterDirect=await snapshot();
  const {data,info}=await sharp(waterDirect).removeAlpha().raw().toBuffer({resolveWithObject:true});
  // Inspect a central area within the connected water, away from the banks.
  let deep=0,reflections=0,samples=0;
  for(let y=110;y<380;y+=2) for(let x=100;x<320;x+=2){
    const i=(Math.floor(y*info.height/height)*info.width+Math.floor(x*info.width/width))*info.channels;
    const [r,g,b]=[data[i],data[i+1],data[i+2]];
    if(g<65&&b<90&&b>r+25) deep++;
    if(g>105&&b>110&&Math.min(g,b)>r+35) reflections++;
    samples++;
  }
  assert.ok(deep>samples*.08&&reflections>samples*.005,JSON.stringify({deep,reflections,samples}));
  await set({mode:"cached"});
  const waterDiff=await diff(waterDirect,await snapshot());
  assert.ok(waterDiff.mean<3&&waterDiff.large<.025,JSON.stringify(waterDiff));
  // Inspect actual rendered pixels, including the original sharp corner
  // (now ground) and the full shared-edge midpoint (still water).
  const pixelAt=async(buffer,x,y)=>{
   const {data,info}=await sharp(buffer).removeAlpha().raw().toBuffer({resolveWithObject:true});
   const i=(Math.floor(y*info.height/height)*info.width+Math.floor(x*info.width/width))*info.channels;
   return [data[i],data[i+1],data[i+2]];
  };
  const teal=([r,g,b])=>g>r+15&&b>r+15;
  await set({mode:"shore-direct",panX:0,panY:0,scale:1,waterStyle:"teal"});
  const shoreDirect=await snapshot();
  assert.ok(!teal(await pixelAt(shoreDirect,100,61)),"isolated tip curves back to ground");
  assert.ok(teal(await pixelAt(shoreDirect,100,100)),"isolated tile interior stays water");
  assert.ok(teal(await pixelAt(shoreDirect,190,320)),"shared edge stays opaque water");
  // Change the theme on the same mounted canvas. Each cached raster must
  // invalidate even when only the water style changes.
  await set({mode:"shore-cached"});
  assert.ok((await diff(shoreDirect,await snapshot())).mean<3);
  for(const style of ["haunted","volcanic"]){
   await set({waterStyle:style});
   await page.waitForFunction(()=>document.querySelector('[data-testid="pet-park-painterly-terrain"]')?.dataset.parkWaterTexture==="ready");
   const themed=await snapshot();
   for(const [x,y] of [[100,100],[190,320]]){
    const [r,g,b]=await pixelAt(themed,x,y);
    assert.ok(style==="haunted"?b>Math.max(r,g)+15&&Math.abs(r-g)<20:r>g+20&&r>b+20,JSON.stringify({style,r,g,b,x,y}));
   }
   assert.equal(await canvas.getAttribute("data-park-terrain-tile-hits"),"0");
   await set({mode:"shore-direct"});
   assert.ok((await diff(themed,await snapshot())).mean<3);
   await set({mode:"shore-cached"});
  }
  // Compare the same two animation phases on every runner. The water inside
  // the isolated tile and channel moves while dry land and banks stay fixed.
  const surface=scene.locator(".park-moving-water");
  for (const [mode,style] of [["shore-direct","teal"],["shore-cached","haunted"],["shore-cached","volcanic"]]) {
    await set({mode,waterStyle:style});
    await page.waitForFunction(()=>document.querySelector('[data-testid="pet-park-painterly-terrain"]')?.dataset.parkWaterTexture==="ready");
    const sample=async fraction=>{
      await surface.evaluate((svg,f)=>{
        for(const node of svg.querySelectorAll("rect[class^='park-current-']")){
          const animation=node.getAnimations()[0];
          if(!animation)throw new Error("Missing water animation on "+node.getAttribute("class"));
          const {delay,duration}=animation.effect.getTiming();
          animation.pause();
          animation.currentTime=delay+Number(duration)*(2+f);
        }
      },fraction);
      return scene.screenshot();
    };
    const first=await sample(0), second=await sample(.5);
    for(const [name,x,y] of [["pond",100,100],["channel",150,300]]){
      const crop=async buffer=>{
        const {width:pixels}=await sharp(buffer).metadata();
        const dpr=pixels/width;
        return sharp(buffer).extract({left:Math.round((x-12)*dpr),top:Math.round((y-8)*dpr),
          width:Math.round(24*dpr),height:Math.round(16*dpr)}).png().toBuffer();
      };
      assert.ok((await diff(await crop(first),await crop(second))).mean>0,mode+" "+style+" "+name+" must move");
    }
    assert.deepEqual(await pixelAt(first,100,61),await pixelAt(second,100,61),"rounded shore tip remains still");
    assert.deepEqual(await pixelAt(first,20,40),await pixelAt(second,20,40),"dry ground remains still");
  }
  await set({mode:"shore-pool",waterStyle:"teal",panX:0,panY:0,scale:1});
  assert.equal(await surface.locator(".park-shore-ripple").count(),0,"water banks never mount animated ripple paths");
  assert.equal(await surface.locator(".park-current-pond").count(),1,"pond surface retains its shared texture");
  assert.ok(!(await surface.evaluate(node=>node.closest("svg").querySelector("style").textContent)).includes("parkShoreRipple"),"no shore animation keyframes are registered");
  await page.emulateMedia({reducedMotion:"reduce"});
  assert.equal(await surface.isVisible(),false,"reduced motion keeps only the static water");
  await page.emulateMedia({reducedMotion:"no-preference"});
  await set({panX:-1000,panY:-1000});
  assert.equal(await surface.count(),0,"offscreen water does not animate");
  await page.emulateMedia({reducedMotion:"reduce"});
  // Verify real rendered light in every theme, including with all animation
  // hidden. Waiting for the night path means the lazy night asset has loaded.
  const nightSurface=page.getByTestId("park-water-night-surface");
  for(const style of ["teal","haunted","volcanic"]){
    const channel=style==="volcanic"?0:style==="haunted"?2:1;
    await set({mode:"water-light-off",waterStyle:style,panX:0,panY:0});
    await page.waitForFunction(()=>document.querySelector('[data-testid="pet-park-painterly-terrain"]')?.dataset.parkWaterTexture==="ready");
    assert.equal(await nightSurface.count(),0,"unlit water does not draw a night texture");
    const unlitWater=await snapshot();
    await set({mode:"water-light-night"});
    await nightSurface.waitFor({state:"visible"});
    const litWater=await snapshot();
    const originalWater=await pixelAt(litWater,150,300), unlitPixel=await pixelAt(unlitWater,150,300);
    const surfaceGain=originalWater[channel]-unlitPixel[channel];
    assert.ok(surfaceGain>3, style+" water is still brighter at night: "+surfaceGain);
    for(const [x,y] of [[100,100],[100,150],[20,40]]) {
      assert.deepEqual(await pixelAt(litWater,x,y),await pixelAt(unlitWater,x,y),
        style+" water light cannot change character or dry ground pixels");
    }
    await set({mode:"water-light-twilight"});
    const twilightPixel=await pixelAt(await snapshot(),150,300);
    assert.ok(twilightPixel[channel]>unlitPixel[channel]&&twilightPixel[channel]<originalWater[channel],
      style+" water illumination fades smoothly at twilight");
    await set({mode:"water-light-night",panX:-30,panY:-25});
    const pannedWater=await pixelAt(await snapshot(),120,275);
    assert.ok(pannedWater.every((channel,i)=>Math.abs(channel-originalWater[i])<=3),"water light stays attached under pan");
    await set({mode:"water-light-day",panX:0,panY:0});
    assert.equal(await nightSurface.count(),0,"daylight has no artificial glow");
  }
  await page.emulateMedia({reducedMotion:"no-preference"});
  // Restore the original lighting camera for the existing mask regressions.
  await set({mode:"mask-full",panX:-720,panY:-900,scale:.6,waterStyle:"teal"});
  const fullMask=await snapshot();
  await set({mode:"mask-window"});
  const mask=page.getByTestId("home-outdoor-darkness-layer");
  const box=await mask.boundingBox();
  assert.ok(box.width<=width+192&&box.height<=height+192,JSON.stringify(box));
  const maskDiff=await diff(fullMask,await snapshot());
  assert.ok(maskDiff.mean<1&&maskDiff.large<.005,JSON.stringify(maskDiff));
  await set({panX:-940});
  const pannedMask=await snapshot();
  await set({mode:"mask-full"});
  const panMaskDiff=await diff(pannedMask,await snapshot());
  assert.ok(panMaskDiff.mean<1&&panMaskDiff.large<.005,JSON.stringify(panMaskDiff));
  // Check the real shared motion in WebKit as well as Chromium, without
  // changing the existing terrain and lighting pixel comparisons.
  await set({mode:"characters"});
  const mini=page.getByTestId("mini-pet-placement");
  const tapTarget=await mini.boundingBox();
  const body=mini.locator(".scene-mini-pet-bounce");
  const animateAt=async(locator,fraction)=>{
   await locator.evaluate((el,fraction)=>{
    const animation=el.getAnimations()[0];
    if(!animation)throw new Error("Missing character CSS animation");
    const timing=animation.effect.getTiming();
    animation.pause();
    animation.currentTime=timing.delay+Number(timing.duration)*(2+fraction);
   },fraction);
  };
  await animateAt(body,0);
  const originalBody=await body.boundingBox();
  await animateAt(body,.45);
  const movedBody=await body.boundingBox();
  assert.ok(movedBody.x-originalBody.x>8&&movedBody.x-originalBody.x<15,"bounded lateral movement");
  assert.deepEqual(await mini.boundingBox(),tapTarget,"idle doesn't move the stored placement");
  const open=mini.locator(".mini-pet-eyes-open"),closed=mini.locator(".mini-pet-eyes-closed");
  await animateAt(open,.46); await animateAt(closed,.46);
  await page.waitForFunction(()=>getComputedStyle(document.querySelector(".mini-pet-eyes-open")).opacity==="0"&&getComputedStyle(document.querySelector(".mini-pet-eyes-closed")).opacity==="1");
  await animateAt(open,.6); await animateAt(closed,.6);
  await page.waitForFunction(()=>getComputedStyle(document.querySelector(".mini-pet-eyes-open")).opacity==="1"&&getComputedStyle(document.querySelector(".mini-pet-eyes-closed")).opacity==="0");
  const npc=page.getByTestId("npc-placement");
  const npcAnchor=await npc.boundingBox();
  const npcVisual=npc.locator(".scene-npc-float");
  await animateAt(npcVisual,.5);
  assert.ok((await npcVisual.boundingBox()).y<npcAnchor.y-3,"NPC floats inside stable interaction target");
  assert.deepEqual(await npc.boundingBox(),npcAnchor);
  await page.emulateMedia({reducedMotion:"reduce"});
  assert.equal(await body.evaluate(el=>getComputedStyle(el).animationName),"none");
  assert.equal(await npcVisual.evaluate(el=>getComputedStyle(el).animationName),"none");
  assert.deepEqual(errors,[]);
  console.log("PASS",width,height,{initial,moved,returned,terrainDiff,movedDiff,waterDiff,maskDiff,panMaskDiff});
  await context.close();
 }
}finally{await browser.close();await server.close();}
