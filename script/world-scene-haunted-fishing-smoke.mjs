import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "playwright";

// Exercise the real world, fishing page and shared leaderboard; mock only
// network data. Opening/closing these scenes must not write gameplay state.
const moduleId = "/__world-scene-haunted-fishing-fixture.tsx";
const fixture = `
import React from "react";
import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {getQueryFn} from "@/lib/queryClient";
import WorldScenePlayerPage from "@/pages/WorldScenePlayerPage";
import "@/index.css";
import "@/tabletStageShell.css";
const client=new QueryClient({defaultOptions:{queries:{retry:false,queryFn:getQueryFn({on401:"throw"}),refetchOnWindowFocus:false}}});
window.refreshScene=()=>client.invalidateQueries({queryKey:["/api/worlds","swamp","player-scene"]});
const world=location.pathname.split("/").pop();
const focusJanson=new URLSearchParams(location.search).get("focusNpc")==="janson";
createRoot(document.getElementById("root")).render(<QueryClientProvider client={client}><WorldScenePlayerPage worldId={world} focusJanson={focusJanson} userId={focusJanson?"qa":undefined}/></QueryClientProvider>);
`;
const server = await createServer({
  server: { host:"127.0.0.1", port:4203, strictPort:true },
  plugins:[{name:"world-scene-haunted-fishing-fixture",resolveId:id=>id===moduleId?id:null,load:id=>id===moduleId?fixture:null,
    configureServer(server){server.middlewares.use(async(req,res,next)=>{
      if(!req.headers.accept?.includes("text/html"))return next();
      res.setHeader("Content-Type","text/html");
      res.end(await server.transformIndexHtml(req.url,'<html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="game-stage" data-coordinate-owner="viewport" style="position:absolute;inset:0"><div id="game-viewport-backdrop" style="position:absolute;inset:0;pointer-events:none"></div><div id="root" style="position:absolute;inset:0"></div><div id="game-viewport-hud" style="position:absolute;inset:0;pointer-events:none;z-index:50"></div></div><script type="module" src="'+moduleId+'"></script></body></html>'));
    });}}]
});
const art = "data:image/svg+xml;base64," + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#8759bd"/></svg>').toString("base64");
const world = "haunted_woods";
const wraithwater = "e2f3a4b5-0011-4000-8000-000000000011";
const moonveil = "e2f3a4b5-0012-4000-8000-000000000012";
const bayouPond = "d0538c24-8700-4f36-b0c8-5f551cd9a78f";
const mixingTree = "8e211716-0448-496e-8582-6ce1025ac4e4";
const base = {worldId:world,npcId:null,assetId:null,kind:"decor",effectType:null,effectColor:null,terrainKey:null,
  interiorDarkness:60,interiorNightDarkness:null,xPct:.5,yPct:.5,size:100,flipped:false,layer:0,decorEffects:[],
  isWaterSource:false,decorSurface:"barrier",isShop:false,legacyLocationId:null,shopItemIds:[],shopItemPlacements:[]};
const asset=(id,name)=>({id,worldId:world,kind:"decor",name,imageUrl:art,interiorImageUrl:null,nightInteriorImageUrl:null,tapImageUrl:null});
const scene={groundLevel:1,groundTheme:"haunted",assets:[asset("board-art","Fish Leaderboard"),asset("ordinary-art","Fish Leaderboard Sign")],
  placements:[
    {...base,id:"board",assetId:"board-art",xPct:.43,yPct:.43,size:180},
    {...base,id:"ordinary",assetId:"ordinary-art",xPct:.57,yPct:.43},
    {...base,id:"ripple",kind:"effect",effectType:"water_ripple",xPct:.43,yPct:.55,size:130},
    {...base,id:"ripple2",kind:"effect",effectType:"water_ripple",xPct:.57,yPct:.55,size:130},
    {...base,id:"shimmer",kind:"effect",effectType:"water_shimmer",xPct:.5,yPct:.68}
  ],interiorItems:[],linkedPages:[],npcs:[]};
const bayouScene = {
  ...scene, groundTheme:"swamp",
  assets:[...scene.assets.map(a=>({...a,worldId:"swamp",name:a.id==="board-art"?"Elysian Fishing Leaderboard":a.name})),
    {...asset("mixing-art","The Mixing Tree"),worldId:"swamp",kind:"building"}],
  placements:[...scene.placements.map(p=>({...p,worldId:"swamp"})),
    {...base,worldId:"swamp",kind:"building",id:"mixing",assetId:"mixing-art",xPct:.55,yPct:.65,size:110}],
};
const jansonScene = {
  ...bayouScene, groundLevel:2,
  npcs:[{id:"janson-npc",name:"Janson",imageUrl:art,worldId:"__npc_catalog__",legacyLocationId:null,specialSkill:null}],
  placements:[...bayouScene.placements,{...base,worldId:"swamp",kind:"npc",id:"janson",npcId:"janson-npc",xPct:.82,yPct:.22,size:150}],
};
const parts=["head","top","left_arm","right_arm","left_leg","right_leg","left_foot","right_foot"].map((partType,i)=>({
  partType,imageUrl:art,xPct:50,yPct:20+i*8,widthPct:22,pivotXPct:50,pivotYPct:50,rotationDeg:0,zIndex:10+i,
}));
const leaderboard={top:[{userId:"angler",username:"Ghost Angler",profileImage:null,points:1250}],me:{rank:22,points:380}};
await server.listen();
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]}:{})});
try {
  for(const [name,width,height] of [["phone",390,844],["tablet",834,1194]]) {
    const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,timezoneId:"UTC"});
    const page=await context.newPage(); page.setDefaultTimeout(20000);
    await page.clock.setFixedTime(new Date("2026-11-27T12:00:00Z"));
    await page.addInitScript(()=>localStorage.setItem("fishingTutorialSeen","true"));
    const reads=[],writes=[],errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    let primaryStatus=200, fallbackStatus=200, bayouSceneResponse=bayouScene;
    const boardName=name==="phone"?"Fishing Leaderboard":"Haunted Forest Fishing Leaderboard";
    const fixtureScene={...scene,assets:scene.assets.map(a=>a.id==="board-art"?{...a,name:boardName}:a)};
    await page.route("**/api/**",route=>{
      const req=route.request(),path=new URL(req.url()).pathname;
      (req.method()==="GET"?reads:writes).push(path);
      if(path==="/api/worlds/haunted_woods/player-scene")return route.fulfill({json:fixtureScene});
      if(path==="/api/worlds/swamp/player-scene")return route.fulfill({json:bayouSceneResponse});
      if(path==="/api/worlds/volcanic/player-scene"){
        const worldId=path.split("/")[3];
        return route.fulfill({json:{...fixtureScene,assets:fixtureScene.assets.map(a=>({...a,worldId})),placements:fixtureScene.placements.map(p=>({...p,worldId}))}});
      }
      if(path==="/api/auth/me")return route.fulfill({json:{id:"qa",username:"QA",coins:100,isAdmin:false}});
      if(path==="/api/fishing/leaderboard/haunted_woods")return route.fulfill({json:leaderboard});
      if(path==="/api/fishing/leaderboard/swamp")return route.fulfill({json:{...leaderboard,top:[{...leaderboard.top[0],username:"Bayou Angler"}]}});
      if(path==="/api/world/swamp/locations")return route.fulfill({json:[
        {id:"shop",worldId:"swamp",name:"Fishing Shop",type:"fishing",isShop:true},
        {id:bayouPond,worldId:"swamp",name:"Bayou Fishing Spot",type:"fishing",isShop:false,bgUrl:art},
      ]});
      if(path.endsWith("/exploration-bag"))return route.fulfill({json:[]});
      if(path==="/api/player-avatar")return route.fulfill({json:{created:true,base:{id:"base",name:"Masc",parts},equipped:[],ownedClothing:[],unavailableEquipmentSlots:[],revision:1}});
      if(path===`/api/location/${wraithwater}`||path===`/api/location/${moonveil}`){
        const primary=path.endsWith(wraithwater);
        return route.fulfill({status:primary?primaryStatus:fallbackStatus,json:{
          id:primary?wraithwater:moonveil,worldId:world,type:"fishing",isShop:false,bgUrl:art,
          name:primary?"Wraithwater Fishing Spot":"Moonveil Fishing Spot"}});
      }
      if(path==="/api/fishing/equipment")return route.fulfill({json:{equipment:null,poleItem:null,baitItem:null,poleUsesLeft:null}});
      if(path==="/api/inventory"||path==="/api/fishing/inventory"||path.endsWith("/pond-fish"))return route.fulfill({json:[]});
      return route.fulfill({json:{}});
    });
    await page.goto("http://127.0.0.1:4203/world/haunted_woods",{waitUntil:"commit"});
    const object=id=>page.getByTestId(`player-new-world-object-${id}`);
    const board=object("board"), ripple=object("ripple"), modal=page.getByTestId("world-scene-fishing-dialog");
    const panel=page.getByTestId("fishing-leaderboard-panel"), fishing=page.getByTestId("fishing-page");
    await board.waitFor({state:"visible",timeout:30000});
    const rippleRim=()=>ripple.locator(".park-water-effect--water_ripple").evaluate(el=>getComputedStyle(el,":before").borderTopColor);
    assert.equal(await rippleRim(),"rgba(190, 197, 239, 0.8)");
    assert.equal(await object("ordinary").evaluate(el=>el.tagName),"DIV");
    assert.equal(await object("shimmer").evaluate(el=>el.tagName),"DIV");
    assert.equal(await board.isEnabled(),true,boardName+" must be tappable");
    await board.tap();
    await panel.getByText("HAUNTED HOOKS",{exact:true}).waitFor();
    await panel.getByText("Ghost Angler",{exact:true}).waitFor();
    assert.match(await panel.innerText(),/1,250/);
    assert.match(await panel.innerText(),/380/);
    assert.ok(reads.includes("/api/fishing/leaderboard/haunted_woods"));
    assert.ok(!reads.some(p=>p.startsWith("/api/location/")||p==="/api/fishing/equipment"));
    const before=await board.boundingBox();
    await page.getByTestId("button-fishing-leaderboard-close").tap();
    await modal.waitFor({state:"detached"});
    assert.deepEqual(await board.boundingBox(),before,"closing board preserves camera");

    // Drag starting on the linked ripple neither pans nor opens fishing.
    const initial=await ripple.boundingBox(), session=await context.newCDPSession(page);
    const p={x:initial.x+initial.width/2,y:initial.y+initial.height/2};
    await session.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{...p,id:1}]});
    for(let i=1;i<=5;i++) await session.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:p.x+i*5,y:p.y+i*3,id:1}]});
    await session.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    assert.equal(await modal.count(),0);
    const after=await ripple.boundingBox();
    assert.deepEqual(after,initial,"outdoor drag no longer pans");
    await page.waitForTimeout(500);

    const pondResponse=page.waitForResponse(res=>res.url().endsWith(`/api/location/${wraithwater}/pond-fish`));
    await ripple.tap();
    await fishing.getByText("Wraithwater Fishing Spot",{exact:true}).waitFor();
    assert.ok((await pondResponse).ok());
    const bounds=await fishing.boundingBox();
    assert.ok(bounds.width>=width-2&&bounds.height>=height-2,"fishing fills device viewport");
    assert.equal(await fishing.locator('img').first().getAttribute("src"),art,"pond backdrop stays inside modal");
    await page.getByTestId("button-fishing-leaderboard").tap();
    await panel.getByText("Ghost Angler",{exact:true}).waitFor();
    assert.match(await panel.innerText(),/1,250/);
    await page.getByTestId("button-fishing-leaderboard-close").tap();
    await page.getByTestId("button-close-fishing").tap();
    await modal.waitFor({state:"detached"});
    assert.deepEqual(await ripple.boundingBox(),after,"closing fishing preserves camera");

    primaryStatus=404;
    await object("ripple2").tap();
    await fishing.getByText("Moonveil Fishing Spot",{exact:true}).waitFor();
    assert.ok(reads.includes(`/api/location/${moonveil}`));
    await page.getByTestId("button-close-fishing").tap();
    await modal.waitFor({state:"detached"});
    fallbackStatus=404;
    await ripple.tap();
    await modal.getByRole("alert").waitFor();
    assert.equal(await fishing.count(),0);
    primaryStatus=200;
    await modal.getByRole("button",{name:"Retry"}).tap();
    await fishing.getByText("Wraithwater Fishing Spot",{exact:true}).waitFor();
    await page.getByTestId("button-close-fishing").tap();
    await modal.waitFor({state:"detached"});
    assert.equal(new URL(page.url()).pathname,"/world/haunted_woods");

    await page.goto("http://127.0.0.1:4203/world/swamp",{waitUntil:"commit"});
    await object("board").waitFor();
    for(const id of ["board","ripple","ripple2","mixing"])assert.equal(await object(id).isEnabled(),true);
    for(const id of ["shimmer","ordinary"])assert.equal(await object(id).evaluate(el=>el.tagName),"DIV");
    assert.equal(await rippleRim(),"rgba(232, 252, 255, 0.7)");
    const bayouReads = reads.length;
    await object("board").tap();
    await panel.getByText("Bayou Angler",{exact:true}).waitFor();
    assert.ok(reads.slice(bayouReads).includes("/api/fishing/leaderboard/swamp"));
    assert.ok(!reads.slice(bayouReads).includes("/api/world/swamp/locations"));
    await page.getByTestId("button-fishing-leaderboard-close").tap();
    await modal.waitFor({state:"detached"});
    const bayouBefore=await ripple.boundingBox();
    const bayouPondResponse=page.waitForResponse(res=>res.url().endsWith(`/api/location/${bayouPond}/pond-fish`));
    await ripple.tap();
    await fishing.getByText("Bayou Fishing Spot",{exact:true}).waitFor();
    assert.ok((await bayouPondResponse).ok());
    await page.getByTestId("button-fishing-leaderboard").tap();
    await panel.getByText("Bayou Angler",{exact:true}).waitFor();
    await page.getByTestId("button-fishing-leaderboard-close").tap();
    await page.getByTestId("button-close-fishing").tap();
    await modal.waitFor({state:"detached"});
    assert.deepEqual(await ripple.boundingBox(),bayouBefore);
    assert.equal(new URL(page.url()).pathname,"/world/swamp");
    // An authored building without interior art opens the original gameplay
    // directly, not the generic room or its missing-art notification.
    await object("mixing").tap();
    await page.waitForURL(url=>url.searchParams.get("legacyLocationId")===mixingTree&&url.searchParams.get("returnWorld")==="swamp");
    assert.equal(await page.getByTestId("player-new-world-building").count(),0,"Mixing Tree bypasses the empty interior");

    // The Hub URL focuses an otherwise distant NPC after avatar spawn.
    bayouSceneResponse=jansonScene;
    await page.goto("http://127.0.0.1:4203/world/swamp?focusNpc=janson",{waitUntil:"commit"});
    await page.getByTestId("player-world-avatar").waitFor();
    const npc=object("janson");
    await page.waitForFunction(()=>{
      const el=document.querySelector('[data-testid="player-new-world-object-janson"]');
      if(!el)return false;
      const r=el.getBoundingClientRect();
      return r.x+r.width/2>0&&r.x+r.width/2<innerWidth&&r.y+r.height/2>0&&r.y+r.height/2<innerHeight;
    });
    const focused=await npc.boundingBox();
    assert.ok(Math.abs(focused.x+focused.width/2-width/2)<100,"NPC is horizontally in view");
    assert.ok(Math.abs(focused.y+focused.height/2-height/2)<100,"NPC is vertically in view");
    assert.equal(await npc.isEnabled(),true);
    assert.equal(new URL(page.url()).searchParams.has("fishHint"),false);
    // The shortcut arrives with Janson AND the walking avatar in view.
    const feet=()=>page.evaluate(()=>{
      const actor=document.querySelector('[data-testid="player-world-avatar"]').getBoundingClientRect();
      const world=document.querySelector('[data-testid="player-new-world-art"]').getBoundingClientRect();
      return {x:(actor.x+actor.width/2-world.x)/world.width,y:(actor.y+actor.height*Number(document.querySelector('[data-testid="player-world-avatar"]').dataset.worldFootAnchor||.94)-world.y)/world.height,
        visible:actor.x+actor.width/2>0&&actor.x+actor.width/2<innerWidth&&actor.y+actor.height*Number(document.querySelector('[data-testid="player-world-avatar"]').dataset.worldFootAnchor||.94)>0&&actor.y+actor.height*Number(document.querySelector('[data-testid="player-world-avatar"]').dataset.worldFootAnchor||.94)<innerHeight};
    });
    const arrived=await feet();
    assert.ok(arrived.visible && Math.abs(arrived.x-.82)<.08 && Math.abs(arrived.y-.22)<.08,"avatar arrives beside Janson");
    await page.mouse.move(width/2,height*.8);await page.mouse.down();
    await page.getByTestId("floating-joystick").waitFor({state:"visible"});
    await page.mouse.move(width/2-40,height*.8,{steps:4});
    await page.waitForFunction(before=>{
      const actor=document.querySelector('[data-testid="player-world-avatar"]').getBoundingClientRect();
      const world=document.querySelector('[data-testid="player-new-world-art"]').getBoundingClientRect();
      return (actor.x+actor.width/2-world.x)/world.width<before-.025;
    },arrived.x);
    await page.mouse.up();
    await page.getByTestId("floating-joystick").waitFor({state:"hidden"});
    const panned=await npc.boundingBox();
    const walked=await feet();
    bayouSceneResponse={...jansonScene};
    await page.evaluate(()=>window.refreshScene());
    await page.waitForTimeout(400);
    assert.deepEqual(await npc.boundingBox(),panned,"live scene refresh does not force camera back to NPC");
    assert.deepEqual(await feet(),walked,"live scene refresh does not teleport the avatar");
    await page.goto("http://127.0.0.1:4203/world/volcanic",{waitUntil:"commit"});
    await ripple.waitFor();
    assert.equal(await rippleRim(),"rgba(255, 196, 95, 0.8)");
    assert.deepEqual(writes,[],"opening linked fishing UI never mutates progression");
    assert.deepEqual(errors,[],"no browser errors");
    await context.close();
    console.log(`PASS ${name}: Haunted and Bayou fishing, Mixing Tree link, NPC focus, camera, fallback, retry, world isolation`);
  }
} finally {await browser.close();await server.close();}
