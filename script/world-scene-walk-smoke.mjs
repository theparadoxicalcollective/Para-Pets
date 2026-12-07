import assert from "node:assert/strict";
import sharp from "sharp";
import { createServer } from "vite";
import { chromium, webkit } from "playwright";

// The actual published-world page and account avatar, using disposable scene
// data. Touches go through Chromium's native pointer/capture/click pipeline.
const moduleId = "/__world-scene-walk-fixture.tsx";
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
const server=await createServer({server:{host:"127.0.0.1",port:4293,strictPort:true},plugins:[{
  name:"world-scene-walk-fixture",resolveId:id=>id===moduleId?id:null,load:id=>id===moduleId?fixture:null,
  configureServer(server){server.middlewares.use(async(req,res,next)=>{
    if(!req.headers.accept?.includes("text/html")) return next();
    res.setHeader("Content-Type","text/html");
    res.end(await server.transformIndexHtml(req.url,'<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="stage-fixture" style="position:fixed;inset:0;overflow:hidden;isolation:isolate"><div id="root" style="position:absolute;inset:0;z-index:15"></div><div id="game-viewport-page" style="position:absolute;inset:0;z-index:20;pointer-events:none"></div><div id="game-viewport-hud" style="position:absolute;inset:0;z-index:40;pointer-events:none"></div></div><script type="module" src="'+moduleId+'"></script></body></html>'));
  });}
}]});
const image=(body,w=120,h=120)=>"data:image/svg+xml;base64,"+Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${body}</svg>`).toString("base64");
const art=image('<ellipse cx="60" cy="60" rx="36" ry="49" fill="#e3c57e"/>');
const solid=image('<rect width="120" height="120" fill="#614e32"/>');
// Identical visible rail with a much larger transparent canvas: the old
// size/shape heuristic treated this narrow barrier as a walk-behind sprite.
const fence=image('<rect x="120" y="120" width="60" height="120" fill="#806340"/>',360,360);
const tree=image('<rect x="20" y="0" width="260" height="130" fill="#476d35"/><rect x="110" y="120" width="80" height="165" fill="#806340"/>',300,300);
const buildingArt=image('<rect x="30" y="18" width="60" height="84" fill="#614e32"/>');
const room=image('<rect width="800" height="1000" fill="#224735"/>',800,1000);
const rearHead=image('<ellipse cx="60" cy="60" rx="36" ry="49" fill="#b99b70"/>');
const parts=["head","top","left_arm","right_arm","left_leg","right_leg","left_foot","right_foot"].map((partType,i)=>({
  partType,imageUrl:art,...(partType==="head"?{backImageUrl:rearHead}:{}),xPct:50+(i%3-1)*7,yPct:20+i*8,widthPct:22,
  pivotXPct:50,pivotYPct:50,rotationDeg:0,zIndex:10+i,
}));
// Model the same authored silhouette when exported as padded 1000x1000
// parts. A centered identical oval for every layer would put the neck and
// both feet at the same height, unlike actual full-canvas avatar artwork.
const fullCanvasParts=parts.map(part=>({
  ...part,xPct:50,yPct:50,widthPct:100,
  ...(part.partType==="head"?{backImageUrl:image(`<ellipse cx="${part.xPct*1.2}" cy="${part.yPct*1.2}" rx="${36*part.widthPct/100}" ry="${49*part.widthPct/100}" fill="#b99b70"/>`)}:{}),
  imageUrl:image(`<ellipse cx="${part.xPct*1.2}" cy="${part.yPct*1.2}" rx="${36*part.widthPct/100}" ry="${49*part.widthPct/100}" fill="#e3c57e"/>`),
}));
const fit={xPct:50,yPct:50,widthPct:100,pivotXPct:50,pivotYPct:50,rotationDeg:0,zIndex:5};
const rearPants=image('<rect x="40" y="30" width="40" height="80" fill="#73b18a"/>');
const outfit={category:"bottom",inventoryId:"pants-owned",shopItemId:"pants-shop",name:"Forest Pants",
  imageUrl:art,segments:["left_leg","right_leg"].map(partType=>({partType,imageUrl:art,backImageUrl:rearPants,fit,
    renderPlane:"with_part",canvasAligned:partType==="right_leg"}))};
const shoes={category:"shoes",inventoryId:"shoes-owned",shopItemId:"shoes-shop",name:"Forest Boots",
  imageUrl:art,segments:["left_foot","right_foot"].map(partType=>({partType,imageUrl:art,fit,
    renderPlane:"with_part",canvasAligned:partType==="right_foot"}))};
const face={category:"face",inventoryId:"face-owned",shopItemId:"face-shop",name:"Face",imageUrl:art,
  segments:[{partType:"head",slot:"face_open_eyes",imageUrl:art,fit,renderPlane:"with_part",canvasAligned:true}]};
const hair={category:"hair",inventoryId:"hair-owned",shopItemId:"hair-shop",name:"Hair",imageUrl:art,
  segments:["hair_front","hair_back"].map(slot=>({partType:"head",slot,imageUrl:art,fit,canvasAligned:true,
    renderPlane:slot==="hair_back"?"behind_character":"with_part"}))};
const hat={category:"head",inventoryId:"hat-owned",shopItemId:"hat-shop",name:"Headwear",imageUrl:art,
  segments:[{partType:"head",imageUrl:art,fit,renderPlane:"with_part",canvasAligned:false}]};
// A real 1000px transparent uploaded body layer must use the immutable
// walking-size copy, including its alternate direction. Use an unavailable
// headwear variant to exercise the original-art fallback on the same rig.
const managedHead = "/api/media/91000000-0000-4000-8000-000000000001";
const managedRear = "/api/media/91000000-0000-4000-8000-000000000002";
const managedHat = "/api/media/91000000-0000-4000-8000-000000000003";
const managedHair = "/api/media/91000000-0000-4000-8000-000000000004";
const fullHead = fullCanvasParts.find(part=>part.partType==="head");
const toPng = (url,size) => sharp(Buffer.from(url.split(",")[1],"base64"),{density:600}).resize(size,size).png().toBuffer();
const managedArtwork = new Map(await Promise.all([[managedHead,fullHead.imageUrl],[managedRear,fullHead.backImageUrl],[managedHat,art],[managedHair,art]].map(async ([url,source])=>
  [url,{original:await toPng(source,1000),variant:await toPng(source,512)}])));
const uploadedParts = fullCanvasParts.map(part=>part.partType==="head"?{...part,imageUrl:managedHead,backImageUrl:managedRear}:part);
const uploadedHat = {...hat,segments:hat.segments.map(segment=>({...segment,imageUrl:managedHat}))};
const uploadedHair = {...hair,segments:hair.segments.map(segment=>segment.slot==="hair_front"?{...segment,imageUrl:managedHair}:segment)};
await server.listen();
const webkitInput = process.env.WORLD_TOUCH_BROWSER === "webkit";
try {
  for(const [width,height,worldId] of [[320,700,"haunted_woods"],[390,844,"swamp"],[834,1194,"volcanic"]]){
    // Reclaim native renderer/compositor memory between dense scene fixtures.
    // Closing a context alone can leave the browser process and graphics cache
    // alive; WebKit has crashed on the final tablet building-exit case in CI.
    // Each viewport still exercises the full scene, original DPR and assertions.
    const browser=await (webkitInput ? webkit : chromium).launch({headless:true,...(!webkitInput && process.env.CHROMIUM_EXECUTABLE_PATH?{
      executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]}:{})});
    try {
    const context=await browser.newContext({viewport:{width,height},hasTouch:true,isMobile:true,deviceScaleFactor:2});
    const page=await context.newPage();page.setDefaultTimeout(12000);
    page.on("crash",()=>console.error("World walk browser page crashed",width,height,worldId));
    await page.clock.setFixedTime(new Date("2026-11-26T23:00:00Z"));
    const errors=[],writes=[];page.on("pageerror",e=>errors.push(e.message));
    await page.addInitScript(()=>{
      const decode=HTMLImageElement.prototype.decode;
      window.sceneryEntryDecodes={counts:{},active:0,peak:0};
      HTMLImageElement.prototype.decode=function(){
        if(!this.isConnected||!this.currentSrc.includes("/api/media/90000000-")||
          !this.closest('[data-testid="player-new-world-viewport"]')) return decode.call(this);
        const sample=window.sceneryEntryDecodes;
        sample.counts[this.currentSrc]=(sample.counts[this.currentSrc]||0)+1;
        sample.peak=Math.max(sample.peak,++sample.active);
        return decode.call(this).finally(()=>{sample.active--;});
      };
    });
    const base={worldId,kind:"decor",assetId:null,npcId:null,effectType:null,effectColor:null,terrainKey:null,
      interiorDarkness:30,interiorNightDarkness:null,xPct:.5,yPct:.5,size:120,flipped:false,rotation:0,layer:0,
      decorEffects:[],isWaterSource:false,decorSurface:"barrier",isShop:false,legacyLocationId:null,shopItemIds:[],shopItemPlacements:[]};
    // Real network-backed artwork exercises the bounded queue, unlike the
    // inline SVGs used by the collision fixture.
    const loadingArtwork=Array.from({length:10},(_,i)=>({
      id:"load-art-"+i,name:"Static decoration "+i,kind:"decor",worldId,
      imageUrl:"/api/media/90000000-0000-4000-8000-"+String(i).padStart(12,"0"),
    }));
    let outstanding=0,peakLoads=0;
    let malformedBag = width === 320;
    let armorEquipped=false;
    const armorItem={inventoryId:"armor-owned",shopItemId:"armor-shop",stableKey:"armor",name:"Forest Armor",imageUrl:art,slot:"armor",stars:1,atkBonus:0,defBonus:3,hpBonus:0,quantity:1,eligibleForSale:true};
    const rearArmor=image('<rect x="30" y="30" width="60" height="60" fill="#a7884e"/>');
    const armorArtwork={revision:1,shared:[{partType:"top",slot:"piece_1",imageUrl:art,backImageUrl:rearArmor,fit,canvasAligned:true,renderPlane:"with_part"}],fem:[],masc:[]};
    const armorLoadout=()=>({helmet:null,weapon:null,armor:armorEquipped?{...armorItem,equipped:true}:null,boots:null,charm:null,totals:{atk:0,def:armorEquipped?3:0,hp:0},effectiveStats:null});
    const loadedRequests=[];
    const managedRequests=[];
    // Uploaded decor must not initiate a request per placement (or even
    // per distinct asset) for empty roam metadata. The player-scene payload
    // supplies the authored bird once; all other decor explicitly has none.
    const decorRoamRequests=[];
    const birdId="90000000-0000-4000-8000-000000000101";
    const decorRoam={revision:1,areas:[{id:"perch",x:0,y:0,width:1,height:1,
      creatures:[{id:"saved-bird",kind:"bird",assetId:birdId,size:35,speed:1,perchOnly:true}]}],
      catalog:{["bird:"+birdId]:{id:birdId,name:"Perched bird",aspect:1,revision:1,layers:[]}}};
    let releaseAvatar;
    const avatarGate = new Promise(resolve => { releaseAvatar = resolve; });
    let releaseEntryArt;
    const entryArtGate = new Promise(resolve => { releaseEntryArt = resolve; });
    const scene={groundLevel:2,groundTheme:worldId==="swamp"?"swamp":worldId==="volcanic"?"volcanic":"haunted",
      assets:[{id:"fence-art",name:"Fence",kind:"decor",worldId,imageUrl:fence},
        {id:"tree-art",name:"Tall Tree",kind:"decor",worldId,imageUrl:tree},
        {id:"grass-art",name:"Walkable mat",kind:"decor",worldId,imageUrl:solid},
        {id:"room-art",name:"Shop",kind:"building",worldId,imageUrl:buildingArt,interiorImageUrl:room},...loadingArtwork],
      placements:[{...base,id:"fence",assetId:"fence-art",xPct:.56,yPct:.487,size:360},
        {...base,id:"tree",assetId:"tree-art",xPct:.64,yPct:.51,size:300},
        {...base,id:"mat",assetId:"grass-art",xPct:.46,yPct:.5,decorSurface:"ground",size:150},
        {...base,id:"building",kind:"building",assetId:"room-art",xPct:.5,yPct:.45,size:180},
        {...base,id:"water",kind:"terrain",effectType:"water_path",xPct:.5,yPct:.58,size:300},
        {...base,id:"light",kind:"effect",effectType:"lamp_light",xPct:.5,yPct:.54,size:70},
        ...Array.from({length:12},(_,i)=>({...base,id:"load-decor-"+i,assetId:loadingArtwork[i%10].id,decorSurface:"grass",
          xPct:.49+(i%4)*.007,yPct:.49+Math.floor(i/4)*.007,size:24})),
        ...Array.from({length:240},(_,i)=>({...base,id:"dense-decor-"+i,assetId:"grass-art",decorSurface:"grass",
          xPct:.27+(i%20)*.023,yPct:.12+Math.floor(i/20)*.024,size:30})),
        ...Array.from({length:150},(_,i)=>({...base,id:"dense-path-"+i,kind:"terrain",effectType:"dirt_path",
          xPct:.15+(i%15)*.045,yPct:.68+Math.floor(i/15)*.025,size:90}))],
      interiorItems:[],linkedPages:[],npcs:[]};
    scene.assets=scene.assets.map(asset=>asset.kind==="decor"
      ? {...asset,decorRoam:asset.id==="load-art-0"?decorRoam:null}:asset);
    await page.route("**/api/**",async route=>{
      const req=route.request(),path=new URL(req.url()).pathname;
      if(req.method()!=="GET")writes.push(path);
      if(path.startsWith("/api/scene-roam/decor-world/"))decorRoamRequests.push(path);
      if(path===`/api/scene-roam/artwork/bird/${birdId}/still`)
        return route.fulfill({contentType:"image/svg+xml",body:Buffer.from(art.split(",")[1],"base64")});
      if(path.startsWith("/api/media/91000000-")){
        managedRequests.push(path);
        const [source] = path.split("/world-v1/");
        const entry = managedArtwork.get(source);
        if(!entry)return route.fulfill({status:404});
        if(path!==source&&source===managedHat)return route.fulfill({status:503});
        return route.fulfill({contentType:"image/png",body:path===source?entry.original:entry.variant});
      }
      if(path.startsWith("/api/media/90000000-")){
        outstanding++;peakLoads=Math.max(peakLoads,outstanding);loadedRequests.push(path);
        await entryArtGate;
        await new Promise(resolve=>setTimeout(resolve,100));
        outstanding--;
        return route.fulfill({contentType:"image/svg+xml",body:Buffer.from(art.split(",")[1],"base64")});
      }
      if(path.endsWith("/exploration-combat"))return route.fulfill({json:{enemies:{},chests:[]}});
      if(path.endsWith("/exploration-bag")) return route.fulfill({json:malformedBag ? [{key:"coin",quantity:4}] : [{key:"coin",kind:"coin",assetId:"coin",quantity:4,name:"Coins",imageUrl:art}]});
      if(path==="/api/clearing/inventory")return route.fulfill({json:[{...armorItem,equipped:armorEquipped,eligibleForSale:!armorEquipped}]});
      if(path==="/api/clearing/loadout")return route.fulfill({json:armorLoadout()});
      if(path==="/api/clearing/loadout/equip"){assert.equal(req.postDataJSON().inventoryId,"armor-owned");armorEquipped=true;return route.fulfill({json:armorLoadout()});}
      if(path==="/api/clearing/loadout/unequip"){assert.equal(req.postDataJSON().slot,"armor");armorEquipped=false;return route.fulfill({json:armorLoadout()});}
      if(path==="/api/player-avatar"){await avatarGate;return route.fulfill({json:{created:true,equippedArmor:armorEquipped?[{inventoryId:"armor-owned",shopItemId:"armor-shop",slot:"armor",name:"Forest Armor",artwork:armorArtwork}]:[],base:{id:"base",name:"Masc",parts:width===390?uploadedParts:parts},equipped:[outfit,shoes,face,width===390?uploadedHair:hair,width===390?uploadedHat:hat],ownedClothing:[],unavailableEquipmentSlots:[],revision:1}});}
      if(path===`/api/worlds/${worldId}/player-scene`)return route.fulfill({json:scene});
      return route.fulfill({json:[]});
    });
    // First navigation also compiles the isolated Vite module graph.
    const deliveredScene=page.waitForResponse(r=>new URL(r.url()).pathname===`/api/worlds/${worldId}/player-scene`,{timeout:45000});
    // Cold fixture compilation shares the response deadline. Await both
    // promises so a failed navigation cannot hide its error behind a pending
    // response promise when the browser closes.
    await Promise.all([page.goto(`http://127.0.0.1:4293/world?world=${worldId}`, {
      waitUntil:"domcontentloaded", timeout:45000
    }), deliveredScene]);
    const actor=page.getByTestId("player-world-avatar"), rig=actor.getByTestId("player-character-renderer"), joy=page.getByTestId("floating-joystick");
    const loader = page.getByTestId(`new-world-loading-${worldId}`);
    await loader.waitFor({state:"visible"});
    await loader.getByTestId("world-loading-emblem").waitFor();
    // Allow the scene response to commit while the wardrobe/spawn remains
    // unresolved. No provisional world artwork or terrain should mount.
    await page.waitForTimeout(200);
    assert.equal(await page.getByTestId("player-new-world-art").count(),0);
    assert.equal(await page.getByTestId("pet-park-painterly-terrain").count(),0);
    assert.deepEqual(loadedRequests,[]);
    releaseAvatar();
    assert.equal(await loader.locator("img,canvas,video").count(),0,"the new loading screen must not load additional artwork");
    assert.ok(await loader.getByRole("heading",{level:1}).isVisible());
    await page.waitForFunction(()=>document.querySelector('[data-testid^="player-new-world-object-load-decor-"] img[data-world-artwork-status="loading"]'));
    assert.equal(await page.getByTestId("player-new-world-viewport").isVisible(), false,
      "the scene must stay hidden behind the loading cover while artwork is pending");
    assert.equal(await actor.isVisible(), false);
    const hudBacking=page.getByTestId("world-bottom-hud-backing");
    assert.equal(await hudBacking.count(),0,"the HUD backing waits for entry artwork");
    releaseEntryArt();
    await loader.waitFor({state:"hidden"});
    await actor.waitFor({state:"visible"});
    const entryDecodes=await page.evaluate(()=>window.sceneryEntryDecodes);
    assert.equal(Object.keys(entryDecodes.counts).length,10,"all ten distinct scenery sources decoded");
    assert.ok(Object.values(entryDecodes.counts).every(count=>count===1),"duplicate placements reuse entry decode");
    assert.ok(entryDecodes.peak>0&&entryDecodes.peak<=2,"entry limits concurrent DOM image decodes");
    assert.deepEqual(decorRoamRequests,[],"placed decor uses batched metadata, including empty records");
    const bird=page.getByTestId("player-new-world-object-load-decor-0").locator('[data-roam-creature="saved-bird"] img');
    await bird.waitFor({state:"attached"});
    assert.ok(await bird.evaluate(img=>img.complete&&img.naturalWidth>0),"the existing saved bird retains its artwork");
    await page.waitForFunction(()=>document.querySelectorAll('[data-testid="player-world-avatar"] [data-character-part]').length===8);
    assert.equal(await rig.locator("[data-clothing-part]").count(),8);
    await page.waitForFunction(()=>{
      const el=document.querySelector('[data-testid="player-world-avatar"]');
      const neck=parseFloat(el?.querySelector(".player-character-renderer__world-head")?.style.transformOrigin.split(" ")[1]||"0");
      const feet=Number(el?.dataset.worldFootAnchor||.94);
      return neck>27&&neck<31&&feet>.83&&feet<.87;
    });
    if(width===390){
      const head=rig.locator('[data-character-part="head"] img');
      assert.match(await head.getAttribute("src"),/^blob:/,"the prepared raster is visit-local");
      assert.equal(await head.evaluate(img=>img.naturalWidth),512,
        "walking uses a smaller actual raster, not a CSS resize of the original");
      assert.equal(await rig.locator('[data-clothing-key*="hat-owned"] .player-character-renderer__legacy-image').evaluate(img=>img.naturalWidth),1000,
        "failed variant keeps the original headwear visible");
      assert.equal(await rig.locator('[data-clothing-slot="hair_front"] img').evaluate(img=>img.naturalWidth),512,
        "uploaded clothing uses the same smaller raster");
      assert.ok(managedRequests.includes(managedHat+"/world-v1/512")&&managedRequests.includes(managedHat),
        "an unavailable variant requests the original instead");
      assert.ok(managedRequests.includes(managedRear+"/world-v1/512"),
        "the rear head is prepared before movement");
      assert.ok(!managedRequests.includes(managedHead)&&!managedRequests.includes(managedRear)&&!managedRequests.includes(managedHair),
        "successful variants never request full-size uploaded body rasters");
    }
    const idleScale=await rig.evaluate(el=>new DOMMatrix(getComputedStyle(el).transform).d);
    assert.ok(Math.abs(idleScale-.84)<.001,"world avatar is shorter even at rest");
    // The body head, front and back hair, face and legacy headwear must
    // all use the exact same inverse squash in both idle and walking poses.
    const idleHeadScales=await rig.locator(".player-character-renderer__world-head").evaluateAll(nodes=>
      nodes.map(node=>new DOMMatrix(getComputedStyle(node).transform).d));
    assert.equal(idleHeadScales.length,5);
    assert.ok(idleHeadScales.every(scale=>Math.abs(idleScale*scale-1)<.0001));
    assert.ok(await rig.locator(".player-character-renderer__world-head [data-character-motion-part]").evaluateAll(nodes=>
      nodes.every(node=>getComputedStyle(node).animationName==="none")), "world head attachments do not sway independently at rest");
    await hudBacking.waitFor({state:"visible"});
    const hud=await hudBacking.evaluate(el=>{
      const r=el.getBoundingClientRect(), world=el.closest('[data-testid="player-new-world"]');
      const w=world.getBoundingClientRect(), bag=world.querySelector('[aria-label="World bag"]');
      const armor=world.querySelector('[data-testid="world-armor-button"]');
      const attack=world.querySelector('[data-testid="world-attack-button"]');
      const armorRect=armor.getBoundingClientRect(), b=bag.getBoundingClientRect(), bagHit=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
      const viewport=world.querySelector('[data-testid="player-new-world-viewport"]');
      const groundHit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
      const css=getComputedStyle(el);
      return {fits:r.left===w.left&&r.right===w.right&&r.bottom===w.bottom,
        coversBag:r.top<=b.top&&r.bottom>=b.bottom,
        decorative:el.getAttribute("aria-hidden")==="true"&&css.pointerEvents==="none",
        translucent:css.backgroundImage.includes("rgba"),
        fades:(css.backgroundImage.includes("rgba(0, 0, 0, 0)")||css.backgroundImage.includes("transparent"))&&parseFloat(css.borderTopWidth)===0,
        armorLeftOfBag:armorRect.right<b.left&&b.width>=44&&b.width===armorRect.width,
        toolbarAligned:Math.abs(armorRect.y-b.y)<1&&Math.abs(armorRect.bottom-b.bottom)<1&&Math.abs(w.bottom-b.bottom-7)<1,
        attackAboveToolbar:attack.getBoundingClientRect().bottom<=r.top+2,
        outlineOnly:parseFloat(getComputedStyle(armor).borderWidth)===0&&[armor,bag].every(button=>getComputedStyle(button.querySelector("img")).filter.includes("drop-shadow")),
        bagHit:bag===bagHit||bag.contains(bagHit),groundHit:viewport===groundHit||viewport.contains(groundHit)};
    });
    assert.ok(Object.values(hud).every(Boolean),"the bottom bar backs the bag and preserves world input: "+JSON.stringify(hud));
    await page.getByRole("button",{name:"World bag",exact:true}).tap();
    const bag=page.getByRole("dialog",{name:"World bag"});
    await bag.waitFor({state:"visible"});
    if (malformedBag) {
      const retry=bag.getByRole("button",{name:"Retry loading rewards"});
      await retry.waitFor({state:"visible"});
      assert.ok(await actor.isVisible(),"malformed bag data cannot crash the scene");
      malformedBag=false;
      await retry.tap();
    }
    await bag.getByText("Coins",{exact:true}).waitFor({state:"visible"});
    assert.equal(await bag.getByText("×4",{exact:true}).count(),0);
    assert.match(await bag.getByRole("button",{name:"Drag Coins",exact:true}).getAttribute("aria-description"),/Quantity 4/);
    assert.equal(await bag.getByRole("switch",{name:"Trail"}).count(),0);
    assert.equal(await page.getByTestId("world-reward-follower").count(),0);
    await bag.getByRole("button",{name:"Close world bag",exact:true}).tap();
    await bag.waitFor({state:"hidden"});
    if(width===390){
      await page.getByTestId("world-armor-button").tap();
      const armorDialog=page.getByRole("dialog",{name:"Armor",exact:true});
      await armorDialog.getByTestId("armor-avatar-preview").waitFor({state:"visible"});
      await armorDialog.getByRole("button",{name:"Equip armor",exact:true}).tap();
      await armorDialog.getByRole("button",{name:/Forest Armor/}).tap();
      await armorDialog.locator('[data-armor-slot="armor"]').waitFor({state:"visible"});
      await rig.locator('[data-armor-slot="armor"]').waitFor({state:"visible"});
      await armorDialog.getByRole("button",{name:"Equip armor",exact:true}).tap();
      await armorDialog.getByRole("button",{name:"Unequip current item"}).tap();
      await rig.locator('[data-armor-slot="armor"]').waitFor({state:"detached"});
      await armorDialog.getByRole("button",{name:"Close",exact:true}).tap();
      await armorDialog.waitFor({state:"hidden"});
      assert.deepEqual(writes.splice(0),["/api/clearing/loadout/equip","/api/clearing/loadout/unequip"],"armor changes only the existing owned loadout");
      // Keep fitted armor equipped for the directional artwork regression.
      await page.getByTestId("world-armor-button").tap();
      await armorDialog.getByRole("button",{name:"Equip armor",exact:true}).tap();
      await armorDialog.getByRole("button",{name:/Forest Armor/}).tap();
      await rig.locator('[data-armor-slot="armor"]').waitFor({state:"visible"});
      assert.equal(await rig.locator('[data-armor-slot="armor"] img').getAttribute("src"),art);
      await armorDialog.getByRole("button",{name:"Close",exact:true}).tap();
      await armorDialog.waitFor({state:"hidden"});
      assert.deepEqual(writes.splice(0),["/api/clearing/loadout/equip"]);
    }
    const position=()=>page.evaluate(()=>{
      const a=document.querySelector('[data-testid="player-world-avatar"]').getBoundingClientRect();
      const w=document.querySelector('[data-testid="player-new-world-art"]').getBoundingClientRect();
      return {x:(a.x+a.width/2-w.x)/w.width,y:(a.y+a.height*Number(document.querySelector('[data-testid="player-world-avatar"]').dataset.worldFootAnchor||.94)-w.y)/w.height,panX:w.x,panY:w.y};
    });
    const cdp=webkitInput ? null : await context.newCDPSession(page);
    const x=Math.round(width*.20),y=Math.round(height*.72);
    const touch=(type,points)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:points});
    const tapAt=async(tx,ty)=>{
      await touch("touchStart",[{x:tx,y:ty,id:1}]);
      await touch("touchEnd",[]);
    };
    const showJoystick=async(tx=x,ty=y)=>{
      assert.equal(await joy.isVisible(),false,"joystick is hidden before a new press");
      await touch("touchStart",[{x:tx,y:ty,id:1}]);
      await joy.waitFor({state:"visible"});
      assert.equal(await page.getByRole("dialog").count(),0,"holding ground must not open a scene action");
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
    const hiddenJoystick=async()=>joy.waitFor({state:"hidden"});
    const sameFeet=(a,b,message)=>{assert.ok(Math.abs(a.x-b.x)<.0001&&Math.abs(a.y-b.y)<.0001,message);};
    const start=async(dx,dy,tx=x,ty=y)=>{
      await showJoystick(tx,ty);
      await touch("touchMove",[{x:tx+dx,y:ty+dy,id:1}]);
      assert.equal(await joy.getAttribute("data-world-theme"),worldId);
    };
    await page.waitForFunction(()=>document.querySelector('[data-testid="player-new-world-object-fence"] img')?.naturalWidth>0);
    await page.waitForFunction(()=>{
      const images=[...document.querySelectorAll('[data-testid^="player-new-world-object-load-decor-"] img[data-world-artwork-status]')];
      return images.length===12&&images.every(img=>img.naturalWidth>0);
    });
    assert.ok(peakLoads>0&&peakLoads<=4,"nearby scenery limits simultaneous distinct image requests: "+peakLoads);
    assert.equal(new Set(loadedRequests).size,10,"every unique nearby asset eventually loads");
    assert.ok(loadedRequests.every(path=>path.includes("/world-v1/")),"uploaded artwork uses responsive derivatives, not full-size sources");
    assert.deepEqual(decorRoamRequests,[],"no per-decoration metadata requests while exploring");
    assert.equal(await page.locator('button[data-world-static-art]').count(),0,"ordinary scenery is not a disabled tap target");
    console.log("scenery load peak",width,height,peakLoads);
    // The same real world page runs on WebKit, where Playwright provides
    // native touchscreen taps but no multi-touch drag CDP API. Exercise
    // pointer ownership even when setPointerCapture is unavailable, using
    // DOM pointer samples, and verify a real native touch action separately.
    const openGround = await findEmptyPoint();
    assert.ok(openGround,"open ground for responsive joystick regression");
    assert.equal(await page.locator('#game-viewport-page [data-testid="player-new-world-viewport"]').count(),1);
    assert.equal(await page.evaluate(({x,y}) => !!document.elementFromPoint(x,y)?.closest('[data-testid="player-new-world-viewport"]'),openGround),true,"open ground owns native hit testing even inside passive gameplay host");
    const synthetic = async (type,id,point=openGround,outside=false,primary=true) => page.evaluate(({type,id,point,outside,primary})=>{
      const target=outside?document.body:document.elementFromPoint(point.x,point.y);
      target.dispatchEvent(new PointerEvent(type,{pointerId:id,pointerType:"touch",isPrimary:primary,
        clientX:point.x,clientY:point.y,button:0,buttons:type==="pointerup"||type==="pointercancel"?0:1,bubbles:true,cancelable:true}));
      const control=document.querySelector('[data-testid="floating-joystick"]');
      return !!control && getComputedStyle(control).display!=="none";
    },{type,id,point,outside,primary});
    const beforeResize=await position();
    assert.equal(await synthetic("pointerdown",71),true,"open ground opens joystick in the pointerdown handler, without a React commit or hold timer");
    await page.evaluate(()=>{document.getElementById("stage-fixture").style.bottom="22px";});
    await page.waitForFunction(h=>document.querySelector('[data-testid="player-new-world-viewport"]').getBoundingClientRect().height<h-10,height);
    await page.waitForTimeout(160);
    assert.equal(await joy.isVisible(),true,"mobile toolbar-sized resize cannot cancel an active joystick");
    sameFeet(await position(),beforeResize,"stationary touch does not move on resize");
    // Capture cannot be granted to a synthetic pointer. Release outside the
    // viewport must still reach the sole owner even with no React event.
    assert.equal(await synthetic("pointerup",71,openGround,true),false,"window release clears uncaptured touch");
    await page.evaluate(()=>{document.getElementById("stage-fixture").style.bottom="0px";});
    await page.waitForFunction(h=>Math.abs(document.querySelector('[data-testid="player-new-world-viewport"]').getBoundingClientRect().height-h)<1,height);
    await page.waitForTimeout(120);
    for(let i=0;i<8;i++){
      // iOS can mark a new viewport touch non-primary when another finger
      // is touching a HUD/control elsewhere. The first tracked ID owns it.
      assert.equal(await synthetic("pointerdown",80+i,openGround,false,i%2===0),true);
      assert.equal(await synthetic(i%2?"pointercancel":"pointerup",80+i,openGround,true),false);
    }
    // A missing primary release cannot keep the old controller reservation.
    assert.equal(await synthetic("pointerdown",95),true);
    assert.equal(await synthetic("pointerdown",96),true);
    assert.equal(await synthetic("pointerup",96,openGround,true),false);
    if(webkitInput){
      if(width===390){
        // Safari's image pipeline must also use the already prepared copies
        // on both sides of a turn, including the fallback garment.
        const frontSrc=await rig.locator('[data-character-part="head"] img').getAttribute("src");
        const before=managedRequests.length;
        await page.evaluate(()=>{
          window.avatarMissingFrames=0;window.avatarTurnMonitor=true;
          const observe=()=>{
            if(!window.avatarTurnMonitor)return;
            const root=document.querySelector('[data-testid="player-world-avatar"] [data-testid="player-character-renderer"]');
            if(root&&[...root.querySelectorAll('[data-character-part] img, [data-clothing-key] img')].some(img=>!img.complete||!img.naturalWidth))window.avatarMissingFrames++;
            requestAnimationFrame(observe);
          };
          requestAnimationFrame(observe);
        });
        await synthetic("pointerdown",98);
        await synthetic("pointermove",98,{x:openGround.x,y:openGround.y-30},true);
        await page.waitForFunction(()=>document.querySelector('[data-testid="player-world-avatar"] [data-rear-facing="true"]'));
        assert.equal(await rig.locator('[data-character-part="head"] img').evaluate(img=>img.naturalWidth),512);
        await synthetic("pointerup",98,openGround,true);
        await page.waitForFunction(()=>document.querySelector('[data-testid="player-world-avatar"] [data-character-motion="idle"]'));
        assert.equal(await rig.locator('[data-character-part="head"] img').getAttribute("src"),frontSrc);
        assert.equal(managedRequests.length,before,"WebKit turns reuse the visit-local rasters");
        assert.equal(await page.evaluate(()=>{window.avatarTurnMonitor=false;return window.avatarMissingFrames;}),0,"WebKit never unloads a sprite during a direction change");
      }
      const initial=await position();
      assert.equal(await synthetic("pointerdown",97),true);
      // A browser can transfer capture during a held touch. Its notification
      // must not end the gesture; window samples still own movement.
      await page.evaluate(point=>{
        const surface=document.querySelector('[data-testid="player-new-world-viewport"]');
        surface.dispatchEvent(new PointerEvent("lostpointercapture",{pointerId:97,pointerType:"touch",isPrimary:true,
          clientX:point.x,clientY:point.y,button:0,buttons:1,bubbles:true}));
      },openGround);
      assert.equal(await joy.isVisible(),true,"WebKit capture-loss notification cannot hide held joystick");
      // Deflection from open ground should work without waiting for a hold.
      await synthetic("pointermove",97,{x:openGround.x-9,y:openGround.y},true);
      await page.waitForFunction(before=>{
        const a=document.querySelector('[data-testid="player-world-avatar"]').getBoundingClientRect();
        const w=document.querySelector('[data-testid="player-new-world-art"]').getBoundingClientRect();
        return (a.x+a.width/2-w.x)/w.width<before-.001;
      },initial.x);
      await synthetic("pointercancel",97,openGround,true);
      await hiddenJoystick();
      const stopped=await position();
      await page.waitForTimeout(100);
      sameFeet(await position(),stopped,"movement stops on a window cancellation");
      // WebKit also supports actual browser mouse capture, unlike its
      // synthetic touch drags. Release real capture during a held drag.
      await page.evaluate(()=>{
        const surface=document.querySelector('[data-testid="player-new-world-viewport"]');
        surface.addEventListener("pointerdown",event=>{window.testNativeWalkPointer=event.pointerId;},{once:true,capture:true});
      });
      await page.mouse.move(openGround.x,openGround.y);
      await page.mouse.down();
      await joy.waitFor({state:"visible"});
      // Deliver the first move so WebKit activates pending capture. Keep
      // the stick neutral until after release of capture.
      await page.mouse.move(openGround.x-1,openGround.y);
      assert.equal(await page.evaluate(()=>{
        const surface=document.querySelector('[data-testid="player-new-world-viewport"]');
        const id=window.testNativeWalkPointer;
        if(!surface.hasPointerCapture(id)) return false;
        surface.releasePointerCapture(id);
        return true;
      }),true,"WebKit granted real mouse pointer capture");
      const beforeMouse=await position();
      await page.mouse.move(openGround.x-40,openGround.y);
      await page.waitForFunction(before=>{
        const a=document.querySelector('[data-testid="player-world-avatar"]').getBoundingClientRect();
        const w=document.querySelector('[data-testid="player-new-world-art"]').getBoundingClientRect();
        return (a.x+a.width/2-w.x)/w.width<before-.002;
      },beforeMouse.x);
      assert.equal(await joy.isVisible(),true,"WebKit real capture loss does not end a held drag");
      await page.mouse.up();
      await hiddenJoystick();
      // A browser-delivered tap still resolves a real interactive building.
      await page.getByTestId("player-new-world-object-building").tap();
      await page.getByTestId("player-new-world-building").waitFor({state:"visible"});
      assert.equal(await hudBacking.count(),0,"the outdoor HUD backing stays out of building interiors");
      assert.equal(await actor.count(),0);
      await page.getByRole("button",{name:"Leave building"}).tap();
      await actor.waitFor({state:"visible"});
      assert.equal(await joy.isVisible(),false);
      assert.deepEqual(errors,[]);
      assert.deepEqual(writes,[]);
      console.log("PASS WebKit world touch ownership, viewport resize, uncaptured release, repeated press, drag and actual native building tap",width,height,worldId);
      await context.close();
      continue;
    }

    // Native capture can be transferred or released while a finger is still
    // physically down. A capture notification alone is not a touch release.
    await page.evaluate(()=>{
      const viewport=document.querySelector('[data-testid="player-new-world-viewport"]');
      viewport.addEventListener("pointerdown",event=>{window.testNativeWalkPointer=event.pointerId;},{once:true,capture:true});
    });
    await showJoystick(openGround.x,openGround.y);
    await touch("touchMove",[{x:openGround.x-8,y:openGround.y,id:1}]);
    assert.equal(await page.evaluate(()=>{
      const viewport=document.querySelector('[data-testid="player-new-world-viewport"]');
      const id=window.testNativeWalkPointer;
      if(!viewport.hasPointerCapture(id)) return false;
      viewport.releasePointerCapture(id);
      return true;
    }),true,"the browser granted actual pointer capture");
    const beforeCaptureLoss=await position();
    await touch("touchMove",[{x:openGround.x-40,y:openGround.y,id:1}]);
    await page.waitForTimeout(180);
    assert.equal(await joy.isVisible(),true,"capture loss while the finger is down cannot stop the joystick");
    assert.ok((await position()).x<beforeCaptureLoss.x-.002,"movement continues after native capture loss");
    await touch("touchEnd",[]);
    await hiddenJoystick();
    const afterCaptureLoss=await position();
    await showJoystick(openGround.x,openGround.y);
    sameFeet(await position(),afterCaptureLoss,"the next touch starts neutral, without runaway movement");
    await touch("touchEnd",[]);
    await hiddenJoystick();
    await page.reload();
    await actor.waitFor({state:"visible"});
    await page.waitForFunction(()=>document.querySelectorAll('[data-testid="player-world-avatar"] [data-character-part]').length===8);
    await page.waitForFunction(()=>{
      const images=[...document.querySelectorAll('[data-testid^="player-new-world-object-load-decor-"] img[data-world-artwork-status]')];
      return images.length===12&&images.every(img=>img.naturalWidth>0);
    });

    // Two-finger gestures and wheel scrolling must leave the fixed player
    // camera scale and its terrain/mask alignment unchanged, even in a dense scene.
    const cameraSample=()=>page.evaluate(()=>{
      const art=document.querySelector('[data-testid="player-new-world-art"]');
      const terrain=document.querySelector('[data-testid="pet-park-painterly-terrain"]').parentElement;
      const mask=document.querySelector('[data-testid="home-outdoor-darkness-layer"]');
      const box=art.getBoundingClientRect(), t=terrain.getBoundingClientRect(), m=mask.getBoundingClientRect();
      const baseWidth=parseFloat(art.style.width), baseHeight=parseFloat(art.style.height);
      const ratio=box.width/baseWidth;
      const viewBox={x:Number(mask.dataset.maskX),y:Number(mask.dataset.maskY)};
      return { width:box.width,height:box.height,baseWidth,ratio,x:box.x,y:box.y,
        commits:window.worldSceneCommits,terrainCovered:t.left<=1&&t.top<=1&&t.right>=innerWidth-1&&t.bottom>=innerHeight-1,
        maskAligned:Math.abs(m.x-(box.x+viewBox.x*ratio))<1&&Math.abs(m.y-(box.y+viewBox.y*ratio))<1,
        maskCovered:m.left<=1&&m.top<=1&&m.right>=innerWidth-1&&m.bottom>=innerHeight-1,
        heightRatio:box.height/baseHeight };
    });
    // Image load is earlier than the scene's batched mask-depth commits.
    // Start the measurement after those startup commits have settled.
    await page.waitForFunction(()=>{
      const now=performance.now();
      if(window.walkSmokeQuiet?.commits!==window.worldSceneCommits){
        window.walkSmokeQuiet={commits:window.worldSceneCommits,since:now};
      }
      return now-window.walkSmokeQuiet.since>=450;
    });
    const zoomStart=await cameraSample();
    const centerX=Math.round(width/2),centerY=Math.round(height/2);
    const near=Math.round(width*.14),far=Math.round(width*.22);
    const pair=distance=>[{x:centerX-Math.round(distance),y:centerY,id:1},{x:centerX+Math.round(distance),y:centerY,id:2}];
    await touch("touchStart",pair(near));
    for(let i=1;i<=20;i++) await touch("touchMove",pair(near+(far-near)*i/20));
    await page.waitForTimeout(100);
    const assertFixedCamera=(sample,label)=>{
      for(const key of ["width","height","baseWidth","x","y"])
        assert.ok(Math.abs(sample[key]-zoomStart[key])<1,label+": "+key+" remains fixed");
      assert.ok(Math.abs(sample.ratio-1)<.001&&Math.abs(sample.heightRatio-1)<.001,label+": no scale preview");
      assert.ok(sample.terrainCovered&&sample.maskCovered&&sample.maskAligned,label+": terrain and lamp mask remain aligned");
    };
    assertFixedCamera(await cameraSample(),"pinch in");
    await touch("touchEnd",[]);
    await touch("touchStart",pair(far));
    for(let i=1;i<=20;i++) await touch("touchMove",pair(far+(near-far)*i/20));
    assertFixedCamera(await cameraSample(),"pinch out");
    await touch("touchEnd",[]);
    await page.mouse.move(centerX,centerY);
    await page.mouse.wheel(0,-400);
    await page.mouse.wheel(0,400);
    await page.waitForTimeout(300);
    const locked=await cameraSample();
    assertFixedCamera(locked,"wheel and release");
    assert.ok(locked.commits-zoomStart.commits<=3,"disabled zoom cannot rebuild the scene");
    assert.equal(await joy.isVisible(),false,"pinch cannot toggle the joystick");
    let initial=await position();
    assert.equal(await joy.isVisible(),false,"joystick starts hidden");
    await tapAt(x,y);
    await tapAt(x,y);
    assert.equal(await joy.isVisible(),false,"even two quick taps do not toggle walking");
    assert.equal(await page.getByTestId("player-new-world-viewport").getAttribute("data-gameplay-touch-gesture"),"true");
    await showJoystick();
    sameFeet(await position(),initial,"stationary hold opens joystick without walking");
    const neutral=await joy.evaluate(el=>{
      const thumb=el.querySelector('[data-testid="joystick-thumb"]').getBoundingClientRect();
      const base=el.querySelector('[data-testid="joystick-base"]').getBoundingClientRect();
      return Math.hypot(thumb.x+thumb.width/2-base.x-base.width/2,thumb.y+thumb.height/2-base.y-base.height/2);
    });
    assert.ok(neutral<1,"joystick starts centered");
    await touch("touchEnd",[]);await hiddenJoystick();
    assert.deepEqual(await position(),initial,"a hold without deflection cannot pan the camera");
    // A small deflection during the hold must start walking when the hold
    // matures even when Safari delivers no further pointermove events.
    await touch("touchStart",[{x,y,id:1}]);
    await touch("touchMove",[{x:x-10,y,id:1}]);
    await joy.waitFor({state:"visible"});
    await page.waitForFunction(before=>{
      const a=document.querySelector('[data-testid="player-world-avatar"]').getBoundingClientRect();
      const w=document.querySelector('[data-testid="player-new-world-art"]').getBoundingClientRect();
      return (a.x+a.width/2-w.x)/w.width<before-.001;
    },initial.x);
    await page.waitForFunction(()=>new DOMMatrix(getComputedStyle(document.querySelector('.player-character-renderer__world-head')).transform).b<0);
    await touch("touchEnd",[]);await hiddenJoystick();
    initial=await position();
    // Two-finger translation with unchanged distance cannot drag the camera.
    await touch("touchStart",pair(near));
    await touch("touchMove",pair(near).map(p=>({...p,x:p.x+24,y:p.y+16})));
    await touch("touchEnd",[]);
    await page.waitForTimeout(100);
    const translated=await position();
    sameFeet(translated,initial,"pinch never walks");
    assert.ok(Math.abs(translated.panX-initial.panX)<2 && Math.abs(translated.panY-initial.panY)<2,"parallel fingers cannot pan");
    // Holding an interactive building must not accidentally open it.
    const padded=await page.getByTestId("player-new-world-object-building").boundingBox();
    await showJoystick(Math.round(padded.x+padded.width/2),Math.round(padded.y+padded.height/2));
    await touch("touchEnd",[]);await hiddenJoystick();
    assert.equal(await page.getByTestId("player-new-world-building").count(),0);
    // Trace actual actor writes and React root commits while walking through
    // a 390-placement scene. Continuous motion must not rebuild the scene.
    await page.evaluate(()=>{
      window.actorMotionSamples=0;
      window.actorMotionObserver=new MutationObserver(records=>window.actorMotionSamples++);
      window.actorMotionObserver.observe(document.querySelector('[data-testid="player-world-avatar"]'),{attributes:true,attributeFilter:["style"]});
      window.motionStartCommits=window.worldSceneCommits;
      // Read actor feet and artwork from the SAME displayed frame. A stale
      // render-anchor handoff used to let the avatar advance while scenery
      // paused, then catch up. The center should not oscillate on level ground.
      window.cameraMotionFrames=[];
      window.recordCameraMotion=true;
      const sampleCamera=()=>{
        if(!window.recordCameraMotion)return;
        const art=document.querySelector('[data-testid="player-new-world-art"]');
        const actor=document.querySelector('[data-testid="player-world-avatar"]');
        if(art&&actor){
          const w=art.getBoundingClientRect(),a=actor.getBoundingClientRect();
          window.cameraMotionFrames.push({pan:w.x,center:a.x+a.width/2});
        }
        requestAnimationFrame(sampleCamera);
      };
      requestAnimationFrame(sampleCamera);
    });
    await start(45,0);
    await page.waitForFunction(()=>document.querySelector('[data-testid="player-world-avatar"] [data-character-motion="walk"]'));
    // Legs, feet and clothes share a hip-anchored scale and inward shear.
    // Front-facing limbs must never spread sideways or animate independently.
    const gait=await rig.evaluate(async el=>{
      const frames=[];
      for(let i=0;i<32;i++){
        await new Promise(requestAnimationFrame);
        const pose=Object.fromEntries([...el.querySelectorAll("[data-character-part],[data-clothing-part]")].map(part=>[
          (part.hasAttribute("data-character-part")?"body-":"clothing-")+(part.dataset.characterPart||part.dataset.clothingPart),
          (()=>{const layer=part.closest("[data-world-gait-side]");
            const transform=layer?getComputedStyle(layer).transform:"none";
            const matrix=new DOMMatrix(transform==="none"?undefined:transform);
            return [matrix.a,matrix.d,matrix.e,matrix.f,matrix.c,layer?getComputedStyle(layer).transformOrigin:"none"].join("|");
          })()
        ]));
        const headMatrices=[...el.querySelectorAll(".player-character-renderer__world-head")].map(node=>new DOMMatrix(getComputedStyle(node).transform));
        const scale=new DOMMatrix(getComputedStyle(el).transform).d;
        const headScales=headMatrices.map(matrix=>Math.hypot(matrix.c, matrix.d*scale));
        const headLayers=[...el.querySelectorAll(".player-character-renderer__world-head")];
        // clientHeight rounds to whole CSS pixels, becoming inaccurate after
        // zooming a small avatar. Compare authored percentages and the actual
        // computed subpixel origins independently.
        const rigHeight=parseFloat(getComputedStyle(el).height);
        const headOrigins=headLayers.map(node=>parseFloat(getComputedStyle(node).transformOrigin.split(" ")[1]));
        const authoredNecks=headLayers.map(node=>parseFloat(node.style.transformOrigin.split(" ")[1])/100);
        const feetOrigin=Number(el.parentElement.dataset.worldFootAnchor||.94);
        const headShifts=headMatrices.map((matrix,i)=>(feetOrigin-authoredNecks[i])*(1-scale)+scale*matrix.f/rigHeight);
        const headLean=Math.atan2(headMatrices[0].b*scale,headMatrices[0].a)*180/Math.PI;
        const headTransforms=headLayers.map(node=>getComputedStyle(node).transform);
        const headPivots=headLayers.map(node=>getComputedStyle(node).transformOrigin);
        const headTranslations=headLayers.map(node=>getComputedStyle(node).translate);
        frames.push({pose,scale,headScales,headShifts,headOrigins,authoredNecks,rigHeight,feetOrigin,headLean,headTransforms,headPivots,headTranslations});
      }
      return frames;
    });
    assert.ok(new Set(gait.map(f=>f.pose["body-left_leg"])).size>3,"a visible step changes with movement");
    assert.ok(gait.some(f=>Number(f.pose["body-left_leg"].split("|")[1])<.95),"one leg visibly shortens");
    assert.ok(gait.every(f=>["body-left_leg","body-right_leg"].every(key=>Number(f.pose[key].split("|")[1])>=.8699)),"steps no longer over-shorten the legs");
    for(const frame of gait){
      assert.ok(frame.headScales.length===5 && frame.headScales.every(scale=>Math.abs(scale-1)<.0001),"head, face, hair and headwear retain natural proportions during each step");
      assert.ok(frame.authoredNecks.every(neck=>neck>.27&&neck<.31&&neck===frame.authoredNecks[0]),
        "head and clothing share the actual cropped head neck, not the fixed 45% pivot: "+JSON.stringify(frame));
      assert.ok(frame.headOrigins.every((origin,i)=>Math.abs(origin-frame.authoredNecks[i]*frame.rigHeight)<.025
          &&Math.abs(origin-frame.headOrigins[0])<.025),
        "computed neck pivots resolve to the same subpixel position: "+JSON.stringify(frame));
      assert.ok(frame.headShifts.every(shift=>Math.abs(shift-(frame.feetOrigin-frame.authoredNecks[0])*(1-frame.scale))<.0001),
        "every head-attached layer follows the compressed torso neck throughout each step");
      assert.ok(frame.scale>=.8399&&frame.scale<=.9201,"both steps rise from the same resting height");
      assert.ok(frame.headTransforms.every(value=>value===frame.headTransforms[0])&&frame.headPivots.every(value=>value===frame.headPivots[0]),
        "every head attachment has the exact same transform and joint");
      assert.ok(frame.headTranslations.every(value=>value==="none"),"face, hair and head never slide independently");
      assert.ok(Math.abs(frame.headLean)<=.651,"lean remains below one degree");
      assert.ok(frame.feetOrigin>.83&&frame.feetOrigin<.87,"real visible foot bottom anchors the actor, not padded 94%");
      assert.ok(["left","right"].some(side=>Number(frame.pose["body-"+side+"_leg"].split("|")[1])===1),"one leg remains at full length");
      for(const side of ["left","right"]) {
        assert.equal(frame.pose["body-"+side+"_leg"],frame.pose["body-"+side+"_foot"],"leg and foot share a hip pivot");
        for(const part of ["leg","foot"]){
          const pose=frame.pose["body-"+side+"_"+part];
          assert.equal(pose,frame.pose["clothing-"+side+"_"+part],"clothing follows the corresponding body motion");
          const [x,y,tx,ty,shear]=pose.split("|").map(Number);
          assert.equal(x,1,"no horizontal distortion");
          assert.equal(tx,0,"no legs spreading");
          assert.equal(ty,0,"no detached foot translation");
          assert.ok(y>=.799&&y<=1,"gentle shortening only");
          assert.ok(side==="left"?shear>=-.000001 && shear<=.056:shear<=.000001&&shear>=-.056,"lifted foot moves toward center with mirrored shear");
          if(y===1)assert.ok(Math.abs(shear)<.000001,"planted foot does not shear");
        }
      }
    }
    assert.ok(gait.some(f=>Number(f.pose["body-left_leg"].split("|")[4])>.01),"lifted left foot visibly angles inward");
    assert.ok(Math.max(...gait.map(f=>f.scale))-Math.min(...gait.map(f=>f.scale))>.04,"body height visibly changes with footfalls");
    assert.ok(gait.some(f=>f.headLean>0),"the complete head leans slightly right while walking right");
    // Rightward walking stops at the opaque fence, not at the viewport edge.
    await page.waitForFunction(()=>{
      const a=document.querySelector('[data-testid="player-world-avatar"]').getBoundingClientRect(), w=document.querySelector('[data-testid="player-new-world-art"]').getBoundingClientRect();
      return (a.x+a.width/2-w.x)/w.width>.534;
    });
    await page.waitForTimeout(350);
    assert.equal(await page.getByTestId("world-reward-follower").count(),0,"world inventory never follows the actor");
    const perf=await page.evaluate(()=>{
      window.actorMotionObserver.disconnect();
      window.recordCameraMotion=false;
      const frames=window.cameraMotionFrames;
      const maxCenterDrift=Math.max(...frames.map(f=>Math.abs(f.center-frames[0].center)));
      const maxReverse=Math.max(0,...frames.slice(1).map((f,i)=>f.pan-frames[i].pan));
      return {samples:window.actorMotionSamples,commits:window.worldSceneCommits-window.motionStartCommits,maxCenterDrift,maxReverse};
    });
    assert.ok(perf.samples>10,JSON.stringify(perf));
    assert.ok(perf.maxCenterDrift<2 && perf.maxReverse<1,"camera and actor stay aligned while moving right: "+JSON.stringify(perf));
    assert.ok(perf.commits<perf.samples/2+5,"continuous walking must not rerender the full scene on every sample: "+JSON.stringify(perf));
    console.log("world motion/React commit counts",width,height,perf);
    const blocked=await position();
    assert.ok(blocked.x>initial.x+.03 && blocked.x<=.539,`opaque fence stops actor: ${JSON.stringify(blocked)}`);
    await touch("touchEnd",[]);
    await hiddenJoystick();
    await page.waitForFunction(()=>document.querySelector('[data-testid="player-world-avatar"] [data-character-motion="idle"]'));
    assert.equal(await page.getByTestId("player-new-world-building").count(),0);
    const stopped=await position();
    await page.waitForTimeout(150);
    assert.deepEqual(await position(),stopped,"release immediately stops walking and camera");
    // Release and immediately start the next stationary hold without any
    // intervening artificial settle delay, even in the dense scene.
    for(let i=0;i<3;i++){
      await showJoystick();
      await touch("touchEnd",[]);
      await hiddenJoystick();
    }
    sameFeet(await position(),stopped,"repeated joystick reopen leaves feet still");
    // A padded barrier blocks its ground edge. Walk around
    // its upper edge, then try to enter the artwork from behind.
    const waitFeet = (axis, direction, threshold)=>page.waitForFunction(({axis,direction,threshold})=>{
      const a=document.querySelector('[data-testid="player-world-avatar"]').getBoundingClientRect();
      const w=document.querySelector('[data-testid="player-new-world-art"]').getBoundingClientRect();
      const p=axis==="x"?(a.x+a.width/2-w.x)/w.width:(a.y+a.height*Number(document.querySelector('[data-testid="player-world-avatar"]').dataset.worldFootAnchor||.94)-w.y)/w.height;
      return direction==="above"?p>threshold:p<threshold;
    },{axis,direction,threshold});
    const frontSrc=await rig.locator('[data-character-part="head"] img').getAttribute("src");
    const requestsBeforeTurn=managedRequests.length;
    await page.evaluate(()=>{
      window.avatarMissingFrames=0;
      window.avatarTurnMonitor=true;
      const observe=()=>{
        if(!window.avatarTurnMonitor)return;
        const rig=document.querySelector('[data-testid="player-world-avatar"] [data-testid="player-character-renderer"]');
        if(rig&&[...rig.querySelectorAll('[data-character-part] img, [data-clothing-key] img')].some(img=>!img.complete||img.naturalWidth===0)) window.avatarMissingFrames++;
        requestAnimationFrame(observe);
      };
      requestAnimationFrame(observe);
    });
    await start(0,-45);
    await page.waitForFunction(()=>document.querySelector('[data-testid="player-world-avatar"] [data-rear-facing="true"]'));
    const rearImg=rig.locator('[data-character-part="head"] img');
    if(width===390){
      assert.match(await rearImg.getAttribute("src"),/^blob:/);
      assert.equal(await rearImg.evaluate(img=>img.naturalWidth),512,"rear uploaded head uses the prepared small raster");
    }else assert.equal(await rearImg.getAttribute("src"),rearHead,"rear head is already decoded when the rig changes facing");
    assert.equal(await rig.locator('[data-clothing-slot="face_open_eyes"]').count(),0,"face is hidden while walking away");
    assert.equal(await rig.locator('[data-clothing-slot="hair_front"]').count(),0,"front-only hair is hidden");
    assert.equal(await rig.locator('[data-clothing-slot="hair_back"]').count(),1,"back hair remains visible");
    assert.ok(await rig.locator('[data-clothing-slot="hair_back"]').evaluate(el=>Number(getComputedStyle(el.closest(".player-character-renderer__world-head")).zIndex))>0,"back hair is in front of the head from behind");
    assert.equal(await rig.locator('[data-clothing-part="right_leg"] img').getAttribute("src"),rearPants);
    if(width===390) assert.equal(await rig.locator('[data-armor-slot="armor"] img').getAttribute("src"),rearArmor,"equipped armor uses its rear artwork");
    await waitFeet("y","below",.470);
    await touch("touchEnd",[]);
    await hiddenJoystick();
    await rig.locator('[data-clothing-slot="face_open_eyes"]').waitFor({state:"attached"});
    assert.equal(await rig.locator('[data-clothing-part="right_leg"] img').getAttribute("src"),art,"front art returns on stopping");
    if(width===390) assert.equal(await rig.locator('[data-armor-slot="armor"] img').getAttribute("src"),art,"equipped armor restores its front artwork");
    assert.equal(await rig.locator('[data-character-part="head"] img').getAttribute("src"),frontSrc,"returning to idle reuses the original prepared front sprite");
    assert.equal(managedRequests.length,requestsBeforeTurn,"turns never re-request uploaded body or clothing media");
    assert.equal(await page.evaluate(()=>{window.avatarTurnMonitor=false; return window.avatarMissingFrames;}),0,"no body or equipped sprite becomes unloaded during either facing change");
    // Use the real analog joystick at a low deflection to approach narrow
    // target windows. CDP round trips may be delayed by a busy browser;
    // full-speed collision and release assertions above/below are unchanged.
    await start(8,0);
    await waitFeet("x","above",.548);
    await touch("touchEnd",[]);
    await hiddenJoystick();
    const behind=await position();
    assert.ok(behind.x>.548 && behind.x<.56 && behind.y<.470, "walk around the top of the padded barrier: "+JSON.stringify(behind));
    const fenceDepth=await page.getByTestId("player-new-world-object-fence").evaluate(el=>Number(getComputedStyle(el.parentElement).zIndex));
    assert.ok(await actor.evaluate(el=>Number(getComputedStyle(el).zIndex))<fenceDepth,"fence paints in front of avatar behind it");
    await start(0,45);
    await waitFeet("y","above",.498);
    await page.waitForTimeout(350);
    const rearBlocked=await position();
    assert.ok(rearBlocked.y>.498 && rearBlocked.y<.502,"padded barrier stops feet at ground level: "+JSON.stringify(rearBlocked));
    await touch("touchEnd",[]);
    await hiddenJoystick();
    await start(8,0);
    await waitFeet("x","above",.566);
    await touch("touchEnd",[]);
    await hiddenJoystick();
    await start(0,8);
    await waitFeet("y","above",.507);
    await touch("touchEnd",[]);
    await hiddenJoystick();
    assert.ok(await actor.evaluate(el=>Number(getComputedStyle(el).zIndex))>fenceDepth,"avatar paints in front when ahead of the base");
    // A tall tree has a raised canopy and a shallow ground-contact base.
    // Unlike a fence, the large tree can keep its Barrier role: the walk-behind footprint allows passage through raised artwork
    // behind its base, but cannot cross that base from either side.
    await start(8,0);
    await waitFeet("x","above",.638);
    await touch("touchEnd",[]);
    await hiddenJoystick();
    const treeBehind=await position();
    assert.ok(treeBehind.x<.652 && treeBehind.y<.524,"walking behind tall tree artwork is permitted: "+JSON.stringify(treeBehind));
    const treeDepth=await page.getByTestId("player-new-world-object-tree").evaluate(el=>Number(getComputedStyle(el.parentElement).zIndex));
    assert.ok(await actor.evaluate(el=>Number(getComputedStyle(el).zIndex))<treeDepth,"tree paints in front of actor behind its base");
    await start(0,45);
    await waitFeet("y","above",.539);
    await page.waitForTimeout(350);
    const treeBlocked=await position();
    assert.ok(treeBlocked.y>.539 && treeBlocked.y<.544,"tree base blocks forward travel: "+JSON.stringify(treeBlocked));
    await touch("touchEnd",[]);
    await hiddenJoystick();
    await start(8,0);
    await waitFeet("x","above",.660);
    await touch("touchEnd",[]);
    await hiddenJoystick();
    await start(0,8);
    await waitFeet("y","above",.545);
    await touch("touchEnd",[]);
    await hiddenJoystick();
    assert.ok(await actor.evaluate(el=>Number(getComputedStyle(el).zIndex))>treeDepth,"avatar paints in front of tree base");
    await start(-45,0);
    await page.waitForFunction(before=>{
      const w=document.querySelector('[data-testid="player-new-world-art"]').getBoundingClientRect();
      return w.x>before+10;
    },blocked.panX,{timeout:10000});
    await touch("touchCancel",[]);
    await hiddenJoystick();
    const afterCancel=await position();
    await page.waitForTimeout(180);
    assert.deepEqual(await position(),afterCancel,"cancel never leaves a stuck joystick");
    // A real second finger cancels an ongoing walk and does not
    // resume movement when just one finger remains.
    await start(40,0);
    await touch("touchStart",[{x:x+40,y,id:1},{x:x+130,y:y-55,id:2}]);
    await hiddenJoystick();
    const beforePinch=await page.getByTestId("player-new-world-art").boundingBox();
    await touch("touchMove",[{x:x+20,y,id:1},{x:x+155,y:y-55,id:2}]);
    const afterPinchFeet=await position();
    await touch("touchEnd",[{x:x+20,y,id:1}]);
    await touch("touchMove",[{x:x+20,y:y+35,id:1}]);
    await touch("touchEnd",[]);
    await page.waitForTimeout(100);
    sameFeet(await position(),afterPinchFeet,"remaining pinch finger cannot resume joystick walking");
    assert.ok(Math.abs((await page.getByTestId("player-new-world-art").boundingBox()).width-beforePinch.width)<1,"second finger cannot zoom the world");
    await hiddenJoystick();
    await touch("touchStart",pair(near*1.4));
    await touch("touchMove",pair(near));
    await touch("touchEnd",[]);
    await page.waitForTimeout(100);
    const building=page.getByTestId("player-new-world-object-building");
    // A simple building tap still opens the room after joystick and pinch.
    await building.tap();
    await page.getByTestId("player-new-world-building").waitFor({state:"visible"});
    assert.equal(await hudBacking.count(),0,"the outdoor HUD backing stays out of building interiors");
    assert.equal(await actor.count(),0,"outdoor avatar cannot overlay the interior");
    await page.getByRole("button",{name:"Leave building"}).tap();
    await page.getByTestId("player-new-world-building").waitFor({state:"hidden"});
    await actor.waitFor({state:"visible"});
    assert.equal(await joy.isVisible(),false);
    // Native keyboard and mouse must remain valid ways to activate objects,
    // even after removing the old duplicate pointer-click activation path.
    await building.press("Enter");
    await page.getByTestId("player-new-world-building").waitFor({state:"visible"});
    await page.getByRole("button",{name:"Leave building"}).press("Enter");
    await page.getByTestId("player-new-world-building").waitFor({state:"hidden"});
    await building.click();
    await page.getByTestId("player-new-world-building").waitFor({state:"visible"});
    await page.getByRole("button",{name:"Leave building"}).click();
    await page.getByTestId("player-new-world-building").waitFor({state:"hidden"});
    await actor.waitFor({state:"visible"});
    assert.equal(await joy.isVisible(),false);
    // A stationary tap still opens the canvas terrain action at fixed scale.
    const waterPoint=await page.getByTestId("player-new-world-art").evaluate(node=>{
      const art=node.getBoundingClientRect();
      return {x:art.x+art.width*.5,y:art.y+art.height*.58};
    });
    assert.ok(waterPoint.x>0&&waterPoint.x<width&&waterPoint.y>0&&waterPoint.y<height,"water remains in view");
    await tapAt(Math.round(waterPoint.x),Math.round(waterPoint.y));
    const waterDialog=page.getByRole("dialog",{name:"Refill Water"});
    await waterDialog.waitFor({state:"visible"});
    assert.equal(await joy.isVisible(),false,"interactive water cannot activate joystick");
    await waterDialog.getByRole("button",{name:"Close refill popup"}).tap();
    await waterDialog.waitFor({state:"hidden"});
    // Reduced motion must leave both the body and full-canvas clothing still,
    // without disabling joystick travel or discarding authored transforms.
    // Resolve fresh empty ground in the current scene, never assume that
    // screen coordinates from before walking/panning still identify ground.
    await page.emulateMedia({reducedMotion:"reduce"});
    const empty=await findEmptyPoint();
    assert.ok(empty,"an unoccupied visible world area exists after room exit");
    await start(45,0,empty.x,empty.y);
    await page.waitForFunction(()=>document.querySelector('[data-testid="player-world-avatar"] [data-character-motion="walk"]'));
    assert.deepEqual(await rig.evaluate(el=>el.getAnimations({subtree:true}).map(a=>a.animationName).filter(name=>name?.startsWith("pc-"))),[]);
    assert.ok(await rig.locator('[data-character-part="left_leg"]').evaluate(el=>getComputedStyle(el).transform!=="none"));
    assert.ok(await rig.locator('[data-world-gait-side]').evaluateAll(els=>els.every(el=>getComputedStyle(el).transform==="none")),"reduced motion keeps both legs full length");
    assert.ok(await rig.evaluate(el=>Math.abs(new DOMMatrix(getComputedStyle(el).transform).d-.84)<.0001 && [...el.querySelectorAll(".player-character-renderer__world-head")].every(node=>Math.abs(new DOMMatrix(getComputedStyle(node).transform).b)<.0001 && getComputedStyle(node).translate==="none")),"reduced motion keeps body height and gaze stable");
    await touch("touchEnd",[]);
    await hiddenJoystick();
    // Saving the marker changes the initial ground contact on a NEW entry;
    // it is never rendered as an object in the player scene.
    scene.entryPoint = {xPct:.32,yPct:.72};
    // Oversized fence has two visible rails and support posts; feet pass behind the upper rail
    // and stop at the base.
    // A real transparent passage interrupts both rails on the right.
    const wideFence=image('<g fill="#856241"><rect x="12" y="30" width="64" height="6"/><rect x="90" y="30" width="18" height="6"/><rect x="12" y="58" width="64" height="6"/><rect x="90" y="58" width="18" height="6"/><rect x="12" y="30" width="7" height="54"/><rect x="69" y="30" width="7" height="54"/><rect x="90" y="30" width="7" height="54"/><rect x="101" y="30" width="7" height="54"/></g>');
    scene.assets.push({id:"wide-fence-art",name:"Wooden decoration 01",kind:"decor",worldId,imageUrl:wideFence,decorRoam:null});
    // A newly uploaded image near the provisional center, but well outside
    // the newly saved spawn's overscan, must not be requested on re-entry.
    const centerUpload="90000000-0000-4000-8000-000000000102";
    scene.assets.push({id:"center-only-art",name:"Center-only upload",kind:"decor",worldId,
      imageUrl:"/api/media/"+centerUpload,decorRoam:null});
    scene.placements.push({...base,id:"center-only",assetId:"center-only-art",xPct:.65,yPct:.35,size:20,decorSurface:"grass"});
    scene.placements.push({...base,id:"wide-fence",assetId:"wide-fence-art",xPct:.32,yPct:.75,size:360,decorSurface:"fence"});
    await page.reload();
    await loader.waitFor({state:"hidden"});
    await actor.waitFor({state:"visible"});
    await page.waitForFunction(point=>{
      const a=document.querySelector('[data-testid="player-world-avatar"]')?.getBoundingClientRect();
      const w=document.querySelector('[data-testid="player-new-world-art"]')?.getBoundingClientRect();
      return a&&w&&Math.abs((a.x+a.width/2-w.x)/w.width-point.xPct)<.003
        &&Math.abs((a.y+a.height*Number(document.querySelector('[data-testid="player-world-avatar"]').dataset.worldFootAnchor||.94)-w.y)/w.height-point.yPct)<.003;
    },scene.entryPoint);
    assert.equal(await page.getByTestId("world-entry-point-marker").count(),0,"entry oval is admin-only");
    assert.ok(!loadedRequests.some(path=>path.includes(centerUpload)),"unrelated center artwork must not load before the saved spawn");
    await page.getByTestId("player-new-world-object-wide-fence").waitFor({state:"visible"});
    const wideGround=await findEmptyPoint();
    assert.ok(wideGround);
    await start(0,45,wideGround.x,wideGround.y);
    await waitFeet("y","above",.764);
    await page.waitForTimeout(600);
    const wideStop=await position();
    assert.ok(wideStop.y>.764&&wideStop.y<.768,"oversized fence blocks at its ground footprint: "+JSON.stringify(wideStop));
    assert.ok(await actor.evaluate(el=>Number(getComputedStyle(el).zIndex)) <
      await page.getByTestId("player-new-world-object-wide-fence").evaluate(el=>Number(getComputedStyle(el.parentElement).zIndex)),
      "explicit Fence with neutral name draws above player behind its ground line");
    await touch("touchEnd",[]);await hiddenJoystick();
    await start(0,-45,wideGround.x,wideGround.y);
    await waitFeet("y","below",.722);
    await touch("touchEnd",[]);await hiddenJoystick();
    // Move sideways along clear ground and through the transparent gap
    // without being trapped by the square bounds or hidden behind its rail.
    await start(45,0,wideGround.x,wideGround.y);
    await waitFeet("x","above",.343);
    await touch("touchEnd",[]);await hiddenJoystick();
    const passage=await position();
    assert.ok(passage.x<.353,"player reaches the transparent gap");
    await start(0,45,wideGround.x,wideGround.y);
    await waitFeet("y","above",.772);
    await touch("touchEnd",[]);await hiddenJoystick();
    const passageDepth=await page.getByTestId("player-new-world-object-wide-fence").evaluate(el=>Number(getComputedStyle(el.parentElement).zIndex));
    assert.ok(await actor.evaluate(el=>Number(getComputedStyle(el).zIndex))>passageDepth,"avatar draws in front after passing through the transparent gap");
    if (width === 390) {
      // Raised left post and lower right post are part of the same building
      // image. The player must be drawn relative to the nearby support.
      const arch = image('<g fill="#856241"><rect x="12" y="18" width="96" height="10"/><rect x="48" y="24" width="24" height="47"/><rect x="14" y="24" width="15" height="65"/><rect x="91" y="24" width="15" height="80"/></g>');
      scene.assets.push({id:"arch-building-art",name:"Arch building",kind:"building",worldId,imageUrl:arch});
      const archBuilding={...base,id:"arch-building",kind:"building",assetId:"arch-building-art",xPct:.74,yPct:.73,size:720,decorSurface:"archway"};
      scene.placements.push(archBuilding);
      for (const [u,inFront] of [[.18,true],[.82,false]]) {
        scene.entryPoint={xPct:archBuilding.xPct+(u-.5)*720/2700,yPct:archBuilding.yPct+(.79-.5)*720/4050};
        await page.reload();
        await loader.waitFor({state:"hidden"});
        await actor.waitFor({state:"visible"});
        await page.waitForFunction(({point,inFront})=>{
          const a=document.querySelector('[data-testid="player-world-avatar"]');
          const obj=document.querySelector('[data-testid="player-new-world-object-arch-building"]');
          const w=document.querySelector('[data-testid="player-new-world-art"]');
          if (!a||!obj||!w) return false;
          const r=a.getBoundingClientRect(), art=w.getBoundingClientRect();
          const atSpawn=Math.abs((r.x+r.width/2-art.x)/art.width-point.xPct)<.003 &&
            Math.abs((r.y+r.height*Number(a.dataset.worldFootAnchor||.94)-art.y)/art.height-point.yPct)<.003;
          return atSpawn && (Number(getComputedStyle(a).zIndex)>Number(getComputedStyle(obj.parentElement).zIndex))===inFront;
        },{point:scene.entryPoint,inFront});
      }
    }
    assert.deepEqual(writes,[],"walking never writes player or authored scene data");
    assert.deepEqual(errors,[]);
    if(width===390){
      await page.route(`**/api/worlds/${worldId}/player-scene`,route=>route.fulfill({status:503,body:"Scene unavailable"}));
      await page.reload();
      const recovery=page.getByRole("button",{name:"Back to Map"});
      await recovery.click();
      await page.waitForURL("**/map");
    }
    await cdp.detach();await context.close();
    console.log("PASS world distance-driven gait/clothing, reduced motion, hold joystick with no camera drag, padded and oversized solid barriers and tall ground-contact scenery, fixed-scale camera, multi-touch and building",width,height,worldId);
    } finally {await browser.close();}
  }
} finally {await server.close();}

