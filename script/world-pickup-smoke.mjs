import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "playwright";

const moduleId="/__world-pickup-fixture.tsx";
const fixture=`
import React from "react";
import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import WorldScenePlayerPage from "@/pages/WorldScenePlayerPage";
import PlayerCharacterAdminPanel from "@/components/PlayerCharacterAdminPanel";
import StagePageSurface from "@/components/StagePageSurface";
import {getQueryFn} from "@/lib/queryClient";
import {Toaster} from "@/components/ui/toaster";
import {useWelcomeQuest,WelcomeQuestProvider} from "@/hooks/useWelcomeQuest";
import "@/index.css";
import openHandArt from "@assets/uploads/OpenHand.png";
import closedHandArt from "@assets/uploads/ClosedHand.png";
import attackArt from "@assets/uploads/ElysianAttackButton.png";
window.pickupHudArt={open:openHandArt,closed:closedHandArt,attack:attackArt};
const qc=new QueryClient({defaultOptions:{queries:{queryFn:getQueryFn({on401:"returnNull"}),retry:false}}});
function TutorialWorld(){
 const quest=useWelcomeQuest("fixture-player",true);
 return quest.view?<WelcomeQuestProvider value={quest}><WorldScenePlayerPage worldId="swamp" userId="fixture-player"/></WelcomeQuestProvider>:null;
}
createRoot(document.getElementById("root")).render(<QueryClientProvider client={qc}>
 {location.pathname==="/admin-pickups" ? <PlayerCharacterAdminPanel/> : <StagePageSurface>
 {location.pathname==="/welcome-pickups"?<TutorialWorld/>:<WorldScenePlayerPage worldId="swamp" userId="fixture-player"/>}
 </StagePageSurface>}
 <Toaster/>
</QueryClientProvider>);
`;
const server=await createServer({server:{host:"127.0.0.1",port:4308,strictPort:true},plugins:[{
  name:"world-pickup-fixture",resolveId:id=>id===moduleId?id:null,load:id=>id===moduleId?fixture:null,
  configureServer(server){server.middlewares.use(async(req,res,next)=>{
    if(!req.headers.accept?.includes("text/html"))return next();
    res.setHeader("Content-Type","text/html");
    res.end(await server.transformIndexHtml(req.url,'<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="stage-fixture" style="position:fixed;inset:0;overflow:auto"><div id="root" style="position:absolute;inset:0;z-index:15"></div><div id="game-viewport-page" style="position:absolute;inset:0;z-index:20;pointer-events:none"></div><div id="game-viewport-hud" style="position:absolute;inset:0;z-index:40;pointer-events:none"></div></div><script type="module" src="'+moduleId+'"></script></body></html>'));
  });}
}]});
const art="data:image/svg+xml;base64,"+Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><ellipse cx="60" cy="60" rx="36" ry="49" fill="#e3c57e"/></svg>').toString("base64");
const parts=["head","top","left_arm","right_arm","left_leg","right_leg","left_foot","right_foot"].map((partType,i)=>({
  partType,imageUrl:"/api/media/pickup-fixture-avatar",xPct:50+(i%3-1)*7,yPct:20+i*8,widthPct:22,pivotXPct:50,pivotYPct:50,rotationDeg:0,zIndex:10+i,
}));
const fit={partType:"right_arm",xPct:72,yPct:67,widthPct:24};
const lamp={id:"10000000-0000-4000-8000-000000000001",itemId:"lamp",source:"home_decor",name:"Lantern",imageUrl:art,fit,
  xPct:.5,yPct:.5,size:85,groundLevel:1,flipped:false,pickup:true,questKey:null,collectible:true,
  decorEffects:[{id:"glow",type:"lamp_light",x:.5,y:.5,size:40}]};
const distant={...lamp,id:"10000000-0000-4000-8000-000000000002",itemId:"distant",name:"Far Pickup",xPct:.9,decorEffects:[]};
const scene={groundLevel:1,groundTheme:"swamp",assets:[],placements:[],interiorItems:[],linkedPages:[],npcs:[],questItems:[lamp,distant]};
await server.listen();
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE_PATH?{
  executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]}:{})});
try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(20000);
  const errors=[];page.on("pageerror",e=>{errors.push(e.message);console.error("Page error:",e.message);});
  let claims=0,stores=0,drops=0,saved,carried=null;
  let stage="travel",combatWrites=0;
  const worldBag=[];
  let groundDrops=[],groundVisit=null,returnedFromBag=0,placedFromBag=0;
  await page.route("**/api/**",async route=>{
    const req=route.request(),path=new URL(req.url()).pathname;
    if(path==="/api/media/pickup-fixture-avatar")return route.fulfill({contentType:"image/svg+xml",body:Buffer.from(art.split(",")[1],"base64")});
    if(path==="/api/auth/me")return route.fulfill({json:{id:"fixture-player",timeZone:"UTC"}});
    if(path==="/api/welcome-quest")return route.fulfill({json:{progress:{stage},hatcheryId:"hatchery-fixture",watcher:{name:"Veridian Watcher",imageUrl:art}}});
    if(path.endsWith("/player-scene"))return route.fulfill({json:{...scene,carriedPickup:carried}});
    if(path==="/api/player-avatar")return route.fulfill({json:{created:true,base:{id:"base",name:"Fem",parts},equipped:[],equippedArmor:[],ownedClothing:[],unavailableEquipmentSlots:[],revision:1}});
    if(path.endsWith("/exploration-bag/ground")){
      if(req.method()==="GET"){
        const visit=new URL(req.url()).searchParams.get("visit");
        return route.fulfill({json:visit===groundVisit?groundDrops:[]});
      }
      const body=req.postDataJSON();
      if(body.action==="leave"){groundDrops=[];return route.fulfill({json:{ground:[],returned:false}});}
      if(body.action==="place"){
        groundVisit=body.visitId;
        const index=worldBag.findIndex(item=>item.key===body.key);
        assert.ok(index>=0,"only bag items can be moved");
        const [item]=worldBag.splice(index,1);
        if(item.key==="stored-lamp"){
          returnedFromBag++;scene.questItems=[lamp,distant];
          return route.fulfill({json:{ground:groundDrops,returned:true}});
        }
        placedFromBag++;
        assert.ok(body.position.x>=0&&body.position.x<=1&&body.position.y>=0&&body.position.y<=1);
        groundDrops=[{...lamp,id:crypto.randomUUID(),name:item.name,itemId:item.assetId,
          xPct:body.position.x,yPct:body.position.y,decorEffects:[],temporary:true}];
        return route.fulfill({json:{ground:groundDrops,returned:false}});
      }
      if(body.action==="collect"){
        const item=groundDrops.find(d=>d.id===body.id);
        assert.ok(item);
        worldBag.push({key:"bowl",kind:"item",assetId:item.itemId,name:item.name,imageUrl:art,quantity:1,canDrop:true});
        groundDrops=[];
        return route.fulfill({json:{ground:[],returned:false}});
      }
    }
    if(path.endsWith("/collect")){
      assert.ok(path.includes(lamp.id),"only the nearby lamp can be collected");
      const {position}=req.postDataJSON();assert.ok(Math.hypot(position.x-.5,position.y-.5)<.05);
      claims++;scene.questItems=[distant];carried={...lamp,fit:saved??lamp.fit,holdId:crypto.randomUUID()};
      return route.fulfill({json:{questItems:scene.questItems,carriedPickup:carried}});
    }
    if(path.endsWith("/drop")||path.endsWith("/store")){
      assert.equal(req.postDataJSON().holdId,carried.holdId);
      if(path.endsWith("/drop")){drops++;scene.questItems=[lamp,distant];}
      else{stores++;worldBag.push({key:"stored-lamp",kind:"item",assetId:lamp.itemId,name:lamp.name,imageUrl:art,quantity:1,canDrop:true});}
      carried=null;return route.fulfill({json:{questItems:scene.questItems,carriedPickup:null}});
    }
    if(path.endsWith("/exploration-bag"))return route.fulfill({json:worldBag});
    if(path==="/api/admin/player-character/bases")return route.fulfill({json:[{id:"base",name:"Fem",draftParts:parts,publishedParts:parts}]});
    if(path==="/api/admin/player-character/pickups")return route.fulfill({json:[{...lamp,fit:saved??lamp.fit,worldIds:["swamp"]}]});
    if(path==="/api/admin/player-character/pickups/home_decor/lamp"){saved=req.postDataJSON();return route.fulfill({json:saved});}
    if(path.endsWith("/exploration-combat")){if(req.method()!=="GET")combatWrites++;return route.fulfill({json:{enemies:{},chests:[]}});}
    return route.fulfill({json:[]});
  });
  await page.goto("http://127.0.0.1:4308/world",{waitUntil:"domcontentloaded"});
  const hud=page.getByTestId("world-attack-button");
  const expectedHudArt=await page.evaluate(()=>window.pickupHudArt);
  const assertHud=async (mode,name)=>{
    await page.waitForFunction(({mode,name})=>{
      const button=document.querySelector('[data-testid="world-attack-button"]');
      return button?.getAttribute("aria-label")===name && button.querySelector("img")?.src===window.pickupHudArt[mode];
    },{mode,name});
    assert.equal(await hud.locator("img").getAttribute("src"),expectedHudArt[mode]);
    const geometry=await hud.evaluate(async button=>{
      const img=button.querySelector("img");await img.decode();
      const box=button.getBoundingClientRect(),art=img.getBoundingClientRect(),css=getComputedStyle(button);
      return {width:box.width,height:box.height,radius:parseFloat(css.borderTopLeftRadius),artWidth:art.width,artHeight:art.height,
        naturalWidth:img.naturalWidth,naturalHeight:img.naturalHeight,fit:getComputedStyle(img).objectFit};
    });
    assert.ok(geometry.width>=44&&Math.abs(geometry.width-geometry.height)<1);
    assert.ok(geometry.radius>=geometry.width/2,"action button has a circular surface");
    assert.equal(geometry.fit,"contain");
    assert.equal(geometry.naturalWidth,192);assert.equal(geometry.naturalHeight,192);
    assert.ok(geometry.artWidth<=geometry.width&&geometry.artHeight<=geometry.height);
  };
  const hand=page.getByRole("button",{name:"Pick up item",exact:true});
  await hand.waitFor({state:"visible"});
  await assertHud("open","Pick up item");
  await hand.tap();
  const carry=page.getByTestId("world-carried-pickup");
  await carry.waitFor({state:"visible"});
  await assertHud("closed","Drop Lantern");
  const renderedFit=async locator=>locator.evaluate(el=>{
    const art=el.querySelector(".player-character-renderer__pickup-art");
    const rig=el.closest('[data-testid="player-character-renderer"]');
    let matrix=new DOMMatrix();
    for(let node=art;node;node=node.parentElement){
      const transform=getComputedStyle(node).transform;
      if(transform!=="none")matrix=new DOMMatrix(transform).multiply(matrix);
      if(node===rig)break;
    }
    const rect=rig.getBoundingClientRect(),box=el.getBoundingClientRect();
    return {xPct:(box.left+box.width/2-rect.left)*100/rect.width,
      yPct:(box.top+box.height/2-rect.top)*100/rect.height,
      angle:Math.atan2(matrix.b,matrix.a)*180/Math.PI,
      xScale:Math.hypot(matrix.a,matrix.b),yScale:Math.hypot(matrix.c,matrix.d),
      dot:matrix.a*matrix.c+matrix.b*matrix.d};
  });
  const assertRigid=(value,angle)=>{
    assert.ok(Math.abs(value.angle-angle)<.03, "independent item rotation: "+JSON.stringify(value));
    assert.ok(Math.abs(value.xScale-1)<.002);
    assert.ok(Math.abs(value.yScale-1)<.002);
    assert.ok(Math.abs(value.dot)<.002,"item must not skew");
  };
  assertRigid(await renderedFit(carry),0);
  assert.equal(await page.getByText("Holding Lantern",{exact:true}).count(),1,"only the contextual action panel says what is held");
  assert.equal(await carry.getAttribute("data-attachment-part"),"right_arm");
  assert.equal(await page.getByTestId("player-world-avatar").getByTestId("player-character-renderer").getAttribute("data-world-carry-lamp"),"right_arm");
  assert.equal(worldBag.length,0,"holding does not store the item");
  await page.reload({waitUntil:"domcontentloaded"});
  await carry.waitFor({state:"visible"});
  await assertHud("closed","Drop Lantern");
  await hud.tap();
  await carry.waitFor({state:"detached"});
  await assertHud("open","Pick up item");
  assert.equal(drops,1);assert.equal(worldBag.length,0);
  assert.equal(await page.getByText("Returned to its pickup spot",{exact:true}).count(),0,"no redundant drop popup");
  await hand.click();
  await carry.waitFor({state:"visible"});
  assert.equal(claims,2,"dropping releases the original placement for another grab");
  await page.getByRole("button",{name:"Store",exact:true}).click();
  await assertHud("attack","Attack");
  await carry.waitFor({state:"detached"});assert.equal(stores,1);
  assert.equal(await page.getByText("Stored in world bag",{exact:true}).count(),0,"no redundant store popup");
  await page.getByRole("button",{name:"World bag",exact:true}).click();
  await page.getByRole("dialog",{name:"World bag"}).getByText("Lantern",{exact:true}).waitFor({state:"visible"});
  // Drag the stored admin pickup outside the bottom sheet. The drop target
  // is ignored by the server for authored objects; its original map spot is restored.
  const dragOnMap=async (name,touch=false)=>{
    const from=await page.getByRole("button",{name:"Place "+name,exact:true}).boundingBox();
    const viewport=await page.getByTestId("player-new-world-viewport").boundingBox();
    const dialog=await page.getByRole("dialog",{name:"World bag"}).boundingBox();
    const x=viewport.x+viewport.width/2,y=Math.max(viewport.y+60,dialog.y-40);
    const start={x:from.x+from.width/2,y:from.y+from.height/2};
    if(touch){
      const cdp=await page.context().newCDPSession(page);
      const send=(type,touchPoints=[])=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints});
      await send("touchStart",[start]);
      for(let i=1;i<=12;i++)await send("touchMove",[{x:start.x+(x-start.x)*i/12,y:start.y+(y-start.y)*i/12}]);
      await send("touchEnd");
      await cdp.detach();
    }else{
      await page.mouse.move(start.x,start.y);
      await page.mouse.down();await page.mouse.move(x,y,{steps:12});await page.mouse.up();
    }
  };
  const confirmation=page.getByRole("alertdialog",{name:"Drop item?"});
  await dragOnMap("Lantern");
  await confirmation.getByText("Are you sure you want to drop Lantern?",{exact:true}).waitFor({state:"visible"});
  assert.equal(returnedFromBag,0,"dragging does not change world ownership before confirmation");
  assert.equal(worldBag.length,1);
  const themed=await confirmation.evaluate(el=>({
    background:getComputedStyle(el).borderImageSource,
    cancel:getComputedStyle(el.querySelector("button:first-child")).borderImageSource,
    confirm:getComputedStyle(el.querySelector("button:last-child")).borderImageSource
  }));
  assert.match(themed.background,/parchment\.webp/);
  assert.match(themed.cancel,/unselected\.webp/);
  assert.match(themed.confirm,/assets\/message-box\/selected\.webp/);
  await confirmation.getByRole("button",{name:"Cancel",exact:true}).tap();
  await confirmation.waitFor({state:"hidden"});
  await page.getByRole("button",{name:"Place Lantern",exact:true}).waitFor({state:"visible"});
  assert.equal(worldBag.length,1,"cancel keeps the item in the bag");
  assert.equal(returnedFromBag,0);
  await dragOnMap("Lantern");
  await confirmation.getByRole("button",{name:"Confirm",exact:true}).tap();
  await page.waitForFunction(()=>!document.querySelector('[aria-label="World bag"] [aria-label="Place Lantern"]'));
  await hand.waitFor({state:"visible"});
  assert.equal(returnedFromBag,1);assert.equal(worldBag.length,0);
  // An ordinary item can be placed independently on the current map.
  worldBag.push({key:"bowl",kind:"item",assetId:"bowl",name:"Bowl",imageUrl:art,quantity:1,canDrop:true});
  await page.getByRole("button",{name:"World bag",exact:true}).click();
  await page.getByRole("button",{name:"Place Bowl",exact:true}).waitFor({state:"visible"});
  await dragOnMap("Bowl",true);
  await confirmation.getByText("Are you sure you want to drop Bowl?",{exact:true}).waitFor({state:"visible"});
  assert.equal(placedFromBag,0);
  assert.equal(worldBag.length,1);
  await confirmation.getByRole("button",{name:"Confirm",exact:true}).tap();
  await confirmation.waitFor({state:"hidden"});
  const bowl=page.getByLabel("Pickup Bowl",{exact:true});
  await bowl.waitFor({state:"visible"});
  assert.equal(placedFromBag,1);assert.equal(worldBag.length,0);
  assert.equal(await page.getByText("Item placed",{exact:true}).count(),0,"no redundant placement notification");
  await page.reload({waitUntil:"domcontentloaded"});
  await page.getByTestId("player-world-avatar").waitFor({state:"visible"});
  assert.equal(await bowl.count(),0,"a fresh visit does not display abandoned ground items");
  // The server's completion gate is carried by the building placement.
  // Players can still see the exterior, but tapping cannot enter until unlocked.
  const building={id:"locked-shop",worldId:"swamp",kind:"building",assetId:"shop-art",
    xPct:.5,yPct:.48,size:180,layer:0,flipped:false,decorSurface:"barrier",interiorDarkness:0,
    interiorNightDarkness:null,isShop:false,isWaterSource:false,legacyLocationId:null,
    npcId:null,effectType:null,effectColor:null,terrainKey:null,decorEffects:[],shopItemIds:[],shopItemPlacements:[],costumeShopLocked:true};
  scene.assets=[{id:"shop-art",worldId:"swamp",kind:"building",name:"Adornment Shop",imageUrl:art,interiorImageUrl:art,nightInteriorImageUrl:null,tapImageUrl:null}];
  scene.placements=[building];scene.questItems=[];
  await page.reload({waitUntil:"domcontentloaded"});
  const shop=page.getByTestId("player-new-world-object-locked-shop");
  await shop.waitFor({state:"visible"});await shop.tap();
  await page.getByText("Adornment shop closed",{exact:true}).waitFor({state:"visible"});
  assert.equal(await page.getByTestId("player-new-world-building").count(),0);
  building.costumeShopLocked=false;
  building.costumeShop={button:{id:"select-pet",label:"Select Pet",x:.35,y:.42,width:.30,height:.12},owner:null,
    ownerPosition:{xPct:.7,yPct:.38,size:180,flipped:false},bar:{color:"green",size:95}};
  await page.reload({waitUntil:"domcontentloaded"});
  await shop.waitFor({state:"visible"});await shop.tap();
  await page.getByTestId("world-costume-select-pet").waitFor({state:"visible"});
  await page.goto("http://127.0.0.1:4308/admin-pickups",{waitUntil:"domcontentloaded"});
  await page.getByRole("tab",{name:"Pickup",exact:true}).click();
  await page.getByRole("button",{name:/Lantern/}).click();
  const handle=page.getByTestId("pickup-fit-drag");
  await handle.waitFor({state:"visible"});
  const dragHandle=async (dx,dy,touch=false)=>{
    await handle.scrollIntoViewIfNeeded();
    const rect=await handle.boundingBox();
    const x=rect.x+rect.width/2,y=rect.y+rect.height/2;
    if(touch){
      const cdp=await page.context().newCDPSession(page);
      try{
        await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}]});
        for(let step=1;step<=8;step++)
          await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:x+dx*step/8,y:y+dy*step/8}]});
        await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
      }finally{await cdp.detach();}
    }else{
      await page.mouse.move(x,y);
      await page.mouse.down();await page.mouse.move(x+dx,y+dy,{steps:8});await page.mouse.up();
    }
  };
  await dragHandle(-20,10);
  await page.getByRole("button",{name:"Rotate right",exact:true}).click();
  const rest=await renderedFit(carry);
  assertRigid(rest,5);
  assert.ok(rest.xPct<72&&rest.yPct>67);
  await page.getByLabel("Moves with").selectOption("left_arm");
  await page.getByRole("button",{name:"Edit held-out pose"}).click();
  assert.equal(await carry.getAttribute("data-attachment-part"),"left_arm");
  await handle.waitFor({state:"visible"});
  const before=await renderedFit(carry);
  await dragHandle(-12,-10,true);
  const moved=await renderedFit(carry);
  assert.ok(moved.xPct<before.xPct-2&&moved.yPct<before.yPct-2,"held-out drag follows the pointer, not the resting arm's axes");
  await page.getByRole("button",{name:"Rotate left",exact:true}).click();
  await page.getByRole("button",{name:"Rotate left",exact:true}).click();
  const heldFit=await renderedFit(carry);
  assertRigid(heldFit,-5);
  assert.ok(Math.abs(heldFit.xPct-moved.xPct)<.1&&Math.abs(heldFit.yPct-moved.yPct)<.1,"rotation preserves the center");
  await page.getByRole("button",{name:"Edit resting pose"}).click();
  const restoredRest=await renderedFit(carry);
  assert.ok(Math.abs(restoredRest.xPct-rest.xPct)<.1&&Math.abs(restoredRest.yPct-rest.yPct)<.1,"held-out editing leaves the resting fit untouched");
  assertRigid(restoredRest,5);
  await Promise.all([page.waitForResponse(res=>res.url().endsWith("/pickups/home_decor/lamp")&&res.ok()),page.getByRole("button",{name:"Save fitting"}).click()]);
  assert.ok(saved&&saved.xPct<72&&saved.yPct>67&&saved.partType==="left_arm");
  assert.equal(saved.rotationDeg,5);assert.equal(saved.carryPose.rotationDeg,-5);
  assert.ok(Math.abs(saved.carryPose.xPct-heldFit.xPct)<.1&&Math.abs(saved.carryPose.yPct-heldFit.yPct)<.1);
  // A fresh player scene must consume exactly the saved held-out fit.
  scene.questItems=[lamp,distant];scene.placements=[];
  await page.goto("http://127.0.0.1:4308/world",{waitUntil:"domcontentloaded"});
  await hand.waitFor({state:"visible"});await hand.click();await carry.waitFor({state:"visible"});
  const gameFit=await renderedFit(carry);
  assertRigid(gameFit,-5);
  assert.ok(Math.abs(gameFit.xPct-saved.carryPose.xPct)<.15&&Math.abs(gameFit.yPct-saved.carryPose.yPct)<.15);
  // Exercise the live squash compensation and the reduced-motion override.
  await page.getByTestId("player-world-avatar").evaluate(el=>{
    el.style.setProperty("--world-body-squash",".92");
    el.style.setProperty("--world-head-inverse",String(1/.92));
  });
  assertRigid(await renderedFit(carry),-5);
  await page.emulateMedia({reducedMotion:"reduce"});
  assertRigid(await renderedFit(carry),-5);
  // Welcome accounts can still pick up/drop items when the real clock says night.
  carried=null;scene.questItems=[lamp,distant];scene.placements=[];
  const previousClaims=claims,previousDrops=drops,previousCombat=combatWrites;
  await page.clock.setFixedTime(new Date("2026-11-27T23:00:00Z"));
  await page.goto("http://127.0.0.1:4308/welcome-pickups",{waitUntil:"domcontentloaded"});
  await page.getByRole("button",{name:"Find the Hatchery",exact:true}).tap();
  await assertHud("open","Pick up item");
  assert.ok(await hud.isEnabled());
  await hand.tap();await carry.waitFor({state:"visible"});
  await assertHud("closed","Drop Lantern");
  await hud.tap();await carry.waitFor({state:"hidden"});
  await assertHud("open","Pick up item");
  assert.equal(claims,previousClaims+1);assert.equal(drops,previousDrops+1);
  scene.questItems=[distant];
  await page.reload({waitUntil:"domcontentloaded"});
  await page.getByRole("button",{name:"Find the Hatchery",exact:true}).tap();
  await assertHud("open","Pick up item");
  assert.ok(await hud.isDisabled(),"no nearby pickup must not expose attack during Welcome");
  assert.equal(combatWrites,previousCombat);
  stage="complete";
  await page.reload({waitUntil:"domcontentloaded"});
  await assertHud("attack","Attack");
  assert.ok(await hud.isEnabled(),"combat action returns after Welcome");
  assert.deepEqual(errors,[]);
  console.log("World pickup smoke passed: contextual hand, hold reservation, rigid lamp pose, quiet hold/drop/store, confirmed/cancelled mouse and touch bag drops, message artwork, independent drag, rotate, save and render both avatar fits.");
}finally{await browser.close();await server.close();}
