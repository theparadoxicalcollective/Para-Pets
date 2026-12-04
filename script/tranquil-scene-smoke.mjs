import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "vite";
import { chromium, webkit } from "playwright";
import sharp from "sharp";

const root="/api/admin/tranquil/scenes",plantRoot="/api/admin/animated-plants",insectRoot="/api/admin/animated-insects";
const sceneId=randomUUID(),petId=randomUUID(),fishId=randomUUID();
const artwork=await sharp({create:{width:1600,height:800,channels:3,background:"#366e64"}}).png().toBuffer();
const replacementArt=await sharp({create:{width:800,height:1200,channels:3,background:"#294d37"}}).png().toBuffer();
const objectArt=await sharp({create:{width:80,height:80,channels:4,background:"#e5b957"}}).png().toBuffer();
const imageUrl="data:image/png;base64,"+objectArt.toString("base64");
// An off-center shoulder on two full transparent canvases, like the
// admin's real wing uploads, not a cropped or opaque placeholder.
const paddedWing=async(tip)=>sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><path d="M32 49 L'+tip+'" stroke="#91d7c9" stroke-width="9" stroke-linecap="round"/></svg>')).png().toBuffer();
const paddedUp=await paddedWing("72 18"),paddedDown=await paddedWing("57 83");
const pet={shopItemId:petId,name:"Tiny Owl",imageUrl,parts:[],animationStyle:"float"};
const fish={id:fishId,name:"Golden Fish",imageUrl,facingDirection:"right",starRarity:2,fishSwimZone:"full"};
const fixtureId="/__tranquil-scene.tsx";
const fixture=`
import React from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getQueryFn } from "@/lib/queryClient";
import TranquilPage from "@/pages/TranquilPage";
import AnimatedPlantAdminPanel from "@/components/AnimatedPlantAdminPanel";
import SceneRoamEditor from "@/components/SceneRoamEditor";
import SceneRoamArtwork from "@/components/SceneRoamArtwork";
import "@/index.css";
const client=new QueryClient({defaultOptions:{queries:{retry:false,queryFn:getQueryFn({on401:"throw"})}}});
createRoot(document.getElementById("root")).render(<QueryClientProvider client={client}>{location.search==="?plants"?<AnimatedPlantAdminPanel/>:location.search==="?insects"?<AnimatedPlantAdminPanel kind="insect"/>:location.search==="?birds"?<AnimatedPlantAdminPanel kind="bird"/>:location.search==="?bird-perches"?<SceneRoamEditor scope="decor-world" sceneId="perch-fixture" imageUrl={"${imageUrl}"}/>:location.search==="?bird-player"?<div data-testid="player-decor" style={{position:"relative",width:"85vw",aspectRatio:1,margin:"auto"}}><SceneRoamArtwork scope="decor-world" sceneId="perch-fixture"/></div>:<TranquilPage userId="private-admin"/>}</QueryClientProvider>);
`;
const server=await createServer({server:{host:"127.0.0.1",port:4199,strictPort:true},plugins:[{
  name:"tranquil-fixture",resolveId:id=>id===fixtureId?id:null,load:id=>id===fixtureId?fixture:null,
  configureServer(s){s.middlewares.use(async(req,res,next)=>{
    if(!req.headers.accept?.includes("text/html"))return next();
    res.setHeader("Content-Type","text/html");
    res.end(await s.transformIndexHtml(req.url,'<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root" style="position:fixed;inset:0;overflow:auto"></div><script type="module" src="'+fixtureId+'"></script></body></html>'));
  });}
}]});
await server.listen();
const isWebKit=process.env.TRANQUIL_BROWSER==="webkit";
const browser=await (isWebKit?webkit:chromium).launch({headless:true,...(!isWebKit&&process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),...(!isWebKit?{args:["--no-sandbox"]}:{})});
try{
  for(const [width,height] of [[390,844],[834,1194]]){
    const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,timezoneId:"UTC"});
    const page=await context.newPage();page.setDefaultTimeout(12000);
    // Tranquil uses the viewer's local clock; fish intentionally rest from
    // 20:00 to 05:00. Fix daytime without freezing the animation clock.
    await page.clock.setFixedTime(new Date("2026-11-27T12:00:00Z"));
    let saved=null,plantSaved=null,insectSaved=null,backgroundReplaced=false;
    const roam={revision:0,areas:[],catalog:{}};
    const mothParts = (parts, view) => parts.map(part=>({id:randomUUID(),part,view,x:.5,y:.5,width:.6,height:.6,pivotX:.5,pivotY:.5}));
    const moth={id:randomUUID(),name:"Pond Moth",aspect:1,variant:"flying",layers:[
      ...mothParts(["body","head","leftWing","rightWing","leftAntenna","rightAntenna"],"front"),
      ...mothParts(["body","head","backWing","frontWing","backAntenna","frontAntenna"],"side"),
    ]};
    const bird={id:randomUUID(),name:"Pond Bird",aspect:1,revision:0,layers:[
      ...mothParts(["tail","body","leftWingUp","rightWingUp","leftWingDown","rightWingDown","head","openEyes"],"front"),
      ...mothParts(["tail","backWingUp","backWingDown","body","frontWingUp","frontWingDown","head","openEyes"],"side"),
    ].map(l=>l.part==="head"?{...l,x:.5,y:.3,width:.38,height:.34,pivotX:.5,pivotY:.86}:l.part==="openEyes"?{...l,x:.5,y:.27,width:.32,height:.1}:l.part==="frontWingUp"||l.part==="frontWingDown"?{...l,width:1,height:1}:l)};
    const paddedBirdLayers=new Map(bird.layers.filter(l=>l.part==="frontWingUp"||l.part==="frontWingDown").map(l=>[l.id,l.part==="frontWingUp"?paddedUp:paddedDown]));
    const decorRoam={revision:0,areas:[],catalog:{["bird:"+bird.id]:bird,["insect:"+moth.id]:moth}};
    const errors=[],writes=[],foreignWrites=[];
    page.on("pageerror",error=>errors.push(error.message));
    await page.addInitScript(()=>{
      window.__tranquilEvents=[];
      for(const type of ["pointerdown","pointerup","pointercancel","click"]) document.addEventListener(type,e=>{
        const target=e.target.closest?.("button,[data-testid]")??e.target;
        window.__tranquilEvents.push({type,pointer:e.pointerType,target:target.getAttribute?.("aria-label")??target.getAttribute?.("data-testid")??target.textContent?.slice(0,60),x:e.clientX,y:e.clientY});
        if(window.__tranquilEvents.length>35)window.__tranquilEvents.shift();
      },true);
    });
    await page.route("**/api/**",async route=>{
      const request=route.request(),path=new URL(request.url()).pathname,method=request.method();
      if(path==="/api/admin/scene-roam/tranquil/"+sceneId){
        if(method==="PUT"){
          const data=request.postDataJSON();
          assert.equal(data.revision,roam.revision);
          roam.revision++;roam.areas=data.areas;
          roam.catalog={["insect:"+moth.id]:moth,["bird:"+bird.id]:bird};
        }
        return route.fulfill({json:roam});
      }
      if(path==="/api/admin/scene-roam/decor-world/perch-fixture"||path==="/api/scene-roam/decor-world/perch-fixture"){
        if(method==="PUT"){
          const data=request.postDataJSON();
          assert.equal(path,"/api/admin/scene-roam/decor-world/perch-fixture");
          assert.equal(data.revision,decorRoam.revision);
          decorRoam.revision++;decorRoam.areas=data.areas;
        }
        return route.fulfill({json:decorRoam});
      }
      if(path==="/api/admin/animated-birds")return route.fulfill({json:[bird]});
      if(path.includes("/artwork/")&&(path.startsWith("/api/admin/animated-birds/")||path.startsWith("/api/scene-roam/artwork/bird/")))return route.fulfill({contentType:"image/png",body:paddedBirdLayers.get(path.split("/").at(-1))??objectArt});
      if(path==="/api/admin/animated-birds/"+bird.id)return route.fulfill({json:bird});
      if(path==="/api/admin/animated-birds/"+bird.id+"/layers"&&method==="POST"){
        const data=request.postDataJSON();
        assert.equal(data.revision,bird.revision);
        const {id,...placement}=data.placement;
        assert.equal(placement.view,"side");
        assert.equal(placement.part,"openEyes");
        assert.ok(!bird.layers.some(l=>l.view===placement.view&&l.part===placement.part));
        assert.match(data.imageData,/^data:image\/png;base64,/);
        bird.layers.push({id:randomUUID(),...placement});
        bird.revision++;
        return route.fulfill({status:201,json:bird});
      }
      if(path===insectRoot&&method==="GET"&&!page.url().includes("?insects"))return route.fulfill({json:[moth]});
      if(path==="/api/admin/mini-pets")return route.fulfill({json:[pet]});
      if(path==="/api/admin/decor-swim/fish-catalog")return route.fulfill({json:{fish:[fish],more:false}});
      if(path.startsWith(plantRoot)){
        if(path.includes("/artwork/"))return route.fulfill({contentType:"image/png",body:objectArt});
        if(method==="GET")return route.fulfill({json:path===plantRoot?(plantSaved?[plantSaved]:[]):plantSaved});
        const data=request.postDataJSON();
        if(path===plantRoot&&method==="POST"){plantSaved={id:randomUUID(),name:data.name,aspect:1,revision:0,layers:[]};}
        else if(path.endsWith("/layers")){
          assert.equal(data.revision,plantSaved.revision);
          if(method==="POST"){const {x,y,width,height}=data.placement;plantSaved.layers.push({id:randomUUID(),x,y,width,height});}
          else plantSaved.layers=data.layers;
          plantSaved.revision++;
        }else throw Error("Unexpected plant write "+path);
        return route.fulfill({json:plantSaved});
      }
      if(path.startsWith(insectRoot)){
        if(path.includes("/artwork/"))return route.fulfill({contentType:"image/png",body:objectArt});
        if(method==="GET")return route.fulfill({json:path===insectRoot?(insectSaved?[insectSaved]:[]):insectSaved});
        const data=request.postDataJSON();
        if(path===insectRoot&&method==="POST"){insectSaved={id:randomUUID(),name:data.name,variant:data.variant,aspect:1,revision:0,layers:[]};}
        else if(path.endsWith("/layers")){
          assert.equal(data.revision,insectSaved.revision);
          if(method==="POST"){
            const {id,...placement}=data.placement;
            assert.ok(!insectSaved.layers.some(layer=>layer.part===placement.part&&(layer.view??"front")===(placement.view??"front")));
            insectSaved.layers.push({id:randomUUID(),...placement});
          }else insectSaved.layers=data.layers;
          insectSaved.revision++;
        }else throw Error("Unexpected insect write "+path);
        return route.fulfill({json:insectSaved});
      }
      if(!path.startsWith(root)){if(method!=="GET")foreignWrites.push(path);return route.fulfill({status:404});}
      if(path.includes("/artwork/"))return route.fulfill({contentType:"image/png",body:path.endsWith("/background")?(backgroundReplaced?replacementArt:artwork):objectArt});
      if(method==="GET")return route.fulfill({json:path===root?(saved?[{id:saved.id,name:saved.name,aspect:saved.aspect,updatedAt:saved.updatedAt}]:[]):saved});
      const data=request.postDataJSON();writes.push({method,path,data});
      if(path===root&&method==="POST"){
        assert.match(data.imageData,/^data:image\/png;base64,/);
        saved={id:sceneId,name:data.name,aspect:2,revision:0,updatedAt:"2026-11-29T00:00:00Z",darkness:0,items:[],swimAreas:[],swimFish:[],miniPets:[]};
      }else{
        assert.equal(data.revision,saved.revision);
        if(path.endsWith("/layout")){saved.items=data.items;saved.darkness=data.darkness;saved.miniPets=saved.items.some(i=>i.kind==="mini_pet")?[pet]:[];}
        else if(path.endsWith("/decor"))saved.items.push({id:randomUUID(),name:data.name,kind:"decor",assetId:null,effectType:null,effectColor:null,xPct:data.xPct,yPct:data.yPct,size:100,rotation:0,flipped:false});
        else if(path.endsWith("/background")){backgroundReplaced=true;saved.aspect=2/3;saved.darkness=0;saved.items=[];saved.miniPets=[];saved.swimAreas=[];saved.swimFish=[];}
        else if(path.endsWith("/swim-areas")){saved.swimAreas=data.areas;saved.swimFish=[fish];}
        else throw Error("Unexpected private write "+path);
        saved.revision++;
      }
      return route.fulfill({json:saved});
    });
    try{
      const button=(name)=>page.getByRole("button",{name,exact:true});
      const tap=async(name)=>button(name).tap();
      const wait=async(fn)=>{for(let i=0;i<100;i++){if(fn())return;await page.waitForTimeout(100);}throw Error("State did not save");};
      const drag=async(x1,y1,x2,y2)=>{
        if(!isWebKit){
          const cdp=await context.newCDPSession(page);
          await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:x1,y:y1}]});
          for(let i=1;i<=8;i++)await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:x1+(x2-x1)*i/8,y:y1+(y2-y1)*i/8}]});
          await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});await cdp.detach();
        }else{
          // Playwright WebKit exposes real native touch taps; mouse pointer
          // drags cover the same pointer lifecycle without synthetic events.
          await page.mouse.move(x1,y1);await page.mouse.down();await page.mouse.move(x2,y2,{steps:8});await page.mouse.up();
        }
      };
      await page.goto("http://127.0.0.1:4199/admin/tranquil");
      await tap("+ Design Tranquil Scene");
      await page.getByRole("textbox",{name:"Scene name"}).fill("My quiet lake");
      await page.getByLabel("Add Scene Background").setInputFiles({name:"lake.png",mimeType:"image/png",buffer:artwork});
      await tap("Continue to Design");await page.getByTestId("tranquil-view").waitFor();
      await page.waitForFunction(()=>!document.querySelector('[data-testid="tranquil-view"]')?.disabled);
      const art=page.getByTestId("tranquil-artwork");
      await page.waitForFunction(()=>document.querySelector('[data-testid=tranquil-artwork] img')?.complete && document.querySelector('[data-testid=tranquil-artwork] img')?.naturalWidth>0);
      const box=await art.boundingBox();assert.ok(Math.abs(box.height-height)<2);assert.ok(Math.abs(box.width-height*2)<3);
      await drag(width*.7,height*.45,width*.3,height*.45);
      assert.ok((await art.boundingBox()).x<box.x-40,"wide artwork responds to drag");
      // Place a sleeping spot then a Mini Pet at the same position.
      await tap("Add Effects");await tap("Add Sleeping Spot");
      await wait(()=>saved.items.length===1);
      await tap("Add Mini Pet");await tap("Place Mini Pet Tiny Owl");
      await wait(()=>saved.items.length===2);
      await page.locator('[data-mini-pet-sleeping="true"]').waitFor();
      // Move uploaded decor away from the sleeping pet.
      await tap("Add Decor");await page.getByLabel("Upload Decor Artwork").setInputFiles({name:"plant.png",mimeType:"image/png",buffer:objectArt});
      await tap("Place Decoration");await wait(()=>saved.items.length===3);
      const decorId=saved.items[2].id;
      // The mocked API records a write before React receives the response.
      // Wait for the newly selected decoration to be rendered/enabled, not
      // merely for the backend write; slower hosted runners need this too.
      await page.locator('[data-tranquil-item="'+decorId+'"]').waitFor();
      await page.getByTestId("tranquil-selection").getByRole("button",{name:"Increase size"}).waitFor();
      await page.waitForFunction(()=>!document.querySelector('[aria-label="Increase size"]')?.disabled);
      const originalX=saved.items[2].xPct;
      await drag(width*.5,height*.5,width*.7,height*.52);
      await wait(()=>Math.abs(saved.items[2].xPct-originalX)>.02);
      const movedX=saved.items[2].xPct;
      // Selected artwork initially shares the sleeping spot, so choose a
      // separate placement by panning before adding a campfire.
      await tap("Increase size");await wait(()=>saved.items[2].size===110);
      await tap("Done");
      await drag(width*.2,height*.4,width*.5,height*.4);
      await tap("Add Effects");await tap("Add Campfire");
      await wait(()=>saved.items.length===4);
      await tap("Add Effects");await tap("Add Lamp Light");
      await wait(()=>saved.items.length===5);
      await tap("Lighting");
      const slider=page.getByRole("slider",{name:"Scene darkness"});
      await slider.fill("65");await tap("Save Lighting");await wait(()=>saved.darkness===65);
      await tap("Add Insect");
      assert.equal(await page.getByAltText("Scene preview").count(),0);
      await tap("Create Roam Area");
      await drag(width*.2,height*.25,width*.8,height*.5);
      await wait(()=>roam.areas.length===1);
      await tap("Pond Moth");
      await page.touchscreen.tap(width*.5,height*.37);
      await wait(()=>roam.areas[0].creatures[0]?.assetId===moth.id);
      assert.ok(roam.areas[0].creatures[0].start,"insect placement records the tapped starting spot");
      await tap("Done");
      await tap("Add Bird");
      await tap("Pond Bird");
      const birdSpot={x:width*.57,y:height*.41};
      await page.touchscreen.tap(birdSpot.x,birdSpot.y);
      await wait(()=>roam.areas[0].creatures[1]?.assetId===bird.id);
      const birdPlaced=roam.areas[0].creatures[1];
      assert.ok(birdPlaced.perch&&birdPlaced.perchOnly===false);
      const marker=page.locator('[data-bird-perch-marker="'+birdPlaced.id+'"]');
      await marker.waitFor();
      const markerBox=await marker.boundingBox();
      assert.ok(Math.hypot(markerBox.x+markerBox.width/2-birdSpot.x,markerBox.y+markerBox.height/2-birdSpot.y)<3,"tap is stored as the actual bird perch");
      await tap("Done");
      const flight = page.locator('[data-roam-kind="insect"]').first();
      await flight.waitFor({state:"visible"});
      const track = await flight.evaluate(async el => {
        const style = getComputedStyle(el);
        const animations = el.getAnimations({subtree:true}).filter(a=>/^insect-(flight|land)-/.test(a.animationName));
        if (animations.length!==8) throw Error("Horizontal, vertical, airborne and landing poses must share one track");
        const air = el.querySelector('[data-roam-pose="airborne"]');
        const returning = el.querySelector('[data-roam-pose="airborne-return"]');
        const first = el.querySelector('[data-roam-pose="land-first"]');
        const second = el.querySelector('[data-roam-pose="land-second"]');
        const track = el.querySelector("[data-roam-flight-track]");
        const views = [air,returning,first,second];
        const duration = Number.parseFloat(style.animationDuration)*1000;
        const delay = Number.parseFloat(style.animationDelay)*1000;
        const area = el.parentElement.getBoundingClientRect();
        const base = duration*(Math.ceil(Math.abs(delay)/duration)+1)+delay;
        for (const animation of animations) animation.pause();
        await Promise.all(animations.map(animation=>animation.ready));
        for (const animation of animations) animation.currentTime=0;
        const startsPerched = Number(getComputedStyle(second).opacity)===1 && second.querySelector("[data-insect-view]").dataset.insectView==="side";
        const samples = [];
        const inside = rect => rect.left>=area.left-1 && rect.right<=area.right+1 && rect.top>=area.top-1 && rect.bottom<=area.bottom+1;
        const opacity = pose => Number.parseFloat(getComputedStyle(pose).opacity);
        for (let i=0;i<=100;i++) {
          for (const animation of animations) animation.currentTime = base + duration*i/100;
          const rotations = [air,returning].map(pose=>new DOMMatrix(getComputedStyle(pose).transform));
          const rect = track.getBoundingClientRect();
          samples.push({
            x:rect.left+rect.width/2, y:rect.top+rect.height/2,
            determinants:rotations.map(matrix=>matrix.m11*matrix.m22-matrix.m12*matrix.m21),
            angles:rotations.map(matrix=>Math.atan2(matrix.m12,matrix.m11)),
            opacity:views.map(opacity),
            inside:views.every(pose=>opacity(pose)<.001||inside(pose.getBoundingClientRect())),
          });
        }
        const handoffs = [35.99,36.01,49.99,50.01,85.99,86.01,99.99,.01].map(pct=>{
          for (const animation of animations) animation.currentTime=base+duration*pct/100;
          return views.map(opacity);
        });
        const poses = views.map(pose=>pose.querySelector("[data-insect-view]").dataset.insectView);
        const wingElements = [air.querySelector('[data-insect-part="frontWing"]'),returning.querySelector('[data-insect-part="leftWing"]'),first.querySelector('[data-insect-part="leftWing"]'),second.querySelector('[data-insect-part="frontWing"]')];
        const wings = wingElements.map(wing=>Number.parseFloat(getComputedStyle(wing).animationDuration));
        // In both views, flex the wing at its authored joint. A transform
        // around this point must not translate the hinge itself.
        const wingFlex = [];
        for (const wing of wingElements.slice(0,2)) {
          const animation=wing.getAnimations()[0];
          animation.pause();
          await animation.ready;
          animation.currentTime=animation.effect.getTiming().duration/2;
          const computed=getComputedStyle(wing);
          const matrix=new DOMMatrix(computed.transform);
          const [x,y]=computed.transformOrigin.split(" ").map(Number.parseFloat);
          const pivotTransform=new DOMMatrix().translate(x,y).multiply(matrix).translate(-x,-y);
          const moved=pivotTransform.transformPoint(new DOMPoint(x,y));
          wingFlex.push({distance:Math.hypot(moved.x-x,moved.y-y),determinant:matrix.m11*matrix.m22-matrix.m12*matrix.m21});
          animation.play();
        }
        for (const animation of animations) animation.play();
        const facing=air.dataset.roamFacing;
        const mirror=new DOMMatrix(getComputedStyle(air.querySelector(".roam-insect-direction")).transform);
        return {samples,poses,wings,wingFlex,duration,facing,reflection:mirror.m11,startsPerched,handoffs};
      });
      const points=track.samples;
      assert.deepEqual(track.poses,["side","front","front","side"],"alternate front- and side-facing perches");
      assert.equal(track.startsPerched,true,"a newly placed insect begins at its side-facing perch");
      assert.deepEqual(track.handoffs,[[1,0,0,0],[0,0,1,0],[0,0,1,0],[0,1,0,0],[0,1,0,0],[0,0,0,1],[0,0,0,1],[1,0,0,0]],"solid one-frame handoffs before and after every pose switch");
      assert.ok(track.duration>=20000 && track.duration<=24000,"default travel is slower");
      assert.ok(points.every(p=>p.determinants.every(d=>Math.abs(d-1)<.002) && p.inside),"banking stays full-width and within the authored area");
      assert.ok(points.every(p=>p.opacity.every(o=>o===0||o===1) && p.opacity.reduce((a,b)=>a+b,0)===1),"exactly one fully opaque insect pose throughout the entire cycle, including frame switches");
      assert.ok(Math.max(...points.map(p=>p.x))-Math.min(...points.map(p=>p.x))>4 && Math.max(...points.map(p=>p.y))-Math.min(...points.map(p=>p.y))>4,"wandering flight covers both axes");
      assert.ok(points.some(p=>p.angles.some(a=>Math.abs(a)>.1)) && points.every(p=>p.angles.every(a=>Math.abs(a)<Math.PI/4)),"the insect gently banks without flipping upside down");
      const direction=track.facing==="right"?1:-1;
      assert.equal(track.reflection,track.facing==="right"?-1:1,"left-authored side artwork mirrors only for rightward travel");
      assert.ok(direction*(points[36].x-points[0].x)>1,"the airborne side pose faces the direction traveled");
      assert.ok(points.slice(1,37).every((p,i)=>direction*(p.x-points[i].x)>=-.01),"outbound flight never moves backward");
      assert.ok(points.slice(51,87).every((p,i)=>direction*(p.x-points[i+50].x)<=.01),"return flight never reverses unexpectedly");
      const sameSpot = (a,b)=>Math.hypot(a.x-b.x,a.y-b.y)<1;
      assert.ok(sameSpot(points[36],points[43]) && sameSpot(points[43],points[50]),"front landing stays still");
      assert.ok(sameSpot(points[86],points[93]) && sameSpot(points[93],points[100]),"side landing stays still");
      assert.ok(points[20].opacity[0]>.99 && points[67].opacity[1]>.99 && points[43].opacity[2]>.99 && points[93].opacity[3]>.99,"flight, front perch, flight, side perch");
      assert.ok(track.wings[2]>track.wings[0]*2 && track.wings[3]>track.wings[1]*2,"landed wing beats are much slower");
      assert.ok(track.wingFlex.every(p=>p.distance<.001 && p.determinant>.6 && p.determinant<.9),"wing flex keeps the authored pivot attached");
      assert.ok(sameSpot(points[0],points[100]),"the flight loops without jumping");
      const perchedBird=page.locator('[data-roam-kind="bird"]').first();
      const birdBehavior=await perchedBird.evaluate(async el=>{
        const pose=(name)=>el.querySelector('[data-bird-pose="'+name+'"]');
        const rest=pose("perched"),out=pose("flight-out"),back=pose("flight-return"),track=el.querySelector("[data-bird-track]");
        const parts=name=>rest.querySelector('[data-bird-part="'+name+'"]');
        const opacity=node=>Number.parseFloat(getComputedStyle(node).opacity);
        const duration=Number.parseFloat(getComputedStyle(el).animationDuration)*1000;
        const delay=Number.parseFloat(getComputedStyle(el).animationDelay)*1000;
        const animations=el.getAnimations({subtree:true}).filter(a=>a.animationName?.startsWith("bird-")&&Math.abs(a.effect.getTiming().duration-duration)<2);
        for(const a of animations)a.pause();
        await Promise.all(animations.map(a=>a.ready));
        const seek=t=>animations.forEach(a=>a.currentTime=t);
        const read=()=>{
          const r=track.getBoundingClientRect(),area=el.parentElement.getBoundingClientRect();
          return {x:r.left+r.width/2,y:r.bottom,poses:[rest,out,back].map(opacity),
            wings:[parts("leftWingUp"),parts("leftWingDown"),parts("rightWingUp"),parts("rightWingDown")].map(opacity),
            eyes:opacity(parts("openEyes")),sleep:opacity(rest.querySelector('[data-bird-state="sleep"]')),
            head:getComputedStyle(parts("head").parentElement).transform,
            inside:r.left>=area.left-1&&r.right<=area.right+1&&r.top>=area.top-1&&r.bottom<=area.bottom+1};
        };
        seek(0);const initial=read();
        const samples=[];
        for(let i=0;i<=200;i++){seek(delay+duration*i/200);samples.push(read());}
        // Head and eye overlay must share one transformed neck-pivot group.
        const linked=parts("head").parentElement===parts("openEyes").parentElement;
        const sideHead=out.querySelector('[data-bird-part="head"]'),sideEyes=out.querySelector('[data-bird-part="openEyes"]');
        const sideEyesLinked=sideEyes.parentElement===sideHead.parentElement&&opacity(sideEyes)===1;
        const tailName=getComputedStyle(parts("tail")).animationName;
        const viewNames=[rest,out,back].map(p=>p.querySelector('[data-bird-view]').dataset.birdView);
        const facing=out.dataset.birdFacing;
        const mirrorTransform=getComputedStyle(out.querySelector(".scene-bird-direction")).transform;
        const mirrored=mirrorTransform==="none"?1:new DOMMatrix(mirrorTransform).m11;
        const wingFrames=[];
        for(const [wrapper,part] of [[out,"frontWing"]]){
          const up=wrapper.querySelector('[data-bird-part="'+part+'Up"]'),down=wrapper.querySelector('[data-bird-part="'+part+'Down"]');
          const ani=[...up.getAnimations(),...down.getAnimations()];
          for(const a of ani)a.pause();
          await Promise.all(ani.map(a=>a.ready));
          for(const a of ani)a.currentTime=0;
          const closed=[opacity(up),opacity(down)];
          const sample=phase=>{
            for(const a of ani)a.currentTime=a.effect.getTiming().duration*phase;
            return {opacity:[opacity(up),opacity(down)],matrix:[up,down].map(node=>{
              const m=new DOMMatrix(getComputedStyle(node).transform);
              return {angle:Math.atan2(m.m12,m.m11),determinant:m.m11*m.m22-m.m12*m.m21};
            })};
          };
          const before=sample(.03),preSwitch=sample(.059),postSwitch=sample(.061),middle=sample(.06),open=sample(.12),second=sample(.36),glide=sample(.72),end=sample(1);
          const stroke=Array.from({length:101},(_,i)=>sample(i/100).opacity);
          wingFrames.push({closed,before,preSwitch,postSwitch,middle,open,second,glide,end,stroke,cycle:ani[0].effect.getTiming().duration});
          for(const a of ani)a.play();
        }
        // The front return flaps the same open art on every beat; the
        // folded frame is never painted, including at the stroke bottom.
        const frontOpen=back.querySelector('[data-bird-part="leftWingUp"]'),frontFolded=back.querySelector('[data-bird-part="leftWingDown"]');
        const frontFlap=frontOpen.getAnimations().find(a=>a.animationName==="bird-front-flap");
        frontFlap.pause();await frontFlap.ready;
        const frontFrames=[0,.03,.06,.12,.24,.36,.48,.60,.72,.82,1].map(phase=>{
          frontFlap.currentTime=frontFlap.effect.getTiming().duration*phase;
          const m=new DOMMatrix(getComputedStyle(frontOpen).transform);
          return {open:opacity(frontOpen),folded:opacity(frontFolded),foldedDisplay:getComputedStyle(frontFolded).display,
            foldedAnimations:frontFolded.getAnimations().length,angle:Math.atan2(m.m12,m.m11),det:m.m11*m.m22-m.m12*m.m21};
        });
        frontFlap.play();
        // Breathing is an independent continuous clock during both rest
        // and a nap. Its transform must never move the bottom-center anchor.
        const rig=rest.querySelector("[data-bird-rig]"),breath=rig.getAnimations().find(a=>a.animationName==="bird-breathe");
        breath.pause();await breath.ready;
        const breatheAt=()=>{
          breath.currentTime=0;
          const before=rig.getBoundingClientRect();
          breath.currentTime=breath.effect.getTiming().duration*.42;
          const after=rig.getBoundingClientRect();
          return {scale:after.height/before.height,anchor:Math.hypot(before.bottom-after.bottom,before.left+before.width/2-after.left-after.width/2)};
        };
        seek(delay+duration*.05);const awakeBreath=breatheAt();
        seek(delay+duration*.30);const sleepBreath=breatheAt();
        breath.play();
        for(const a of animations)a.play();
        return {initial,samples,linked,sideEyesLinked,tailName,viewNames,wingFrames,frontFrames,awakeBreath,sleepBreath,facing,mirrored,delay,duration,areaWidth:el.parentElement.getBoundingClientRect().width,areaHeight:el.parentElement.getBoundingClientRect().height};
      });
      const bs=birdBehavior.samples;
      assert.deepEqual(birdBehavior.viewNames,["front","side","front"]);
      assert.ok(birdBehavior.sideEyesLinked,"side-facing open eyes stay visible and attached to their head in flight");
      assert.ok(birdBehavior.delay>=0&&birdBehavior.duration>=70000&&birdBehavior.duration<=88000);
      assert.deepEqual(birdBehavior.initial.poses,[1,0,0]);
      assert.deepEqual(birdBehavior.initial.wings,[0,1,0,1],"bird begins with wings down");
      assert.equal(birdBehavior.initial.eyes,1);
      assert.equal(birdBehavior.initial.sleep,0);
      assert.ok(Math.hypot(birdBehavior.initial.x-birdSpot.x,birdBehavior.initial.y-birdSpot.y)<3,"bird's feet start on the tapped perch");
      assert.ok(bs.every(p=>p.poses.every(v=>v===0||v===1)&&p.poses.reduce((a,b)=>a+b,0)===1),"whole poses switch cleanly with no crossfade or disappearance");
      assert.ok(bs.every(p=>p.wings.every(v=>v===0||v===1)&&p.wings[0]+p.wings[1]===1&&p.wings[2]+p.wings[3]===1),"idle wings switch without translucent overlap or a missing frame");
      assert.ok(sameSpot(bs[0],bs[40])&&sameSpot(bs[0],bs[80])&&sameSpot(bs[0],bs[164])&&sameSpot(bs[0],bs[200]),"idle and landing keep the exact same perch");
      assert.equal(bs[22].wings[0],1,"standing bird stretches its wings");
      assert.equal(bs[13].eyes,0,"the head's painted closed eyes show for a blink");
      assert.equal(bs[13].sleep,0,"a blink is not a nap");
      assert.equal(bs[60].eyes,0);assert.equal(bs[60].sleep,1);assert.deepEqual(bs[60].wings,[0,1,0,1]);
      assert.equal(bs[78].eyes,1);assert.equal(bs[78].sleep,0);
      assert.ok(birdBehavior.linked&&bs[10].head!=="none"&&bs[10].head!==bs[0].head);
      assert.equal(birdBehavior.tailName,"bird-tail");
      assert.ok(bs[108].poses[1]===1&&bs[124].poses[2]===1&&bs[142].poses[1]===1&&bs[156].poses[2]===1,"side and front poses alternate during the swirl");
      const heading=birdBehavior.facing==="right"?1:-1;
      assert.ok(heading*(bs[112].x-bs[88].x)>birdBehavior.areaWidth*.15,"side art faces a substantial flight away from its perch");
      assert.ok(heading*(bs[112].x-bs[132].x)>birdBehavior.areaWidth*.25,"crosses to the opposite side on the lower arc");
      assert.ok(heading*(bs[146].x-bs[132].x)>birdBehavior.areaWidth*.20,"swoops outward a second time");
      assert.ok(bs[122].y-Math.min(bs[100].y,bs[140].y)>birdBehavior.areaHeight*.12,"the path loops across upper and lower depths");
      for(const [from,to,way] of [[88,112,heading],[116,132,-heading],[136,146,heading],[150,164,-heading]]){
        for(let i=from+1;i<=to;i++)assert.ok(way*(bs[i].x-bs[i-1].x)>=-.05,"flight pose always matches its horizontal travel");
      }
      for(const [from,to] of [[112,116],[132,136],[146,150]]){
        for(let i=from+1;i<=to;i++)assert.ok(Math.abs(bs[i].x-bs[from].x)<.1,"pose switches only while turning");
      }
      assert.equal(birdBehavior.mirrored,heading===1?-1:1);
      assert.ok(!sameSpot(bs[0],bs[108])&&bs[108].inside&&bs[130].inside&&bs[145].inside);
      for(const frames of birdBehavior.wingFrames){
        assert.deepEqual(frames.closed,[0,1]);assert.deepEqual(frames.open.opacity,[1,0]);
        assert.deepEqual(frames.second.opacity,[1,0]);assert.deepEqual(frames.glide.opacity,[1,0]);assert.deepEqual(frames.end.opacity,[0,1]);
        assert.ok(frames.cycle>=4600&&frames.cycle<=5800,"three slower beats and a glide");
        assert.deepEqual(frames.preSwitch.opacity,[0,1],"down frame stays solid up to the switch");
        assert.deepEqual(frames.postSwitch.opacity,[1,0],"open frame replaces it immediately");
        assert.ok(frames.stroke.every(pair=>pair.every(v=>v===0||v===1)&&pair[0]+pair[1]===1),"no partial opacity, double-wing or missing-wing frame at any point");
        assert.ok(Math.abs(frames.before.matrix[1].angle)>.05,"folded wing begins rotating before the handoff");
        assert.ok(Math.abs(frames.middle.matrix[0].angle)>.2&&Math.abs(frames.middle.matrix[1].angle)>.2,"both authored wings travel through the intermediate stroke");
        assert.ok([frames.before,frames.middle,frames.open,frames.second,frames.glide,frames.end].every(f=>f.matrix.every(m=>m.determinant>.9)),"wing sweeps never mirror or collapse the artwork");
      }
      assert.ok(birdBehavior.frontFrames.every(f=>f.open===1&&f.folded===0&&f.foldedDisplay==="none"&&f.foldedAnimations===0&&Math.abs(f.det-1)<.001),"front flight never paints or animates folded wings");
      assert.ok(birdBehavior.frontFrames.some(f=>f.angle>.05)&&birdBehavior.frontFrames.some(f=>f.angle<-.05),"the open front artwork flaps in both directions");
      for(const breath of [birdBehavior.awakeBreath,birdBehavior.sleepBreath]){
        assert.ok(breath.scale>1.01&&breath.scale<1.025&&breath.anchor<.5,"subtle breathing keeps the perch stable throughout the nap");
      }
      await page.emulateMedia({reducedMotion:"reduce"});
      // The Chromium compositor applies media-query and CSS animation
      // changes asynchronously. Assert all four static frame styles in the
      // same rendered frame, not a stale snapshot right after emulateMedia.
      await page.waitForFunction(()=>{
        const el=document.querySelector('[data-roam-kind="insect"]');
        if(!el || !matchMedia("(prefers-reduced-motion: reduce)").matches || getComputedStyle(el).animationName!=="none")return false;
        const names=["airborne","airborne-return","land-first","land-second"];
        return names.every((name,i)=>{
          const frame=el.querySelector('[data-roam-pose="'+name+'"]');
          if(!frame)return false;
          const style=getComputedStyle(frame);
          return style.animationName==="none" && style.opacity===(i===3?"1":"0") && style.visibility===(i===3?"visible":"hidden");
        });
      });
      assert.equal(await flight.evaluate(el=>getComputedStyle(el).animationName),"none");
      assert.equal(await flight.locator('[data-roam-pose="airborne"]').evaluate(el=>getComputedStyle(el).opacity),"0");
      assert.equal(await flight.locator('[data-roam-pose="land-second"]').evaluate(el=>getComputedStyle(el).opacity),"1");
      assert.equal(await flight.locator('[data-roam-pose="land-first"]').evaluate(el=>getComputedStyle(el).opacity),"0");
      assert.equal(await flight.locator('[data-roam-pose="airborne-return"]').evaluate(el=>getComputedStyle(el).opacity),"0");
      assert.equal(await perchedBird.evaluate(el=>getComputedStyle(el).animationName),"none");
      assert.equal(await perchedBird.locator('[data-bird-pose="perched"]').evaluate(el=>getComputedStyle(el).opacity),"1");
      assert.equal(await perchedBird.locator('[data-bird-pose="flight-out"]').evaluate(el=>getComputedStyle(el).opacity),"0");
      assert.equal(await perchedBird.locator('[data-bird-pose="perched"] [data-bird-part="leftWingDown"]').evaluate(el=>getComputedStyle(el).opacity),"1");
      assert.equal(await perchedBird.locator('[data-bird-pose="perched"] [data-bird-rig]').evaluate(el=>getComputedStyle(el).animationName),"none");
      const sleepOverlay=perchedBird.locator('[data-bird-state="sleep"]');
      assert.deepEqual(await sleepOverlay.evaluate(el=>{
        const style=getComputedStyle(el);
        return [style.opacity,style.visibility,style.display,style.animationName];
      }),["0","hidden","none","none"],"switching to reduced motion during a nap hides and stops the Zzz overlay");
      assert.equal(await sleepOverlay.evaluate(el=>el.getAnimations({subtree:true}).length),0,"no hidden Zzz animation clocks keep running");
      await page.emulateMedia({reducedMotion:"no-preference"});
      assert.equal(await sleepOverlay.evaluate(el=>getComputedStyle(el).animationName),"bird-nap-zzz","restoring motion restores the nap cycle");
      await tap("Add Fish");await tap("Create Swim Area");
      await drag(width*.2,height*.25,width*.8,height*.5);
      await wait(()=>saved.swimAreas.length===1);
      await page.getByText("Swim area created. Choose a fish!",{exact:true}).waitFor();
      await page.getByTestId("world-fish-editor").getByRole("button",{name:"Add Fish",exact:true}).tap();
      await tap("Select Golden Fish");
      await page.getByText("Golden Fish: tap any marked water to place.",{exact:true}).waitFor();
      await page.touchscreen.tap(width*.5,height*.37);
      await wait(()=>saved.swimAreas[0]?.fish.length===1);
      await page.getByTestId("world-fish-editor").getByRole("button",{name:"Done",exact:true}).tap();
      await tap("View Scene");
      assert.equal(await page.getByTestId("tranquil-tools").count(),0);
      assert.equal(await page.getByTestId("tranquil-selection").count(),0);
      assert.equal(await page.getByTestId("world-fish-editor").count(),0);
      assert.equal(await page.locator("[data-tranquil-item]").count(),0);
      await page.locator("[data-world-fish]").waitFor();
      await page.locator('[data-mini-pet-sleeping="true"]').waitFor();
      await page.getByTestId("home-interior-darkness-layer").waitFor();
      const fishTrack=page.locator("[data-world-fish]").first();
      assert.equal(await fishTrack.evaluate(el=>getComputedStyle(el).animationPlayState),"running","fish swim in daytime live view");
      const before=await fishTrack.evaluate(el=>getComputedStyle(el).transform);
      await page.waitForFunction(before=>getComputedStyle(document.querySelector("[data-world-fish]")).transform!==before,before);

      // Cross both sleep boundaries in the same live scene. The lighting
      // hook resamples the local clock on pageshow, just as on app resume.
      const setClock=async iso=>{
        await page.clock.setFixedTime(new Date(iso));
        await page.evaluate(()=>window.dispatchEvent(new Event("pageshow")));
      };
      await setClock("2026-11-27T20:00:00Z");
      await page.waitForFunction(()=>document.querySelector("[data-world-swim-area]")?.getAttribute("data-world-animal-sleeping")==="true");
      assert.equal(await fishTrack.evaluate(el=>getComputedStyle(el).animationPlayState),"paused","fish rest at night in live view");
      assert.equal(await fishTrack.locator(".world-swim-rest-drift").evaluate(el=>getComputedStyle(el).animationName),"world-swim-rest-float");
      // WebKit may report the CSS pause before its pending animation pause
      // task and last compositor frame have settled. Sample only after the
      // browser has acknowledged the pause, not while the fish is stopping.
      const resting=await fishTrack.evaluate(async el=>{
        const animations=el.getAnimations();
        if(!animations.length)throw new Error("Missing fish travel animation");
        await Promise.all(animations.map(animation=>animation.ready));
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        if(animations.some(animation=>animation.pending||animation.playState!=="paused")){
          throw new Error("Fish travel animation did not pause at night");
        }
        return getComputedStyle(el).transform;
      });
      await page.waitForTimeout(700);
      assert.equal(await fishTrack.evaluate(el=>getComputedStyle(el).transform),resting,"resting fish float without travelling");

      await setClock("2026-11-28T05:00:00Z");
      await page.waitForFunction(()=>getComputedStyle(document.querySelector("[data-world-fish]")).animationPlayState==="running");
      assert.equal(await fishTrack.locator(".world-swim-rest-drift").evaluate(el=>getComputedStyle(el).animationName),"none");
      await page.waitForFunction(resting=>getComputedStyle(document.querySelector("[data-world-fish]")).transform!==resting,resting);
      await page.touchscreen.tap(width*.5,height*.3);
      assert.equal(await page.getByTestId("tranquil-tools").count(),0,"single tap stays in live view");
      await page.touchscreen.tap(width*.5,height*.3);
      await page.getByTestId("tranquil-tools").waitFor();
      await tap("← Scenes");await page.getByTestId("tranquil-open-"+sceneId).tap();
      await page.getByTestId("tranquil-view").waitFor();
      assert.equal(saved.items.length,5);
      assert.equal(saved.items.find(i=>i.id===decorId).size,110);
      assert.equal(saved.items.find(i=>i.id===decorId).xPct,movedX);
      // Canceling a reset leaves the entire saved scene untouched.
      await tap("Clear Scene");await tap("Done");assert.equal(saved.items.length,5);
      await tap("Clear Scene");
      await page.getByLabel("Add New Scene Background").setInputFiles({name:"forest.png",mimeType:"image/png",buffer:replacementArt});
      page.once("dialog",dialog=>dialog.accept());
      await tap("Clear & Continue to Design");await wait(()=>backgroundReplaced&&saved.items.length===0);
      await page.waitForFunction(()=>document.querySelector('[data-testid=tranquil-artwork] img')?.naturalWidth===800);
      assert.deepEqual([saved.items,saved.swimAreas,saved.swimFish,saved.miniPets,saved.darkness],[[],[],[],[],0]);
      assert.ok(Math.abs((await art.boundingBox()).height-height)<2);
      assert.equal(await page.locator("[data-world-fish]").count(),0);
      assert.equal(await page.getByTestId("scene-mini-pet").count(),0);

      // Admin catalog: upload still, add layers in authoring order, check the
      // shared grounded sway transform, adjust, reorder, and reopen.
      await page.goto("http://127.0.0.1:4199/admin/tranquil?plants");
      await tap("+ Create Plant");
      await page.getByRole("textbox",{name:"Plant name"}).fill("Breeze Fern");
      await page.getByLabel("Plant Still Image").setInputFiles({name:"fern.png",mimeType:"image/png",buffer:objectArt});
      await tap("Add Parts");
      await page.getByTestId("plant-parts-editor").waitFor();
      for(let i=0;i<2;i++){
        await tap("+ Add Layer");
        await page.getByLabel("Upload Layer Image").setInputFiles({name:"layer"+i+".png",mimeType:"image/png",buffer:objectArt});
        await page.getByTestId("plant-active-layer").waitFor();
        assert.equal(await page.getByRole("button",{name:"Size +",exact:true}).count(),1);
        await tap("Save Layer");await wait(()=>plantSaved.layers.length===i+1);
        await page.getByTestId("saved-plant-layer").nth(i).waitFor();
      }
      const initialOrder=plantSaved.layers.map(l=>l.id);
      const sway=page.getByTestId("animated-plant-sway");
      assert.deepEqual(await sway.locator("[data-plant-layer]").evaluateAll(els=>els.map(e=>e.dataset.plantLayer)),initialOrder);
      const anchored=await sway.evaluate(el=>{
        const style=getComputedStyle(el),m=new DOMMatrix(style.transform),origin=style.transformOrigin.split(" ").map(parseFloat);
        return {fixed:Math.abs(origin[1]-el.clientHeight)<2&&m.a===1&&m.b===0&&m.d===1&&m.e===0&&m.f===0,motion:m.c};
      });
      assert.ok(anchored.fixed,"plant sway is horizontally sheared around the fixed base");
      await page.waitForTimeout(750);
      assert.notEqual(await sway.evaluate(el=>new DOMMatrix(getComputedStyle(el).transform).c),anchored.motion,"plant sways");
      await tap("Move layer 2 back");await wait(()=>plantSaved.layers[0].id===initialOrder[1]);
      await page.waitForFunction(id=>document.querySelector('[data-testid=animated-plant-sway] [data-plant-layer]')?.getAttribute("data-plant-layer")===id,initialOrder[1]);
      await tap("Done");await page.getByText("Breeze Fern",{exact:true}).waitFor();
      await tap("Add Parts");await page.getByTestId("plant-parts-editor").waitFor();
      assert.deepEqual(plantSaved.layers.map(l=>l.id),[initialOrder[1],initialOrder[0]]);
      await page.goto("http://127.0.0.1:4199/admin/tranquil?insects");
      await tap("+ Add Flying Insect");
      await page.getByRole("textbox",{name:"Insect name"}).fill("Moon Moth");
      await page.getByLabel("Insect Still Image").setInputFiles({name:"moth.png",mimeType:"image/png",buffer:objectArt});
      await tap("Add Parts");await page.getByTestId("insect-parts-editor").waitFor();
      assert.equal(insectSaved.variant,"flying");
      const parts=["leftWing","rightWing","body","head","leftAntenna","rightAntenna"];
      for(let i=0;i<parts.length;i++){
        await tap("+ Add Layer");
        const select=page.getByLabel("Insect part");
        assert.equal(await select.locator("option").count(),parts.length-i);
        await select.selectOption(parts[i]);
        await page.getByLabel("Upload Layer Image").setInputFiles({name:parts[i]+".png",mimeType:"image/png",buffer:objectArt});
        await page.getByTestId("insect-active-layer").waitFor();
        assert.equal(await page.getByRole("button",{name:"Size +",exact:true}).count(),0);
        assert.equal(await page.getByRole("button",{name:"Size −",exact:true}).count(),0);
        if(i===0){
          await tap("Move Joint");
          const handle=page.getByTestId("artwork-joint-handle");
          await handle.scrollIntoViewIfNeeded();
          const box=await handle.boundingBox(),layerBox=await page.getByTestId("insect-active-layer").boundingBox();
          assert.ok(box&&layerBox,"joint is displayed above all artwork");
          assert.equal(await handle.evaluate(el=>el.contains(document.elementFromPoint(el.getBoundingClientRect().x+el.offsetWidth/2,el.getBoundingClientRect().y+el.offsetHeight/2))),true);
          await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
          await page.mouse.down();
          await page.mouse.move(layerBox.x+layerBox.width*.75,layerBox.y+layerBox.height*.60,{steps:8});
          await page.mouse.up();
          await tap("Done Moving Joint");
        }
        await tap("Save Layer");await wait(()=>insectSaved.layers.length===i+1);
        await page.getByTestId("saved-insect-layer").nth(i).waitFor();
      }
      assert.deepEqual(insectSaved.layers.map(l=>l.part),parts);
      assert.ok(Math.abs(insectSaved.layers[0].pivotX-.75)<.012);
      assert.ok(Math.abs(insectSaved.layers[0].pivotY-.60)<.012);
      // A saved wing can connect to its body without jumping on the canvas.
      await page.getByTestId("saved-insect-layer").first().getByRole("button",{name:"Edit",exact:true}).tap();
      await tap("Move Joint");
      await page.getByLabel("Connect joint to").selectOption(insectSaved.layers.find(l=>l.part==="body").id);
      await tap("Save Layer");
      await wait(()=>insectSaved.layers[0].jointParentId===insectSaved.layers.find(l=>l.part==="body").id);
      assert.ok(Math.abs(insectSaved.layers[0].pivotX-.75)<.012);
      assert.equal(await page.getByTestId("add-insect-layer").isDisabled(),true);
      const insectMotion=(sampleMs)=>page.getByTestId("animated-insect-artwork").evaluate((el,time)=>Object.fromEntries(
        Array.from(el.querySelectorAll("[data-insect-part]"),part=>{
          if(time!==undefined) for(const animation of part.getAnimations()) {
            animation.pause();
            animation.currentTime=time;
          }
          const style=getComputedStyle(part),m=new DOMMatrix(style.transform==="none"?undefined:style.transform);
          return [part.dataset.insectPart,{duration:style.animationDuration,delay:style.animationDelay,name:style.animationName,width:Math.hypot(m.m11,m.m12),height:Math.hypot(m.m21,m.m22),rotation:Math.atan2(m.m12,m.m11),origin:style.transformOrigin}];
        })),sampleMs);
      const motion=await insectMotion(230);
      assert.equal(motion.leftWing.duration,motion.rightWing.duration);
      assert.equal(motion.leftWing.delay,motion.rightWing.delay);
      assert.equal(motion.leftAntenna.duration,motion.rightAntenna.duration);
      assert.notEqual(motion.leftAntenna.delay,motion.rightAntenna.delay);
      assert.notEqual(motion.leftWing.delay,motion.leftAntenna.delay);
      assert.notEqual(motion.leftWing.duration,motion.leftAntenna.duration);
      assert.equal(motion.body.name,"none");assert.equal(motion.head.name,"none");
      const open=await insectMotion(0);
      for(const wing of ["leftWing","rightWing"]) {
        assert.ok(Math.abs(Math.abs(motion[wing].rotation)-4*Math.PI/180)<.001);
        assert.equal(open[wing].width,1);
        assert.ok(Math.abs(motion[wing].width-.78)<.001,"the wing foreshortens around its joint");
        assert.ok(Math.abs(motion[wing].height-1)<.001,"the other axis remains full length");
        assert.ok(Math.abs(open[wing].height-1)<.005);
      }
      assert.ok(motion.leftWing.rotation*motion.rightWing.rotation<0);
      const later=await insectMotion(1100);
      for(const antenna of ["leftAntenna","rightAntenna"]) {
        assert.ok(Math.abs(motion[antenna].rotation)<.0062);
        assert.ok(Math.abs(later[antenna].rotation)<.0062);
        assert.notEqual(motion[antenna].rotation,later[antenna].rotation);
      }
      await page.emulateMedia({reducedMotion:"reduce"});
      assert.equal((await insectMotion()).leftWing.name,"none");
      await page.emulateMedia({reducedMotion:"no-preference"});
      await tap("Done");await page.getByText("Moon Moth",{exact:true}).waitFor();
      await tap("Add Parts");await page.getByTestId("insect-parts-editor").waitFor();
      assert.deepEqual(await page.getByTestId("animated-insect-artwork").locator("[data-insect-part]").evaluateAll(els=>els.map(el=>el.dataset.insectPart)),parts);
      await page.getByTestId("insect-view-side").tap();
      const flyingSide=["backAntenna","backWing","head","frontAntenna","body","frontWing"];
      for(let i=0;i<flyingSide.length;i++){
        await tap("+ Add Layer");
        await page.getByLabel("Insect part").selectOption(flyingSide[i]);
        await page.getByLabel("Upload Layer Image").setInputFiles({name:flyingSide[i]+".png",mimeType:"image/png",buffer:objectArt});
        await page.getByTestId("insect-active-layer").waitFor();
        await tap("Save Layer");await wait(()=>insectSaved.layers.length===parts.length+i+1);
      }
      await page.getByTestId("saved-insect-layer").nth(flyingSide.length-1).waitFor();
      await page.getByLabel("Preview motion").check();
      await page.locator('[data-insect-part="frontWing"].insect-motion-frontWing').waitFor();
      const sideUp=await insectMotion(0),sideDown=await insectMotion(250);
      assert.equal(sideUp.frontWing.width,1);
      assert.ok(Math.abs(sideDown.frontWing.width-1)<.001);
      assert.ok(Math.abs(sideDown.frontWing.height-.74)<.001,"side wing flexes along its shorter axis");
      assert.ok(Math.abs(Math.abs(sideDown.frontWing.rotation)-4*Math.PI/180)<.001);
      assert.deepEqual(insectSaved.layers.slice(parts.length).map(l=>l.part),flyingSide);
      assert.equal(await page.getByTestId("add-insect-layer").isDisabled(),true);
      await page.getByTestId("insect-view-front").tap();
      assert.deepEqual(await page.getByTestId("animated-insect-artwork").locator("[data-insect-part]").evaluateAll(els=>els.map(el=>el.dataset.insectPart)),parts);
      await tap("Done");
      await tap("+ Add Insects");
      await page.getByRole("textbox",{name:"Insect name"}).fill("Ground Beetle");
      await page.getByLabel("Insect Still Image").setInputFiles({name:"beetle.png",mimeType:"image/png",buffer:objectArt});
      await tap("Add Parts");await page.getByTestId("insect-parts-editor").waitFor();
      assert.equal(insectSaved.variant,"ground");
      const winglessFront=["body","head","leftAntenna","rightAntenna"];
      for(let i=0;i<winglessFront.length;i++){
        await tap("+ Add Layer");
        const options=await page.getByLabel("Insect part").locator("option").evaluateAll(els=>els.map(e=>e.value));
        assert.ok(!options.some(p=>p.includes("Wing")),"regular insect uploads never expose wings");
        await page.getByLabel("Insect part").selectOption(winglessFront[i]);
        await page.getByLabel("Upload Layer Image").setInputFiles({name:winglessFront[i]+".png",mimeType:"image/png",buffer:objectArt});
        await tap("Save Layer");await wait(()=>insectSaved.layers.length===i+1);
      }
      await page.getByTestId("insect-view-side").tap();
      const winglessSide=["body","head","backAntenna","frontAntenna"];
      for(let i=0;i<winglessSide.length;i++){
        await tap("+ Add Layer");
        await page.getByLabel("Insect part").selectOption(winglessSide[i]);
        await page.getByLabel("Upload Layer Image").setInputFiles({name:winglessSide[i]+".png",mimeType:"image/png",buffer:objectArt});
        await tap("Save Layer");await wait(()=>insectSaved.layers.length===winglessFront.length+i+1);
      }
      assert.deepEqual(insectSaved.layers.slice(winglessFront.length).map(l=>l.part),winglessSide);
      assert.equal(await page.getByTestId("add-insect-layer").isDisabled(),true);
      await page.getByTestId("insect-view-front").tap();
      assert.deepEqual(await page.getByTestId("animated-insect-artwork").locator("[data-insect-part]").evaluateAll(els=>els.map(el=>el.dataset.insectPart)),winglessFront);
      assert.deepEqual(plantSaved.layers.map(l=>l.id),[initialOrder[1],initialOrder[0]]);
      // Authoring preview starts with an older bird lacking side eyes.
      const frontEyeId=bird.layers.find(l=>l.view==="front"&&l.part==="openEyes").id;
      bird.layers=bird.layers.filter(l=>!(l.view==="side"&&l.part==="openEyes"));
      // Authoring preview defaults to wings down and keeps its front eye overlay attached.
      await page.goto("http://127.0.0.1:4199/admin/tranquil?birds");
      await page.getByText("Pond Bird",{exact:true}).waitFor();
      await tap("Add Parts");
      await page.getByTestId("bird-layer-canvas").waitFor();
      assert.equal(await page.getByRole("button",{name:"Preview motion",exact:true}).getAttribute("aria-pressed"),"false");
      const birdPreview=page.getByTestId("animated-bird-artwork");
      assert.equal(await birdPreview.getAttribute("data-bird-view"),"front");
      assert.equal(await birdPreview.locator('[data-bird-part="leftWingDown"]').count(),1);
      assert.equal(await birdPreview.locator('[data-bird-part="leftWingUp"]').count(),0);
      await tap("Open Wings");assert.equal(await birdPreview.locator('[data-bird-part="leftWingUp"]').count(),1);
      await tap("Blink Preview");assert.equal(await birdPreview.locator('[data-bird-part="openEyes"]').count(),0);
      assert.equal(await birdPreview.locator('[data-bird-part="head"]').count(),1);
      await page.getByTestId("bird-view-side").tap();
      assert.equal(await birdPreview.getAttribute("data-bird-view"),"side");
      assert.equal(await birdPreview.locator('[data-bird-part="frontWingUp"]').count(),1);
      // The missing Open Eyes option is offered, uploaded and saved only in this view.
      await page.getByTestId("add-bird-layer").tap();
      const birdPart=page.getByLabel("Bird part",{exact:true});
      assert.deepEqual(await birdPart.locator("option").evaluateAll(options=>options.map(o=>o.value)),["openEyes"]);
      await birdPart.selectOption("openEyes");
      await page.getByLabel("Upload Layer Image").setInputFiles({name:"side-eyes.png",mimeType:"image/png",buffer:objectArt});
      await page.getByTestId("bird-active-layer").waitFor();
      assert.equal(await page.getByRole("button",{name:"Size +",exact:true}).count(),0);
      assert.equal(await page.getByRole("button",{name:"Size −",exact:true}).count(),0);
      await tap("Save Layer");
      await page.getByText("Side Flying Layers (8/8) · back → front",{exact:true}).waitFor();
      await tap("Show Open Eyes");
      assert.equal(await birdPreview.locator('[data-bird-part="openEyes"]').count(),1);
      const sideEyeId=bird.layers.find(l=>l.view==="side"&&l.part==="openEyes").id;
      assert.notEqual(sideEyeId,frontEyeId);
      assert.ok((await birdPreview.locator('[data-bird-part="openEyes"]').getAttribute("src")).endsWith("/"+sideEyeId));
      await tap("Blink Preview");
      assert.equal(await birdPreview.locator('[data-bird-part="openEyes"]').count(),0);
      assert.equal(await birdPreview.locator('[data-bird-part="head"]').count(),1);
      await tap("Show Open Eyes");
      await page.getByTestId("bird-view-front").tap();
      assert.ok((await birdPreview.locator('[data-bird-part="openEyes"]').getAttribute("src")).endsWith("/"+frontEyeId));
      await page.getByTestId("bird-view-side").tap();
      await tap("Preview motion");
      assert.equal(await birdPreview.getAttribute("data-bird-motion"),"flight");
      assert.equal(await birdPreview.locator('[data-bird-part="frontWingDown"]').count(),1);
      // The folded frame was already decoded in the static preview.
      // Starting animation must still recover the common shoulder.
      await page.waitForFunction(()=>{
        const wing=document.querySelector('[data-bird-motion="flight"] [data-bird-part="frontWingUp"]');
        if(!wing)return false;
        const [x,y]=wing.style.transformOrigin.split(" ").map(parseFloat);
        return x>25&&x<40&&y>42&&y<57;
      });
      const inferredOrigins=await birdPreview.locator('[data-bird-part="frontWingUp"], [data-bird-part="frontWingDown"]').evaluateAll(els=>els.map(el=>el.style.transformOrigin));
      assert.equal(inferredOrigins[0],inferredOrigins[1],"both padded wing frames rotate around the same recovered shoulder");
      await tap("Preview motion");
      assert.equal(await birdPreview.getAttribute("data-bird-motion"),"static");

      // Direct placement on a decor item: no existing area, two independent
      // taps, a cancelled drag, repositioning, and persistence into public view.
      await page.goto("http://127.0.0.1:4199/admin/tranquil?bird-perches");
      const decorEditor=page.getByTestId("scene-roam-editor-decor-world");
      const decorSurface=page.getByTestId("roam-editor-reference");
      await decorEditor.getByRole("button",{name:"Add Bird",exact:true}).tap();
      await decorEditor.getByRole("button",{name:"Perch & occasional flights"}).tap();
      await decorEditor.getByLabel("Roaming creature quantity").fill("2");
      await decorEditor.getByRole("button",{name:"Pond Bird",exact:true}).tap();
      const touchAt=async(x,y)=>{
        await decorSurface.scrollIntoViewIfNeeded();
        const b=await decorSurface.boundingBox();
        await page.touchscreen.tap(b.x+b.width*x,b.y+b.height*y);
      };
      await decorSurface.scrollIntoViewIfNeeded();
      const decorBox=await decorSurface.boundingBox();
      await drag(decorBox.x+decorBox.width*.25,decorBox.y+decorBox.height*.45,decorBox.x+decorBox.width*.65,decorBox.y+decorBox.height*.45);
      await page.waitForTimeout(200);
      assert.equal(decorRoam.areas.length,0,"dragging instead of tapping must not place a bird");
      await touchAt(.42,.68);
      await wait(()=>decorRoam.areas[0]?.creatures.length===1);
      await decorEditor.getByText("Bird placed. Tap 1 more perch location.",{exact:true}).waitFor();
      await touchAt(.68,.61);
      await wait(()=>decorRoam.areas[0]?.creatures.length===2);
      await decorEditor.getByText("Bird placed at its perch.",{exact:true}).waitFor();
      const [one,two]=decorRoam.areas[0].creatures;
      assert.notEqual(one.id,two.id);assert.ok(one.perchOnly&&two.perchOnly);
      const savedPoint=c=>({x:decorRoam.areas[0].x+decorRoam.areas[0].width*c.perch.x,y:decorRoam.areas[0].y+decorRoam.areas[0].height*c.perch.y});
      assert.ok(Math.hypot(savedPoint(one).x-.42,savedPoint(one).y-.68)<.012);
      assert.ok(Math.hypot(savedPoint(two).x-.68,savedPoint(two).y-.61)<.012);
      await decorEditor.getByTestId("roam-anchor-"+one.id).tap();
      await decorEditor.getByRole("button",{name:"Move perch",exact:true}).tap();
      await touchAt(.30,.55);
      await decorEditor.getByText("Bird's perch moved.",{exact:true}).waitFor();
      assert.ok(Math.hypot(savedPoint(decorRoam.areas[0].creatures[0]).x-.30,savedPoint(decorRoam.areas[0].creatures[0]).y-.55)<.012);
      await decorEditor.getByRole("button",{name:"Perch only",exact:true}).first().tap();
      await wait(()=>decorRoam.areas[0].creatures[0].perchOnly===false);
      const selectedSize=decorEditor.getByRole("slider",{name:"Creature size"});
      await selectedSize.fill("70");
      await selectedSize.blur();
      await wait(()=>decorRoam.areas[0].creatures[0].size===70);
      // Drag the marker into airspace beyond the original image.
      await decorSurface.scrollIntoViewIfNeeded();
      const artworkBox=await decorSurface.boundingBox();
      const anchorBox=await decorEditor.getByTestId("roam-anchor-"+one.id).boundingBox();
      await drag(anchorBox.x+anchorBox.width/2,anchorBox.y+anchorBox.height/2,artworkBox.x-artworkBox.width*.12,artworkBox.y+artworkBox.height*.55);
      await wait(()=>decorRoam.areas[0].x<0);
      assert.ok(Math.hypot(savedPoint(decorRoam.areas[0].creatures[0]).x+.12,savedPoint(decorRoam.areas[0].creatures[0]).y-.55)<.025);
      assert.ok(Math.hypot(savedPoint(decorRoam.areas[0].creatures[1]).x-.68,savedPoint(decorRoam.areas[0].creatures[1]).y-.61)<.012);

      // A new insect needs no pre-drawn area, and can begin outside the artwork.
      await decorEditor.getByRole("button",{name:"Add Insect",exact:true}).tap();
      await decorEditor.getByLabel("Roaming creature quantity").fill("1");
      await decorEditor.getByRole("button",{name:"Pond Moth",exact:true}).tap();
      await touchAt(1.12,.10);
      await wait(()=>decorRoam.areas.length===2);
      const insectArea=decorRoam.areas[1], insect=insectArea.creatures[0];
      assert.equal(insect.kind,"insect");
      assert.ok(Math.hypot(insectArea.x+insectArea.width*insect.start.x-1.12,insectArea.y+insectArea.height*insect.start.y-.10)<.025);
      await decorEditor.getByRole("button",{name:"Increase creature size"}).tap();
      await wait(()=>decorRoam.areas[1].creatures[0].size===30);
      await decorEditor.getByRole("button",{name:"Move starting spot"}).tap();
      await touchAt(1.20,.24);
      await wait(()=>decorRoam.areas[1].creatures[0].start.y!==insect.start.y);
      const insectMoved=decorRoam.areas[1], newStart=insectMoved.creatures[0].start;
      assert.ok(Math.hypot(insectMoved.x+insectMoved.width*newStart.x-1.20,insectMoved.y+insectMoved.height*newStart.y-.24)<.025);
      // Older side-only birds need a direction-correct return as well.
      const sideOnly={...bird,id:randomUUID(),layers:bird.layers.filter(layer=>layer.view==="side")};
      const sideOnlyId=randomUUID();
      decorRoam.catalog["bird:"+sideOnly.id]=sideOnly;
      decorRoam.areas[0].creatures.push({id:sideOnlyId,kind:"bird",assetId:sideOnly.id,size:25,speed:1,perch:{x:.2,y:.65}});
      const oversizedBirdId=randomUUID();
      decorRoam.areas[0].creatures.push({id:oversizedBirdId,kind:"bird",assetId:bird.id,size:100,speed:1,perch:{x:.5,y:.7}});
      // Both side-only flight legs and wingless crawling respect the
      // authored left-facing silhouette, including starts near either edge.
      const sideMoth={...moth,id:randomUUID(),layers:moth.layers.filter(l=>l.view==="side")};
      const crawler={...sideMoth,id:randomUUID(),variant:"ground",layers:sideMoth.layers.filter(l=>!l.part.endsWith("Wing"))};
      const sideMothId=randomUUID(),crawlerId=randomUUID();
      decorRoam.catalog["insect:"+sideMoth.id]=sideMoth;
      decorRoam.catalog["insect:"+crawler.id]=crawler;
      decorRoam.areas[0].creatures.push(
        {id:sideMothId,kind:"insect",assetId:sideMoth.id,size:20,speed:1,start:{x:.2,y:.5}},
        {id:crawlerId,kind:"insect",assetId:crawler.id,size:20,speed:1,start:{x:.8,y:.5}},
      );
      await page.goto("http://127.0.0.1:4199/admin/tranquil?bird-player");
      const publicDecor=page.getByTestId("player-decor");
      await publicDecor.locator('[data-roam-kind="bird"]').nth(1).waitFor();
      const publicBird=publicDecor.locator('[data-roam-creature="'+two.id+'"]');
      const reversedBird=publicDecor.locator('[data-roam-creature="'+sideOnlyId+'"]');
      const rightFlight=reversedBird.locator('[data-bird-pose="flight-out"]'),leftFlight=reversedBird.locator('[data-bird-pose="flight-return"]');
      assert.equal(await rightFlight.getAttribute("data-bird-facing"),"right");
      assert.equal(await leftFlight.getAttribute("data-bird-facing"),"left");
      assert.equal(await rightFlight.locator(".scene-bird-direction").evaluate(el=>new DOMMatrix(getComputedStyle(el).transform).m11),-1);
      assert.equal(await leftFlight.locator(".scene-bird-direction").evaluate(el=>getComputedStyle(el).transform),"none");
      const sideSwirl=await reversedBird.evaluate(async el=>{
        const track=el.querySelector("[data-bird-track]");
        const poses=[...el.querySelectorAll("[data-bird-pose]")];
        const horizontal=el.getAnimations().find(a=>a.animationName==="bird-swirl-horizontal");
        const {duration,delay}=horizontal.effect.getTiming();
        const clocks=el.getAnimations({subtree:true}).filter(a=>Math.abs(a.effect.getTiming().duration-duration)<2);
        for(const a of clocks)a.pause();
        await Promise.all(clocks.map(a=>a.ready));
        const seek=phase=>{
          for(const a of clocks)a.currentTime=delay+duration*phase;
          return track.getBoundingClientRect().left;
        };
        return [.52,.62,.71,.78].map(phase=>{
          const a=seek(phase-.002),b=seek(phase+.002);
          const visible=poses.filter(p=>Number(getComputedStyle(p).opacity)===1);
          return {heading:Math.sign(b-a),facing:visible.length===1?visible[0].dataset.birdFacing:null};
        });
      });
      assert.deepEqual(sideSwirl,[{heading:1,facing:"right"},{heading:-1,facing:"left"},{heading:1,facing:"right"},{heading:-1,facing:"left"}],"side-only birds face the actual direction on every loop leg");
      const largeFlight=await publicDecor.locator('[data-roam-creature="'+oversizedBirdId+'"]').evaluate(async el=>{
        const animation=el.getAnimations().find(a=>a.animationName==="bird-swirl-horizontal");
        animation.pause();await animation.ready;
        const {duration,delay}=animation.effect.getTiming();
        const center=()=>{const r=el.getBoundingClientRect();return r.left+r.width/2;};
        animation.currentTime=0;const start=center();
        animation.currentTime=delay+duration*.56;const away=center();
        animation.currentTime=delay+duration*.82;const landed=center();
        return {travel:Math.abs(away-start)/el.parentElement.getBoundingClientRect().width,landingError:Math.abs(landed-start)};
      });
      assert.ok(largeFlight.travel>.15&&largeFlight.landingError<1,"a full-size bird flies away and returns to its exact perch");
      const publicMoth=publicDecor.locator('[data-roam-creature="'+sideMothId+'"]');
      const publicCrawler=publicDecor.locator('[data-roam-creature="'+crawlerId+'"]');
      const insectFacing=async (root,selector,heading)=>{
        const pose=root.locator(selector);
        assert.equal(await pose.getAttribute("data-roam-facing"),heading);
        assert.equal(await pose.locator(".roam-insect-direction").evaluate(el=>new DOMMatrix(getComputedStyle(el).transform).m11),heading==="right"?-1:1);
      };
      await insectFacing(publicMoth,'[data-roam-pose="airborne"]',"right");
      await insectFacing(publicMoth,'[data-roam-pose="airborne-return"]',"left");
      await insectFacing(publicCrawler,'.roam-ground-out',"left");
      await insectFacing(publicCrawler,'.roam-ground-return',"right");
      assert.equal(await publicBird.getAttribute("data-bird-perch-only"),"true");
      assert.equal(await publicBird.locator('[data-bird-pose="flight-out"]').count(),0);
      assert.ok((await publicBird.locator("[data-bird-part]").first().getAttribute("src")).startsWith("/api/scene-roam/artwork/bird/"));
      const stillPerch=await publicBird.evaluate(async el=>{
        const track=el.querySelector("[data-bird-track]"),r=track.getBoundingClientRect();
        const anim=el.getAnimations({subtree:true}).find(a=>a.animationName==="bird-idle-eye-open");
        const cycle=anim.effect.getTiming().duration,delay=anim.effect.getTiming().delay;
        const animations=el.getAnimations({subtree:true}).filter(a=>Math.abs(a.effect.getTiming().duration-cycle)<2);
        for(const a of animations)a.pause();
        await Promise.all(animations.map(a=>a.ready));
        for(const a of animations)a.currentTime=delay+cycle*.3;
        const later=track.getBoundingClientRect();
        return {distance:Math.hypot(r.left-later.left,r.top-later.top),sleep:Number.parseFloat(getComputedStyle(el.querySelector('[data-bird-state="sleep"]')).opacity)};
      });
      assert.ok(stillPerch.distance<1&&stillPerch.sleep===1,"perch-only bird can nap without moving");
      assert.deepEqual(foreignWrites,[]);assert.deepEqual(errors,[]);
      console.log(`Tranquil ${isWebKit?"WebKit":"Chromium"} ${width}x${height}: private create, panning, sleep, decor, fish, live preview, clear scene, grounded plants, smooth flying/landing poses, gentler wings, wingless insects, perched birds, bird naps, side flight, precise decor placement and public reload passed (${writes.length} scene saves)`);
    }catch(error){console.error("Tranquil browser failure",width,height,{saved,errors,events:await page.evaluate(()=>window.__tranquilEvents)});await page.screenshot({path:"/tmp/tranquil-smoke-failure.png"}).catch(()=>{});throw error;}
    finally{await context.close();}
  }
}finally{await browser.close();await server.close();}

// Run the focused phone-size editor checks (including fish joints) as part of
// the Chromium worlds smoke, without requiring Chromium in the WebKit job.
if(!isWebKit)await import("./artwork-joints-smoke.mjs");
