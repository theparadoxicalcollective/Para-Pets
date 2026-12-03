import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {createServer} from "vite";
import {chromium,webkit} from "playwright";

const moduleId="/__world-room-tools.tsx";
const fixture=`
import React from "react";
import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import WorldRoomButtonEditor from "@/components/world-editor/WorldRoomButtonEditor";
import SceneRoamEditor from "@/components/SceneRoamEditor";
import SceneRoamArtwork from "@/components/SceneRoamArtwork";
import WorldSwimFish from "@/components/WorldSwimFish";
import WorldPetPickerGallery from "@/components/world/WorldPetPickerGallery";
import WorldBankPanel from "@/components/world/WorldBankPanel";
import {MiniPetArtwork,SceneCharacterMotionStyles} from "@/components/MiniPetRenderer";
import {useHomeOutdoorLighting} from "@/components/HomeOutdoorAtmosphere";
import "@/index.css";
const width=1000,height=600,panX=-220;
const query=new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}});
const headArt="data:image/svg+xml,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect x="30" y="18" width="28" height="27" fill="gold"/></svg>');
const fishArt="data:image/svg+xml,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect x="25" y="25" width="50" height="50" fill="gold"/></svg>');
const mini={name:"Mini Pet",imageUrl:headArt,animationStyle:"breath",parts:[{id:"head",partType:"head",imageUrl:headArt},{id:"open",partType:"eyes",imageUrl:headArt},{id:"closed",partType:"closed_eyes",imageUrl:headArt}]};
const fish=[{id:"fixture-fish",name:"Fish",imageUrl:fishArt,facingDirection:"left",starRarity:1,fishSwimZone:"full",hasParts:false}];
const areas=[{id:"fixture-swim",buildingId:null,groundLevel:1,x:.29,y:.66,width:.28,height:.25,fish:[{id:"fixture-swimmer",fishId:"fixture-fish",x:.5,y:.5}]}];
function SleepingFixture(){
  const lighting=useHomeOutdoorLighting("auto","UTC");
  return <div style={{position:"absolute",width,height,left:panX,top:0}}>
    <SceneCharacterMotionStyles/>
    <div style={{position:"absolute",width:100,height:100,left:300,top:5}}><MiniPetArtwork pet={mini} scene worldRoam sleeping={lighting.animalsSleeping}/></div>
    <SceneRoamArtwork scope="world" sceneId="fixture" sleeping={lighting.animalsSleeping}/>
    <WorldSwimFish areas={areas} fish={fish} buildingId={null} groundLevel={1} sleeping={lighting.animalsSleeping}
      width={width} height={height} scale={1} panX={panX} panY={0} viewportWidth={390} viewportHeight={844}/>
  </div>;
}
function PickerFixture(){
  const [selected,setSelected]=React.useState("none");
  return <div className="absolute inset-0 touch-none">
    <WorldBankPanel title="Swipe test" swipeGallery onClose={()=>{}}>
      <WorldPetPickerGallery testId="test-room-picker" filterKey="all" count={5}>
        {["One","Two","Three","Four","Five"].map(name=><button key={name} aria-label={name} className="world-pet-picker-choice h-28" onClick={()=>setSelected(name)}>{name}</button>)}
      </WorldPetPickerGallery>
      <output data-testid="test-room-selection">{selected}</output>
    </WorldBankPanel>
  </div>;
}
function Fixture(){
  const [open,setOpen]=React.useState(true);
  const mode=location.search;
  return <div className="absolute inset-0 overflow-hidden bg-[#18412c]">
    {mode==="?picker"?<PickerFixture/>:mode==="?roam"?<SceneRoamEditor scope="world" sceneId="fixture" initialMode="area" worldView={{width,height,x:panX,y:0,onClose:()=>setOpen(false)}}/>:
    mode==="?sleep"?<SleepingFixture/>:mode==="?player"?<div style={{position:"absolute",width,height,left:panX,top:0}}><SceneRoamArtwork scope="world" sceneId="fixture"/></div>:
    open?<WorldRoomButtonEditor worldId="swamp" buildingId="room" width={width} height={height} panX={panX} viewportWidth={390} center={{xPct:.415,yPct:.5}} onClose={()=>setOpen(false)}/>:<button onClick={()=>setOpen(true)}>Reopen room buttons</button>}
  </div>;
}
createRoot(document.getElementById("root")).render(<QueryClientProvider client={query}><Fixture/></QueryClientProvider>);
`;
const server=await createServer({server:{host:"127.0.0.1",port:4196,strictPort:true},plugins:[{
  name:"world-room-tools-fixture",resolveId:id=>id===moduleId?id:null,load:id=>id===moduleId?fixture:null,
  configureServer(s){s.middlewares.use(async(req,res,next)=>{
    if(!req.headers.accept?.includes("text/html"))return next();
    res.setHeader("Content-Type","text/html");
    res.end(await s.transformIndexHtml(req.url,'<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root" style="position:absolute;inset:0"></div><script type="module" src="'+moduleId+'"></script></body></html>'));
  });}
}]});
await server.listen();
const isWebKit=process.env.WORLD_TOUCH_BROWSER==="webkit";
const browser=await (isWebKit?webkit:chromium).launch({headless:true,...(!isWebKit&&process.env.CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,args:["--no-sandbox"]}:{})});
try {
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(10000);
  let buttons={revision:0,buttons:[]};
  const bodyParts=(parts,view)=>parts.map(part=>({id:randomUUID(),part,view,x:.5,y:.5,width:.6,height:.6,pivotX:.5,pivotY:.5}));
  const bird={id:randomUUID(),name:"Cage Bird",aspect:1,revision:0,layers:[...bodyParts(["body","head","openEyes","closedEyes","leftWingUp","rightWingUp","leftWingDown","rightWingDown"],"front"),...bodyParts(["body","head","backWingUp","frontWingUp","backWingDown","frontWingDown"],"side")]};
  const moth={id:randomUUID(),name:"Cage Moth",aspect:1,variant:"flying",layers:[...bodyParts(["body","head","leftWing","rightWing"],"front"),...bodyParts(["body","head","frontWing"],"side")]};
  let roam={revision:0,areas:[{id:randomUUID(),x:.29,y:.14,width:.25,height:.34,creatures:[
    {id:randomUUID(),kind:"bird",assetId:bird.id,size:75,speed:1,perch:{x:.5,y:.7}},
    {id:randomUUID(),kind:"insect",assetId:moth.id,size:50,speed:1,start:{x:.6,y:.4}},
  ]}],catalog:{["bird:"+bird.id]:bird,["insect:"+moth.id]:moth}};
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/api/**",async route=>{
    const request=route.request(),path=new URL(request.url()).pathname;
    if(path.endsWith("/buttons")){
      if(request.method()==="PUT"){const data=request.postDataJSON();assert.equal(data.revision,buttons.revision);buttons={revision:buttons.revision+1,buttons:data.buttons};}
      return route.fulfill({json:buttons});
    }
    if(path.endsWith("/scene-roam/world/fixture")){
      if(request.method()==="PUT"){const data=request.postDataJSON();assert.equal(data.revision,roam.revision);roam={...roam,revision:roam.revision+1,areas:data.areas};}
      return route.fulfill({json:roam});
    }
    return route.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle cx="50" cy="50" r="30" fill="gold"/></svg>'});
  });
  const goto=mode=>page.goto("http://127.0.0.1:4196/"+mode);
  const drag=async(el,dx,dy)=>{
    const b=await el.boundingBox();assert.ok(b);
    await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down();
    await page.mouse.move(b.x+b.width/2+dx,b.y+b.height/2+dy,{steps:10});await page.mouse.up();
  };
  await goto("");
  await page.getByRole("textbox",{name:"Button name"}).fill("Exchange");
  await page.getByRole("button",{name:"Add Button",exact:true}).tap();
  const hotspot=page.getByRole("button",{name:"Move Exchange button",exact:true});
  await hotspot.waitFor();
  const initial={...buttons.buttons[0]};
  await drag(hotspot,55,-90);
  await page.waitForFunction(()=>document.querySelector('[aria-label="Move Exchange button"]')?.getAttribute("aria-pressed")==="true");
  await page.getByRole("status").filter({hasText:"Saved."}).waitFor();
  assert.ok(Math.abs(buttons.buttons[0].x-initial.x-.055)<.003);
  assert.ok(Math.abs(buttons.buttons[0].y-initial.y+.15)<.003);
  const beforeResize={...buttons.buttons[0]};
  await drag(page.getByRole("button",{name:"Resize Exchange button"}),25,20);
  await page.getByRole("status").filter({hasText:"Saved."}).waitFor();
  assert.ok(buttons.buttons[0].width>beforeResize.width);
  assert.ok(buttons.buttons[0].height>beforeResize.height);
  await page.getByRole("button",{name:"Done",exact:true}).tap();
  await page.getByRole("button",{name:"Reopen room buttons"}).tap();
  await hotspot.waitFor();
  await hotspot.tap();
  await page.getByRole("textbox",{name:"Button name"}).fill("Lock Boxes");
  await page.getByRole("button",{name:"Rename",exact:true}).tap();
  await page.getByRole("button",{name:"Move Lock Boxes button"}).waitFor();
  assert.equal(buttons.buttons[0].label,"Lock Boxes");

  await goto("?roam");
  await page.getByRole("button",{name:"Select area",exact:true}).tap();
  const corner=page.getByRole("button",{name:"Resize roam area nw"});
  await corner.waitFor();
  const original={...roam.areas[0]};
  await drag(corner,65,45);
  await page.getByRole("button",{name:"Done",exact:true}).waitFor();
  for(let i=0;i<100&&!roam.areas[0].corners;i++)await page.waitForTimeout(50);
  const shaped=roam.areas[0];
  assert.ok(shaped.corners&&shaped.contained);
  assert.ok(shaped.corners[0].x>.2&&shaped.corners[0].y>.15);
  assert.equal(shaped.x,original.x);assert.equal(shaped.y,original.y);
  await goto("?player");
  await page.locator('[data-roam-contained="true"]').first().waitFor();
  const samples=await page.locator('[data-roam-contained="true"]').evaluateAll(elements=>elements.map(el=>{
    const area=el.closest("[data-roam-area]"),r=area.getBoundingClientRect();
    const corners=getComputedStyle(area).clipPath.match(/[-\d.]+%/g).map(n=>parseFloat(n)/100);
    const polygon=Array.from({length:4},(_,i)=>({x:r.left+corners[2*i]*r.width,y:r.top+corners[2*i+1]*r.height}));
    const animation=el.getAnimations().find(a=>a.animationName?.startsWith("contained-"));
    if(!animation)return {ok:false,name:el.dataset.roamKind};
    animation.pause();const duration=animation.effect.getTiming().duration,delay=animation.effect.getTiming().delay;
    // Explicit insect starts now use a negative delay to begin perched.
    // Sample a complete *active* cycle rather than seeking before time zero.
    const base=delay+duration*Math.max(0,Math.ceil(-delay/duration)+1);
    for(let i=0;i<=100;i++){
      animation.currentTime=base+duration*i/100;
      const box=el.getBoundingClientRect();
      for(const p of [{x:box.left,y:box.top},{x:box.right,y:box.top},{x:box.right,y:box.bottom},{x:box.left,y:box.bottom}])
        for(let j=0;j<4;j++){const a=polygon[j],b=polygon[(j+1)%4];if((b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x)<-1)return {ok:false,name:el.dataset.roamKind};}
    }
    return {ok:true,name:el.dataset.roamKind};
  }));
  assert.equal(samples.length,2);assert.ok(samples.every(s=>s.ok),JSON.stringify(samples));
  // World-area paths share the same discrete pose timeline, even when the
  // track is constrained by the admin's custom polygon.
  const poses=await page.locator('[data-roam-kind="insect"]').evaluate(async el=>{
    const animations=el.getAnimations({subtree:true}).filter(a=>a.animationName==="contained-insect-flight"||/^insect-(flight|land)-/.test(a.animationName));
    const duration=animations[0].effect.getTiming().duration,delay=animations[0].effect.getTiming().delay;
    for(const a of animations)a.pause();
    await Promise.all(animations.map(a=>a.ready));
    const frames=[...el.querySelectorAll("[data-roam-pose]")];
    const sample=time=>{
      for(const a of animations)a.currentTime=time;
      return frames.map(p=>Number(getComputedStyle(p).opacity));
    };
    const initial=sample(0);
    const base=duration*2+delay;
    return {initial,views:frames.map(p=>p.querySelector("[data-insect-view]").dataset.insectView),
      switches:[35.99,36.01,49.99,50.01,85.99,86.01,99.99,.01].map(pct=>sample(base+duration*pct/100))};
  });
  assert.deepEqual(poses.initial,[0,0,0,1],"insect starts visibly side-perched");
  assert.deepEqual(poses.views,["side","front","front","side"]);
  assert.deepEqual(poses.switches,[[1,0,0,0],[0,0,1,0],[0,0,1,0],[0,1,0,0],[0,1,0,0],[0,0,0,1],[0,0,0,1],[1,0,0,0]]);

  // Same scene clock as the editor/player, without any live data. Cross
  // both boundaries in-place; the existing timer's pageshow path resyncs.
  await page.clock.setFixedTime(new Date("2026-11-27T19:59:59Z"));
  await goto("?sleep");
  const miniPet=page.getByTestId("scene-mini-pet"), birdEl=page.locator('[data-roam-kind="bird"]'), mothEl=page.locator('[data-roam-kind="insect"]');
  const fishEl=page.locator(".world-swim-track");
  await birdEl.waitFor();await mothEl.waitFor();await fishEl.waitFor();
  assert.equal(await miniPet.getAttribute("data-mini-pet-sleeping"),null);
  assert.equal(await fishEl.evaluate(el=>getComputedStyle(el).animationPlayState),"running");
  const drift=fishEl.locator(".world-swim-rest-drift");
  assert.equal(await drift.evaluate(el=>getComputedStyle(el).animationName),"none");
  const bubble=page.locator("[data-world-swim-bubble]").first();
  await bubble.waitFor({state:"attached"});
  const rise=await bubble.evaluate(async el=>{
    const animation=el.getAnimations()[0]; animation.pause(); await animation.ready;
    const {duration,delay}=animation.effect.getTiming();
    const sample=phase=>{
      animation.currentTime=Number(duration)*(1+phase)+Number(delay);
      const css=getComputedStyle(el), position=new DOMMatrixReadOnly(css.transform);
      return {y:position.m42,opacity:Number(css.opacity)};
    };
    const idle=sample(.2), rising=sample(.70), top=sample(.93);
    animation.play();
    return {idle,rising,top};
  });
  assert.equal(rise.idle.opacity,0,"bubbles appear only occasionally");
  assert.ok(rise.rising.opacity>0 && rise.top.y<rise.rising.y,"bubbles rise toward the surface");
  const setClock=async iso=>{
    await page.clock.setFixedTime(new Date(iso));
    await page.evaluate(()=>window.dispatchEvent(new Event("pageshow")));
  };
  await setClock("2026-11-27T20:00:00Z");
  await miniPet.locator('[data-mini-pet-part="closed_eyes"]').waitFor();
  await page.waitForFunction(()=>document.querySelector('[data-testid="scene-mini-pet"]')?.getAttribute("data-mini-pet-sleeping")==="true");
  await birdEl.locator('[data-bird-sleeping="true"]').waitFor();
  assert.equal(await birdEl.locator('[data-bird-pose="flight-out"]').count(),0);
  assert.equal(await birdEl.locator('[data-bird-part="closedEyes"]').count(),1);
  assert.equal(await birdEl.locator('[data-bird-part="openEyes"]').count(),0);
  assert.equal(await mothEl.locator('[data-roam-flight-track]').count(),0);
  assert.equal(await fishEl.evaluate(el=>getComputedStyle(el).animationPlayState),"paused");
  assert.equal(await drift.evaluate(el=>getComputedStyle(el).animationName),"world-swim-rest-float");
  const float=await drift.evaluate(async el=>{
    const animation=el.getAnimations()[0];animation.pause();await animation.ready;
    const duration=Number(animation.effect.getTiming().duration);
    const sample=time=>{animation.currentTime=time;return new DOMMatrixReadOnly(getComputedStyle(el).transform).m42;};
    const start=sample(0), middle=sample(duration*.5);
    animation.play();
    return {start,middle,height:el.clientHeight};
  });
  assert.ok(float.middle<float.start&&Math.abs(float.middle-float.start)<=float.height*.10+1,"resting fish gently float without travelling");
  assert.equal(await miniPet.locator('[data-mini-pet-part="eyes"]').evaluate(el=>getComputedStyle(el).opacity),"0");
  await page.waitForFunction(()=>{
    const z=document.querySelector('[data-testid="scene-mini-pet"] [data-sleep-anchor-x]');
    return z&&Number(z.getAttribute("data-sleep-anchor-x"))<.60&&Number(z.getAttribute("data-sleep-anchor-y"))<.25;
  });
  const zStyle=await miniPet.locator(".pet-sleep-zzz-letter").first().evaluate(el=>{
    const s=getComputedStyle(el);return {color:s.color,weight:Number(s.fontWeight),stroke:s.webkitTextStrokeWidth,glow:s.textShadow};
  });
  assert.equal(zStyle.color,"rgb(255, 228, 154)");
  assert.ok(zStyle.weight>=700&&parseFloat(zStyle.stroke)>0&&zStyle.glow!=="none");
  await setClock("2026-11-28T05:00:00Z");
  await miniPet.getByTestId("pet-sleep-zzz").waitFor({state:"detached"});
  await birdEl.locator('[data-bird-pose="flight-out"]').waitFor({state:"attached"});
  await mothEl.locator('[data-roam-flight-track]').waitFor({state:"attached"});
  assert.equal(await fishEl.evaluate(el=>getComputedStyle(el).animationPlayState),"running");
  assert.equal(await drift.evaluate(el=>getComputedStyle(el).animationName),"none");
  // WebKit and Chromium both exercise pointer capture inside the gameplay
  // touch-none ancestor that prevents ordinary native horizontal scrolling.
  await page.emulateMedia({reducedMotion:"reduce"});
  await goto("?picker");
  const gallery=page.getByTestId("test-room-picker");
  await gallery.waitFor();
  const swipe=async direction=>{
    const box=await gallery.boundingBox();assert.ok(box);
    const from=box.x+box.width*(direction<0?.85:.15);
    const to=box.x+box.width*(direction<0?.15:.85);
    await page.mouse.move(from,box.y+box.height*.4);await page.mouse.down();
    await page.mouse.move(to,box.y+box.height*.4,{steps:10});await page.mouse.up();
  };
  await swipe(-1);
  await page.waitForFunction(()=>document.querySelector('[data-testid="test-room-picker"]').scrollLeft>10);
  assert.equal(await page.getByTestId("test-room-selection").textContent(),"none");
  await swipe(1);
  await page.waitForFunction(()=>document.querySelector('[data-testid="test-room-picker"]').scrollLeft<2);
  await gallery.getByRole("button",{name:"One",exact:true}).tap();
  assert.equal(await page.getByTestId("test-room-selection").textContent(),"One");
  assert.deepEqual(errors,[]);
  console.log("Room hotspots: panned drag, resize, reload, rename; roam: independent corners and both full-sprite animation paths contained; overnight animal rest drift, bubbles, dawn wake, gold head-anchored Zzz and picker swipes passed.");
} finally {await browser.close();await server.close();}
