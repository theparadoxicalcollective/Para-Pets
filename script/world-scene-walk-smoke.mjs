import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "playwright";

// The actual published-world page and account avatar, using disposable scene
// data. Touches go through Chromium's native pointer/capture/click pipeline.
const moduleId = "/__world-scene-walk-fixture.tsx";
const fixture = `
import React, {Profiler} from "react";
import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import WorldScenePlayerPage from "@/pages/WorldScenePlayerPage";
import {getQueryFn} from "@/lib/queryClient";
import "@/index.css";
const qc=new QueryClient({defaultOptions:{queries:{queryFn:getQueryFn({on401:"returnNull"}),retry:false}}});
createRoot(document.getElementById("root")).render(<QueryClientProvider client={qc}>
 <Profiler id="world" onRender={()=>window.worldSceneCommits=(window.worldSceneCommits||0)+1}>
 <WorldScenePlayerPage worldId={new URLSearchParams(location.search).get("world")||"swamp"} userId="fixture-player"/>
 </Profiler>
</QueryClientProvider>);
`;
const server=await createServer({server:{host:"127.0.0.1",port:4293,strictPort:true},plugins:[{
  name:"world-scene-walk-fixture",resolveId:id=>id===moduleId?id:null,load:id=>id===moduleId?fixture:null,
  configureServer(server){server.middlewares.use(async(req,res,next)=>{
    if(!req.headers.accept?.includes("text/html")) return next();
    res.setHeader("Content-Type","text/html");
    res.end(await server.transformIndexHtml(req.url,'<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root" style="position:fixed;inset:0;overflow:hidden"></div><script type="module" src="'+moduleId+'"></script></body></html>'));
  });}
}]});
const image=(body,w=120,h=120)=>"data:image/svg+xml;base64,"+Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${body}</svg>`).toString("base64");
const art=image('<ellipse cx="60" cy="60" rx="36" ry="49" fill="#e3c57e"/>');
const solid=image('<rect width="120" height="120" fill="#614e32"/>');
const fence=image('<rect width="60" height="120" fill="#806340"/>');
const tree=image('<rect x="20" y="0" width="260" height="130" fill="#476d35"/><rect x="110" y="120" width="80" height="165" fill="#806340"/>',300,300);
const buildingArt=image('<rect x="30" y="18" width="60" height="84" fill="#614e32"/>');
const room=image('<rect width="800" height="1000" fill="#224735"/>',800,1000);
const parts=["head","top","left_arm","right_arm","left_leg","right_leg","left_foot","right_foot"].map((partType,i)=>({
  partType,imageUrl:art,xPct:50+(i%3-1)*7,yPct:20+i*8,widthPct:22,
  pivotXPct:50,pivotYPct:50,rotationDeg:0,zIndex:10+i,
}));
const fit={xPct:50,yPct:50,widthPct:100,pivotXPct:50,pivotYPct:50,rotationDeg:0,zIndex:5};
const outfit={category:"bottom",inventoryId:"pants-owned",shopItemId:"pants-shop",name:"Forest Pants",
  imageUrl:art,segments:["left_leg","right_leg"].map(partType=>({partType,imageUrl:art,fit,
    renderPlane:"with_part",canvasAligned:partType==="right_leg"}))};
const shoes={category:"shoes",inventoryId:"shoes-owned",shopItemId:"shoes-shop",name:"Forest Boots",
  imageUrl:art,segments:["left_foot","right_foot"].map(partType=>({partType,imageUrl:art,fit,
    renderPlane:"with_part",canvasAligned:partType==="right_foot"}))};
await server.listen();
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE_PATH?{
  executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]}:{})});
try {
  for(const [width,height,worldId] of [[320,700,"haunted_woods"],[390,844,"swamp"],[834,1194,"volcanic"]]){
    const context=await browser.newContext({viewport:{width,height},hasTouch:true,isMobile:true,deviceScaleFactor:2});
    const page=await context.newPage();page.setDefaultTimeout(12000);
    await page.clock.setFixedTime(new Date("2026-11-26T23:00:00Z"));
    const errors=[],writes=[];page.on("pageerror",e=>errors.push(e.message));
    const base={worldId,kind:"decor",assetId:null,npcId:null,effectType:null,effectColor:null,terrainKey:null,
      interiorDarkness:30,interiorNightDarkness:null,xPct:.5,yPct:.5,size:120,flipped:false,rotation:0,layer:0,
      decorEffects:[],isWaterSource:false,decorSurface:"barrier",isShop:false,legacyLocationId:null,shopItemIds:[],shopItemPlacements:[]};
    const scene={groundLevel:2,groundTheme:worldId==="swamp"?"swamp":worldId==="volcanic"?"volcanic":"haunted",
      assets:[{id:"fence-art",name:"Fence",kind:"decor",worldId,imageUrl:fence},
        {id:"tree-art",name:"Tall Tree",kind:"decor",worldId,imageUrl:tree},
        {id:"grass-art",name:"Walkable mat",kind:"decor",worldId,imageUrl:solid},
        {id:"room-art",name:"Shop",kind:"building",worldId,imageUrl:buildingArt,interiorImageUrl:room}],
      placements:[{...base,id:"fence",assetId:"fence-art",xPct:.56,yPct:.487,size:120},
        {...base,id:"tree",assetId:"tree-art",xPct:.64,yPct:.51,size:300},
        {...base,id:"mat",assetId:"grass-art",xPct:.46,yPct:.5,decorSurface:"ground",size:150},
        {...base,id:"building",kind:"building",assetId:"room-art",xPct:.5,yPct:.45,size:180},
        {...base,id:"water",kind:"terrain",effectType:"water_path",xPct:.5,yPct:.58,size:300},
        {...base,id:"light",kind:"effect",effectType:"lamp_light",xPct:.5,yPct:.54,size:70},
        ...Array.from({length:240},(_,i)=>({...base,id:"dense-decor-"+i,assetId:"grass-art",decorSurface:"grass",
          xPct:.27+(i%20)*.023,yPct:.12+Math.floor(i/20)*.024,size:30})),
        ...Array.from({length:150},(_,i)=>({...base,id:"dense-path-"+i,kind:"terrain",effectType:"dirt_path",
          xPct:.15+(i%15)*.045,yPct:.68+Math.floor(i/15)*.025,size:90}))],
      interiorItems:[],linkedPages:[],npcs:[]};
    await page.route("**/api/**",route=>{
      const req=route.request(),path=new URL(req.url()).pathname;
      if(req.method()!=="GET")writes.push(path);
      if(path==="/api/player-avatar")return route.fulfill({json:{created:true,base:{id:"base",name:"Masc",parts:width===390?parts.map(part=>({...part,xPct:50,yPct:50,widthPct:100})):parts},equipped:[outfit,shoes],ownedClothing:[],unavailableEquipmentSlots:[],revision:1}});
      if(path===`/api/worlds/${worldId}/player-scene`)return route.fulfill({json:scene});
      return route.fulfill({json:[]});
    });
    await page.goto(`http://127.0.0.1:4293/world?world=${worldId}`);
    const actor=page.getByTestId("player-world-avatar"), rig=actor.getByTestId("player-character-renderer"), joy=page.getByTestId("floating-joystick");
    await actor.waitFor({state:"visible"});
    await page.waitForFunction(()=>document.querySelectorAll('[data-testid="player-world-avatar"] [data-character-part]').length===8);
    assert.equal(await rig.locator("[data-clothing-part]").count(),4);
    const idleScale=await rig.evaluate(el=>new DOMMatrix(getComputedStyle(el).transform).d);
    assert.ok(Math.abs(idleScale-.84)<.001,"world avatar is shorter even at rest");
    const position=()=>page.evaluate(()=>{
      const a=document.querySelector('[data-testid="player-world-avatar"]').getBoundingClientRect();
      const w=document.querySelector('[data-testid="player-new-world-art"]').getBoundingClientRect();
      return {x:(a.x+a.width/2-w.x)/w.width,y:(a.y+a.height*.94-w.y)/w.height,panX:w.x,panY:w.y};
    });
    const cdp=await context.newCDPSession(page);
    const x=Math.round(width*.20),y=Math.round(height*.72);
    const touch=(type,points)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:points});
    const tapAt=async(tx,ty)=>{
      await touch("touchStart",[{x:tx,y:ty,id:1}]);
      await touch("touchEnd",[]);
    };
    // Model a rapid human double tap rather than two back-to-back CDP
    // commands in the same compositor tick. There are no activation retries.
    // Reversed native timestamps are covered separately by unit regressions.
    const doubleTap=async(tx,ty)=>{await tapAt(tx,ty);await page.waitForTimeout(70);await tapAt(tx,ty);};
    const showJoystick=async(tx=x,ty=y)=>{
      assert.equal(await joy.count(),0,"joystick is hidden before the activation pair");
      await doubleTap(tx,ty);
      // A single strictly asserted pair: no retries or synthetic state changes.
      await joy.waitFor({state:"visible"});
      assert.equal(await page.getByRole("dialog").count(),0,"empty double tap must not open a scene action");
    };
    const findEmptyPoint=()=>page.evaluate(({placements,width,height})=>{
      const viewport=document.querySelector('[data-testid="player-new-world-viewport"]');
      const art=document.querySelector('[data-testid="player-new-world-art"]').getBoundingClientRect();
      // Fixture ground level 2 is 2700 world units wide. Connected water has
      // no DOM button, so exclude its actual projected authored diamond too.
      const scale=art.width/2700;
      const terrain=placements.filter(p=>p.kind==="terrain" &&
        (p.effectType==="water_path"||p.effectType==="garden_plot"));
      for(const [fx,fy] of [[.2,.72],[.2,.38],[.8,.38],[.8,.72],[.5,.25],[.25,.85],[.75,.85]]){
        const x=Math.round(width*fx),y=Math.round(height*fy);
        const target=document.elementFromPoint(x,y);
        if(!target||!viewport.contains(target)||target.closest("button,a,input,select,textarea,[data-interactive]"))continue;
        // Conservative clearance from interactive canvas terrain, not just
        // the center of its tile. The fixture uses unrotated diamonds.
        if(terrain.some(p=>Math.abs(x-art.x-p.xPct*art.width)<=p.size*scale/2+12 &&
          Math.abs(y-art.y-p.yPct*art.height)<=p.size*scale/4+12))continue;
        return {x,y};
      }
      return null;
    },{placements:scene.placements,width,height});
    const neutralJoystick=async()=>{
      await joy.waitFor({state:"visible"});
      await page.waitForFunction(()=>{
        const thumb=document.querySelector('[data-testid="joystick-thumb"]'), base=document.querySelector('[data-testid="joystick-base"]');
        if(!thumb||!base)return false;
        const t=thumb.getBoundingClientRect(), b=base.getBoundingClientRect();
        return Math.abs(t.x+t.width/2-b.x-b.width/2)<1 && Math.abs(t.y+t.height/2-b.y-b.height/2)<1;
      });
    };
    const sameFeet=(a,b,message)=>{assert.ok(Math.abs(a.x-b.x)<.0001&&Math.abs(a.y-b.y)<.0001,message);};
    const pan=async(tx,ty,dx,dy)=>{
      await touch("touchStart",[{x:tx,y:ty,id:1}]);
      await touch("touchMove",[{x:tx+dx,y:ty+dy,id:1}]);
      await touch("touchEnd",[]);
      await page.waitForTimeout(100);
    };
    const start=async(dx,dy)=>{
      await joy.waitFor({state:"visible"});
      const base=await joy.getByTestId("joystick-base").boundingBox();
      assert.ok(base,"the enabled joystick has a visible base");
      const jx=Math.round(base.x+base.width/2),jy=Math.round(base.y+base.height/2);
      await touch("touchStart",[{x:jx,y:jy,id:1}]);
      await touch("touchMove",[{x:jx+dx,y:jy+dy,id:1}]);
      assert.equal(await joy.getAttribute("data-world-theme"),worldId);
    };
    await page.waitForFunction(()=>document.querySelector('[data-testid="player-new-world-object-fence"] img')?.naturalWidth>0);
    // A long native pinch on a 390-placement scene must preview on the
    // compositor, not resize every artwork / rebuild the React tree per move.
    // Release restores the sharp, exact camera; zoom-out checkpoints refill
    // the overscanned raster before exposing an edge.
    const cameraSample=()=>page.evaluate(()=>{
      const art=document.querySelector('[data-testid="player-new-world-art"]');
      const terrain=document.querySelector('[data-testid="pet-park-painterly-terrain"]').parentElement;
      const mask=document.querySelector('[data-testid="home-outdoor-darkness-layer"]');
      const box=art.getBoundingClientRect(), t=terrain.getBoundingClientRect(), m=mask.getBoundingClientRect();
      const baseWidth=parseFloat(art.style.width), baseHeight=parseFloat(art.style.height);
      const ratio=box.width/baseWidth;
      const viewBox=mask.viewBox.baseVal;
      return { width:box.width,height:box.height,baseWidth,ratio,x:box.x,y:box.y,
        commits:window.worldSceneCommits,terrainCovered:t.left<=1&&t.top<=1&&t.right>=innerWidth-1&&t.bottom>=innerHeight-1,
        maskAligned:Math.abs(m.x-(box.x+viewBox.x*ratio))<1&&Math.abs(m.y-(box.y+viewBox.y*ratio))<1,
        maskCovered:m.left<=1&&m.top<=1&&m.right>=innerWidth-1&&m.bottom>=innerHeight-1,
        heightRatio:box.height/baseHeight };
    });
    const zoomStart=await cameraSample();
    const centerX=Math.round(width/2),centerY=Math.round(height/2);
    const near=Math.round(width*.14),far=Math.round(width*.22);
    const pair=distance=>[{x:centerX-Math.round(distance),y:centerY,id:1},{x:centerX+Math.round(distance),y:centerY,id:2}];
    await touch("touchStart",pair(near));
    for(let i=1;i<=20;i++) await touch("touchMove",pair(near+(far-near)*i/20));
    // Let the last native pointer sample and its queued compositor frame
    // finish; Chromium rounds simulated touch coordinates to device pixels.
    await page.waitForTimeout(100);
    const preview=await cameraSample();
    assert.ok(Math.abs(preview.ratio-far/near)<.025 && preview.ratio>1.35 && Math.abs(preview.baseWidth-zoomStart.baseWidth)<1,
      "pinch-in scales the existing scene rather than resizing all artwork");
    assert.ok(preview.commits-zoomStart.commits<=3,"pinch-in does not rebuild the scene per finger sample");
    assert.ok(preview.terrainCovered&&preview.maskCovered&&preview.maskAligned,"terrain and lamp mask remain aligned and covered");
    assert.ok(Math.abs(preview.ratio-preview.heightRatio)<.001,"uniform world scale");
    await touch("touchEnd",[]);
    await page.waitForFunction(()=>{const art=document.querySelector('[data-testid="player-new-world-art"]');return Math.abs(art.getBoundingClientRect().width-parseFloat(art.style.width))<1;});
    const zoomed=await cameraSample();
    assert.ok(Math.abs(zoomed.width-preview.width)<1&&zoomed.maskAligned, "release preserves the preview camera exactly: "+JSON.stringify({preview,zoomed}));
    await touch("touchStart",pair(far));
    for(let i=1;i<=20;i++) await touch("touchMove",pair(far+(near-far)*i/20));
    await touch("touchEnd",[]);
    await page.waitForFunction(original=>{const art=document.querySelector('[data-testid="player-new-world-art"]');return Math.abs(art.getBoundingClientRect().width/original-1)<.025&&Math.abs(art.getBoundingClientRect().width-parseFloat(art.style.width))<1;},zoomStart.width);
    const roundTrip=await cameraSample();
    assert.ok(roundTrip.terrainCovered&&roundTrip.maskCovered&&roundTrip.maskAligned);
    assert.ok(Math.abs((centerX-roundTrip.x)/roundTrip.width-(centerX-zoomStart.x)/zoomStart.width)<.003 &&
      Math.abs((centerY-roundTrip.y)/roundTrip.height-(centerY-zoomStart.y)/zoomStart.height)<.003,
      "pinch midpoint stays over the same world point across the round trip");
    assert.ok(roundTrip.commits-zoomed.commits<12,"zoom-out refreshes overscan only as needed");
    console.log("zoom preview React commits",width,height,{in:preview.commits-zoomStart.commits,out:roundTrip.commits-zoomed.commits});
    assert.equal(await joy.count(),0,"pinch cannot toggle the joystick");
    const initial=await position();
    assert.equal(await joy.count(),0,"joystick starts hidden");
    await tapAt(x,y);
    assert.equal(await joy.count(),0,"a single empty tap cannot enable walking");
    await pan(x,y,50,0);
    const panned=await position();
    sameFeet(panned,initial,"hidden-joystick drag pans without moving the avatar");
    assert.ok(panned.panX>initial.panX+20,"camera actually pans");
    assert.equal(await joy.count(),0,"drag cannot enable walking");
    await pan(x+50,y,-50,0);
    // Native touch movement of 14px and a modest pause are both valid taps.
    // The viewport must opt out of the app-wide iOS browser navigation guard.
    assert.equal(await page.getByTestId("player-new-world-viewport").getAttribute("data-gameplay-touch-gesture"),"true");
    await touch("touchStart",[{x,y,id:1}]);
    await touch("touchMove",[{x:x+14,y:y+2,id:1}]);
    await touch("touchEnd",[]);
    await page.waitForTimeout(360);
    await tapAt(x,y);
    await joy.waitFor({state:"visible"});
    const enabled=await position();
    sameFeet(enabled,initial,"double tap enables joystick without walking");
    await pan(x+95,y,-60,0); // crosses the joystick boundary
    const explored=await position();
    sameFeet(explored,enabled,"even while enabled, dragging outside the joystick only pans");
    assert.ok(explored.panX<enabled.panX-20);
    await pan(x+95,y,60,0);
    await doubleTap(20,Math.round(height*.4));
    await joy.waitFor({state:"hidden"});
    await showJoystick();
    // Finger jitter on the visible base must still allow a double tap to hide it.
    await touch("touchStart",[{x,y,id:1}]);
    await touch("touchMove",[{x:x+7,y:y+5,id:1}]);
    await touch("touchEnd",[]);
    await page.waitForTimeout(70);
    await tapAt(x,y);
    await joy.waitFor({state:"hidden"});
    await pan(x,y,40,0);
    sameFeet(await position(),initial,"hidden joystick cannot be dragged");
    await pan(x+40,y,-40,0);
    // The transparent side of an interactive building is empty ground.
    const padded=await page.getByTestId("player-new-world-object-building").boundingBox();
    assert.ok(padded);
    const blank={x:Math.round(padded.x+padded.width*.12),y:Math.round(padded.y+padded.height*.5)};
    await doubleTap(blank.x,blank.y);
    await joy.waitFor({state:"visible"});
    assert.equal(await page.getByTestId("player-new-world-building").count(),0);
    await doubleTap(blank.x,blank.y);
    await joy.waitFor({state:"hidden"});
    await showJoystick();
    // Trace actual actor writes and React root commits while walking through
    // a 390-placement scene. Continuous motion must not rebuild the scene.
    await page.evaluate(()=>{
      window.actorMotionSamples=0;
      window.actorMotionObserver=new MutationObserver(records=>window.actorMotionSamples+=records.length);
      window.actorMotionObserver.observe(document.querySelector('[data-testid="player-world-avatar"]'),{attributes:true,attributeFilter:["style"]});
      window.motionStartCommits=window.worldSceneCommits;
    });
    await start(45,0);
    await page.waitForFunction(()=>document.querySelector('[data-testid="player-world-avatar"] [data-character-motion="walk"]'));
    // Sample the real CSS cycle on the live walking actor. Both the original
    // part-local and full-canvas clothes/boots must follow their matching
    // body anchors; opposite feet reach forward/back without spreading sideways.
    const gait=await rig.evaluate(el=>{
      const squash=el.getAnimations().find(a=>a.animationName==="pc-world-walk-squash");
      if(!squash) throw Error("missing whole-character squash cycle");
      squash.pause();
      const scales=[0,210,420,630,840].map(t=>{
        squash.currentTime=t;
        const matrix=new DOMMatrix(getComputedStyle(el).transform);
        return [matrix.a,matrix.d];
      });
      // Freeze the complete rig at one phase while measuring the matching
      // per-limb translations, so the whole-body bounce cannot skew them.
      squash.currentTime=0;
      const named=el.getAnimations({subtree:true}).filter(a=>a.animationName?.startsWith("pc-walk-"));
      named.forEach(a=>a.pause());
      const sample=t=>{
        named.forEach(a=>a.currentTime=t);
        const root=el.getBoundingClientRect();
        return Object.fromEntries([...el.querySelectorAll("[data-character-part],[data-clothing-part]")].map(part=>{
          const box=part.getBoundingClientRect();
          const key=part.hasAttribute("data-character-part")?"body-":"clothing-";
          return [key+(part.dataset.characterPart||part.dataset.clothingPart),{x:(box.x-root.x)/root.height,y:(box.y-root.y)/root.height}];
        }));
      };
      const states=[0,210,420,630,840].map(sample);
      named.forEach(a=>a.play());
      squash.play();
      return {states,scales};
    });
    const neutral=gait.states[0];
    const delta=(phase,key,axis)=>gait.states[phase][key][axis]-neutral[key][axis];
    const close=(a,b,label)=>assert.ok(Math.abs(a-b)<.001,label+": "+a+" vs "+b);
    for(let phase=0;phase<gait.states.length;phase++){
      close(gait.scales[phase][0],phase%2===0?1.008:1,"whole rig gentle width squash");
      close(gait.scales[phase][1],phase%2===0?.83:.855,"whole rig bounces twice per walking cycle");
      for(const key of Object.keys(neutral)) close(delta(phase,key,"x"),0,"walking never spreads "+key);
      for(const side of ["left","right"]){
        const back=side==="left"?1:3;
        const forward=side==="left"?3:1;
        const expected=phase===back?-.005:phase===forward?.0025:0;
        for(const key of ["body","clothing"].flatMap(type=>["leg","foot"].map(part=>type+"-"+side+"_"+part))){
          close(delta(phase,key,"y"),expected,"matching leg/foot/garment displacement "+key);
        }
      }
      close(delta(phase,"body-top","y"),0,"torso moves only with whole rig");
      close(delta(phase,"body-head","y"),0,"head moves only with whole rig");
      close(delta(phase,"body-left_arm","y"),phase===3?-.0025:0,"left arm counter-step");
      close(delta(phase,"body-right_arm","y"),phase===1?-.0025:0,"right arm counter-step");
    }
    // Rightward walking stops at the opaque fence, not at the viewport edge.
    await page.waitForFunction(()=>{
      const a=document.querySelector('[data-testid="player-world-avatar"]').getBoundingClientRect(), w=document.querySelector('[data-testid="player-new-world-art"]').getBoundingClientRect();
      return (a.x+a.width/2-w.x)/w.width>.534;
    });
    await page.waitForTimeout(350);
    const perf=await page.evaluate(()=>{
      window.actorMotionObserver.disconnect();
      return {samples:window.actorMotionSamples,commits:window.worldSceneCommits-window.motionStartCommits};
    });
    assert.ok(perf.samples>10,JSON.stringify(perf));
    assert.ok(perf.commits<perf.samples/2+5,"continuous walking must not rerender the full scene on every sample: "+JSON.stringify(perf));
    console.log("world motion/React commit counts",width,height,perf);
    const blocked=await position();
    assert.ok(blocked.x>initial.x+.03 && blocked.x<=.539,`opaque fence stops actor: ${JSON.stringify(blocked)}`);
    await touch("touchEnd",[]);
    await neutralJoystick();
    await page.waitForFunction(()=>document.querySelector('[data-testid="player-world-avatar"] [data-character-motion="idle"]'));
    assert.equal(await page.getByTestId("player-new-world-building").count(),0);
    const stopped=await position();
    await page.waitForTimeout(150);
    assert.deepEqual(await position(),stopped,"release immediately stops walking and camera");
    // A small barrier blocks all its opaque pixels. Walk around
    // its upper edge, then try to enter the artwork from behind.
    const waitFeet = (axis, direction, threshold)=>page.waitForFunction(({axis,direction,threshold})=>{
      const a=document.querySelector('[data-testid="player-world-avatar"]').getBoundingClientRect();
      const w=document.querySelector('[data-testid="player-new-world-art"]').getBoundingClientRect();
      const p=axis==="x"?(a.x+a.width/2-w.x)/w.width:(a.y+a.height*.94-w.y)/w.height;
      return direction==="above"?p>threshold:p<threshold;
    },{axis,direction,threshold});
    await start(0,-45);
    await waitFeet("y","below",.470);
    await touch("touchEnd",[]);
    await neutralJoystick();
    await start(45,0);
    await waitFeet("x","above",.548);
    await touch("touchEnd",[]);
    await neutralJoystick();
    const behind=await position();
    assert.ok(behind.x>.548 && behind.x<.56 && behind.y<.470, "walk around the top of the small barrier");
    const fenceDepth=await page.getByTestId("player-new-world-object-fence").evaluate(el=>Number(getComputedStyle(el.parentElement).zIndex));
    assert.ok(await actor.evaluate(el=>Number(getComputedStyle(el).zIndex))<fenceDepth,"fence paints in front of avatar behind it");
    await start(0,45);
    await page.waitForTimeout(350);
    const rearBlocked=await position();
    assert.ok(rearBlocked.y<.4723,"small barrier blocks the entire silhouette from behind: "+JSON.stringify(rearBlocked));
    await touch("touchEnd",[]);
    await neutralJoystick();
    await start(45,0);
    await waitFeet("x","above",.566);
    await touch("touchEnd",[]);
    await neutralJoystick();
    await start(0,45);
    await waitFeet("y","above",.507);
    await touch("touchEnd",[]);
    await neutralJoystick();
    assert.ok(await actor.evaluate(el=>Number(getComputedStyle(el).zIndex))>fenceDepth,"avatar paints in front when ahead of the base");
    // A tall tree has a raised canopy and a shallow ground-contact base.
    // Unlike the short fence, a player can traverse the trunk artwork
    // behind its base, but cannot cross that base from either side.
    await start(45,0);
    await waitFeet("x","above",.638);
    await touch("touchEnd",[]);
    await neutralJoystick();
    const treeBehind=await position();
    assert.ok(treeBehind.x<.652 && treeBehind.y<.524,"walking behind tall tree artwork is permitted");
    const treeDepth=await page.getByTestId("player-new-world-object-tree").evaluate(el=>Number(getComputedStyle(el.parentElement).zIndex));
    assert.ok(await actor.evaluate(el=>Number(getComputedStyle(el).zIndex))<treeDepth,"tree paints in front of actor behind its base");
    await start(0,45);
    await waitFeet("y","above",.535);
    await page.waitForTimeout(350);
    const treeBlocked=await position();
    assert.ok(treeBlocked.y>.535 && treeBlocked.y<.537,"tree base blocks forward travel: "+JSON.stringify(treeBlocked));
    await touch("touchEnd",[]);
    await neutralJoystick();
    await start(45,0);
    await waitFeet("x","above",.660);
    await touch("touchEnd",[]);
    await neutralJoystick();
    await start(0,45);
    await waitFeet("y","above",.545);
    await touch("touchEnd",[]);
    await neutralJoystick();
    assert.ok(await actor.evaluate(el=>Number(getComputedStyle(el).zIndex))>treeDepth,"avatar paints in front of tree base");
    await start(-45,0);
    await page.waitForFunction(before=>{
      const w=document.querySelector('[data-testid="player-new-world-art"]').getBoundingClientRect();
      return w.x>before+10;
    },blocked.panX,{timeout:10000});
    await touch("touchCancel",[]);
    await neutralJoystick();
    const afterCancel=await position();
    await page.waitForTimeout(180);
    assert.deepEqual(await position(),afterCancel,"cancel never leaves a stuck joystick");
    // A real second finger switches an ongoing walk into pinch and does not
    // resume movement when just one finger remains.
    await start(40,0);
    await touch("touchStart",[{x:x+40,y,id:1},{x:x+130,y:y-55,id:2}]);
    await neutralJoystick();
    const beforePinch=await page.getByTestId("player-new-world-art").boundingBox();
    await touch("touchMove",[{x:x+20,y,id:1},{x:x+155,y:y-55,id:2}]);
    const afterPinchFeet=await position();
    await touch("touchEnd",[{x:x+20,y,id:1}]);
    await touch("touchMove",[{x:x+20,y:y+35,id:1}]);
    await touch("touchEnd",[]);
    await page.waitForTimeout(100);
    sameFeet(await position(),afterPinchFeet,"remaining pinch finger cannot resume joystick walking");
    await page.waitForFunction(before=>document.querySelector('[data-testid="player-new-world-art"]').getBoundingClientRect().width>before*1.04,beforePinch.width);
    await neutralJoystick();
    // Dragging over an interactive building must not accidentally open it.
    const building=page.getByTestId("player-new-world-object-building");
    const box=await building.boundingBox(), bx=Math.round(box.x+box.width/2), by=Math.round(box.y+box.height/2);
    const beforeBuildingDrag=await position();
    await pan(bx,by,-32,0);
    await neutralJoystick();
    sameFeet(await position(),beforeBuildingDrag,"dragging interactive artwork pans instead of walking");
    assert.equal(await page.getByTestId("player-new-world-building").count(),0);
    // A simple building tap still opens the room after joystick and pinch.
    await building.tap();
    await page.getByTestId("player-new-world-building").waitFor({state:"visible"});
    assert.equal(await actor.count(),0,"outdoor avatar cannot overlay the interior");
    await page.getByRole("button",{name:"Close building"}).tap();
    await page.getByTestId("player-new-world-building").waitFor({state:"hidden"});
    await actor.waitFor({state:"visible"});
    assert.equal(await joy.count(),0);
    // Native keyboard and mouse must remain valid ways to activate objects,
    // even after removing the old duplicate pointer-click activation path.
    await building.press("Enter");
    await page.getByTestId("player-new-world-building").waitFor({state:"visible"});
    await page.getByRole("button",{name:"Close building"}).press("Enter");
    await page.getByTestId("player-new-world-building").waitFor({state:"hidden"});
    await building.click();
    await page.getByTestId("player-new-world-building").waitFor({state:"visible"});
    await page.getByRole("button",{name:"Close building"}).click();
    await page.getByTestId("player-new-world-building").waitFor({state:"hidden"});
    await actor.waitFor({state:"visible"});
    assert.equal(await joy.count(),0);
    // The old joystick coordinate can now land on water owing to camera
    // follow/pinch/pan. Deliberately align it to the interactive canvas tile
    // and verify that a stationary tap activates the water, not walking.
    const waterPoint=()=>page.getByTestId("player-new-world-art").evaluate(node=>{
      const art=node.getBoundingClientRect();
      return {x:art.x+art.width*.5,y:art.y+art.height*.58};
    });
    const waterBefore=await waterPoint(), feetBeforeWaterPan=await position();
    const dx=Math.round(x-waterBefore.x),dy=Math.round(y-waterBefore.y);
    if(Math.hypot(dx,dy)>=6){
      // This is a positioning gesture, not a latency benchmark. Keep the
      // whole swipe on-screen and deliver several real pointer samples instead
      // of one large move immediately followed by a release. For a small
      // adjustment, first cross the 16px touch slop before reversing to the
      // desired end point; otherwise the gesture is correctly ignored as jitter.
      const sx=Math.round((width-dx)/2),sy=Math.round((height-dy)/2);
      assert.ok(Math.min(sx,sx+dx)>0&&Math.max(sx,sx+dx)<width&&
        Math.min(sy,sy+dy)>0&&Math.max(sy,sy+dy)<height,
        "water alignment swipe fits the viewport: "+JSON.stringify({width,height,waterBefore,x,y,dx,dy}));
      await touch("touchStart",[{x:sx,y:sy,id:1}]);
      if(Math.hypot(dx,dy)<32){
        await touch("touchMove",[{x:sx+40,y:sy,id:1}]);
        await page.waitForTimeout(25);
      }
      for(let step=1;step<=6;step++){
        await touch("touchMove",[{x:sx+Math.round(dx*step/6),y:sy+Math.round(dy*step/6),id:1}]);
        await page.waitForTimeout(25);
      }
      await touch("touchEnd",[]);
    }
    // A big pan may exhaust overscan, requiring a queued React/raster commit.
    // Wait for the real rendered coordinates, not an arbitrary 100ms delay.
    // A lost or incorrect pan still fails; do not retry the gesture or tap a
    // different location to work around a stale joystick.
    await page.waitForFunction(({x,y})=>{
      const art=document.querySelector('[data-testid="player-new-world-art"]').getBoundingClientRect();
      return Math.hypot(art.x+art.width*.5-x,art.y+art.height*.58-y)<7;
    },{x,y}).catch(async error=>{
      throw new Error("camera failed to place water underneath the former joystick coordinate: "+
        JSON.stringify({width,height,waterBefore,waterNow:await waterPoint(),x,y,dx,dy}),{cause:error});
    });
    sameFeet(await position(),feetBeforeWaterPan,"water alignment drag only pans the camera");
    await tapAt(x,y);
    const waterDialog=page.getByRole("dialog",{name:"Refill Water"});
    await waterDialog.waitFor({state:"visible"});
    assert.equal(await joy.count(),0,"interactive water cannot activate joystick");
    await waterDialog.getByRole("button",{name:"Close refill popup"}).tap();
    await waterDialog.waitFor({state:"hidden"});
    // Reduced motion must leave both the body and full-canvas clothing still,
    // without disabling joystick travel or discarding authored transforms.
    // Resolve fresh empty ground in the current scene, never assume that
    // screen coordinates from before walking/panning still identify ground.
    await page.emulateMedia({reducedMotion:"reduce"});
    const empty=await findEmptyPoint();
    assert.ok(empty,"an unoccupied visible world area exists after room exit");
    await showJoystick(empty.x,empty.y);
    await start(45,0);
    await page.waitForFunction(()=>document.querySelector('[data-testid="player-world-avatar"] [data-character-motion="walk"]'));
    assert.deepEqual(await rig.evaluate(el=>el.getAnimations({subtree:true}).map(a=>a.animationName).filter(name=>name?.startsWith("pc-"))),[]);
    assert.ok(await rig.locator('[data-character-part="left_leg"]').evaluate(el=>getComputedStyle(el).transform!=="none"));
    await touch("touchEnd",[]);
    await neutralJoystick();
    assert.deepEqual(writes,[],"walking never writes player or authored scene data");
    assert.deepEqual(errors,[]);
    await cdp.detach();await context.close();
    console.log("PASS world squash/gait/clothing, reduced motion, double-tap joystick and independent drag, short solid and tall ground-contact barriers, camera, pinch and building",width,height,worldId);
  }
} finally {await browser.close();await server.close();}
