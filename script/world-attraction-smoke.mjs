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
}finally{await browser.close();await server.close();}
