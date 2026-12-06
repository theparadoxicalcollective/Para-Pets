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
import FloatingNav from "@/components/FloatingNav";
import {getQueryFn} from "@/lib/queryClient";
import armorArt from "@assets/uploads/ElysianArmorEquipIcon.png";
import bagArt from "@assets/uploads/ElysianInventoryIcon.png";
import attackArt from "@assets/uploads/ElysianAttackButton.png";
import "@/index.css";
window.elysianToolbarArt=[armorArt,bagArt,attackArt];
const qc=new QueryClient({defaultOptions:{queries:{queryFn:getQueryFn({on401:"returnNull"}),retry:false}}});
createRoot(document.getElementById("root")).render(<QueryClientProvider client={qc}>
 <StagePageSurface>
 <Profiler id="world" onRender={()=>window.worldSceneCommits=(window.worldSceneCommits||0)+1}>
 <WorldScenePlayerPage worldId={new URLSearchParams(location.search).get("world")||"swamp"} userId="fixture-player"/>
 </Profiler>
 </StagePageSurface>
 <FloatingNav user={{id:"fixture-player",username:"Explorer",coins:0,profileImage:null,isAdmin:false,activePetId:null}}/>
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
  let visit,weaponEquipped=false;
  const fit={xPct:50,yPct:50,widthPct:100,pivotXPct:50,pivotYPct:50,rotationDeg:0,zIndex:5};
  const sword={inventoryId:"owned-sword",shopItemId:"sword-shop",stableKey:"fixture-sword",name:"Test Sword",imageUrl:art,slot:"weapon",stars:1,atkBonus:0,defBonus:0,hpBonus:0,quantity:1,eligibleForSale:true};
  const swordArtwork={revision:1,shared:[{partType:"left_arm",slot:"piece_1",imageUrl:art,fit,canvasAligned:true,renderPlane:"with_part"}],fem:[],masc:[]};
  const sleeve={category:"top",inventoryId:"owned-top",shopItemId:"top-shop",name:"Sleeve",imageUrl:art,segments:[{partType:"left_arm",imageUrl:art,fit,canvasAligned:false,renderPlane:"with_part"}]};
  const loadout=()=>({helmet:null,weapon:weaponEquipped?{...sword,equipped:true}:null,armor:null,boots:null,charm:null,totals:{atk:0,def:0,hp:0},effectiveStats:null});
  const scene={groundLevel:1,groundTheme:"swamp",assets:[],placements:[],interiorItems:[],linkedPages:[],npcs:[],
    enemies:[enemy],enemyPlacements:[{id:placementId,enemyId,xPct:.52,yPct:.49,size:108,flipped:false,groundLevel:1}]};
  const pets=[{inventoryId:"party-one",type:"pet",name:"Party Pet",hatchedImageUrl:art,isHatched:true},
    {inventoryId:"party-two",type:"pet",name:"Party Pet Two",hatchedImageUrl:art,isHatched:true},
    {inventoryId:"unselected",type:"pet",name:"Not Selected",hatchedImageUrl:art,isHatched:true},
    {inventoryId:"egg",type:"pet",name:"Egg",hatchedImageUrl:art,isHatched:false}];
  await page.route("**/api/**",async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    if(path.endsWith("/player-scene"))return route.fulfill({json:scene});
    if(path==="/api/player/pet-team")return route.fulfill({json:{petInventoryIds:["party-one","party-two","egg"],attackPower:100}});
    if(path==="/api/inventory")return route.fulfill({json:pets});
    if(path==="/api/player-avatar")return route.fulfill({json:{created:true,equippedArmor:weaponEquipped?[{inventoryId:sword.inventoryId,shopItemId:sword.shopItemId,slot:"weapon",name:sword.name,artwork:swordArtwork}]:[],base:{id:"base",name:"Masc",parts},equipped:[sleeve],ownedClothing:[],unavailableEquipmentSlots:[],revision:1}});
    if(path==="/api/clearing/inventory")return route.fulfill({json:[{...sword,equipped:weaponEquipped}]});
    if(path==="/api/clearing/loadout")return route.fulfill({json:loadout()});
    if(path==="/api/clearing/loadout/equip"){assert.equal(req.postDataJSON().inventoryId,sword.inventoryId);weaponEquipped=true;return route.fulfill({json:loadout()});}
    if(path==="/api/clearing/loadout/unequip"){assert.equal(req.postDataJSON().slot,"weapon");weaponEquipped=false;return route.fulfill({json:loadout()});}
    if(path==="/api/quests/daily"||path==="/api/quests/janson")return route.fulfill({json:{quests:[]}});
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
          assert.ok(weaponEquipped,"the unarmed client never sends a combat command");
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
  // Cold Vite graph compilation isn't a combat timing assertion. Keep the
  // ordinary input/action waits below, but allow the first navigation to compile.
  await page.goto("http://127.0.0.1:4299/world?world=swamp",{waitUntil:"domcontentloaded",timeout:45000});
  const attack=page.getByTestId("world-attack-button");
  await attack.waitFor({state:"visible"});
  const rig=page.getByTestId("player-world-avatar").getByTestId("player-character-renderer");
  await rig.waitFor({state:"visible"});
  const book=page.getByTestId("button-floating-nav"), armor=page.getByTestId("world-armor-button"), bagButton=page.getByRole("button",{name:"World bag",exact:true});
  await book.waitFor({state:"visible"});
  // Compare the real portaled navigation book with the scene-owned toolbar.
  const [bookRect,armorRect,bagRect]=await Promise.all([book.boundingBox(),armor.boundingBox(),bagButton.boundingBox()]);
  assert.ok(Math.abs(bookRect.y+bookRect.height/2-armorRect.y-armorRect.height/2)<1);
  assert.ok(Math.abs(bookRect.y+bookRect.height/2-bagRect.y-bagRect.height/2)<1);
  const expectedArt=await page.evaluate(()=>window.elysianToolbarArt);
  for(const [index,button] of [armor,bagButton,attack].entries()){
    const img=button.locator("img");
    const src=await img.getAttribute("src");
    assert.equal(src,expectedArt[index]);
    assert.ok(src.startsWith("data:image/webp;base64,"));
    const width=await img.evaluate(async el=>{await el.decode();return el.naturalWidth;});
    assert.equal(width,192);
  }
  const icons=await page.getByTestId("world-explore-toolbar").locator(".world-explore-toolbar-icon").evaluateAll(async nodes=>Promise.all(nodes.map(async img=>{
    await img.decode();
    const canvas=document.createElement("canvas");canvas.width=canvas.height=128;
    const ctx=canvas.getContext("2d");ctx.drawImage(img,0,0,128,128);
    const pixels=ctx.getImageData(0,0,128,128).data;
    let top=128,bottom=0;
    for(let y=0;y<128;y++)for(let x=0;x<128;x++)if(pixels[(y*128+x)*4+3]>=24){top=Math.min(top,y);bottom=Math.max(bottom,y+1);}
    return {height:(bottom-top)*img.getBoundingClientRect().height/128,elementHeight:img.getBoundingClientRect().height};
  })));
  assert.ok(Math.abs(icons[0].height-icons[1].height)<3,"visible armor and bag are equally sized");
  assert.ok(icons[1].elementHeight<56,"the bag is smaller than before");
  assert.equal(await attack.innerText(),"");
  assert.equal(await attack.locator("svg.lucide-sword").count(),0);
  await attack.tap();
  const hint=page.getByTestId("world-weapon-hint");
  await hint.waitFor({state:"visible"});
  assert.equal(await hint.innerText(),"Equip a weapon first");
  assert.deepEqual(commands,[]);
  assert.equal(await rig.getAttribute("data-character-motion"),"idle");
  await armor.tap();
  const equip=page.getByRole("dialog",{name:"Armor",exact:true});
  await equip.getByRole("button",{name:"Equip weapon",exact:true}).tap();
  await equip.getByRole("button",{name:/Test Sword/}).tap();
  await rig.locator('[data-armor-slot="weapon"]').waitFor({state:"visible"});
  await equip.getByRole("button",{name:"Close",exact:true}).tap();
  await equip.waitFor({state:"hidden"});
  const followers=page.getByTestId("world-party-follower");
  await page.waitForFunction(()=>document.querySelectorAll('[data-testid="world-party-follower"]').length===2);
  assert.deepEqual(await followers.evaluateAll(nodes=>nodes.map(n=>n.dataset.petId)),["party-one","party-two"]);
  const actorBounds=await page.getByTestId("player-world-avatar").boundingBox(),petBounds=await followers.first().boundingBox();
  assert.ok(petBounds.width<actorBounds.width&&petBounds.height<actorBounds.height,"party pets are smaller than the avatar");
  await page.getByRole("button",{name:"World bag",exact:true}).tap();
  const dialog=page.getByRole("dialog",{name:"World bag"});
  await dialog.getByTestId("world-bag-item").first().waitFor({state:"visible"});
  assert.equal(await dialog.getByTestId("world-bag-item").count(),12,"all rewards stay in the bag");
  assert.ok(await dialog.getByTestId("world-bag-item").evaluateAll(nodes=>nodes.every(el=>{
    const r=el.getBoundingClientRect();
    return Math.abs(r.width-r.height)<1&&el.querySelector("img")&&el.querySelector("span")&&el.querySelectorAll("button").length===1;
  })),"bag presents square artwork-and-name tiles");
  assert.equal(await dialog.getByText("World bag",{exact:true}).count(),0);
  assert.equal(await dialog.getByRole("button",{name:/Move .* (up|down)/}).count(),0);
  assert.equal(await dialog.getByText(/^×/).count(),0);
  assert.equal(await dialog.getByRole("switch",{name:"Trail"}).count(),0);
  assert.equal(await page.getByTestId("world-reward-follower").count(),0);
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
  assert.equal(await page.getByRole("alertdialog",{name:"Drop item?"}).count(),0,"reordering does not trigger a drop");
  assert.equal(await followers.first().getAttribute("data-pet-id"),"party-one");
  await page.waitForTimeout(180);
  await dialog.getByRole("button",{name:"Close world bag",exact:true}).tap();
  await dialog.waitFor({state:"hidden"});
  await attack.tap();
  await page.waitForFunction(()=>document.querySelector('[data-testid="player-world-avatar"] [data-character-motion="attack"]'));
  const swing=await rig.evaluate(el=>{
    const nodes=[...el.querySelectorAll('[data-world-attack-arm][data-attacking="true"]')];
    return nodes.map(node=>({arm:node.getAttribute("data-world-attack-arm"),pivot:getComputedStyle(node).transformOrigin,animation:getComputedStyle(node).animationName}));
  });
  assert.equal(swing.length,3,"body arm, sleeve and fitted weapon swing together");
  assert.ok(swing.every(x=>x.arm==="left_arm"&&x.pivot===swing[0].pivot&&x.animation===swing[0].animation&&x.animation.startsWith("pc-world-swing-")));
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
  assert.equal(await page.getByTestId("world-reward-follower").count(),0,"new collectibles do not follow");
  await dialog.getByRole("button",{name:"Close world bag",exact:true}).tap();
  await dialog.waitFor({state:"hidden"});
  await page.waitForTimeout(750);
  await attack.tap();
  await page.waitForFunction(()=>document.querySelector('[data-testid="player-world-avatar"] [data-character-motion="attack"]'));
  assert.deepEqual(commands,["attack","attack","open","pickup"],"an empty-space swing grants no damage or rewards");
  await page.waitForFunction(()=>document.querySelector('[data-testid="player-world-avatar"] [data-character-motion="idle"]'));
  await armor.tap();
  await equip.getByRole("button",{name:"Equip weapon",exact:true}).tap();
  await equip.getByRole("button",{name:"Unequip current item"}).tap();
  await rig.locator('[data-armor-slot="weapon"]').waitFor({state:"detached"});
  await equip.getByRole("button",{name:"Close",exact:true}).tap();
  await equip.waitFor({state:"hidden"});
  await attack.tap();
  await hint.waitFor({state:"visible"});
  assert.equal(await rig.getAttribute("data-character-motion"),"idle");
  assert.deepEqual(commands,["attack","attack","open","pickup"]);
  await send("touchStart",65,410);await send("touchMove",137,410);
  await followers.first().waitFor({state:"detached"});
  await send("touchEnd");
  assert.equal(await followers.count(),0,"leaving the enemy area sends the party away");
  scene.enemyPlacements[0].xPct=.9;
  await page.goto("http://127.0.0.1:4299/world?world=haunted_woods",{waitUntil:"domcontentloaded"});
  await attack.locator("svg.lucide-sword").waitFor({state:"visible"});
  assert.equal(await attack.locator("img").count(),0);
  assert.equal(await followers.count(),0,"party stays hidden far from enemies");
  assert.deepEqual(errors,[]);
  console.log("PASS exploration attack, closed chest, animated scatter, walk pickup, touch reorder, selected party companions and overflow");
  await context.close();
}finally{await browser.close();await server.close();}
