import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "playwright";
import sharp from "sharp";

// Real player renderer, original location component and quest overlay.
// All requests are isolated fixtures; no production account or write routes.
const moduleId = "/__world-scene-player-fixture.tsx";
const fixture = `
import React, {useState} from "react";
import {createRoot} from "react-dom/client";
import {createPortal} from "react-dom";
import {useNavHidden} from "@/lib/navVisibility";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {useLocation,useSearch} from "wouter";
import {getQueryFn} from "@/lib/queryClient";
import WorldScenePlayerPage from "@/pages/WorldScenePlayerPage";
import { shouldUseLegacyWorld } from "@shared/worlds/worldAccess";
import WorldLocations from "@/components/world/WorldLocations";
import JansonQuestOverlay from "@/components/JansonQuestOverlay";
import WorldNpcPlacementOverlay from "@/components/WorldNpcPlacementOverlay";
import "@/index.css";
const client=new QueryClient({defaultOptions:{queries:{queryFn:getQueryFn({on401:"returnNull"}),retry:false}}});
window.refreshScene=()=>client.invalidateQueries({queryKey:["/api/worlds","swamp","player-scene"]});
const oldLocations=[{id:"old-shop",worldId:"swamp",name:"Original Shop",type:"shop",isShop:true,posX:35,posY:35,iconSize:100}];
// Both the top bar and floating navigation subscribe in the game.
function TopBarProbe(){
 return <output hidden data-testid="fixture-top-bar-hidden">{String(useNavHidden())}</output>;
}
function HudProbe(){
 const hidden=useNavHidden();
 return hidden?null:createPortal(<button data-testid="fixture-main-nav" style={{position:"absolute",right:12,bottom:16,pointerEvents:"auto"}}>Main navigation</button>,document.getElementById("game-viewport-hud"));
}
function Fixture(){
 const [,navigate]=useLocation(), search=useSearch(), params=new URLSearchParams(search);
 const [opened,setOpened]=useState("");
 return <>{shouldUseLegacyWorld("swamp",params,true)?
 <div data-testid="legacy-view" className="absolute inset-0">
  <WorldLocations locations={oldLocations} hiddenLocationIds={["old-shop"]}
   worldId="swamp" accent="#daa" isAdmin={false} selectedLocationId={null} draggingLocationId={null}
   dragPosition={null} onPointerDown={()=>{}} onLocationClick={loc=>setOpened(loc.id)}
   linkedLocationId={params.get("legacyLocationId")} onLinkedLocationClick={loc=>setOpened(loc.id)}
   onEditLocation={()=>{}} onFlipLocation={()=>{}} onDeleteLocation={()=>{}} onResizeLocation={()=>{}} onDuplicateLocation={()=>{}}/>
   <span data-testid="opened-legacy">{opened}</span>
   <button data-testid="restore-visibility" className="absolute bottom-20 z-50" onClick={()=>navigate("/world/swamp?legacyView=1&showRetired=1")}>Show all</button>
   <button data-testid="return" className="absolute bottom-0 z-50" onClick={()=>navigate("/world/swamp")}>New World</button>
 </div>:<WorldScenePlayerPage worldId="swamp"/>}
 <JansonQuestOverlay/><WorldNpcPlacementOverlay/><HudProbe/><TopBarProbe/></>;
}
createRoot(document.getElementById("root")).render(<QueryClientProvider client={client}><Fixture/></QueryClientProvider>);
`;
const server = await createServer({
  server: {host:"127.0.0.1",port:4198,strictPort:true},
  plugins:[{name:"world-player-fixture",resolveId:id=>id===moduleId?id:null,load:id=>id===moduleId?fixture:null,
    configureServer(server){server.middlewares.use(async(req,res,next)=>{
      if(!req.headers.accept?.includes("text/html"))return next();
      res.setHeader("Content-Type","text/html");
      res.end(await server.transformIndexHtml(req.url,'<html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="game-stage" data-coordinate-owner="viewport" style="position:absolute;inset:0"><div id="root" style="position:absolute;inset:0"></div><div id="game-viewport-hud" style="position:absolute;inset:0;pointer-events:none;z-index:50"></div></div><script type="module" src="'+moduleId+'"></script></body></html>'));
    });}}]
});
const image=(w,h,color)=>"data:image/svg+xml;base64,"+Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${color}"/></svg>`).toString("base64");
const art=image(200,200,"#a68356"), room=image(800,1000,"#31512e"), night=image(800,1000,"#142b17");
const visibleMedia="/api/media/12345678-1234-1234-1234-123456789abc";
const distantMedia="/api/media/12345678-1234-1234-1234-123456789abd";
const artBody=Buffer.from(art.split(",")[1],"base64");
const nightMedia="/api/media/12345678-1234-1234-1234-123456789abe";
const nightPreview=nightMedia+"/world-v1/512";
const nightBody=Buffer.from(night.split(",")[1],"base64");
const miniPet={shopItemId:"wisp-catalog",name:"Willow Wisp",imageUrl:art,animationStyle:"breath",
  parts:[{id:"body",partType:"body",imageUrl:art},{id:"open",partType:"eyes",imageUrl:art},{id:"closed",partType:"closed_eyes",imageUrl:art}]};
const npc={id:"catalog-janson",name:"Janson",imageUrl:art,type:"npc",worldId:"__npc_catalog__",specialSkill:null,legacyLocationId:"old-janson"};
const oldShop={id:"old-shop",worldId:"swamp",name:"Original Shop",type:"shop",isShop:true,bgUrl:room};
const oldJanson={id:"old-janson",worldId:"swamp",name:"Janson",type:"npc",isShop:false,iconUrl:art,bgUrl:null};
const base={worldId:"swamp",npcId:null,assetId:null,kind:"decor",effectType:null,effectColor:null,terrainKey:null,interiorDarkness:60,interiorNightDarkness:null,
  xPct:.5,yPct:.5,size:120,flipped:false,layer:0,decorEffects:[],isWaterSource:false,decorSurface:"barrier",isShop:false,legacyLocationId:null,shopItemIds:[],shopItemPlacements:[]};
const quest={questKey:"catch_fish",title:"Gone Fishing",status:"available",description:"Catch fish.",progress:0,targetCount:3,coinReward:500,rewardItemName:null,rewardItemQuantity:0};
await server.listen();
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]}:{})});
try{
  for(const [name,width,height] of [["phone",390,844],["tablet",834,1194]]){
    const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,timezoneId:"UTC"});
    const page=await context.newPage();page.setDefaultTimeout(15000);
    await page.addInitScript(()=>localStorage.setItem("fishingTutorialSeen","true"));
    await page.clock.setFixedTime(new Date("2026-11-26T23:00:00Z"));
    const errors=[],writes=[],mediaReads=[];page.on("pageerror",e=>errors.push(e.message));
    const merchandise={id:"fixture-potion",name:"Fixture Potion",type:"potion",price:25,imageUrl:art,eggImageUrl:null,hatchedImageUrl:null};
    let coins=200;
    let releaseRoomArtwork;
    const roomArtworkGate=new Promise(resolve=>{releaseRoomArtwork=resolve;});
    const scene={groundLevel:1,groundTheme:"swamp",
      assets:[{id:"building-art",kind:"building",name:"New Shop",worldId:"swamp",imageUrl:visibleMedia,interiorImageUrl:room,nightInteriorImageUrl:nightMedia},
        {id:"decor-art",kind:"decor",name:"Room Decor",worldId:"swamp",imageUrl:art},
        {id:"distant-art",kind:"building",name:"Distant Building",worldId:"swamp",imageUrl:distantMedia}],
      placements:[{...base,id:"shop",kind:"building",assetId:"building-art",xPct:.54,yPct:.55,isShop:true,legacyLocationId:"old-shop",
          shopItemIds:[merchandise.id],shopItemPlacements:[{itemId:merchandise.id,xPct:.5,yPct:.57,size:8}]},
        {...base,id:"distant-building",kind:"building",assetId:"distant-art",xPct:.01,yPct:.01,legacyLocationId:"old-distant"},
        {...base,id:"janson",kind:"npc",npcId:npc.id,xPct:.38,yPct:.43,idleAnimation:"float"},
        {...base,id:"mini-wisp",kind:"mini_pet",miniPetId:miniPet.shopItemId,xPct:.5,yPct:.46,size:88,idleAnimation:"breath"},
        {...base,id:"distant-mini",kind:"mini_pet",miniPetId:miniPet.shopItemId,xPct:.01,yPct:.01,size:88},
        {...base,id:"garden",kind:"terrain",effectType:"garden_plot",xPct:.46,yPct:.60,size:150},
        {...base,id:"spring",kind:"terrain",effectType:"water_path",xPct:.35,yPct:.57,size:150},
        {...base,id:"effect",kind:"effect",effectType:"sparkles",xPct:.5,yPct:.15,size:300}],
      interiorItems:[{id:"room-decor",worldId:"swamp",buildingId:"shop",kind:"decor",assetId:"decor-art",effectType:null,xPct:.55,yPct:.6,size:130,flipped:false},
        {id:"room-lamp",worldId:"swamp",buildingId:"shop",kind:"effect",assetId:null,effectType:"lamp_light",effectColor:"#7b5cff",xPct:.3,yPct:.3,size:70,flipped:false},
        {id:"room-colored-lamp",worldId:"swamp",buildingId:"shop",kind:"effect",assetId:null,effectType:"colored_light",effectColor:"#ee7755",xPct:.7,yPct:.21,size:55,flipped:false},
        {id:"room-fire",worldId:"swamp",buildingId:"shop",kind:"effect",assetId:null,effectType:"fire",xPct:.64,yPct:.42,size:60,flipped:false},
        {id:"room-sleep",worldId:"swamp",buildingId:"shop",kind:"effect",assetId:null,effectType:"sleep",xPct:.14,yPct:.78,size:100,flipped:false},
        {id:"room-mini",worldId:"swamp",buildingId:"shop",kind:"mini_pet",assetId:miniPet.shopItemId,effectType:null,xPct:.14,yPct:.78,size:65,flipped:false},
        {id:"room-mini-awake",worldId:"swamp",buildingId:"shop",kind:"mini_pet",assetId:miniPet.shopItemId,effectType:null,xPct:.55,yPct:.74,size:65,flipped:false}],
      linkedPages:[oldShop,oldJanson,{id:"old-distant",worldId:"swamp",name:"Distant Building",type:"building",bgUrl:null}],npcs:[npc],miniPets:[miniPet],
      enemies:[{id:"96000000-0000-4000-8000-000000000001",name:"Shadow Moth",imageUrl:art,atk:12,health:80,isBoss:false,naturalFacing:"left",parts:[{id:"body",partType:"body",imageUrl:art,posX:0,posY:0,width:400,height:400,zIndex:1},{id:"wing",partType:"left_wing",imageUrl:art,posX:0,posY:70,width:160,height:200,zIndex:0},{id:"left-leg",partType:"left_leg",imageUrl:art,posX:120,posY:290,width:80,height:95,zIndex:2},{id:"right-leg",partType:"right_leg",imageUrl:art,posX:200,posY:290,width:80,height:95,zIndex:2}]}],
      enemyPlacements:[{id:"96000000-0000-4000-8000-000000000002",enemyId:"96000000-0000-4000-8000-000000000001",
        xPct:.51,yPct:.42,size:95,flipped:false,groundLevel:1}]};
    let state={quests:[quest,{...quest,questKey:"sell_fish",title:"Sell Fish",status:"locked"}],dailyQuest:{...quest,questKey:"daily_catch_fish",status:"locked"},marketUnlocked:false};
    let plot={plotItemId:"garden",xPct:.46,yPct:.60,size:150,phase:"empty",cropId:null,waterApplied:0,harvestReady:false,pickedUntil:null};
    const crop={id:"crop",seedItemId:"seed-item",fruitItemId:"fruit-item",seedName:"Seed",fruitName:"Berry",ready:true,
      images:{seedPack:art,planted:art,seedling:art,partial:art,grown:image(200,200,"#477a49"),
        picked:image(200,200,"#907044"),fruit:art},drops:{planted:2,seedling:2,partial:2,grown:3},stagePlacements:{}};
    const gardenInventory=[{inventoryId:"hoe",shopItemId:"hoe-item",name:"Hoe",type:"garden_tool",specialType:"hoe",quantity:1},
      {inventoryId:"pail",shopItemId:"pail-item",name:"Watering Pail",type:"garden_tool",specialType:"watering_pail",quantity:1,isRefillable:true,gardenWaterLeft:50},
      {inventoryId:"seed",shopItemId:crop.seedItemId,name:"Seed",type:"garden_seed",quantity:1,imageUrl:art},
      {inventoryId:"scythe",shopItemId:"scythe-item",name:"Scythe",type:"garden_tool",specialType:"scythe",quantity:1}];
    const adminRequests=[];
    await page.route("**/api/**",route=>{
      const req=route.request(),path=new URL(req.url()).pathname;
      if(path.startsWith("/api/admin/"))adminRequests.push(path);
      if(req.method()!=="GET")writes.push(path);
      if(path.startsWith(nightMedia)){
        mediaReads.push(path);
        if(path!==nightPreview) return roomArtworkGate.then(()=>route.fulfill({body:nightBody,contentType:"image/svg+xml"}));
        return route.fulfill({body:nightBody,contentType:"image/svg+xml",headers:{"Cache-Control":"public, max-age=31536000, immutable"}});
      }
      if(path.startsWith(visibleMedia)||path.startsWith(distantMedia)){
        mediaReads.push(path);
        return route.fulfill({body:artBody,contentType:"image/svg+xml"});
      }
      if(path==="/api/worlds/swamp/garden")return route.fulfill({json:{serverNow:new Date().toISOString(),plots:[plot],crops:[crop]}});
      if(path==="/api/inventory")return route.fulfill({json:gardenInventory});
      const gardenAction=path.match(/^\/api\/worlds\/swamp\/garden\/plots\/garden\/(hoe|plant|water|harvest)$/)?.[1];
      if(gardenAction){
        const inventoryId=req.postDataJSON().inventoryId;
        const result={replayed:false};
        if(gardenAction==="hoe"){
          assert.equal(plot.phase,"empty");assert.equal(inventoryId,"hoe");
          plot={...plot,phase:"tilled"};
        }else if(gardenAction==="plant"){
          assert.equal(plot.phase,"tilled");assert.equal(inventoryId,"seed");
          plot={...plot,phase:"planted",cropId:crop.id};
          gardenInventory[2].quantity=0;
        }else if(gardenAction==="water"){
          assert.equal(inventoryId,"pail");assert.equal(plot.harvestReady,false);
          const drops=crop.drops[plot.phase==="picked"?"grown":plot.phase];
          gardenInventory[1].gardenWaterLeft-=drops;
          const phase=plot.phase==="picked"?"picked":{planted:"seedling",seedling:"partial",partial:"grown"}[plot.phase];
          plot={...plot,phase,waterApplied:phase==="picked"?drops:0,harvestReady:phase==="grown"||phase==="picked"};
          result.waterUsed=drops;result.waterLeft=gardenInventory[1].gardenWaterLeft;
        }else{
          assert.equal(inventoryId,"scythe");assert.equal(plot.harvestReady,true);
          const final=plot.phase==="picked";
          plot={...plot,phase:final?"empty":"picked",cropId:final?null:crop.id,waterApplied:0,harvestReady:false,pickedUntil:null};
          const fruit=gardenInventory.find(item=>item.shopItemId===crop.fruitItemId);
          if(fruit)fruit.quantity++;
          else gardenInventory.push({inventoryId:"fruit",shopItemId:crop.fruitItemId,name:"Berry",type:"garden_fruit",quantity:1,imageUrl:art});
          result.reward={fruitItemId:crop.fruitItemId,quantity:1};
        }
        return route.fulfill({json:{...result,plot}});
      }
      if(path==="/api/worlds/swamp/water-sources/spring/refill"){
        assert.equal(req.postDataJSON().inventoryId,"pail");
        gardenInventory[1].gardenWaterLeft=100;
        return route.fulfill({json:{itemName:"Watering Pail",waterLeft:100,capacity:100}});
      }
      if(path==="/api/worlds/swamp/player-scene")return route.fulfill({json:scene});
      if(path==="/api/worlds/swamp/buildings/shop/shop-items")return route.fulfill({json:[merchandise]});
      if(path==="/api/shop/world-scene/buy/"+merchandise.id){
        assert.deepEqual(req.postDataJSON(),{buildingId:"shop",quantity:2,worldId:"swamp"});
        coins-=50;
        return route.fulfill({json:{user:{id:"qa",coins},quantity:2,inventory:{id:"fixture-purchase"}}});
      }
      if(path==="/api/auth/me")return route.fulfill({json:{id:"qa",username:"QA",isAdmin:false,coins}});
      if(path==="/api/world/swamp/locations")return route.fulfill({json:[oldShop,oldJanson,{id:"bayou-pond",worldId:"swamp",name:"Bayou Fishing Spot",type:"fishing",isShop:false,bgUrl:art}]});
      if(path==="/api/shop/__npc_catalog__")return route.fulfill({json:[npc]});
      if(path==="/api/fishing/equipment")return route.fulfill({json:{equipment:null,poleItem:null,baitItem:null,poleUsesLeft:null}});
      if(path==="/api/quests/janson")return route.fulfill({json:state});
      if(path==="/api/quests/janson/catch_fish/start"){
        state={...state,quests:[{...quest,status:"accepted"},state.quests[1]]};
        return route.fulfill({json:state});
      }
      return route.fulfill({json:[]});
    });
    // This fixture deliberately holds a room's full-size image until entry.
    // Navigation readiness is the mounted world and the assertions below,
    // not the browser's global load event or cold Vite compilation speed.
    await page.goto("http://127.0.0.1:4198/world/swamp", {waitUntil:"domcontentloaded",timeout:45000});
    const shop=page.getByTestId("player-new-world-object-shop");
    const mainNav=page.getByTestId("fixture-main-nav");
    await shop.waitFor({state:"visible"});
    await page.waitForFunction(()=>document.querySelector('[data-testid="player-new-world-object-shop"] img')?.naturalWidth > 0);
    // Deliver separate style mutation batches without timers or unrelated game ticks.
    // A camera transform must not trigger the HUD's document-wide dialog/casino queries.
    const hudQueries = await shop.evaluate(async element => {
      let count = 0;
      const one = document.querySelector, all = document.querySelectorAll;
      const track = selector => {
        if (selector.includes("data-global-hud-blocker") || selector.includes("haunted-casino-scroll-view")) count++;
      };
      const marker = document.createElement("i");
      element.append(marker);
      await Promise.resolve();
      try {
        document.querySelector = function(selector) { track(selector); return one.call(this, selector); };
        document.querySelectorAll = function(selector) { track(selector); return all.call(this, selector); };
        for (let x = 0; x < 120; x++) {
          marker.style.transform = "translateX(" + x + "px)";
          await Promise.resolve();
        }
        return count;
      } finally {
        document.querySelector = one;
        document.querySelectorAll = all;
        marker.remove();
      }
    });
    assert.equal(hudQueries, 0, "movement-only updates perform no document-wide HUD searches");
    await page.evaluate(() => {
      const wrapper = document.createElement("div");
      wrapper.id = "hud-visibility-fixture";
      wrapper.style.display = "none";
      wrapper.innerHTML = '<div aria-modal="true">Dialog</div>';
      document.body.append(wrapper);
    });
    const dialogWrapper = page.locator("#hud-visibility-fixture");
    await mainNav.waitFor({state:"visible"});
    await dialogWrapper.evaluate(el => el.style.display = "block");
    await mainNav.waitFor({state:"hidden"});
    assert.equal(await page.getByTestId("fixture-top-bar-hidden").textContent(), "true");
    await dialogWrapper.evaluate(el => el.firstElementChild.setAttribute("aria-hidden", "true"));
    await mainNav.waitFor({state:"visible"});
    await dialogWrapper.evaluate(el => el.firstElementChild.removeAttribute("aria-hidden"));
    await mainNav.waitFor({state:"hidden"});
    await dialogWrapper.evaluate(el => el.remove());
    await mainNav.waitFor({state:"visible"});
    assert.ok(mediaReads.some(path=>path.startsWith(visibleMedia+"/world-v1/")),"visible art requests a size-matched copy");
    assert.equal(await page.getByTestId("location-old-distant").count(),1,"distant quest/location mount stays stable");
    assert.equal(await page.getByTestId("player-new-world-object-distant-building").locator("img").count(),0);
    assert.ok(!mediaReads.some(path=>path.startsWith(distantMedia)),"distant linked art is not requested");
    scene.placements.find(item=>item.id==="distant-building").xPct=.62;
    scene.placements.find(item=>item.id==="distant-building").yPct=.45;
    await page.evaluate(()=>window.refreshScene());
    await page.waitForFunction(()=>document.querySelector('[data-testid="player-new-world-object-distant-building"] img')?.naturalWidth > 0);
    assert.ok(mediaReads.some(path=>path.startsWith(distantMedia+"/world-v1/")),"newly visible art loads after a live edit");
    assert.equal(await page.getByTestId("location-old-shop").count(),1);
    assert.equal(await page.getByTestId("world-npc-art-old-janson").count(),0,"do not duplicate legacy NPC artwork");
    const janson=page.getByTestId("player-new-world-object-janson");
    assert.equal(await janson.count(),0,"outdoor NPC is absent at night");
    assert.equal(await page.getByTestId("button-talk-janson").count(),0,"no overnight quest marker");
    const mini=page.getByTestId("player-new-world-object-mini-wisp");
    const clock=async iso=>{
      await page.clock.setFixedTime(new Date(iso));
      await page.evaluate(()=>window.dispatchEvent(new Event("pageshow")));
    };
    assert.equal(await mini.count(),0,"outdoor Mini Pets are absent at night");
    await clock("2026-11-27T05:59:59Z");
    assert.equal(await janson.count(),0,"NPCs remain hidden before 6 AM");
    assert.equal(await mini.count(),0,"Mini Pets remain hidden before 6 AM");
    await clock("2026-11-27T06:00:00Z");
    await janson.locator(".scene-npc-float").waitFor({state:"visible"});

    await mini.locator(".world-scene-roaming").waitFor({state:"visible"});
    assert.equal(await mini.evaluate(el=>el.tagName),"DIV","scenery Mini Pets are passive artwork, not buttons");
    assert.equal(await mini.locator(".scene-npc-breath").evaluate(el=>getComputedStyle(el).animationName),"sceneNpcBreath");
    const enemy=page.getByTestId("player-new-world-object-96000000-0000-4000-8000-000000000002");
    await enemy.locator(".world-scene-roaming-enemy").waitFor({state:"visible"});
    assert.equal(await enemy.locator(".world-scene-roaming-enemy").evaluate(el=>getComputedStyle(el).animationName),"worldEnemyPatrol");
    assert.equal(await enemy.locator("[data-enemy-part=left_wing]").evaluate(el=>getComputedStyle(el).animationName),"enemy-wing-left");
    assert.equal(await page.getByTestId("player-new-world-object-distant-mini").count(),0,"offscreen layered Mini Pets stay unmounted");
    assert.equal(await mini.locator(".mini-pet-eyes-closed").evaluate(el=>getComputedStyle(el).animationName),"miniPetBlinkClosed");
    const gait=await enemy.locator(".world-scene-roaming-enemy").evaluate(async el=>{
      const parts=["left_leg","right_leg"].map(part=>el.querySelector('[data-enemy-part="'+part+'"]'));
      const rig=el.querySelector(".enemy-roam-gait"),facing=el.querySelector(".world-enemy-facing");
      const steps=[el,facing,rig,...parts].map(node=>node.getAnimations()[0]);
      steps.forEach(animation=>animation.pause());await Promise.all(steps.map(a=>a.ready));
      const matrix=node=>new DOMMatrixReadOnly(getComputedStyle(node).transform);
      const snapshot=phase=>{
        steps.forEach(animation=>animation.currentTime=12000+phase+Number(animation.effect.getTiming().delay));
        return {legs:parts.map(node=>matrix(node).d),lift:matrix(rig).m42/rig.offsetHeight,face:matrix(facing).a,angle:parts.map(node=>Math.atan2(matrix(node).m12,matrix(node).m11)),travel:matrix(el).m41};
      };
      const result=[500,1375,2125,4500,5500,6250,8500,9375,10000].map(snapshot);
      steps.forEach(animation=>animation.play());
      return result;
    });
    assert.ok(gait[0].legs.every(scale=>scale>.99)&&Math.abs(gait[0].lift)<.001,"resting feet and body stay planted");
    assert.ok(gait[1].legs[0]<.85&&gait[1].legs[1]>.99&&gait[1].lift<-.045&&gait[1].angle[0]>.1,"left foot visibly swings as the body bounces");
    assert.ok(gait[2].legs[0]>.99&&gait[2].legs[1]<.85&&gait[2].lift<-.045,"right foot lifts separately with equal bounce");
    assert.ok(Math.abs(gait[1].lift-gait[2].lift)<.001);
    assert.equal(gait[1].face,-1,"authored left-facing art mirrors for rightward travel");
    assert.equal(gait[4].face,1,"authored left-facing art turns at the return path");
    assert.ok(gait[5].travel<gait[4].travel,"the left-facing enemy actually travels left");
    assert.equal(gait[7].face,-1);assert.ok(gait[8].travel>gait[7].travel);
    assert.ok(Math.abs(gait[3].lift)<.001&&Math.abs(gait[6].lift)<.001,"no bounce during either pause");
    const anchorBefore=await mini.boundingBox();
    // Advance the visual animation directly rather than waiting for its long cycle.
    for (const sprite of [mini,enemy]) {
      const travel=await sprite.locator(".world-scene-roaming, .world-scene-roaming-enemy").evaluate(el=>{
        const animation=el.getAnimations()[0];
        animation.pause();
        // Negative ID-derived delay offsets the start of the cycle.
        const start=-Number(animation.effect.getTiming().delay);
        animation.currentTime=-start;
        const origin=new DOMMatrixReadOnly(getComputedStyle(el).transform);
        animation.currentTime=4800-start;
        const moved=new DOMMatrixReadOnly(getComputedStyle(el).transform);
        animation.play();
        return Math.hypot(origin.m41-moved.m41,origin.m42-moved.m42);
      });
      assert.ok(travel>1,"outdoor sprite really moves, not just an animation class");
    }
    const anchorAfter=await mini.boundingBox();
    assert.deepEqual(anchorBefore,anchorAfter,"visual movement never changes placement hit/quest bounds");
    await page.emulateMedia({reducedMotion:"reduce"});
    assert.equal(await mini.locator(".world-scene-roaming").evaluate(el=>getComputedStyle(el).animationName),"none");
    assert.equal(await enemy.locator("[data-enemy-part=left_wing]").evaluate(el=>getComputedStyle(el).animationName),"none");
    assert.equal(await enemy.locator(".world-enemy-facing").evaluate(el=>getComputedStyle(el).animationName),"none");
    assert.equal(await enemy.locator(".enemy-roam-gait").evaluate(el=>getComputedStyle(el).animationName),"none");
    await page.emulateMedia({reducedMotion:"no-preference"});
    scene.placements.push({...base,id:"outdoor-sleep",kind:"effect",effectType:"sleep",xPct:.5,yPct:.46,size:108});
    await page.evaluate(()=>window.refreshScene());
    await mini.locator('[data-mini-pet-sleeping="true"]').waitFor();
    assert.equal(await mini.locator(".world-scene-roaming").count(),0,"sleeping stops the outdoor patrol");
    assert.equal(await mini.locator('[data-mini-pet-part="closed_eyes"]').evaluate(el=>getComputedStyle(el).opacity),"1");
    assert.equal(await mini.locator('[data-mini-pet-part="eyes"]').evaluate(el=>getComputedStyle(el).opacity),"0");
    await mini.getByTestId("pet-sleep-zzz").waitFor();
    assert.equal(await page.getByTestId("player-new-world-object-outdoor-sleep").count(),0,"sleep region is invisible to players");
    scene.placements=scene.placements.filter(item=>item.id!=="outdoor-sleep");
    await page.evaluate(()=>window.refreshScene());
    await mini.locator(".world-scene-roaming").waitFor();
    assert.equal(await mini.getByTestId("pet-sleep-zzz").count(),0,"removing the spot wakes the pet during the day");
    await clock("2026-11-27T18:59:59Z");
    await mini.waitFor({state:"attached"});
    scene.placements.push({...base,id:"outdoor-sleep",kind:"effect",effectType:"sleep",xPct:.5,yPct:.46,size:108});
    await page.evaluate(()=>window.refreshScene());
    await mini.locator('[data-mini-pet-sleeping="true"]').waitFor();
    await clock("2026-11-27T19:00:00Z");
    await mini.waitFor({state:"detached"});
    await janson.waitFor({state:"detached"});
    await clock("2026-11-27T23:00:00Z");
    assert.equal(await page.getByTestId("player-world-zoom-in").count(),0,"zoom buttons are hidden");
    assert.equal(await page.getByTestId("player-world-zoom-out").count(),0);
    // Without a created avatar, swiping the outdoors neither pans nor opens an action.
    const swipe=await context.newCDPSession(page);
    const start=await shop.boundingBox();
    const x=Math.round(start.x+start.width/2), y=Math.round(start.y+start.height/2);
    await swipe.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y,id:1}]});
    for(const dx of [-12,-36,-60,-84,-108]){
      await swipe.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:x+dx,y,id:1}]});
    }
    await swipe.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    assert.deepEqual(await shop.boundingBox(),start,"outdoor drag no longer pans");
    assert.equal(await page.getByTestId("player-new-world-building").count(),0,"swipe is not a building tap");
    await swipe.detach();
    const gardenPlot=page.getByRole("button",{name:"Open Garden Plot"});
    await gardenPlot.tap();
    await page.getByTestId("pet-park-garden-menu").waitFor({state:"visible"});
    const gardenButton=action=>page.getByTestId("pet-park-garden-action-"+action);
    const gardenAction=async(action,next)=>{
      await Promise.all([page.waitForResponse(response=>response.url().includes("/garden/plots/garden/"+action)&&response.ok()),gardenButton(action).tap()]);
      await page.getByTestId("pet-park-garden-animation").waitFor({state:"hidden"});
      await page.waitForFunction(next=>document.querySelector('[data-testid="pet-park-garden-action-'+next+'"]')?.disabled===false,next);
    };
    await gardenAction("hoe","plant");
    await gardenAction("plant","water");
    await gardenAction("water","water");
    await gardenAction("water","water");
    await gardenAction("water","harvest");
    assert.equal(await gardenButton("water").isDisabled(),true,"no extra watering before the first harvest");
    const growthArt=page.getByTestId("pet-park-garden-visible-art");
    await page.waitForFunction(src=>document.querySelector('[data-testid="pet-park-garden-visible-art"]')?.getAttribute("src")===src,crop.images.grown);
    await gardenAction("harvest","water");
    await page.waitForFunction(src=>document.querySelector('[data-testid="pet-park-garden-visible-art"]')?.getAttribute("src")===src,crop.images.picked);
    assert.equal(await gardenButton("harvest").isDisabled(),true,"picked plant requires regrowth");
    await page.getByRole("button",{name:"Close harvest notice"}).tap();
    await gardenAction("water","harvest");
    await page.waitForFunction(src=>document.querySelector('[data-testid="pet-park-garden-visible-art"]')?.getAttribute("src")===src,crop.images.grown);
    await gardenAction("harvest","hoe");
    await growthArt.waitFor({state:"hidden"});
    await page.getByTestId("pet-park-untilled-soil").waitFor({state:"visible"});
    assert.equal(gardenInventory.find(item=>item.shopItemId===crop.fruitItemId).quantity,2);
    assert.equal(gardenInventory[1].gardenWaterLeft,41);
    await page.getByRole("button",{name:"Close harvest notice"}).tap();
    // Water is a canvas tile without a sprite button. Tap the saved diamond.
    const artBounds=await page.getByTestId("player-new-world-art").boundingBox();
    await page.touchscreen.tap(artBounds.x+artBounds.width*.35,artBounds.y+artBounds.height*.57);
    await page.getByTestId("pet-park-refill-popup").waitFor({state:"visible"});
    // One eligible pail refills automatically, exactly as in Pet Park.
    await page.getByTestId("pet-park-refill-complete").waitFor({state:"visible"});
    await page.getByTestId("pet-park-refill-popup").waitFor({state:"hidden"});
    const beforePinch=(await shop.boundingBox()).width;
    const cdp=await context.newCDPSession(page);
    const touchPoints=spread=>[{x:Math.round(width/2-spread),y:Math.round(height/2),id:1},{x:Math.round(width/2+spread),y:Math.round(height/2),id:2}];
    await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:touchPoints(50)});
    await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:touchPoints(60)});
    await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    await cdp.detach();
    await page.waitForTimeout(300);
    assert.ok(Math.abs((await shop.boundingBox()).width-beforePinch)<1,"outdoor player scale stays locked");
    scene.placements.find(item=>item.id==="shop").rotation=15;
    await page.evaluate(()=>window.refreshScene());
    await page.waitForFunction(()=>document.querySelector('[data-testid="location-old-shop"]')?.style.transform.includes("rotate(15deg)"));
    assert.ok(mediaReads.includes(nightPreview),"nearby nighttime room preview is fetched before entry");
    assert.deepEqual(mediaReads.filter(path=>path.startsWith(nightMedia)&&path!==nightPreview),[],"high resolution waits until entry");
    await page.evaluate(() => { window.outdoorTerrain = document.querySelector('[data-testid="pet-park-painterly-terrain"]'); });
    await shop.tap();
    const transition=page.getByTestId("world-room-transition");
    await transition.getByText("Loading room details…").waitFor();
    await page.getByTestId("world-room-art-preview").waitFor({state:"visible"});
    assert.equal(await page.getByRole("button",{name:"Leave building"}).isVisible(),true);
    releaseRoomArtwork();
    await transition.waitFor({state:"detached"});
    const interior=page.getByTestId("player-new-world-interior");
    await interior.waitFor({state:"visible"});
    await page.getByTestId("player-new-world-interior-item-room-decor").waitFor({state:"visible"});
    const roomMini=page.getByTestId("player-new-world-interior-item-room-mini");
    await roomMini.locator('[data-mini-pet-sleeping="true"]').waitFor({state:"attached"});
    assert.equal(await roomMini.locator('[data-mini-pet-part="closed_eyes"]').evaluate(el=>getComputedStyle(el).opacity),"1");
    assert.equal(await roomMini.locator('[data-mini-pet-part="eyes"]').evaluate(el=>getComputedStyle(el).opacity),"0");
    assert.equal(await roomMini.getByTestId("pet-sleep-zzz").count(),1);
    assert.equal(await page.getByTestId("player-new-world-interior-item-room-sleep").count(),0);
    const roomMiniAwake=page.getByTestId("player-new-world-interior-item-room-mini-awake");
    assert.equal(await roomMiniAwake.count(),0,"room Mini Pets without a sleep spot are absent at night");
    await clock("2026-11-28T06:00:00Z");
    await roomMiniAwake.waitFor({state:"attached"});
    await clock("2026-11-27T23:00:00Z");
    await roomMiniAwake.waitFor({state:"detached"});

    const roomLamp = page.getByTestId("player-new-world-interior-item-room-lamp");
    await roomLamp.waitFor({state:"visible"});
    assert.match(await roomLamp.getByTestId("home-lamp-light-core").evaluate(node => node.style.backgroundImage), /123,\s*92,\s*255/,
      "players see the saved interior lamp color");
    await page.getByTestId("home-interior-darkness-layer").waitFor({state:"visible"});
    await page.getByTestId("player-new-world-interior-night").waitFor({state:"visible"});
    assert.equal(await page.getByTestId("player-new-world-object-effect").count(),0,"outdoor sprites are not mounted over rooms");
    await mainNav.waitFor({state:"detached"});
    assert.equal(await page.getByTestId("player-new-world-building").getAttribute("aria-modal"),"true");
    assert.equal(await page.getByTestId("player-new-world-building").getAttribute("data-gameplay-touch-gesture"),"true");
    assert.equal(await page.getByTestId("player-new-world-building").evaluate(el=>!!el.closest('#game-viewport-hud')),true,
      "room owns the viewport modal input layer above the HUD");
    const child=await page.getByTestId("player-new-world-interior-item-room-decor").boundingBox(), bg=await interior.boundingBox();
    assert.ok(Math.abs(child.width/bg.width-130/850)<.02,"room decor uses the authored image scale");
    assert.ok(bg.width >= width-1 && bg.height >= height-1, "room covers viewport, not letterboxed");
    assert.ok(Math.abs(bg.width/bg.height-.8)<.01, "room artwork retains its aspect ratio");
    // A screenshot of the actual rendered room, not just its SVG structure:
    // a light pool must brighten the artwork beyond the effect sprite, and a
    // distant decoration must be darkened by the very same mask.
    await page.getByTestId("player-new-world-interior-item-room-fire").waitFor();
    const mask = page.getByTestId("home-interior-darkness-layer");
    assert.equal(await mask.locator("mask circle").count(), 3);
    await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="player-new-world-interior"] img')]
      .every(img => img.complete && img.naturalWidth > 0));
    let { data, info } = await sharp(await page.screenshot()).raw().toBuffer({resolveWithObject:true});
    function pixel(x, y) {
      const px = Math.round(bg.x + x * bg.width), py = Math.round(bg.y + y * bg.height);
      assert.ok(px >= 0 && px < info.width && py >= 0 && py < info.height, "sample inside viewport");
      const i = (py * info.width + px) * info.channels;
      return [...data.subarray(i, i + 3)];
    }
    const unlit = pixel(.5, .78);
    const lampPool = pixel(.3, .37);
    const firePool = pixel(.64, .49);
    const dimmedDecor = pixel(.55, .65);
    assert.ok(lampPool[1] > unlit[1] + 7, `${name}: lamp lights nearby floor: ${lampPool} vs ${unlit}`);
    assert.ok(firePool[1] > unlit[1] + 7, `${name}: campfire lights nearby floor: ${firePool} vs ${unlit}`);
    assert.ok(dimmedDecor[0] < 110, `${name}: ordinary placed decor is dimmed too: ${dimmedDecor}`);
    // Hide ONLY the visible effects for the next frame: a tinted orb alone
    // must never satisfy this test. The actual night artwork (#142b17)
    // should be locally illuminated around both lamp types AND campfires,
    // even though the actual uploaded night artwork is already dark.
    const hideGlow = await page.addStyleTag({content:
      '[data-testid^="player-new-world-interior-item-"] [data-testid^="home-outdoor-effect-"] { visibility: hidden !important; }'});
    const nightLight=interior.getByTestId("world-interior-night-light");
    await nightLight.waitFor({state:"visible"});
    await page.waitForFunction(()=>document.querySelector('[data-testid="world-interior-night-light"]')?.naturalWidth > 0);
    ({data,info}=await sharp(await page.screenshot()).raw().toBuffer({resolveWithObject:true}));
    for(const [type,x,y] of [["lamp_light",.3,.335],["colored_light",.7,.235],["fire",.64,.455]]) {
      const lit=pixel(x,y);
      assert.ok(lit.every((channel,i)=>Math.abs(channel-[36,77,41][i])<=3),
        `${name}: ${type} lights the actual nighttime background, not just its orb/flame: ${lit}`);
    }
    const fade=pixel(.3,.45), distant=pixel(.5,.78);
    assert.ok(fade[1]>distant[1]+4 && fade[1]<65,
      `${name}: lamp smoothly fades back to room darkness: ${fade} vs ${distant}`);
    assert.ok(distant.every((channel,i)=>Math.abs(channel-[8,17,9][i])<=2),
      `${name}: distant artwork retains saved 60% dim: ${distant}`);
    await hideGlow.evaluate(node=>node.remove());
    const closeRoom=page.getByRole("button",{name:"Leave building"});
    const closeBounds=await closeRoom.boundingBox();
    assert.ok(closeBounds.y>=8 && closeBounds.y+closeBounds.height<=height && closeBounds.width>=44 && closeBounds.height>=44,
      "close button is reachable with a touch-sized target");
    // Swipe the fixed room viewport, not a draggable image; this includes
    // immediate pointer capture, motion in both directions and reversing at
    // a clamped edge without having to retrace discarded swipe distance.
    const roomViewport=page.getByTestId("player-new-world-room-viewport");
    assert.equal(await roomViewport.evaluate(el=>getComputedStyle(el).touchAction),"none");
    await page.evaluate(()=>{
      window.roomCaptured=false;
      window.addEventListener("pointerdown",event=>{
        const room=document.querySelector('[data-testid="player-new-world-room-viewport"]');
        if(room?.contains(event.target)) window.roomCaptured=room.hasPointerCapture(event.pointerId);
      },{once:true});
    });
    const roomTouch=await context.newCDPSession(page);
    const startX=width/2, startY=height*.34;
    const roomSwipe=async(offsets,checkCapture=false)=>{
      await roomTouch.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:startX,y:startY,id:1}]});
      if(checkCapture) assert.equal(await page.evaluate(()=>window.roomCaptured),true,"room owns the pointer immediately");
      for(const dx of offsets) await roomTouch.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:startX+dx,y:startY,id:1}]});
      await roomTouch.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    };
    await roomSwipe([12,24,36,48,60],true);
    await page.waitForFunction(before=>document.querySelector('[data-testid="player-new-world-interior"]').getBoundingClientRect().x>before+10,bg.x);
    const movedBg=await interior.boundingBox(),movedChild=await page.getByTestId("player-new-world-interior-item-room-decor").boundingBox();
    assert.ok(Math.abs((movedChild.x-child.x)-(movedBg.x-bg.x))<2,"room pan moves saved decoration with its artwork");
    await roomSwipe([-12,-24,-36,-48,-60,-72]);
    await page.waitForFunction(before=>document.querySelector('[data-testid="player-new-world-interior"]').getBoundingClientRect().x<before-10,movedBg.x);
    // Reach the right edge in one or more swipes, then reverse while the
    // finger is still down. The camera should move immediately in reverse.
    for(let i=0;i<3;i++) await roomSwipe([20,40,60,80,100,120]);
    const edge=await interior.boundingBox();
    assert.ok(Math.abs(edge.x)<2,"room reaches left edge without blank space");
    await roomSwipe([12,24,36,48,60,48,36,24]);
    const reversed=await interior.boundingBox();
    assert.ok(reversed.x<edge.x-10,"reversing at the edge pans immediately");
    const lastChild=await page.getByTestId("player-new-world-interior-item-room-decor").boundingBox();
    assert.ok(Math.abs((lastChild.x-child.x)-(reversed.x-bg.x))<2);
    const shopItem=page.getByTestId("pet-park-shop-item-"+merchandise.id);
    await shopItem.waitFor({state:"visible"});
    assert.equal(await page.getByTestId("pet-park-shop-picker").count(),0,"player shop never mounts the admin catalog");
    assert.equal(await page.getByTestId("pet-park-shop-price-preview").count(),0,"player shop never mounts price editing controls");
    assert.equal(await page.getByTestId("attraction-admin-controls").count(),0,"ordinary players have no editor shortcut");
    assert.deepEqual(adminRequests,[],"exploring the world and its shop makes no admin API requests");
    const itemBox=await shopItem.boundingBox(), itemX=itemBox.x+itemBox.width/2, itemY=itemBox.y+itemBox.height/2;
    await roomTouch.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:itemX,y:itemY,id:1}]});
    for(const dx of [-12,-24,-36,-48])await roomTouch.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:itemX+dx,y:itemY,id:1}]});
    await roomTouch.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    assert.equal(await page.getByTestId("pet-park-shop-purchase-dialog").count(),0,"swiping a stocked item pans rather than opening checkout");
    await roomTouch.detach();
    await shopItem.tap();
    const purchase=page.getByTestId("pet-park-shop-purchase-dialog");
    await purchase.waitFor({state:"visible"});
    assert.ok((await purchase.textContent()).includes("New Shop"));
    assert.equal(writes.filter(path=>path.startsWith("/api/shop/")).length,0,"a tap opening checkout must not click through to purchase");
    await page.getByTestId("pet-park-shop-quantity-plus").tap();
    assert.equal(await page.getByTestId("pet-park-shop-total-price").textContent(),"50");
    await page.getByTestId("pet-park-confirm-purchase").tap();
    await purchase.waitFor({state:"hidden"});
    await page.getByTestId("pet-park-shop-purchase-confirmation").waitFor({state:"visible"});
    assert.deepEqual(adminRequests,[],"player checkout uses no admin endpoints");
    await closeRoom.tap();
    await page.getByTestId("player-new-world-building").waitFor({state:"hidden"});
    await mainNav.waitFor({state:"visible"});
    assert.equal(await page.evaluate(() => window.outdoorTerrain === document.querySelector('[data-testid="pet-park-painterly-terrain"]')),true,
      "leaving the room reuses the terrain canvas and its tiles");
    await shop.tap();
    await interior.waitFor({state:"visible"});
    scene.interiorItems[0].xPct=.25;
    scene.interiorItems[0].rotation=35;
    scene.interiorItems[0].flipped=true;
    scene.interiorItems[1].effectColor="#44dd88";
    await page.evaluate(()=>window.refreshScene());
    await page.waitForFunction(()=>document.querySelector('[data-testid="player-new-world-interior-item-room-decor"]')?.style.left &&
      Math.abs(parseFloat(document.querySelector('[data-testid="player-new-world-interior-item-room-decor"]').style.left)/document.querySelector('[data-testid="player-new-world-interior"]').clientWidth-.25)<.02);
    await page.waitForFunction(()=>document.querySelector('[data-testid="player-new-world-interior-item-room-decor"]')?.style.transform.includes("rotate(35deg) scaleX(-1)"));
    assert.equal(await page.getByRole("button",{name:"Rotate selected artwork right 5 degrees"}).count(),0,
      "rotation remains an admin-only edit control");
    await page.waitForFunction(() => /68,\s*221,\s*136/.test(document.querySelector(
      '[data-testid="player-new-world-interior-item-room-lamp"] [data-testid="home-lamp-light-core"]')?.style.backgroundImage ?? ""),
      undefined, { timeout: 10000 });
    const exitArt = "data:image/svg+xml;base64,"+Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80"><rect width="200" height="80" fill="#795939"/></svg>').toString("base64");
    scene.exitSigns=[{buildingId:"shop",imageUrl:exitArt,xPct:.5,yPct:.35,size:190}];
    await page.evaluate(()=>window.refreshScene());
    const leave=page.getByRole("button",{name:"Leave building"});
    await leave.waitFor({state:"visible"});
    assert.equal(await leave.count(),1);
    assert.equal(await leave.innerText(),"Leave");
    assert.equal(await page.getByTestId("player-new-world-exit-sign").count(),0,"historical sign artwork is ignored");
    await leave.tap();
    await page.getByTestId("player-new-world-building").waitFor({state:"hidden"});
    await shop.tap();await interior.waitFor({state:"visible"});
    await page.getByTestId("player-new-world-enter-linked-page").tap();
    await page.getByTestId("legacy-view").waitFor({state:"visible"});
    await page.waitForFunction(()=>document.querySelector('[data-testid="opened-legacy"]')?.textContent==="old-shop");
    assert.equal(await page.getByTestId("location-old-shop").count(),0,"retired hotspot stays hidden even though direct entry works");
    await page.getByTestId("restore-visibility").tap();
    await page.getByTestId("player-new-world").waitFor({state:"visible"});
    assert.equal(await page.getByTestId("legacy-view").count(),0,"admin flags do not revive the old Bayou");
    await clock("2026-11-28T06:00:00Z");
    await page.getByTestId("button-talk-janson").waitFor({state:"visible"});
    await page.getByTestId("button-talk-janson").tap();
    await page.getByTestId("janson-quest-dialog").waitFor({state:"visible"});
    // Use the original quest start button, not a copied quest transaction.
    await page.getByTestId("button-start-janson-catch_fish").tap();
    await page.getByTestId("fishing-page").waitFor({state:"visible"});
    assert.equal(await page.getByTestId("legacy-view").count(),0);
    await page.getByTestId("button-close-fishing").tap();
    await page.getByTestId("player-new-world").waitFor({state:"visible"});
    assert.deepEqual(writes,[...["hoe","plant","water","water","water","harvest","water","harvest"].map(action=>"/api/worlds/swamp/garden/plots/garden/"+action),"/api/worlds/swamp/water-sources/spring/refill","/api/shop/world-scene/buy/"+merchandise.id,"/api/quests/janson/catch_fish/start"]);
    assert.deepEqual(errors,[]);
    console.log("PASS "+name+": full finger swipe, fixed outdoor scale, room touch capture, left/right pan and edge reversal, stock tap vs swipe and checkout, HUD hide/restore, two-harvest world garden and refill, live room edits, fixed Leave (including historic exit data), linked retired entry, recovery, original Janson quest handoff");
    await context.close();
  }
}finally{await browser.close();await server.close();}
