import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium, webkit } from "playwright";

// Real editor and renderer, isolated in the same translated scene used by the
// world pages. No live world data, inventories or purchases are involved.
const fixtureId = "/__world-swim-fish.tsx";
const fishId = "60000000-0000-4000-8000-000000000001";
const buildingId = "60000000-0000-4000-8000-000000000002";
const fishSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="70" height="40"><path d="M0 0L18 20L0 40V0M18 20Q40 -8 70 20Q40 48 18 20" fill="#e5b44b"/></svg>';
const imageUrl = "data:image/svg+xml;base64," + Buffer.from(fishSvg).toString("base64");
const leftImageUrl = "data:image/svg+xml;base64," + Buffer.from(fishSvg.replace("<path",'<g transform="translate(70 0) scale(-1 1)"><path').replace("</svg>","</g></svg>")).toString("base64");
const fish = {id:fishId,name:"Golden Fish",imageUrl,facingDirection:"right",starRarity:1,fishSwimZone:"full"};
const layeredFish = {...fish, hasParts:true};
const schoolFish = {...fish,id:"minnow",name:"Left-facing minnow",imageUrl:leftImageUrl,facingDirection:"left"};
const variants = [schoolFish, {...fish,id:"rare",starRarity:3}, {...fish,id:"large",starRarity:4,fishSwimZone:"bottom"},
  {...fish,id:"huge",starRarity:5,fishSwimZone:"bottom",imageUrl:leftImageUrl,facingDirection:"left"}, {...fish,id:"bottom",starRarity:2,fishSwimZone:"bottom"}];
const sampleScene = {swimFish:variants,swimAreas:[{id:"sample",buildingId: null,groundLevel:1,x:.17,y:.25,width:.65,height:.4,fish:[
  {id:"school-one",fishId:"minnow",x:.1,y:.25},{id:"school-two",fishId:"minnow",x:.9,y:.75},
  {id:"rare-one",fishId:"rare",x:.3,y:.3},{id:"rare-two",fishId:"rare",x:.7,y:.6},
  {id:"large",fishId:"large",x:.4,y:.2},{id:"huge",fishId:"huge",x:.5,y:.1},
  {id:"bottom-one",fishId:"bottom",x:.1,y:.2},{id:"bottom-two",fishId:"bottom",x:.9,y:.8}
]}]};
const fixture = `
import React,{useState} from "react";
import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import SceneRoamEditor from "@/components/SceneRoamEditor";
import WorldFishEditor from "@/components/world-editor/WorldFishEditor";
import WorldSwimFish from "@/components/WorldSwimFish";
import DecorSwimEditor from "@/components/DecorSwimEditor";
import DecorSwimFish from "@/components/DecorSwimFish";
import "@/index.css";
const client = new QueryClient({defaultOptions:{queries:{retry:false}}});
function World(){
 const [scene,setScene]=useState({swimAreas:[],swimFish:[]}),[editing,setEditing]=useState(true),[room,setRoom]=useState(null),[pan,setPan]=useState(-120);
 const width=innerWidth+240,height=innerHeight+120,panY=-60;
 return <div style={{position:"absolute",inset:0,overflow:"hidden",background:"#174059"}}>
  <div style={{position:"absolute",left:pan,top:panY,width,height}}>
   <WorldSwimFish areas={scene.swimAreas} fish={scene.swimFish} buildingId={room} groundLevel={1}
    width={width} height={height} scale={1} panX={pan} panY={panY} viewportWidth={innerWidth} viewportHeight={innerHeight}/>
  </div>
  {editing?<WorldFishEditor key={room??"outside"} areas={scene.swimAreas} swimFish={scene.swimFish} worldId="haunted_woods" worldName="Haunted Woods"
    buildingId={room} groundLevel={1} width={width} height={height} panX={pan} panY={panY}
    viewportWidth={innerWidth} viewportHeight={innerHeight} onSaved={setScene} onClose={()=>setEditing(false)}/>
    :<div style={{position:"absolute",top:10,left:10,zIndex:50,display:"flex",gap:8}}>
     <button onClick={()=>setEditing(true)}>Edit fish</button><button onClick={()=>setRoom(room?null:"${buildingId}")}>Switch room</button><button onClick={()=>setPan(-5000)}>Pan away</button><button onClick={()=>{setPan(-120);setRoom(null);setScene(${JSON.stringify(sampleScene)});}}>Motion sample</button>
    </div>}
 </div>
}
function Decor(){
 const [scene,setScene]=useState({swimAreas:[],swimFish:[]}),[size,setSize]=useState(100),[flipped,setFlipped]=useState(false);
 // The actual decor forms live in scrollable panels inside the fixed,
 // overflow-hidden app root. Mirror that rather than scrolling the root.
 return <div data-testid="decor-fixture-scroll" style={{maxWidth:360,height:"100%",overflowY:"auto",overscrollBehavior:"contain",margin:"auto",padding:8,background:"#153523"}}>
  <div data-testid="decor-preview" style={{position:"relative",width:size,height:size,background:"#276172"}}>
   <DecorSwimFish scene={scene} size={size} flipped={flipped}/>
  </div>
  <button onClick={()=>setSize(200)}>Resize preview</button><button onClick={()=>setFlipped(f=>!f)}>Flip preview</button>
  <DecorSwimEditor imageUrl="${imageUrl}" value={scene} onChange={setScene}/>
 </div>;
}
createRoot(document.getElementById("root")).render(<QueryClientProvider client={client}>{["?park","?world"].includes(location.search)?<SceneRoamEditor scope={location.search.slice(1)} sceneId={location.search==="?park"?"main":"haunted_woods"} initialMode="area" worldView={{width:6000,height:7000,x:-1000,y:-2000,onClose:()=>{}}}/>:location.search==="?decor"?<Decor/>:<World/>}</QueryClientProvider>);
`;
const server = await createServer({
  server:{host:"127.0.0.1",port:4197,strictPort:true},
  plugins:[{name:"fish-fixture",
    resolveId:id=>id===fixtureId?id:null,load:id=>id===fixtureId?fixture:null,
    configureServer(s){s.middlewares.use(async(req,res,next)=>{
      if(!req.headers.accept?.includes("text/html"))return next();
      res.setHeader("Content-Type","text/html");
      res.end(await s.transformIndexHtml(req.url,'<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="'+fixtureId+'"></script></body></html>'));
    });}
  }],
});
await server.listen();
const webkitEditor = process.env.SWIM_EDITOR_BROWSER==="webkit";
const browser = webkitEditor ? await webkit.launch({headless:true}) :
  await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:["--no-sandbox"]});
try {
  for(const [label,width,height] of [["phone",390,844],["tablet",834,1194]]) {
    const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true});
    const page=await context.newPage();
    page.setDefaultTimeout(12000);
    const errors=[],writes=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.addInitScript(()=>{
      window.__swimEvents=[];
      for(const type of ["pointerdown","pointerup","pointercancel","click"]) document.addEventListener(type,e=>{
        const target=e.target.closest?.("button,[data-testid]")??e.target;
        window.__swimEvents.push({type,id:e.pointerId,pointer:e.pointerType,button:target.getAttribute?.("aria-label")??target.getAttribute?.("data-testid")??target.textContent?.slice(0,60),x:e.clientX,y:e.clientY});
        if(window.__swimEvents.length>24)window.__swimEvents.shift();
      },true);
    });
    try {
    await page.route("**/fish-catalog?*",route=>route.fulfill({json:{fish:route.request().url().includes("/decor-swim/")
      ? [layeredFish,{...fish,id:"60000000-0000-4000-8000-000000000006",name:"Silver Fish"},{...fish,id:"60000000-0000-4000-8000-000000000007",name:"Rare Violet Fish",starRarity:4}]
      : [fish,...Array.from({length:5},(_,i)=>({...fish,id:`60000000-0000-4000-8000-00000000000${i+3}`,name:`Fish ${i+2}`}))],more:false}}));
    await page.route("**/api/fish-parts/"+fishId,route=>route.fulfill({json:[
      {id:"body",partType:"body",imageUrl,posX:0,posY:0,width:500,height:500,zIndex:2},
      {id:"tail",partType:"tail",imageUrl,posX:0,posY:125,width:150,height:250,zIndex:1},
    ]}));
    await page.route("**/swim-areas",route=>{
      const {areas}=route.request().postDataJSON();writes.push(areas);
      return route.fulfill({json:{swimAreas:areas,swimFish:[layeredFish]}});
    });
    const cdp=webkitEditor?null:await context.newCDPSession(page);
    // Playwright WebKit supports real touchscreen taps and mouse pointer
    // capture; Chromium's CDP additionally exercises full touch drags.
    const drag=async(from,to,during)=>{
      if(cdp)await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{...from,id:1}]});
      else {await page.mouse.move(from.x,from.y);await page.mouse.down();}
      for(let i=1;i<=8;i++){
        const x=from.x+(to.x-from.x)*i/8,y=from.y+(to.y-from.y)*i/8;
        if(cdp)await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x,y,id:1}]});
        else await page.mouse.move(x,y);
        if (i===4 && during) await during();
      }
      if(cdp)await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
      else await page.mouse.up();
    };
    for(const scope of ["park","world"]){
      const payload={revision:0,areas:[],catalog:{}};
      await page.route("**/api/admin/scene-roam/"+scope+"/*",route=>{
        if(route.request().method()==="PUT"){
          payload.areas=route.request().postDataJSON().areas;payload.revision++;
        }
        return route.fulfill({json:payload});
      });
      await page.goto("http://127.0.0.1:4197/fixture?"+scope);
      await page.getByRole("button",{name:"Create Roam Area",exact:true}).waitFor();
      await page.waitForFunction(()=>!Array.from(document.querySelectorAll("button")).find(b=>b.textContent==="Create Roam Area")?.disabled);
      await drag({x:80,y:150},{x:156,y:226});
      await page.getByRole("button",{name:"Select roam area 1",exact:true}).waitFor();
      assert.equal(payload.revision,1);
      const [area]=payload.areas;
      assert.ok(Math.abs(area.x-1080/6000)<.001 && Math.abs(area.y-2150/7000)<.001);
      assert.ok(Math.abs(area.width-76/6000)<.001 && Math.abs(area.height-76/7000)<.001);
    }
    await page.goto("http://127.0.0.1:4197/fixture");
    await page.getByTestId("world-fish-surface").waitFor();
    const controls=page.getByTestId("world-fish-controls"), worldCatalog=page.getByTestId("world-fish-catalog");
    assert.equal(await worldCatalog.count(),0,"starts with compact controls, not the catalog");
    const from={x:width*.2,y:height*.2},to={x:width*.8,y:height*.45};
    const drop={x:width*.5,y:height*.32};
    await page.getByRole("button",{name:"Create Swim Area",pressed:false}).tap();
    await page.getByRole("button",{name:"Create Swim Area",pressed:true}).waitFor();
    await drag(from,to,async()=>{assert.equal(await controls.getAttribute("aria-hidden"),"true","drawing hides controls");});
    await page.getByText("Swim area created. Choose a fish!").waitFor();
    assert.equal(writes.length,1);
    const {x,y}=writes[0][0];
    assert.ok(Math.abs(x-(from.x+120)/(width+240))<.005);
    assert.ok(Math.abs(y-(from.y+60)/(height+120))<.005);
    await page.getByRole("button",{name:"Create Swim Area",pressed:false}).waitFor();
    const worldCorner=page.getByTestId("swim-corner-0");
    await worldCorner.waitFor();
    const wc=await worldCorner.boundingBox();
    await drag({x:wc.x+wc.width/2,y:wc.y+wc.height/2},{x:wc.x+wc.width/2+width*.08,y:wc.y+wc.height/2+height*.025},
      async()=>{assert.equal(await controls.getAttribute("aria-hidden"),"true","corner adjustment hides controls");});
    await page.getByText("Swim area adjusted.",{exact:true}).waitFor();
    assert.equal(writes.length,2);
    assert.ok(writes[1][0].corners[0].x>.08);
    await page.getByRole("button",{name:"Add Fish",exact:true}).tap();
    const choice=page.getByRole("button",{name:"Select Golden Fish"});
    await choice.waitFor();const tile=await choice.boundingBox();
    await drag({x:tile.x+tile.width/2,y:tile.y+tile.height/2},drop,async()=>{
      assert.equal(await controls.getAttribute("aria-hidden"),"true","catalog disappears during a captured fish drag");
    });
    await page.getByText("Golden Fish added!").waitFor();
    assert.equal(writes.length,3);assert.equal(writes[2][0].fish[0].fishId,fishId);
    assert.deepEqual(writes[2][0].corners,writes[1][0].corners);
    // The saved instance is adjustable without changing its species or placement.
    await page.getByRole("button",{name:"Select area",exact:true}).tap();
    const originalWidth=await page.locator("[data-world-fish]").evaluate(el=>el.getBoundingClientRect().width);
    await page.getByRole("button",{name:"Increase fish size"}).tap();
    await page.getByText("Fish size saved.",{exact:true}).waitFor();
    assert.equal(writes.at(-1)[0].fish[0].sizePercent,125);
    assert.ok(await page.locator("[data-world-fish]").evaluate(el=>el.getBoundingClientRect().width)>originalWidth);
    await page.getByRole("button",{name:"Decrease fish size"}).tap();
    await page.waitForFunction(()=>document.querySelector('[data-testid="world-fish-size"]')?.textContent==="100%");
    assert.equal(writes.at(-1)[0].fish[0].sizePercent,100);
    await page.getByRole("button",{name:"Done",exact:true}).tap();
    await page.getByTestId("world-fish-area-outline").first().waitFor({state:"detached"});
    const sprite=page.locator("[data-world-fish]");
    await sprite.waitFor();
    const tail = sprite.locator('[data-fish-part="tail"]');
    await tail.waitFor();
    assert.equal(await tail.evaluate(el=>getComputedStyle(el).animationName),"fishTailWag");
    assert.equal(await sprite.locator(".world-swim-sprite").evaluate(el=>getComputedStyle(el).animationName),"world-swim-turn");
    // Seek the actual CSS animation through all directions and inspect the
    // entire sprite's rendered bounds, not just the declared keyframes.
    const samples=await sprite.evaluate(el=>{
      const area=el.parentElement.getBoundingClientRect(), animation=el.getAnimations()[0];
      animation.pause();const duration=Number(animation.effect.getTiming().duration);
      return Array.from({length:17},(_,i)=>i/16).map(phase=>{
        animation.currentTime=duration*phase+Math.abs(Number(animation.effect.getTiming().delay));
        const r=el.getBoundingClientRect();return {x:r.x,areaWidth:area.width,inside:r.left>=area.left-.5&&r.right<=area.right+.5&&r.top>=area.top-.5&&r.bottom<=area.bottom+.5};
      });
    });
    assert.ok(samples.every(s=>s.inside));
    assert.ok(Math.max(...samples.map(s=>s.x))-Math.min(...samples.map(s=>s.x))>samples[0].areaWidth*.45,"fish cruises across its shaped swim area instead of staying near the center");
    await page.emulateMedia({reducedMotion:"reduce"});
    await page.waitForFunction(()=>getComputedStyle(document.querySelector("[data-world-fish]")).animationName==="none");
    assert.equal(await sprite.locator(".world-swim-sprite").evaluate(el=>getComputedStyle(el).animationName),"none");
    assert.equal(await tail.evaluate(el=>getComputedStyle(el).animationPlayState),"paused");
    assert.equal(await page.locator("[data-world-swim-bubble]").first().evaluate(el=>getComputedStyle(el).animationName),"none","reduced motion disables bubbles");
    await page.getByRole("button",{name:"Switch room"}).tap();
    assert.equal(await sprite.count(),0);
    await page.getByRole("button",{name:"Edit fish"}).tap();
    await page.getByRole("button",{name:"Create Swim Area",pressed:false}).tap();
    await page.getByRole("button",{name:"Create Swim Area",pressed:true}).waitFor();
    // Reproduce a tank in the lower part of a room, formerly obscured by
    // the catalog. Draw through the old toolbar's bounds.
    const lowerFrom={x:width*.20,y:height*.54},lowerTo={x:width*.80,y:height*.92};
    const lowerDrop={x:width*.70,y:height*.84};
    await drag(lowerFrom,lowerTo,async()=>{assert.equal(await controls.getAttribute("aria-hidden"),"true");});
    await page.getByText("Swim area created. Choose a fish!").waitFor();
    assert.equal(writes.at(-1)[1].buildingId,buildingId);
    assert.equal(await controls.getAttribute("data-dock"),"top","toolbar automatically moves away from lower tank");
    // Admins can choose either dock. Force the full catalog to cover the
    // low tank, then drop a fish on the exact point it used to reject.
    await page.getByRole("button",{name:"Move controls to bottom"}).tap();
    assert.equal(await controls.getAttribute("data-dock"),"bottom");
    await page.getByRole("button",{name:"Add Fish",exact:true}).tap();
    const lowTile=await choice.boundingBox();
    const expanded=await controls.boundingBox();
    assert.ok(lowerDrop.y>=expanded.y && lowerDrop.y<=expanded.y+expanded.height,
      "the former catalog overlaps the target tank");
    if(cdp){
      const before=writes.length,from={x:lowTile.x+lowTile.width/2,y:lowTile.y+lowTile.height/2};
      await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{...from,id:1}]});
      await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:from.x+25,y:from.y-25,id:1}]});
      await page.waitForFunction(()=>document.querySelector('[data-testid="world-fish-controls"]').getAttribute("aria-hidden")==="true");
      await cdp.send("Input.dispatchTouchEvent",{type:"touchCancel",touchPoints:[]});
      await page.waitForFunction(()=>document.querySelector('[data-testid="world-fish-controls"]').getAttribute("aria-hidden")==="false");
      assert.equal(writes.length,before,"cancelled gesture does not save a fish");
      assert.ok(await worldCatalog.isVisible(),"catalog returns after cancellation");
    }
    await drag({x:lowTile.x+lowTile.width/2,y:lowTile.y+lowTile.height/2},lowerDrop,async()=>{
      assert.equal(await controls.getAttribute("aria-hidden"),"true","clear artwork during drag");
      assert.equal(await page.evaluate((q)=>!!document.elementFromPoint(q.x,q.y)?.closest('[data-testid="world-fish-controls"]'),lowerDrop),false);
    });
    await page.getByText("Golden Fish added!").waitFor();
    assert.equal(writes.at(-1)[1].fish.length,1,"drop through the former menu rectangle persisted");
    assert.equal(await worldCatalog.count(),0);
    assert.equal(await controls.getAttribute("data-dock"),"top");
    // Tap-to-place fallback: selecting a fish also collapses the catalog.
    await page.getByRole("button",{name:"Add Fish",exact:true}).tap();
    await choice.tap();
    await worldCatalog.waitFor({state:"detached"});
    await page.getByRole("button",{name:"Decrease fish size"}).tap();
    assert.equal(await page.getByTestId("world-fish-size").textContent(),"75%");
    await page.touchscreen.tap(lowerDrop.x,lowerDrop.y);
    await page.getByText("Golden Fish added!").waitFor();
    assert.equal(writes.at(-1)[1].fish.length,2);
    assert.equal(writes.at(-1)[1].fish[1].sizePercent,75);
    assert.equal(writes.at(-1)[1].fish[0].sizePercent,undefined);
    await page.getByRole("button",{name:"Select area",exact:true}).tap();
    await page.getByRole("combobox",{name:"Choose fish to resize"}).selectOption(writes.at(-1)[1].fish[0].id);
    await page.getByRole("button",{name:"Increase fish size"}).tap();
    await page.getByText("Fish size saved.",{exact:true}).waitFor();
    assert.equal(writes.at(-1)[1].fish[0].sizePercent,125);
    assert.equal(writes.at(-1)[1].fish[1].sizePercent,75);
    assert.equal(writes.at(-1)[0].fish.length,1,"independent outdoor population unchanged");
    await page.getByRole("button",{name:"Done",exact:true}).tap();
    assert.equal(await sprite.count(),2);
    await page.getByRole("button",{name:"Switch room"}).tap();
    assert.equal(await sprite.count(),1);
    if(webkitEditor){
      assert.deepEqual(errors,[]);
      console.log("PASS WebKit "+label+": compact toolbar, actual pointer drag through old menu, touch selection, input recovery, normalized save, and room isolation");
      continue;
    }
    await page.getByRole("button",{name:"Pan away"}).tap();
    assert.equal(await sprite.count(),0);
    await page.emulateMedia({reducedMotion:"no-preference"});
    await page.getByRole("button",{name:"Motion sample"}).tap();
    await page.locator('[data-world-fish="school-one"]').waitFor();
    // Seek real compositor transforms, including the stepped facing flip.
    // Check both directions, every segment, bounds and school formation.
    const animationReport=await page.locator('[data-world-fish]').evaluateAll(elements=>{
      const result={};
      for (const el of elements) {
        const area=el.parentElement.getBoundingClientRect(), track=el.getAnimations()[0];
        const image=el.querySelector("img"), turn=image.getAnimations()[0];
        track.pause();turn.pause();
        const duration=Number(track.effect.getTiming().duration), samples=[];
        const at = phase=>{
          track.currentTime=duration*phase;turn.currentTime=duration*phase;
          const r=el.getBoundingClientRect(), matrix=new DOMMatrixReadOnly(getComputedStyle(image).transform);
          return {x:r.x-area.x,y:r.y-area.y,flip:Math.sign(matrix.a),width:r.width,
            inside:r.left>=area.left-.5&&r.top>=area.top-.5&&r.right<=area.right+.5&&r.bottom<=area.bottom+.5,
            floor:r.bottom>=area.top+area.height*.9-.5};
        };
        for(let i=0;i<8;i++){
          const a=at((i+.15)/8), b=at((i+.85)/8);
          samples.push({a,b});
        }
        result[el.dataset.worldFish]={duration,samples,start:at(0),school:[at(3/8+.0001),at(4/8+.0001),at(5/8-.0001)],areaWidth:area.width};
      }
      return result;
    });
    for (const [id, report] of Object.entries(animationReport)){
      let left=false,right=false;
      const artLeft=id.startsWith("school")||id==="huge";
      for(const {a,b} of report.samples){
        assert.ok(a.inside&&b.inside,id+" leaves swim area");
        if(id==="large"||id==="huge"||id.startsWith("bottom")){
          assert.ok(a.floor&&b.floor,id+" leaves bottom 10%");
          assert.ok(Math.abs(a.x-report.start.x)<=report.areaWidth*.112&&Math.abs(b.x-report.start.x)<=report.areaWidth*.112,id+" crawls too far");
        } else assert.ok(report.duration>=68000,id+" swim cycle is too fast");
        const dx=b.x-a.x;
        if(Math.abs(dx)>.2){
          assert.equal(a.flip,(dx>0)===!artLeft?1:-1,id+" faces backwards");
          assert.equal(a.flip,b.flip);
          if(dx>0)right=true;else left=true;
        }
      }
      assert.ok(left&&right,id+" must turn both ways");
    }
    const a=animationReport["school-one"],b=animationReport["school-two"];
    assert.equal(a.duration,b.duration);
    for(let i=0;i<3;i++){
      assert.ok(Math.abs(a.school[i].x-b.school[i].x)<a.areaWidth*.2);
      assert.ok(Math.abs(a.school[i].x-b.school[i].x)>1,"school does not stack identical sprites");
      assert.equal(a.school[i].flip,b.school[i].flip);
    }
    const r=animationReport["rare-one"],s=animationReport["rare-two"];
    assert.equal(r.duration,s.duration,"higher-rarity duplicates school as well");
    assert.notEqual(r.duration,a.duration,"different species do not synchronize");
    for(let i=0;i<3;i++){
      assert.ok(Math.abs(r.school[i].x-s.school[i].x)<r.areaWidth*.2);
      assert.equal(r.school[i].flip,s.school[i].flip);
    }
    const sizes=["school-one","rare-one","large","huge"].map(id=>animationReport[id].samples[0].a.width);
    assert.ok(sizes[0]<sizes[1]&&sizes[1]<sizes[2]&&sizes[2]<sizes[3],JSON.stringify(sizes));
    await page.goto("http://127.0.0.1:4197/fixture?decor");
    assert.equal(await page.getByTestId("decor-swim-area-outline").count(),0);
    await page.getByRole("button",{name:"Add Fish",exact:true}).tap();
    const create=page.getByRole("button",{name:"Create Swim Area",exact:true});
    await create.tap();
    await page.getByRole("button",{name:"Create Swim Area",pressed:true}).waitFor();
    const decorSurface=page.getByTestId("decor-swim-surface");
    await decorSurface.scrollIntoViewIfNeeded();
    const surface=await decorSurface.boundingBox();
    await drag({x:surface.x+surface.width*.2,y:surface.y+surface.height*.3},
      {x:surface.x+surface.width*.8,y:surface.y+surface.height*.7});
    await page.getByText("Swim area created. Choose a fish!").waitFor();
    await page.getByRole("button",{name:"Create Swim Area",pressed:false}).waitFor();
    const decorCorner=page.getByTestId("swim-corner-0");
    await decorCorner.scrollIntoViewIfNeeded();
    const dc=await decorCorner.boundingBox();
    await drag({x:dc.x+dc.width/2,y:dc.y+dc.height/2},{x:dc.x+dc.width/2+35,y:dc.y+dc.height/2+12});
    await page.getByText("Swim area adjusted.",{exact:true}).waitFor();
    const polygon=page.getByTestId("decor-swim-area-outline").locator("polygon");
    const shape=await polygon.getAttribute("points");
    assert.notEqual(shape,"0,0 100,0 100,100 0,100");
    // Toggle on and back off without discarding the authored outline.
    await create.tap();
    await page.getByRole("button",{name:"Create Swim Area",pressed:true}).waitFor();
    assert.equal(await page.getByTestId("swim-corner-0").count(),0);
    await create.tap();
    await page.getByRole("button",{name:"Create Swim Area",pressed:false}).waitFor();
    assert.equal(await polygon.getAttribute("points"),shape);
    // Wait for the touch click to commit the selected fish, then let the
    // locator resolve the current scroll position and hit-test the surface.
    // Raw viewport coordinates can go stale when the mobile panel scrolls
    // or the selection feedback changes its height.
    await page.getByRole("button",{name:"Select Golden Fish"}).tap();
    await page.getByRole("button",{name:"Select Golden Fish",pressed:true}).waitFor();
    await page.getByText("Tap a swim area to place the fish.",{exact:true}).waitFor();
    await decorSurface.tap({position:{x:surface.width*.22,y:surface.height*.31}});
    await page.getByText("Tap inside an outlined swim area.",{exact:true}).waitFor();
    assert.equal(await page.getByTestId("decor-preview").locator("[data-world-fish]").count(),0);
    await decorSurface.tap();
    await page.getByText("Golden Fish added.",{exact:true}).waitFor();
    await page.getByText("1 fish in tank",{exact:true}).waitFor();
    const decorPreview=page.getByTestId("decor-preview");
    const decorTrack=decorPreview.locator("[data-world-fish]");
    await decorTrack.waitFor();
    const editorTracks=decorSurface.locator("[data-world-fish]");
    assert.equal(await editorTracks.count(),1,"live editor preview uses the same decor fish renderer");
    await page.getByRole("button",{name:"Show placement markers"}).tap();
    assert.equal(await editorTracks.count(),0);
    await page.getByRole("button",{name:"Preview Swimming"}).tap();
    await editorTracks.waitFor();
    const solo=(await decorTrack.boundingBox()).width;
    const addDecorFish=async(name,count)=>{
      await page.getByRole("button",{name:"Select "+name,exact:true}).tap();
      await page.getByRole("button",{name:"Select "+name,pressed:true,exact:true}).waitFor();
      await decorSurface.tap();
      await page.getByText(`${count} fish in tank`,{exact:true}).waitFor();
      assert.equal(await decorTrack.count(),count);
    };
    await addDecorFish("Silver Fish",2);
    const two=(await decorTrack.first().boundingBox()).width;
    assert.ok(two<solo*.92,"two species are scaled down from a solitary fish");
    await addDecorFish("Rare Violet Fish",3);
    const three=(await decorTrack.first().boundingBox()).width;
    assert.ok(three<two*.85,"three species stay smaller");
    assert.ok((await decorTrack.last().boundingBox()).width>three*1.2,"rarity differences remain visible");
    await page.getByRole("button",{name:"Undo Fish"}).tap();
    await page.getByRole("button",{name:"Undo Fish"}).tap();
    await page.getByText("1 fish in tank",{exact:true}).waitFor();
    await addDecorFish("Golden Fish",2);
    const school=await decorTrack.evaluateAll(els=>{
      const anim=els.map(el=>el.getAnimations()[0]);
      const duration=Number(anim[0].effect.getTiming().duration);
      anim.forEach(a=>a.pause());
      const frames=[.125,.25,.375,.499].map(t=>{
        anim.forEach(a=>a.currentTime=Number(a.effect.getTiming().duration)*t);
        return els.map(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y};});
      });
      anim.forEach(a=>a.play());
      return {duration,same:anim.every(a=>Number(a.effect.getTiming().duration)===duration),frames};
    });
    assert.ok(school.same&&school.duration<50000,"common decor fish follow a faster shared swim cycle");
    assert.ok(school.frames.every(f=>Math.hypot(f[0].x-f[1].x,f[0].y-f[1].y)>.25),"school members don't overlap at the same position");
    assert.ok(Math.max(...school.frames.map(f=>f[0].x))-Math.min(...school.frames.map(f=>f[0].x))>surface.width*.02,"school keeps moving");
    await page.getByRole("button",{name:"Undo Fish"}).tap();
    await page.getByText("1 fish in tank",{exact:true}).waitFor();
    await page.getByRole("button",{name:"Done Editing Fish"}).tap();
    assert.equal(await page.getByTestId("decor-swim-area-outline").count(),0);
    assert.ok(await decorTrack.isVisible());
    await page.getByRole("button",{name:"Add Fish",exact:true}).tap();
    await polygon.waitFor();
    assert.equal(await polygon.getAttribute("points"),shape);
    // Select an existing area in edit mode, without adding any more fish.
    await decorSurface.tap();
    await page.getByTestId("swim-corner-0").waitFor();
    const before=await decorTrack.boundingBox();
    await page.getByRole("button",{name:"Resize preview"}).tap();
    const after=await decorTrack.boundingBox();
    assert.ok(Math.abs(after.width/before.width-2)<.05);
    await page.getByRole("button",{name:"Flip preview"}).tap();
    assert.equal(await decorTrack.evaluate(el=>getComputedStyle(el.closest("[data-decor-swim-fish]")).transform),"matrix(-1, 0, 0, 1, 0, 0)");
    assert.ok(await decorTrack.evaluate(el=>{
      const area=el.parentElement.getBoundingClientRect(), animation=el.getAnimations()[0];
      animation.pause();const duration=Number(animation.effect.getTiming().duration);
      return [0,.25,.5,.75,.999].every(phase=>{
        animation.currentTime=duration*phase;
        const r=el.getBoundingClientRect();
        return r.left>=area.left-.5&&r.right<=area.right+.5&&r.top>=area.top-.5&&r.bottom<=area.bottom+.5;
      });
    }),"flipped, resized decor fish remains inside its own area");
    await page.getByRole("button",{name:"Undo Fish"}).tap();
    assert.equal(await decorTrack.count(),0);
    // The first outline keeps its shape when a second visible window is
    // authored. Each remains independently selectable, even with fish present.
    await create.tap();
    await page.getByRole("button",{name:"Create Swim Area",pressed:true}).waitFor();
    await decorSurface.scrollIntoViewIfNeeded();
    const secondBounds=await decorSurface.boundingBox();
    await drag({x:secondBounds.x+secondBounds.width*.30,y:secondBounds.y+secondBounds.height*.77},
      {x:secondBounds.x+secondBounds.width*.77,y:secondBounds.y+secondBounds.height*.94});
    await page.getByRole("button",{name:"Create Swim Area",pressed:false}).waitFor();
    const outlines=page.getByTestId("decor-swim-area-outline");
    assert.equal(await outlines.count(),2);
    assert.equal(await outlines.first().locator("polygon").getAttribute("points"),shape);
    await page.getByRole("button",{name:"Area 2",exact:true}).tap();
    await page.getByRole("button",{name:"Area 2",pressed:true}).waitFor();
    const secondCorner=page.getByTestId("swim-corner-0");
    await secondCorner.scrollIntoViewIfNeeded();
    const secondBox=await secondCorner.boundingBox();
    await drag({x:secondBox.x+secondBox.width/2,y:secondBox.y+secondBox.height/2},
      {x:secondBox.x+secondBox.width/2+20,y:secondBox.y+secondBox.height/2+5});
    await page.getByText("Swim area adjusted.",{exact:true}).waitFor();
    const secondShape=await outlines.last().locator("polygon").getAttribute("points");
    assert.notEqual(secondShape,"0,0 100,0 100,100 0,100");
    assert.equal(await outlines.first().locator("polygon").getAttribute("points"),shape);
    await addDecorFish("Golden Fish",1);
    await page.getByRole("button",{name:"Select Silver Fish",exact:true}).tap();
    await page.getByRole("button",{name:"Select Silver Fish",pressed:true,exact:true}).waitFor();
    await decorSurface.tap({position:{x:surface.width*.55,y:surface.height*.86}});
    await page.getByText("2 fish in tank",{exact:true}).waitFor();
    assert.equal(await decorTrack.count(),2);
    assert.equal(await decorPreview.locator("[data-decor-swim-habitat]").count(),1);
    assert.ok(await decorPreview.locator("[data-world-swim-bubble]").count()>=2,"each linked decor window has its own clipped bubbles");
    const decorTail = decorPreview.locator('[data-fish-part="tail"]').first();
    await decorTail.waitFor();
    assert.equal(await decorTail.evaluate(el=>getComputedStyle(el).animationName),"fishTailWag");
    await page.getByRole("button",{name:"Area 1",exact:true}).tap();
    await page.getByRole("button",{name:"Remove Area",exact:true}).tap();
    await page.getByText("2 fish in tank",{exact:true}).waitFor();
    assert.equal(await outlines.count(),1);
    assert.equal(await outlines.first().locator("polygon").getAttribute("points"),secondShape);
    assert.equal(await decorTrack.count(),2,"deleting one window keeps the pooled population");
    await page.getByRole("button",{name:"Undo Fish"}).tap();
    await page.getByText("1 fish in tank",{exact:true}).waitFor();
    assert.equal(await decorTrack.getAttribute("data-fish-species"),fish.id,"undo works across windows");
    await page.getByRole("button",{name:"Area 1",exact:true}).tap();
    await page.getByRole("button",{name:"Remove Area",exact:true}).tap();
    await page.getByRole("button",{name:"Remove last area & fish?",exact:true}).waitFor();
    assert.equal(await decorTrack.count(),1,"last-window removal requires confirmation");
    await page.getByRole("button",{name:"Remove last area & fish?",exact:true}).tap();
    assert.equal(await decorTrack.count(),0);
    assert.equal(await outlines.count(),0);
    assert.deepEqual(errors,[]);
    console.log("PASS "+label+": compact dock, hide-on-drag, cancellation, drop through former menu, touch reshape, drag and tap fish, normalized save, room isolation, bounded swimming, reduced motion, offscreen culling, actual facing, rarity, bottom zones, intermittent schools and decor-local touch reshape, open/close outlines, placement, flip, resize and undo");
    } catch(error) {
      console.error(label+" recent input events",JSON.stringify(await page.evaluate(()=>window.__swimEvents)));
      console.error("page errors",errors);
      throw error;
    } finally {await context.close();}
  }
} finally {await browser.close();await server.close();}
