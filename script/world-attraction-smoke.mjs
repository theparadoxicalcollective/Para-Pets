import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "playwright";

// Actual player and editor components, with a disposable per-scene API.
const moduleId="/__world-attraction-fixture.tsx";
const fixture=`
import React from "react";
import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {TooltipProvider} from "@/components/ui/tooltip";
import {getQueryFn} from "@/lib/queryClient";
import {useLocation} from "wouter";
import WorldScenePlayerPage from "@/pages/WorldScenePlayerPage";
import WorldSceneEditorPage from "@/pages/WorldSceneEditorPage";
import "@/index.css";
const client=new QueryClient({defaultOptions:{queries:{queryFn:getQueryFn({on401:"returnNull"}),retry:false,refetchOnWindowFocus:false}}});
function Fixture(){
  const [path]=useLocation(), worldId=path.split("/")[2];
  return path.startsWith("/world-editor/") ? <WorldSceneEditorPage key={path} worldId={worldId}/> :
    <WorldScenePlayerPage key={path} worldId={worldId} userId="qa"/>;
}
createRoot(document.getElementById("root")).render(<QueryClientProvider client={client}><TooltipProvider><Fixture/></TooltipProvider></QueryClientProvider>);
`;
const server=await createServer({server:{host:"127.0.0.1",port:4198,strictPort:true},plugins:[{
  name:"world-attraction-fixture",resolveId:id=>id===moduleId?id:null,load:id=>id===moduleId?fixture:null,
  configureServer(server){server.middlewares.use(async(req,res,next)=>{
    if(!req.headers.accept?.includes("text/html"))return next();
    res.setHeader("Content-Type","text/html");res.end(await server.transformIndexHtml(req.url,
      '<html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="game-stage" data-coordinate-owner="viewport" style="position:absolute;inset:0"><div id="root" style="position:absolute;inset:0"></div><div id="game-viewport-hud" style="position:absolute;inset:0;pointer-events:none;z-index:50"></div></div><script type="module" src="'+moduleId+'"></script></body></html>'));
  });}
}]});
const root="swamp", buildingId="ab123456-1234-4321-aaaa-abcdef123456", child="attraction--"+root+"--"+buildingId;
const npcId="ab123456-1234-4321-aaaa-abcdef123457", npcPlacement="ab123456-1234-4321-aaaa-abcdef123458";
const art="data:image/svg+xml;base64,"+Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#927a55"/></svg>').toString("base64");
const npc={id:npcId,worldId:"__npc_catalog__",type:"npc",name:"Attraction Guide",imageUrl:art,specialSkill:null};
const base={assetId:null,npcId:null,terrainKey:null,effectType:null,effectColor:null,interiorDarkness:35,interiorNightDarkness:null,flipped:false,layer:0,decorEffects:[],isWaterSource:false,decorSurface:"barrier",isShop:false,legacyLocationId:null,shopItemIds:[],shopItemPlacements:[]};
const empty=()=>({assets:[],placements:[],interiorItems:[],npcs:[],linkedPages:[],miniPets:[],enemies:[],enemyPlacements:[],questItems:[]});
await server.listen();
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]}:{})});
try{
  for(const admin of [false,true]){
    const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,timezoneId:"UTC"});
    const page=await context.newPage();page.setDefaultTimeout(20000);
    await page.clock.setFixedTime(new Date("2026-12-04T12:00:00Z"));
    const errors=[],writes=[],reads=[];
    page.on("pageerror",error=>errors.push(error.message));
    const parent={...empty(),groundLevel:1,groundTheme:"swamp",assets:[{id:"gate-art",worldId:root,kind:"building",name:"Forest Attraction",imageUrl:art,interiorImageUrl:null,nightInteriorImageUrl:null,tapImageUrl:null}],placements:[{...base,id:buildingId,worldId:root,kind:"building",assetId:"gate-art",roomPurpose:"attraction",xPct:.5,yPct:.5,size:200}]};
    const mini={...empty(),groundLevel:1,groundTheme:"swamp",npcs:[npc]};
    await page.route("**/api/**",route=>{
      const req=route.request(),path=new URL(req.url()).pathname,method=req.method();
      if(method==="GET")reads.push(path);
      else if(path.includes("/world-editor/"))writes.push({path,body:req.postDataJSON()});
      if(path==="/api/auth/me")return route.fulfill({json:{id:"qa",username:"QA",isAdmin:admin,emailVerified:true,timeZone:"UTC",coins:0}});
      if(path==="/api/player-avatar")return route.fulfill({json:{created:false}});
      if(path==="/api/shop/__npc_catalog__")return route.fulfill({json:[npc]});
      if(path===`/api/worlds/${child}/holiday-event/admin`)return route.fulfill({json:{event:{enabled:false,days:7,npcId:null,rewards:Array(12).fill(null),currencyImage:null,shopImage:null,revision:0,run:null},rewards:[]}});
      const match=path.match(/^\/api\/(?:admin\/world-editor|worlds)\/([^/]+)\/(scene|player-scene|draft|placements)$/);
      if(match){
        const [,,kind]=match,scene=match[1]===child?mini:parent;
        assert.ok([root,child].includes(match[1]));
        if(kind==="draft"){
          if(method==="PUT"){assert.equal(match[1],child);assert.equal(admin,true);mini.groundLevel=req.postDataJSON().groundLevel;}
          return route.fulfill({json:{worldId:match[1],groundLevel:scene.groundLevel,groundTheme:scene.groundTheme,hasSavedDraft:true}});
        }
        if(kind==="placements"&&method==="POST"){
          assert.equal(match[1],child);assert.equal(admin,true);
          const body=req.postDataJSON();assert.equal(body.kind,"npc");assert.equal(body.npcId,npcId);
          const placed={...base,...body,id:npcPlacement,worldId:child};mini.placements.push(placed);
          return route.fulfill({status:201,json:placed});
        }
        return route.fulfill({json:scene});
      }
      if(path.includes("/scene-roam/"))return route.fulfill({json:{birdTypes:[],insectTypes:[],birds:[],insects:[],areas:[],revision:0}});
      return route.fulfill({json:[]});
    });
    const origin="http://127.0.0.1:4198";
    await page.goto(origin+"/world/"+root);
    const gate=page.getByTestId("player-new-world-object-"+buildingId);
    await gate.waitFor();
    await gate.tap();
    await page.waitForURL("**/world/"+child);
    await page.getByTestId("attraction-navigation").waitFor();
    assert.ok(reads.includes("/api/worlds/"+child+"/player-scene"));
    assert.equal(await page.getByTestId("player-new-world-object-"+buildingId).count(),0);
    if(admin){
      await page.getByTestId("attraction-admin-controls").tap();
      await page.waitForURL("**/world-editor/"+child);
      const controls=page.getByTestId("world-editor-toggle-tools");
      await controls.waitFor();
      if(await controls.getAttribute("aria-expanded")==="false") await controls.tap();
      for(const name of ["+ Building","+ NPC","+ Mini Pet","+ Decor","+ Fish","+ Bird","+ Insect","+ Roam Area","Add Pickup","Add Enemy"]){
        await page.getByRole("button",{name,exact:true}).waitFor();
      }
      await page.getByRole("button",{name:"+ NPC",exact:true}).tap();
      await page.getByTestId("button-place-world-npc-"+npcId).tap();
      await page.getByTestId("world-scene-selected-controls").waitFor();
      assert.match(await page.getByTestId("world-scene-selected-controls").innerText(),/Attraction Guide/);
      await page.getByRole("button",{name:"Deselect world object"}).tap();
      const expand=page.getByRole("button",{name:"Expand Ground"});
      await expand.tap();
      await page.waitForFunction(()=>document.querySelector('[aria-label="Expand Ground"]')?.disabled===true&&document.querySelector('[aria-label="Expand Ground"]')?.textContent?.trim()==="Full");
      assert.equal(mini.groundLevel,2);
      await page.getByTestId("button-world-draft-back").tap();
      await page.waitForURL("**/world/"+child);
      await page.getByTestId("attraction-navigation").waitFor();
      await page.getByTestId("player-new-world-object-"+npcPlacement).waitFor();
    }else{
      assert.equal(await page.getByTestId("attraction-admin-controls").count(),0);
    }
    await page.getByRole("button",{name:"← Exit Attraction"}).tap();
    await page.waitForURL("**/world/"+root+"?returnAttraction="+buildingId);
    await gate.waitFor();
    if(admin){
      await page.goto(origin+"/world-editor/"+root);
      const editorGate=page.locator('[data-world-editor-placement="'+buildingId+'"]');
      await editorGate.waitFor();await editorGate.tap();
      await page.getByRole("button",{name:"Enter Building"}).tap();
      await page.waitForURL("**/world-editor/"+child+"?fromEditor=1");
      await page.getByTestId("world-editor-toggle-tools").waitFor();
      assert.equal(await page.getByRole("button",{name:"Expand Ground"}).isDisabled(),true);
      await page.getByTestId("button-world-draft-back").tap();
      await page.waitForURL("**/world-editor/"+root);
      assert.deepEqual(writes.map(w=>w.path),["/api/admin/world-editor/"+child+"/placements","/api/admin/world-editor/"+child+"/draft"]);
    }else assert.deepEqual(writes,[]);
    assert.equal(parent.placements.length,1);
    assert.equal(parent.groundLevel,1);
    assert.deepEqual(errors,[]);
    console.log("PASS "+(admin?"admin":"player")+": attraction entry and return, distinct scenes, role-gated controls"+(admin?", NPC save, single expansion, parent editor return":""));
    await context.close();
  }

  // Reuse the same real editor/player fixture for the holiday extension.
  const eventRoot=`/api/worlds/${child}/holiday-event`;
  const runId="ab123456-1234-4321-aaaa-abcdef123459";
  const item={id:"ab123456-1234-4321-aaaa-abcdef123460",source:"shop",type:"item",name:"Holiday Lantern",imageUrl:art,price:100,fishingType:null};
  const now=Date.parse("2026-12-04T12:00:00Z");
  let event={enabled:false,days:7,npcId:null,rewards:Array(12).fill(null),currencyImage:null,shopImage:null,revision:0,run:null};
  let expired=false,balance=50,purchases=0,dimmer=0;
  const parent={...empty(),groundLevel:1,groundTheme:"swamp",
    assets:[{id:"gate-art",worldId:root,kind:"building",name:"Forest Attraction",imageUrl:art,interiorImageUrl:null,nightInteriorImageUrl:null,tapImageUrl:null}],
    placements:[{...base,id:buildingId,worldId:root,kind:"building",assetId:"gate-art",roomPurpose:"attraction",xPct:.5,yPct:.5,size:200}]};
  const mini={...empty(),groundLevel:1,groundTheme:"swamp",npcs:[]};
  const rewardViews=()=>event.rewards.flatMap((r,slot)=>r?[{...r,slot,item}]:[]);
  const origin="http://127.0.0.1:4198";
  const openFixture=async admin=>{
    const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,timezoneId:"UTC"});
    const page=await context.newPage();page.setDefaultTimeout(20000);
    const errors=[];page.on("pageerror",e=>errors.push(e.message));
    await page.clock.install({time:new Date(now)});
    await page.route("**/api/**",route=>{
      const req=route.request(),path=new URL(req.url()).pathname,method=req.method();
      if(path==="/api/auth/me")return route.fulfill({json:{id:"qa",username:"QA",isAdmin:admin,emailVerified:true,timeZone:"UTC",coins:0}});
      if(path==="/api/player-avatar")return route.fulfill({json:{created:false}});
      if(path==="/api/shop/__npc_catalog__")return route.fulfill({json:[npc]});
      if(path==="/api/admin/live-item-catalog")return route.fulfill({json:{items:[item],hasMore:false}});
      if(path===`/api/admin/world-editor/${child}/lighting`){
        assert.equal(admin,true);assert.equal(method,"PUT");
        dimmer=req.postDataJSON().dimmer;assert.ok(Number.isInteger(dimmer)&&dimmer>=0&&dimmer<=100);
        return route.fulfill({json:{attractionDimmer:dimmer}});
      }
      if(path===eventRoot+"/admin"){
        assert.equal(admin,true);
        if(method==="PUT"){
          const body=req.postDataJSON();assert.equal(body.revision,event.revision);
          if(body.action==="save")event={...event,...body.draft};
          if(body.action==="image"){assert.match(body.image,/^data:image\/png;base64,/);event[body.field]=art;}
          if(body.action==="unlock"){
            assert.ok(event.enabled&&event.currencyImage&&event.shopImage&&event.npcId&&event.rewards[0]);
            event.run={id:runId,startedAt:now,endsAt:now+event.days*86400000};
          }
          event.revision++;
        }
        return route.fulfill({json:{event,rewards:rewardViews()}});
      }
      if(path===eventRoot)return route.fulfill({json:{runId,expiresAt:now+60000,serverNow:now,balance,currencyImage:art,shopImage:art,npc:{...npc,phases:{}},rewards:rewardViews()}});
      if(path===eventRoot+"/balance")return route.fulfill({json:{balance}});
      if(path===eventRoot+"/purchase"){
        assert.deepEqual(req.postDataJSON(),{runId,slot:0});balance-=event.rewards[0].price;purchases++;
        return route.fulfill({json:{balance}});
      }
      const match=path.match(/^\/api\/(?:admin\/world-editor|worlds)\/([^/]+)\/(scene|player-scene|draft)$/);
      if(match){
        const id=match[1],kind=match[2],scene=id===child?mini:parent;
        if(kind==="draft")return route.fulfill({json:{worldId:id,groundLevel:scene.groundLevel,groundTheme:scene.groundTheme,hasSavedDraft:true,...(id===child?{attractionDimmer:dimmer,holidayEventEnabled:event.enabled}:{})}});
        if(kind==="player-scene"){
          if(id===child&&event.enabled&&!admin&&(!event.run||expired))return route.fulfill({status:403,json:{message:expired?"This event has ended":"This event is not open yet"}});
          const status=expired?"ended":event.run?"live":"locked";
          if(id===child)return route.fulfill({json:{...mini,attractionDimmer:dimmer,...(event.enabled?{holidayEvent:status}:{})}});
          return route.fulfill({json:{...parent,placements:parent.placements.map(p=>({...p,...(event.enabled?{holidayEntrance:{status,endsAt:expired?now-1:event.run?.endsAt??null}}:{})}))}});
        }
        return route.fulfill({json:scene});
      }
      if(path.includes("/scene-roam/"))return route.fulfill({json:{birdTypes:[],insectTypes:[],birds:[],insects:[],areas:[],revision:0}});
      if(path.endsWith("/exploration-combat"))return route.fulfill({json:{enemies:{},chests:[]}});
      return route.fulfill({json:[]});
    });
    return {context,page,errors};
  };
  const adminFixture=await openFixture(true), ap=adminFixture.page;
  await ap.goto(origin+"/world-editor/"+child+"?fromEditor=1");
  await ap.getByTestId("attraction-scene-dimmer").tap();
  const slider=ap.getByTestId("attraction-dimmer-range");
  await slider.fill("65");
  await ap.getByRole("button",{name:"Save Scene Lighting"}).tap();
  await ap.getByRole("button",{name:"Save Scene Lighting"}).waitFor();
  await ap.waitForFunction(()=>document.querySelector('[data-testid="world-editor-auto-day-night"]')?.getAttribute("data-world-night-strength")==="0.65");
  assert.equal(dimmer,65);
  await ap.getByTestId("attraction-scene-dimmer").tap();
  await ap.getByTestId("make-holiday-event").tap();
  await ap.getByRole("dialog",{name:"Holiday Event"}).waitFor();
  assert.equal(event.enabled,true);
  // The settings dialog and editor lighting subscribe to different query
  // updates. Wait for the saved lighting to reach the editor DOM, not just
  // for the dialog to open (which can commit first).
  await ap.waitForFunction(()=>document.querySelector('[data-testid="world-editor-auto-day-night"]')?.getAttribute("data-world-lighting-mode")==="fixed");
  assert.equal(await ap.getByTestId("world-editor-auto-day-night").getAttribute("data-world-lighting-mode"),"fixed");
  assert.equal(await ap.getByTestId("world-editor-auto-day-night").getAttribute("data-world-night-strength"),"0.65");
  assert.equal(await ap.getByTestId("unlock-holiday-event").isDisabled(),true);
  const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aFe0AAAAASUVORK5CYII=","base64");
  await ap.getByLabel("Event currency image file").setInputFiles({name:"currency.png",mimeType:"image/png",buffer:png});
  await ap.waitForFunction(()=>document.querySelector('button')!==null);
  await ap.getByRole("button",{name:"Event Currency Image"}).locator("img").waitFor();
  await ap.getByLabel("Event reward shop image file").setInputFiles({name:"shop.png",mimeType:"image/png",buffer:png});
  await ap.getByRole("button",{name:"Set Reward Shop Image"}).locator("img").waitFor();
  await ap.getByRole("button",{name:/Set Event Rewards/}).tap();
  assert.equal(await ap.locator('[data-testid^="holiday-reward-slot-"]').count(),12);
  await ap.getByTestId("holiday-reward-slot-0").tap();
  await ap.getByTestId("admin-live-item-"+item.id).tap();
  await ap.getByLabel("Reward price").fill("25");
  await ap.getByRole("button",{name:"Save Event Rewards"}).tap();
  await ap.getByRole("button",{name:/Set Event NPC/}).tap();
  await ap.getByLabel("Event NPC",{exact:true}).selectOption(npcId);
  await ap.getByRole("button",{name:"Save Event NPC"}).tap();
  await ap.getByRole("button",{name:/Set Event Days/}).tap();
  await ap.getByLabel("Event days",{exact:true}).fill("3");
  await ap.getByRole("button",{name:"Save Event Days"}).tap();
  await ap.getByTestId("unlock-holiday-event").waitFor();
  assert.equal(event.days,3);
  const player=await openFixture(false), pp=player.page;
  await pp.goto(origin+"/world/"+root);
  const gate=pp.getByTestId("player-new-world-object-"+buildingId);
  await gate.waitFor();
  assert.equal(await gate.getAttribute("data-world-static-art"),"true");
  await pp.goto(origin+"/world/"+child);
  await pp.getByText("This event is not open yet",{exact:true}).waitFor();
  await ap.getByTestId("unlock-holiday-event").tap();
  await ap.getByRole("button",{name:"Event Unlocked"}).waitFor();
  assert.equal(event.run.endsAt-now,3*86400000);
  await pp.goto(origin+"/world/"+root);
  await gate.waitFor();await gate.tap();
  await pp.waitForURL("**/world/"+child);
  await pp.getByRole("dialog",{name:"Attraction Guide"}).waitFor();
  await pp.getByTestId("holiday-event-npc").waitFor();
  await pp.getByRole("button",{name:"Let's Explore!"}).tap();
  await pp.getByTestId("holiday-event-balance").waitFor();
  const sceneRoot=pp.getByTestId("player-new-world");
  assert.equal(await sceneRoot.getAttribute("data-world-lighting-mode"),"fixed");
  assert.equal(await sceneRoot.getAttribute("data-world-night-strength"),"0.65");
  await pp.clock.setSystemTime(new Date("2026-12-04T23:00:00Z"));
  await pp.evaluate(()=>window.dispatchEvent(new Event("focus")));
  assert.equal(await sceneRoot.getAttribute("data-world-night-strength"),"0.65","event lighting remains fixed at midnight");
  await pp.clock.setSystemTime(new Date(now));
  assert.match(await pp.getByTestId("holiday-event-balance").innerText(),/50/);
  const countdown=await pp.getByTestId("holiday-event-countdown").boundingBox();
  assert.ok(countdown.y>=50&&countdown.x>190,"countdown is below phone status UI and on right");
  for(const id of ["world-armor-button","world-attack-button","world-explore-toolbar"])await pp.getByTestId(id).waitFor();
  await pp.getByTestId("holiday-event-shop").tap();
  assert.equal(await pp.locator('[data-testid^="holiday-shop-slot-"]').count(),12);
  await pp.getByTestId("holiday-shop-slot-0").tap();
  await pp.getByText("Reward collected! Check your inventory.").waitFor();
  assert.equal(purchases,1);assert.equal(balance,25);
  await pp.getByRole("button",{name:"Close event message"}).tap();
  await pp.clock.fastForward(65_000);
  await pp.getByText("This event has ended",{exact:true}).waitFor();
  expired=true;
  await pp.getByRole("button",{name:"Return to World"}).tap();
  await gate.waitFor();await gate.tap();
  await pp.getByText("This event has ended",{exact:true}).waitFor();
  assert.ok(pp.url().includes("/world/"+root));
  assert.deepEqual(adminFixture.errors,[]);assert.deepEqual(player.errors,[]);
  console.log("PASS holiday event: all editor controls, locked/expired entry, NPC message, mobile HUD, 12-slot shop, purchase, fixed lighting and expiry");
  await adminFixture.context.close();await player.context.close();
}finally{await browser.close();await server.close();}
