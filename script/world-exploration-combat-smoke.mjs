import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "playwright";

// The actual published-world page and account avatar, using disposable scene
// data. Combat commands are verified independently by server transaction tests.
const moduleId = "/__world-exploration-combat-fixture.tsx";
const fixture = `
import React, {Profiler} from "react";
import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import WorldScenePlayerPage from "@/pages/WorldScenePlayerPage";
import StagePageSurface from "@/components/StagePageSurface";
import {getQueryFn} from "@/lib/queryClient";
import "@/index.css";
const qc=new QueryClient({defaultOptions:{queries:{queryFn:getQueryFn({on401:"returnNull"}),retry:false}}});
createRoot(document.getElementById("root")).render(<QueryClientProvider client={qc}>
 <StagePageSurface>
 <Profiler id="world" onRender={()=>window.worldSceneCommits=(window.worldSceneCommits||0)+1}>
 <WorldScenePlayerPage worldId={new URLSearchParams(location.search).get("world")||"swamp"} userId="fixture-player"/>
 </Profiler>
 </StagePageSurface>
</QueryClientProvider>);
`;
const server=await createServer({server:{host:"127.0.0.1",port:4299,strictPort:true},plugins:[{
  name:"world-exploration-combat-fixture",resolveId:id=>id===moduleId?id:null,load:id=>id===moduleId?fixture:null,
  configureServer(server){server.middlewares.use(async(req,res,next)=>{
    if(!req.headers.accept?.includes("text/html")) return next();
    res.setHeader("Content-Type","text/html");
    res.end(await server.transformIndexHtml(req.url,'<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="stage-fixture" style="position:fixed;inset:0;overflow:hidden;isolation:isolate"><div id="root" style="position:absolute;inset:0;z-index:15"></div><div id="game-viewport-page" style="position:absolute;inset:0;z-index:20;pointer-events:none"></div><div id="game-viewport-hud" style="position:absolute;inset:0;z-index:40;pointer-events:none"></div></div><script type="module" src="'+moduleId+'"></script></body></html>'));
  });}
}]});
const image=(body,w=120,h=120)=>"data:image/svg+xml;base64,"+Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${body}</svg>`).toString("base64");
const art=image('<ellipse cx="60" cy="60" rx="36" ry="49" fill="#e3c57e"/>');
const parts=["head","top","left_arm","right_arm","left_leg","right_leg","left_foot","right_foot"].map((partType,i)=>({
  partType,imageUrl:art,xPct:50+(i%3-1)*7,yPct:20+i*8,widthPct:22,pivotXPct:50,pivotYPct:50,rotationDeg:0,zIndex:10+i,
}));

await server.listen();
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE_PATH?{
  executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]}:{})});
try{
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const page=await context.newPage();page.setDefaultTimeout(15000);
  const errors=[],commands=[];page.on("pageerror",error=>errors.push(error.message));
  const placementId="10000000-0000-4000-8000-000000000001",enemyId="10000000-0000-4000-8000-000000000002";
  const chestId="10000000-0000-4000-8000-000000000003",dropId="10000000-0000-4000-8000-000000000004";
  const enemy={id:enemyId,name:"Mire Monster",health:20,atk:10,imageUrl:art,isBoss:false};
  const bag=Array.from({length:12},(_,i)=>({key:"item-"+i,kind:"item",assetId:"item-"+i,name:"Reward "+(i+1),imageUrl:art,quantity:1}));
  let snapshot={enemies:{},chests:[]};
  let visit;
  const scene={groundLevel:1,groundTheme:"swamp",assets:[],placements:[],interiorItems:[],linkedPages:[],npcs:[],
    enemies:[enemy],enemyPlacements:[{id:placementId,enemyId,xPct:.52,yPct:.49,size:108,flipped:false,groundLevel:1}]};
  await page.route("**/api/**",async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    if(path.endsWith("/player-scene"))return route.fulfill({json:scene});
    if(path==="/api/player-avatar")return route.fulfill({json:{created:true,equippedArmor:[],base:{id:"base",name:"Masc",parts},equipped:[],ownedClothing:[],unavailableEquipmentSlots:[],revision:1}});
    if(path.endsWith("/exploration-bag")){
      assert.ok(url.searchParams.get("visit"),"bag read is scoped to a visit");
      return route.fulfill({json:bag});
    }
    if(path.endsWith("/exploration-combat")){
      if(req.method()==="POST"){
        const body=req.postDataJSON();commands.push(body.action);
        visit??=body.visitId;assert.equal(visit,body.visitId);
        assert.ok(body.position.x>=0&&body.position.x<=1&&body.position.y>=0&&body.position.y<=1);
        if(body.action==="attack"){
          assert.equal(body.placementId,placementId);
          assert.equal("damage" in body,false);
          const health=(snapshot.enemies[placementId]?.health??20)-10;
          snapshot={enemies:{[placementId]:{health,defeated:health===0}},chests:health>0?[]:[{id:chestId,position:{x:.52,y:.5},openedAt:null,drops:[]}]};
        }else if(body.action==="open"){
          assert.equal(body.chestId,chestId);
          snapshot.chests=[{...snapshot.chests[0],openedAt:Date.now(),drops:[{id:dropId,kind:"item",assetId:"loot",name:"Collected loot",quantity:1,imageUrl:art,position:{x:.56,y:.5}}]}];
        }else if(body.action==="pickup"){
          assert.equal(body.dropId,dropId);assert.equal(body.chestId,chestId);
          bag.push({key:"collected",kind:"item",assetId:"loot",name:"Collected loot",quantity:1,imageUrl:art});
          snapshot.chests=[];
        }else throw Error("Unexpected combat command");
      }
      return route.fulfill({json:snapshot});
    }
    return route.fulfill({json:[]});
  });
  await page.goto("http://127.0.0.1:4299/world?world=swamp",{waitUntil:"domcontentloaded"});
  const attack=page.getByTestId("world-attack-button");
  await attack.waitFor({state:"visible"});
  await page.getByTestId("player-world-avatar").waitFor({state:"visible"});
  const followers=page.getByTestId("world-reward-follower");
  await page.waitForFunction(()=>document.querySelectorAll('[data-testid="world-reward-follower"]').length===10);
  await page.getByRole("button",{name:"World bag",exact:true}).tap();
  const dialog=page.getByRole("dialog",{name:"World bag"});
  assert.equal(await dialog.getByTestId("world-bag-item").count(),12,"overflow stays in the bag");
  const toggle=dialog.getByRole("switch",{name:"Trail"});
  await toggle.tap();assert.equal(await followers.count(),0);
  await toggle.tap();assert.equal(await followers.count(),10);
  const source=dialog.getByRole("button",{name:"Drag Reward 3",exact:true}),first=dialog.getByTestId("world-bag-item").first();
  const a=await source.boundingBox(),b=await first.boundingBox();
  assert.ok(a&&b);
  // Native pointer capture handles a real touch drag even across two rows.
  const cdp=await context.newCDPSession(page);
  const send=(type,x,y)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:type==="touchEnd"?[]:[{x,y}]});
  await send("touchStart",a.x+a.width/2,a.y+a.height/2);
  await send("touchMove",b.x+b.width/2,b.y+b.height/2);
  await send("touchEnd");
  await page.waitForFunction(()=>document.querySelector('[data-testid="world-bag-item"]')?.getAttribute("data-world-bag-row")==="item-2");
  assert.equal(await followers.first().getAttribute("data-reward-key"),"item-2");
  await page.waitForTimeout(180);
  await dialog.getByRole("button",{name:"Done",exact:true}).tap();
  await dialog.waitFor({state:"hidden"});
  await attack.tap();
  await page.getByRole("progressbar",{name:"Mire Monster health"}).waitFor({state:"visible"});
  assert.equal(await page.getByRole("progressbar",{name:"Mire Monster health"}).getAttribute("aria-valuenow"),"10");
  await page.waitForTimeout(800);
  await attack.tap();
  const chest=page.getByRole("button",{name:"Open treasure chest"});
  await chest.waitFor({state:"visible"});
  assert.equal(await page.locator("[data-world-enemy]").count(),0);
  assert.equal(await page.getByTestId("world-ground-reward").count(),0);
  await chest.tap();
  await page.getByTestId("world-ground-reward").waitFor({state:"visible"});
  assert.equal(await page.getByTestId("world-loot-chest").getAttribute("data-opened"),"true");
  assert.equal(await page.getByTestId("world-ground-reward").locator("img").evaluate(el=>getComputedStyle(el).animationName),"world-explore-loot-jump");
  await page.waitForTimeout(630);
  assert.deepEqual(commands,["attack","attack","open"],"opening does not automatically grant rewards");
  await send("touchStart",65,410);
  await send("touchMove",137,410);
  await page.waitForFunction(()=>document.querySelectorAll('[data-testid="world-ground-reward"]').length===0);
  await send("touchEnd");
  assert.deepEqual(commands,["attack","attack","open","pickup"]);
  await page.getByRole("button",{name:"World bag",exact:true}).tap();
  await dialog.getByText("Collected loot",{exact:true}).waitFor({state:"visible"});
  assert.equal(await followers.count(),10,"new collectible does not exceed the visible trail cap");
  assert.deepEqual(errors,[]);
  console.log("PASS exploration attack, closed chest, animated scatter, walk pickup, touch reorder, trail toggle and overflow");
  await context.close();
}finally{await browser.close();await server.close();}
