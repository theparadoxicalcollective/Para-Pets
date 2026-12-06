import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium, webkit } from "playwright";

const moduleId = "/__welcome-hatchery-fixture.tsx";
const fixture = `
import React from "react";
import {createRoot} from "react-dom/client";
import {QueryClientProvider} from "@tanstack/react-query";
import {queryClient} from "@/lib/queryClient";
import WorldScenePlayerPage from "@/pages/WorldScenePlayerPage";
import {TooltipProvider} from "@/components/ui/tooltip";
import "@/index.css";
import {useWelcomeQuest,WelcomeQuestProvider} from "@/hooks/useWelcomeQuest";
import WelcomeQuestGuide from "@/components/WelcomeQuestGuide";
import {useLocation} from "wouter";
import {useState} from "react";
function HomeGuideFixture(){
  const [path,navigate]=useLocation();
  const [nav,setNav]=useState(false);
  const [picker,setPicker]=useState(false);
  const [last,setLast]=useState("");
  return <>
    <div style={{position:"absolute",left:20,right:20,bottom:60,display:"grid",gap:12}}>
      {path==="/map"?<button data-testid="button-location-swamp" onClick={()=>setLast("map")}>Bayou</button>:<>
        <button data-testid="home-design-character" onClick={()=>setLast("avatar")}>Design character</button>
        <button data-testid="button-floating-nav" aria-expanded={nav} onClick={()=>setNav(!nav)}>Navigation Book</button>
        {nav&&<button data-testid="nav-item-map" onClick={()=>navigate("/map")}>Map</button>}
        <button data-testid="home-player-team-slot-3" data-visual-position="2" onClick={()=>setPicker(true)}>Team slot</button>
        {picker&&<div data-testid="home-player-team-picker"><button data-testid="home-player-picker-pet-egg" onClick={()=>setLast("equip")}>Choose pet</button></div>}
      </>}
    </div>
    <output data-testid="guide-action">{last}</output>
    <WelcomeQuestGuide userId="qa"/>
  </>;
}
function TutorialFixture(){
 const quest=useWelcomeQuest("qa",true);
 return quest.view ? <WelcomeQuestProvider value={quest}>{location.pathname.startsWith("/world/")?<WorldScenePlayerPage worldId="swamp" userId="qa"/>:<HomeGuideFixture/>}</WelcomeQuestProvider>:null;
}
createRoot(document.getElementById("root")).render(<QueryClientProvider client={queryClient}><TooltipProvider>
  <TutorialFixture/>
</TooltipProvider></QueryClientProvider>);
`;
const server = await createServer({ server: { host: "127.0.0.1", port: 4217, strictPort: true },
  plugins: [{ name: "welcome-hatchery-fixture", resolveId: id => id === moduleId ? id : null, load: id => id === moduleId ? fixture : null,
    configureServer(server) { server.middlewares.use(async (req, res, next) => {
      if (!req.headers.accept?.includes("text/html")) return next();
      res.setHeader("Content-Type", "text/html");
      res.end(await server.transformIndexHtml(req.url, '<html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="game-stage" data-coordinate-owner="viewport" style="position:absolute;inset:0"><div id="root" style="position:absolute;inset:0"></div><div id="game-viewport-hud" style="position:absolute;inset:0;pointer-events:none;z-index:50"></div></div><script type="module" src="' + moduleId + '"></script></body></html>'));
    }); } }] });
const image = (w,h,color) => "data:image/svg+xml;base64," + Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${color}"/></svg>`).toString("base64");
const art=image(200,200,"#b6a36c"), room=image(700,1100,"#273c25"), eggArt=image(80,100,"#ecd7a4"), potionArt=image(50,80,"#b19ded");
const npc={id:"a1234567-1234-4123-8123-123456789abc",name:"Hatchery Keeper",type:"npc",worldId:"__npc_catalog__",imageUrl:art,
  specialSkill:'para:npc:v1:{"messages":["The eggs are safe here."]}',phases:{talking_casual:eggArt}};
const worldId="swamp", building={id:"building",worldId,kind:"building",assetId:"art",npcId:null,effectType:null,effectColor:null,terrainKey:null,
  interiorDarkness:35,xPct:.5,yPct:.5,size:200,flipped:false,layer:0,decorEffects:[],isWaterSource:false,decorSurface:"barrier",isShop:false,isBank:false,legacyLocationId:null,shopItemIds:[],shopItemPlacements:[]};
const gridPoint=(u,v)=>({xPct:.5+(u-v)*150/(2*1800),yPct:.5+(u+v)*150/(4*2700)});
const dirtPath=[[3,3],[2,3],[1,3],[1,2],[1,1]].map(([u,v],i)=>({...building,id:"dirt-"+i,kind:"terrain",assetId:null,effectType:"dirt_path",size:150,...gridPoint(u,v)}));
const avatarParts=["head","top","left_arm","right_arm","left_leg","right_leg","left_foot","right_foot"].map((partType,i)=>({partType,imageUrl:eggArt,xPct:50,yPct:20+i*8,widthPct:22,pivotXPct:50,pivotYPct:50,rotationDeg:0,zIndex:10+i}));
const scene={worldId,groundLevel:1,groundTheme:"swamp",entryPoint:gridPoint(3,3),assets:[{id:"art",worldId,kind:"building",name:"Hatchery",imageUrl:art,interiorImageUrl:room,nightInteriorImageUrl:image(700,1100,"#06101f")}],placements:[building,...dirtPath],interiorItems:[],linkedPages:[],npcs:[]};
const url="http://127.0.0.1:4217";
await server.listen();
// A large portrait exercises the same clipping failure as live catalog artwork.
const oversizedNpc=image(1536,3072,"#203b56");
const layoutOnly=process.env.WELCOME_LAYOUT_WEBKIT==="1";
async function assertDialogueLayout(page) {
  const dialog=page.locator("[data-welcome-popup]");
  await dialog.waitFor();
  const portrait=dialog.getByTestId("welcome-dialogue-portrait");
  await portrait.locator("img").waitFor();
  const result=await dialog.evaluate(panel=>{
    const frame=panel.querySelector(".welcome-quest-portrait");
    const crop=frame.querySelector(".welcome-npc-crop");
    const img=frame.querySelector("img");
    const p=panel.querySelector(".welcome-quest-dialogue-copy p");
    const range=document.createRange();range.selectNodeContents(p);
    const first=range.getClientRects()[0], f=frame.getBoundingClientRect();
    const actions=panel.querySelector(".welcome-quest-actions").getBoundingClientRect();
    return {clipped:getComputedStyle(crop).overflow==="hidden"&&getComputedStyle(img).position==="absolute",
      cropHeight:f.height,imageHeight:img.getBoundingClientRect().height,
      wraps:first.left>=f.right-1&&first.top<f.bottom,
      below:actions.top>=f.bottom-1};
  });
  assert.ok(result.clipped&&result.cropHeight<=150&&result.imageHeight>result.cropHeight,"portrait must be clipped to a bounded upper-body frame: "+JSON.stringify(result));
  assert.ok(result.wraps&&result.below,"text must wrap beside the NPC, with choices below: "+JSON.stringify(result));
}
async function assertHintLayout(page,selector){
  const hint=page.locator(selector);
  await hint.waitFor();
  assert.ok(await hint.evaluate(node=>{
    const img=node.querySelector("img"),f=img?.closest(".welcome-npc-crop");
    return !!f&&getComputedStyle(f).overflow==="hidden"&&getComputedStyle(img).pointerEvents==="none"&&f.getBoundingClientRect().height<=64;
  }),"guide portrait should be clipped and noninteractive");
}
let browser;
try {
  browser=await (layoutOnly?webkit:chromium).launch({headless:true,...(!layoutOnly&&process.env.CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]}:{})});
  for(const [width,height] of [[320,568],[390,844]]) {
    const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:"reduce",timezoneId:"UTC"});
    const errors=[];
    async function openAppPage(){
      const page=await context.newPage();
      page.setDefaultTimeout(20000);
      await page.clock.setFixedTime(new Date("2026-11-27T23:00:00Z"));
      page.on("pageerror",error=>errors.push(error.message));
      return page;
    }
    let page=await openAppPage();
    let stage="welcome",rewardClaimed=width!==320,trailEnabled=false;const saved={revision:0,roomPurpose:"hatchery",hatcheryNpc:{npcId:npc.id,position:{xPct:.49,yPct:.32,sizePct:.2,flipped:false}},buttons:[{id:"a9170000-1234-4123-8123-123456789abc",label:"Hatching Spot",x:.4,y:.6,width:.17,height:.1}]};let occupied={},potions=Array.from({length:3},(_,i)=>({inventoryId:i===0?"potion":"potion-"+i,name:"Medium Hatching Potion",imageUrl:potionArt,quantity:1,specialAmount:60})),hatched=false;
    const writes=[];
    let egg={inventoryId:"egg",name:"Moon Egg",rarity:3,eggImageUrl:eggArt,hatchedImageUrl:art,imageUrl:eggArt,hatchStartedAt:null,hatchTime:2};
    const state=()=>({serverNow:Date.now(),eggs:!hatched&&!Object.values(occupied).length?[egg]:[],occupied,potions});
    await context.route("**/api/**",async route=>{
      const req=route.request(),path=new URL(req.url()).pathname;
      if(path==="/api/rewards/pending")return route.fulfill({json:rewardClaimed?[]:[{rewardId:"welcome-gift",bundleMessage:"Welcome to Veridia",coinAmount:100,items:[{id:"potion",name:"Hatching Potion",imageUrl:potionArt,quantity:5}]}]});
      if(path==="/api/rewards/welcome-gift/claim"){rewardClaimed=true;return route.fulfill({json:{}});}
      if(path==="/api/welcome-quest/welcome"){assert.equal(rewardClaimed,true);stage="choose";}
      if(path==="/api/welcome-quest/choose"){assert.equal(req.postDataJSON().petId,"starter-2");stage="avatar";}
      if(path==="/api/welcome-quest/finish"){stage="complete";}
      if(path==="/api/welcome-quest/enter"){assert.equal(req.postDataJSON().buildingId,"building"); stage="hatchery";}
      if(path.startsWith("/api/welcome-quest"))return route.fulfill({json:{progress:{stage,starterInventoryId:"egg",avatarRevision:1},choices:[1,2,3].map(n=>({id:"starter-"+n,name:"Starter Pet "+n,eggImageUrl:oversizedNpc,rarity:3})),hatcheryId:"building",rewardId:rewardClaimed?null:"welcome-gift",rewardClaimed,watcher:{name:"Veridian Watcher",imageUrl:oversizedNpc}}});
      if(path==="/api/worlds/swamp/player-scene")return route.fulfill({json:{...scene,buildingTrails:[{buildingId:"another-building",points:[gridPoint(3,3),gridPoint(4,4)]},...(trailEnabled?[{buildingId:building.id,points:dirtPath.map(({xPct,yPct})=>({xPct,yPct}))}]:[])],placements:[...dirtPath,{...building,roomPurpose:saved.roomPurpose,hatchingSpots:saved.buttons,
        ...(saved.hatcheryNpc?{hatcheryNpc:{npc,position:saved.hatcheryNpc.position,specialSkill:npc.specialSkill}}:{})}]}});
      if(path==="/api/worlds/swamp/buildings/building/hatchery"){
        if(req.method()==="POST"){
          const body=req.postDataJSON();writes.push(body);const {spotId,action}=body;
          assert.equal(body.inventoryId,"egg");assert.ok(saved.buttons.some(b=>b.id===spotId));
          if(action==="place"){assert.equal(Object.keys(occupied).length,0);egg={...egg,hatchStartedAt:egg.hatchStartedAt??new Date().toISOString()};occupied={[spotId]:egg};}
          if(action==="potion"){
            assert.equal(body.potionId,potions[0].inventoryId);assert.equal(occupied[spotId].inventoryId,"egg");
            egg={...egg,hatchStartedAt:new Date(Date.parse(egg.hatchStartedAt)-3600000).toISOString()};occupied={[spotId]:egg};
            potions=potions.slice(1);
          }
          if(action==="hatch"){assert.ok(Date.now()-Date.parse(egg.hatchStartedAt)>=7200000);occupied={};hatched=true;stage="equip";return route.fulfill({json:{...state(),hatched:egg}});}
          return route.fulfill({json:{...state(),hatched:null}});
        } return route.fulfill({json:state()});
      }
      if(path==="/api/player-avatar")return route.fulfill({json:{created:true,base:{id:"base",name:"Masc",parts:avatarParts},equipped:[],ownedClothing:[],unavailableEquipmentSlots:[],revision:1}});
      if(path==="/api/auth/me")return route.fulfill({json:{id:"qa",username:"QA",coins:1000,essence:1000,timeZone:"UTC"}});
      if(path==="/api/inventory")return route.fulfill({json:[{...egg,type:"pet",isHatched:hatched}]});
      return route.fulfill({json:[]});
    });
    // Actual welcome, reward and starter components; hit-test each action.
    await page.goto(url+"/");
    await assertDialogueLayout(page);
    await page.getByTestId("welcome-quest-claim").tap();
    await page.getByRole("heading",{name:"Choose Your First Companion"}).waitFor();
    await assertDialogueLayout(page);
    const first=page.getByTestId("welcome-starter-starter-1"),second=page.getByTestId("welcome-starter-starter-2");
    await first.tap();
    assert.equal(await first.getAttribute("aria-pressed"),"true");
    await second.tap();
    assert.equal(await second.getAttribute("aria-pressed"),"true");
    assert.equal(await first.getAttribute("aria-pressed"),"false");
    assert.equal(await second.locator(".welcome-quest-starter-check").count(),1);
    const rarity=second.locator('[data-egg-rarity="3"]');
    assert.equal(await rarity.locator("svg .egg-rarity-star image").count(),3);
    for(const star of await rarity.locator("svg .egg-rarity-star image").all())assert.match(await star.getAttribute("href"),/CardStar\.png/,"egg stars use the uploaded game rarity artwork");
    assert.equal(await rarity.locator("svg circle").count(),4);
    assert.equal(await rarity.getAttribute("data-egg-motion"),"orbit");
    assert.equal(await first.locator("[data-egg-motion]").count(),0);
    assert.equal(await rarity.locator(".egg-rarity-star").first().evaluate(el=>getComputedStyle(el).animationName),"none","reduced motion must disable the orbit");
    await page.emulateMedia({reducedMotion:"no-preference"});
    const orbit=rarity.locator(".egg-rarity-star").first();
    await page.waitForFunction(()=>document.querySelector('[data-egg-motion="orbit"] .egg-rarity-star')?.getAnimations().length>0);
    const points=await orbit.evaluate(el=>{
      const animation=el.getAnimations()[0];animation.pause();
      const duration=Number(animation.effect.getTiming().duration);
      return [0,.25,.5,.75].map(phase=>{
        animation.currentTime=duration*phase;
        const matrix=new DOMMatrix(getComputedStyle(el).transform);
        return {x:matrix.e,y:matrix.f,rotation:Math.abs(matrix.b)+Math.abs(matrix.c)};
      });
    });
    const span=key=>Math.max(...points.map(p=>p[key]))-Math.min(...points.map(p=>p[key]));
    assert.ok(span("x")>65&&span("y")<22&&span("x")>span("y")*4,"upright stars trace a shallow horizontal ellipse: "+JSON.stringify(points));
    assert.ok(points.every(p=>p.rotation<.001),"stars do not rotate around the egg outline");
    await page.emulateMedia({reducedMotion:"reduce"});
    assert.equal(await page.locator(".welcome-quest-starter-check").count(),1);
    assert.ok(await second.evaluate(el=>getComputedStyle(el).boxShadow.includes("3px")&&getComputedStyle(el).boxShadow.includes("inset")),"selected egg must have a strong inner outline");
    await page.getByTestId("welcome-starter-confirm").tap();
    await assertHintLayout(page,'[data-testid="welcome-quest-guide-hint"]');
    await page.getByTestId("home-design-character").tap();
    assert.equal(await page.getByTestId("guide-action").textContent(),"avatar");
    stage="travel";await page.reload();
    await assertHintLayout(page,'[data-testid="welcome-quest-guide-hint"]');
    await page.getByTestId("button-floating-nav").tap();
    await page.getByTestId("nav-item-map").tap();
    await assertHintLayout(page,'[data-testid="welcome-quest-guide-hint"]');
    await page.getByTestId("button-location-swamp").tap();
    assert.equal(await page.getByTestId("guide-action").textContent(),"map");
    stage="equip";await page.goto(url+"/");
    await assertHintLayout(page,'[data-testid="welcome-quest-guide-hint"]');
    await page.getByTestId("home-player-team-slot-3").tap();
    await page.getByTestId("home-player-picker-pet-egg").tap();
    assert.equal(await page.getByTestId("guide-action").textContent(),"equip");
    stage="farewell";await page.reload();
    await assertDialogueLayout(page);
    await page.getByTestId("welcome-quest-complete").tap();
    await page.getByRole("dialog").waitFor({state:"detached"});
    console.log("PASS welcome/rewards, starter choices, arrows and farewell "+width+"x"+height);
    if(layoutOnly){assert.deepEqual(errors,[]);await context.close();continue;}
    stage="travel";
    const chosen=saved.buttons[0];
    await page.goto(url+"/world/swamp");
    await assertDialogueLayout(page);
    // Before the admin creates a route, only the existing hatchery marker is
    // shown; don't resurrect automatic guesses or use another building's trail.
    assert.match(await page.locator("[data-welcome-popup]").textContent(), /golden exclamation mark/);
    await page.getByRole("button",{name:"Find the Hatchery",exact:true}).tap();
    await page.getByTestId("welcome-hatchery-marker").waitFor();
    assert.equal(await page.getByTestId("welcome-hatchery-trail").count(),0);
    assert.equal(await page.getByTestId("welcome-hatchery-compass").count(),0);
    trailEnabled=true;
    await page.reload();
    await assertDialogueLayout(page);
    assert.equal(await page.getByTestId("welcome-hatchery-trail").count(),0,"hide trail until intro dismissed");
    await page.getByRole("button",{name:"Find the Hatchery",exact:true}).tap();
    await page.getByTestId("welcome-hatchery-marker").waitFor();
    let trail=page.getByTestId("welcome-hatchery-trail");
    await trail.waitFor({state:"attached"});
    assert.equal(await trail.getAttribute("data-point-count"),"5");
    assert.equal(await trail.evaluate(node=>getComputedStyle(node).pointerEvents),"none");
    const arrow=trail.getByTestId("welcome-hatchery-trail-arrow");
    await arrow.waitFor({state:"visible"});
    assert.equal(await arrow.count(),1,"one arrow marks the beginning of the trail");
    assert.equal(await trail.locator("[stroke-dasharray]").count(),0,"no dashed trail");
    let footprints=trail.getByTestId("welcome-hatchery-trail-footprints");
    assert.equal(await footprints.count(),1,"one logical group for the gold footprints");
    const stamps=()=>footprints.getByTestId("welcome-hatchery-trail-pair");
    await stamps().first().waitFor({state:"visible"});
    assert.equal(await trail.locator("svg,canvas").count(),0,"no additional SVG or canvas rendering surface");
    assert.equal(await page.getByTestId("player-new-world-art").count(),1,"only the actual scene camera");
    assert.ok(await trail.evaluate(node=>node.closest('[data-testid="player-new-world-art"]')!==null&&
      getComputedStyle(node).display==="contents"&&node.getBoundingClientRect().width===0&&node.getBoundingClientRect().height===0),
      "trail is a boxless grouping of marks inside the existing world camera");
    const stampGeometry=()=>stamps().evaluateAll(nodes=>nodes.map(node=>({
      position:[node.style.left,node.style.top,node.style.width,node.style.height],
      left:[getComputedStyle(node,"::before").left,getComputedStyle(node,"::before").top,getComputedStyle(node,"::before").transform],
      right:[getComputedStyle(node,"::after").left,getComputedStyle(node,"::after").top,getComputedStyle(node,"::after").transform],
    })));
    assert.ok(await stamps().evaluateAll(nodes=>nodes.every(node=>{
      const box=node.getBoundingClientRect(),before=getComputedStyle(node,"::before"),after=getComputedStyle(node,"::after");
      return box.width>0&&box.width<100&&box.height<100&&getComputedStyle(node).contain==="paint"&&
        before.backgroundImage.startsWith('url("data:image/svg+xml,')&&before.backgroundImage===after.backgroundImage&&
        before.animationName==="none"&&after.animationName==="none";
    })),"small shared artwork stamps, not camera-sized drawings");
    assert.ok(Number(await footprints.getAttribute("data-footstep-count"))>2,"show multiple footsteps on the authored route");
    const sprite=await stamps().first().evaluate(node=>getComputedStyle(node,"::before").backgroundImage);
    assert.ok(decodeURIComponent(sprite).includes('opacity=".72"'),"footprints are translucent, not a solid stripe");
    assert.equal(await trail.getByTestId("welcome-hatchery-trail-line").count(),0,"no solid center line");
    const initialPairs=Number(await footprints.getAttribute("data-pair-count"));
    const initialGeometry=await stampGeometry();
    assert.equal(initialGeometry.length,initialPairs);
    await footprints.evaluate(node=>{
      window.__trailStyleUpdates=[];
      window.__trailObserver=new MutationObserver(records=>{
        for(const record of records)window.__trailStyleUpdates.push({
          type:record.type,attribute:record.attributeName,tag:record.target.dataset?.testid,
          hidden:record.target.style?.visibility==="hidden"
        });
      });
      window.__trailObserver.observe(node,{subtree:true,childList:true,attributes:true});
    });
    assert.ok(initialPairs>=2&&Number(await footprints.getAttribute("data-footstep-count"))===initialPairs*2,"footsteps are arranged in pairs");
    assert.equal(await trail.evaluate(node=>getComputedStyle(node.closest('[data-testid="player-new-world-viewport"]')).overflow),"hidden","let the actual world viewport clip every mark");
    const avatar=page.getByTestId("player-world-avatar");
    const startFeet=await avatar.evaluate(node=>node.style.transform);
    const joy=page.getByTestId("floating-joystick");
    const tracking=await context.newCDPSession(page);
    const jx=Math.round(width*.2),jy=Math.round(height*.7);
    await tracking.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:jx,y:jy,id:1}]});
    await joy.waitFor({state:"visible"});
    await tracking.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:jx-32,y:jy-18,id:1}]});
    await page.waitForFunction(before=>document.querySelector('[data-testid="player-world-avatar"]')?.style.transform!==before,startFeet);
    // Travel far enough to cross the first footprint pair, not just move a
    // single animation frame. The saved route starts at the actor's feet.
    await page.waitForFunction(before=>{
      const el=document.querySelector('[data-testid="player-world-avatar"]');
      const position=transform=>transform?.match(/^translate3d\(([-.\d]+)px,\s*([-.\d]+)px,/);
      const from=position(before),to=position(el?.style.transform);
      return !!from&&!!to&&Math.hypot(Number(to[1])-Number(from[1]),Number(to[2])-Number(from[2]))>36;
    },startFeet);
    await tracking.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    await joy.waitFor({state:"hidden"});
    await tracking.detach();
    assert.deepEqual(await stampGeometry(),initialGeometry,"walking must never rebuild or reposition footprint geometry");
    assert.equal(Number(await footprints.getAttribute("data-pair-count")),initialPairs,"feet never erase a pair");
    assert.equal(await stamps().evaluateAll(nodes=>nodes.filter(node=>node.style.visibility==="hidden").length),0);
    const updates=await page.evaluate(()=>{window.__trailObserver.disconnect();return window.__trailStyleUpdates;});
    assert.deepEqual(updates,[],"walking must not change the trail subtree or any stamp attributes");
    assert.equal(await trail.getAttribute("data-point-count"),"5","walking must not mutate the authored route");
    assert.equal(await arrow.isVisible(),true,"the single arrow stays at the beginning of the trail");
    // Close and reopen the app, keeping the same account and saved scene. A
    // reload immediately after a raw CDP drag can retain Chromium's synthetic
    // gesture state and swallow the first tap in the new document.
    await page.close();
    page=await openAppPage();
    await page.goto(url+"/world/swamp");
    trail=page.getByTestId("welcome-hatchery-trail");
    footprints=trail.getByTestId("welcome-hatchery-trail-footprints");
    await assertDialogueLayout(page);
    assert.match(await page.locator("[data-welcome-popup]").textContent(), /Follow the golden trail/);
    assert.equal(await trail.count(),0,"a fresh visit still waits for the intro");
    await page.getByRole("button",{name:"Find the Hatchery",exact:true}).tap();
    await page.locator("[data-welcome-popup]").waitFor({state:"detached"});
    await trail.waitFor({state:"attached"});
    assert.equal(Number(await footprints.getAttribute("data-pair-count")),initialPairs);
    assert.deepEqual(await stampGeometry(),initialGeometry,"the authored geometry is identical after reopening");
    assert.equal(await stamps().evaluateAll(nodes=>nodes.filter(node=>node.style.visibility==="hidden").length),0);
    assert.ok(await trail.getByTestId("welcome-hatchery-trail-arrow").isVisible());

    assert.equal(await page.getByTestId("player-new-world").getAttribute("data-world-lighting-mode"),"day");
    assert.equal(await page.getByTestId("home-outdoor-night-tint").evaluate(el=>Number(el.style.opacity)),0);
    const lightRaster=page.getByTestId("home-outdoor-darkness-layer");
    assert.equal(await lightRaster.getAttribute("data-raster-active"),"false");
    assert.ok(await lightRaster.locator("canvas").evaluateAll(nodes=>nodes.every(c=>c.width===1&&c.height===1)),"daylight must not allocate full-size darkness rasters");
    const bag=page.getByRole("button",{name:"World bag",exact:true}),armor=page.getByTestId("world-armor-button");
    assert.ok(await bag.isVisible()&&await bag.isDisabled());
    assert.ok(await armor.isVisible()&&await armor.isDisabled());
    assert.equal(await page.getByTestId("world-attack-button").getAttribute("aria-label"),"Pick up item");
    const back=await page.getByRole("button",{name:"Back to Map",exact:true}).boundingBox();
    const toolbar=await page.getByTestId("world-explore-toolbar").boundingBox();
    assert.ok(back&&toolbar&&back.y+back.height<=toolbar.y,"Back to Map must not overlap the restored toolbar");
    await page.getByTestId("player-new-world-object-building").tap();
    await trail.waitFor({state:"detached"});
    await assertDialogueLayout(page);
    await page.getByRole("button",{name:"Choose a Hatching Spot",exact:true}).tap();
    const interior=page.getByRole("img",{name:"Building interior",exact:true});
    await interior.waitFor();
    assert.equal(await interior.getAttribute("src"),room,"hatchery should use daytime artwork at night");
    const hotspot=page.getByTestId("hatchery-spot-"+chosen.id);
    await hotspot.tap();
    await page.getByTestId("hatchery-choose-egg-egg").tap();
    await hotspot.getByRole("img",{name:"Moon Egg"}).waitFor();
    await page.reload();
    await page.getByRole("button",{name:"Find the Hatchery",exact:true}).tap();
    await page.getByTestId("player-new-world-object-building").tap();
    await page.getByRole("button",{name:"Choose a Hatching Spot",exact:true}).tap();
    await hotspot.getByRole("img",{name:"Moon Egg"}).waitFor();
    await hotspot.tap();
    const target=page.getByTestId("hatchery-egg-drop-zone");
    async function assertSingleRarity(){
      await target.locator('[data-egg-motion="orbit"]').waitFor();
      assert.equal(await target.locator(".egg-rarity-star image").count(),3);
      assert.equal(await target.locator('img[src*="CardStar.png"]').count(),0,"no separate row of rarity stars below the egg");
      assert.equal(await target.getByRole("img",{name:/star rarity/}).count(),0);
    }
    await assertSingleRarity();
    await page.getByRole("button",{name:"Hatch Quicker",exact:true}).tap();
    await assertSingleRarity();
    assert.ok(await page.locator(".welcome-hatchery-portrait").evaluate(node=>{
      const crop=node.querySelector(".welcome-npc-crop");const img=node.querySelector("img");
      return getComputedStyle(crop).overflow==="hidden"&&getComputedStyle(img).position==="absolute"&&node.getBoundingClientRect().height<=56;
    }),"compact hatchery portrait must not overflow into the egg or potion controls");
    const tray=page.getByTestId("hatchery-potions");
    assert.equal(await tray.locator("button").count(),3);
    assert.ok(await tray.evaluate(node=>[...node.querySelectorAll("button")].every(b=>{
      const r=b.getBoundingClientRect(),p=node.getBoundingClientRect();
      return r.left>=p.left&&r.right<=p.right+1&&r.bottom<=innerHeight;
    })),"all three potion cards must fit on the phone");
    const firstPotion=page.getByTestId("hatchery-potion-potion");
    const p0=await firstPotion.boundingBox(),t0=await target.boundingBox();
    assert.ok(p0&&t0);
    const cd=await context.newCDPSession(page);
    const x0=p0.x+p0.width/2,y0=p0.y+p0.height/2;
    const point=(x,y)=>({x,y});
    await cd.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[point(x0,y0)]});
    await cd.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[point(x0+20,y0-3)]});
    await page.getByTestId("hatchery-potion-drag-ghost").waitFor();
    await cd.send("Input.dispatchTouchEvent",{type:"touchCancel",touchPoints:[]});
    await page.getByTestId("hatchery-potion-drag-ghost").waitFor({state:"hidden"});
    await cd.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[point(x0,y0)]});
    await cd.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[point(x0+20,y0-3)]});
    await cd.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    await cd.detach();
    await firstPotion.tap();
    await page.waitForTimeout(250);
    assert.deepEqual(writes.map(w=>w.action),["place"],"canceled, outside and tap gestures must not consume a potion");
    for(let i=0;i<2;i++){
      const potion=page.getByTestId("hatchery-potion-"+(i===0?"potion":"potion-"+i));
      await potion.waitFor();const p=await potion.boundingBox(),t=await target.boundingBox();
      assert.ok(p&&t);assert.ok(p.y>=0&&p.y+p.height<=height&&t.y>=0&&t.y+t.height<=height,"the potion and egg must both be accessible in compact viewport");
      // A finger can initially move sideways before travelling up to the egg.
      const cdp=await context.newCDPSession(page);
      const sx=p.x+p.width/2,sy=p.y+p.height/2,ex=t.x+t.width/2,ey=t.y+t.height/2;
      await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:sx,y:sy}]});
      await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:sx-30,y:sy-2}]});
      for(let step=1;step<=10;step++)await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:sx-30+(ex-sx+30)*step/10,y:sy-2+(ey-sy+2)*step/10}]});
      await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});await cdp.detach();
      await page.getByTestId("hatchery-potion-drag-ghost").waitFor({state:"hidden"});
      if(i===0)await potion.waitFor({state:"hidden"});
    }
    await page.waitForFunction(id=>document.querySelector('[data-testid="hatchery-spot-'+id+'"]')?.classList.contains("welcome-egg-ready"),chosen.id);
    await page.waitForTimeout(750);
    assert.equal(hatched,false,"tutorial must wait for a manual tap");
    await hotspot.tap();
    await page.getByTestId("hatchery-hatch-reveal").waitFor();assert.equal(hatched,true);
    await page.getByTestId("hatchery-hatch-reveal").waitFor({state:"hidden"});
    assert.equal(await hotspot.locator("img").count(),0);
    assert.deepEqual(writes.map(w=>w.action),["place","potion","potion","hatch"]);
    await page.getByTestId("welcome-hatchery-continue").waitFor();
    await assertDialogueLayout(page);
    stage="complete";await page.goto(url+"/world/swamp");
    await page.getByTestId("world-armor-button").waitFor();
    assert.equal(await page.getByTestId("welcome-hatchery-trail").count(),0);
    assert.equal(await page.getByTestId("player-new-world").getAttribute("data-world-lighting-mode"),"auto");
    assert.ok(await page.getByTestId("home-outdoor-night-tint").evaluate(el=>Number(el.style.opacity)>0),"normal nighttime lighting resumes after completion");
    assert.equal(await lightRaster.getAttribute("data-raster-active"),"true");
    assert.ok(await lightRaster.locator("canvas").first().evaluate(c=>c.width>1&&c.height>1));
    assert.ok(await page.getByRole("button",{name:"World bag",exact:true}).isEnabled());
    assert.ok(await page.getByTestId("world-armor-button").isEnabled());
    assert.deepEqual(errors,[]);
    console.log("PASS Welcome Quest hatchery marker, NPC, reload, drag potions and manual hatch "+width+"x"+height);
    await context.close();
  }
} finally {await browser?.close();await server.close();}
