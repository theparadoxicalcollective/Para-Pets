import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "playwright";
import sharp from "sharp";

const png=await sharp({create:{width:48,height:24,channels:4,background:"#ddb65c"}}).png().toBuffer();
const imageUrl="data:image/png;base64,"+png.toString("base64");
const enemy={id:"96000000-0000-4000-8000-000000000001",name:"Shadow Moth",imageUrl:null,originalImageUrl:null,atk:12,health:80};
const parts=[],writes=[],catalog=[enemy];
const moduleId="/__enemy-parts-fixture.tsx";
const fixture=`
import React from "react";
import {createRoot} from "react-dom/client";
import {QueryClientProvider,useQuery} from "@tanstack/react-query";
import {queryClient} from "@/lib/queryClient";
import EnemyDatabasePanel from "@/components/EnemyDatabasePanel";
import EnemyPartArtwork from "@/components/EnemyPartArtwork";
import WorldSceneRoamingArtwork from "@/components/WorldSceneRoamingArtwork";
import "@/index.css";
const id="${enemy.id}";
function Fixture(){
  const {data:parts}=useQuery({queryKey:["/api/admin/enemy-parts",id], queryFn:async()=> (await fetch("/api/admin/enemy-parts/"+id)).json()});
  return <><EnemyDatabasePanel/><div data-testid="placed-preview" style={{position:"relative",width:100,height:100}}>
    <EnemyPartArtwork parts={parts??[]} animated/>
  </div><div data-testid="flipped-fallback-preview" style={{position:"relative",width:100,height:100,transform:"scaleX(-1)"}}>
    <WorldSceneRoamingArtwork id="fallback" xPct={.5} yPct={.5} size={100} worldWidth={1000} worldHeight={1000} animated flipped enemy naturalFacing="right">
      <img className="absolute inset-0 h-full w-full object-contain enemy-roam-fallback" src="${imageUrl}" alt=""/>
    </WorldSceneRoamingArtwork>
  </div></>;
}
createRoot(document.getElementById("root")).render(<QueryClientProvider client={queryClient}><Fixture/></QueryClientProvider>);
`;
const server=await createServer({server:{host:"127.0.0.1",port:4317,strictPort:true},plugins:[{
  name:"enemy-parts-fixture",resolveId:id=>id===moduleId?id:null,load:id=>id===moduleId?fixture:null,
  configureServer(s){s.middlewares.use(async(req,res,next)=>{
    if(!req.headers.accept?.includes("text/html"))return next();
    res.setHeader("Content-Type","text/html");
    res.end(await s.transformIndexHtml(req.url,'<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="'+moduleId+'"></script></body></html>'));
  });}
}]});
await server.listen();
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]}:{})});
try {
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const page=await context.newPage(),errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.route("**/api/admin/enemies",route=>{
    if(route.request().method()==="POST"){
      const created={...route.request().postDataJSON(),id:"new-enemy",imageUrl:null};catalog.push(created);return route.fulfill({json:created});
    }
    return route.fulfill({json:catalog});
  });
  await page.route("**/api/admin/enemies/"+enemy.id,async route=>{
    assert.equal(route.request().method(),"PATCH");
    Object.assign(enemy,route.request().postDataJSON());
    return route.fulfill({json:enemy});
  });
  await page.route("**/api/admin/enemy-parts/**",async route=>{
    const req=route.request(),id=new URL(req.url()).pathname.split("/").at(-1);
    if(req.method()==="GET")return route.fulfill({json:id===enemy.id?parts:[]});
    const body=req.method()==="DELETE"?null:req.postDataJSON();
    writes.push({method:req.method(),id,body});
    if(req.method()==="POST"){
      assert.equal(id,enemy.id);assert.match(body.imageData,/^data:image\/png;base64,/);
      const {imageData,...geometry}=body;
      const p={...geometry,id:"part-"+parts.length,imageUrl:imageData};
      parts.push(p);
      enemy.imageUrl=imageUrl;
      return route.fulfill({json:p});
    }
    const index=parts.findIndex(p=>p.id===id);
    assert.notEqual(index,-1);
    if(req.method()==="DELETE"){parts.splice(index,1);return route.fulfill({json:{ok:true}});}
    Object.assign(parts[index],body);
    return route.fulfill({json:parts[index]});
  });
  await page.goto("http://127.0.0.1:4317/");
  const fallback=await page.getByTestId("flipped-fallback-preview").evaluate(async el=>{
    const patrol=el.querySelector(".world-scene-roaming-enemy"),facing=patrol.querySelector(".world-enemy-facing"),image=facing.querySelector("img");
    const animations=[patrol,facing,image].map(node=>node.getAnimations()[0]);
    animations.forEach(a=>a.pause());await Promise.all(animations.map(a=>a.ready));
    const matrix=node=>new DOMMatrix(getComputedStyle(node).transform);
    const sample=phase=>{animations.forEach(a=>a.currentTime=12000+phase+Number(a.effect.getTiming().delay));return {face:matrix(el).a*matrix(facing).a,x:matrix(el).a*matrix(patrol).m41,lift:matrix(image).m42};};
    const result=[500,1375,2125,5500,6250].map(sample);animations.forEach(a=>a.play());return result;
  });
  assert.ok(fallback[1].face===-1&&fallback[2].x<fallback[1].x,"manually flipped right-facing art follows actual leftward travel");
  assert.ok(fallback[3].face===1&&fallback[4].x>fallback[3].x,"then turns right during the reverse walk");
  assert.ok(fallback[1].lift<-4.5&&Math.abs(fallback[0].lift)<.1,"flattened enemy also bounces and rests");
  await page.getByRole("button",{name:"Edit Shadow Moth"}).tap();
  assert.equal(await page.getByTestId("input-enemy-attack-power").inputValue(),"12");
  const effect=page.getByTestId("select-enemy-attack-effect");
  assert.equal(await effect.locator("option").count(),5);
  await effect.selectOption("orb_beam");
  await page.getByTestId("select-enemy-natural-facing").selectOption("left");
  await page.getByTestId("input-enemy-attack-color").fill("#52f4bd");
  await page.getByRole("button",{name:"Replay",exact:true}).tap();
  const visual=page.getByTestId("enemy-attack-visual");
  assert.equal(await visual.getAttribute("data-enemy-attack-effect"),"orb_beam");
  assert.equal(await visual.evaluate(el=>getComputedStyle(el).color),"rgb(82, 244, 189)");
  await page.getByTestId("input-enemy-health").fill("-1");
  assert.ok(await page.getByTestId("button-submit-enemy").isDisabled());
  await page.getByTestId("input-enemy-health").fill("160");
  await page.getByTestId("input-enemy-attack-power").fill("27");
  const savedProfile=page.waitForResponse(res=>res.url().endsWith("/"+enemy.id)&&res.request().method()==="PATCH");
  await page.getByTestId("button-submit-enemy").tap();
  assert.ok((await savedProfile).ok());
  await page.getByText("ATK 27 · HP 160 · Orb Beam",{exact:true}).waitFor();
  assert.deepEqual(enemy.combatStyle,{effect:"orb_beam",color:"#52f4bd"});
  assert.equal(enemy.naturalFacing,"left");
  await page.getByRole("button",{name:"Edit Shadow Moth"}).tap();
  assert.equal(await effect.inputValue(),"orb_beam");
  assert.equal(await page.getByTestId("input-enemy-health").inputValue(),"160");
  await page.getByRole("button",{name:"Cancel",exact:true}).tap();
  await page.getByTestId("button-enemy-parts-"+enemy.id).tap();
  const editor=page.getByTestId("enemy-parts-editor");
  const canvas=editor.getByTestId("enemy-part-canvas");
  const facing=editor.getByTestId("enemy-parts-facing");
  assert.equal(await facing.inputValue(),"left");
  const saveFacing=page.waitForResponse(res=>res.url().endsWith("/"+enemy.id)&&res.request().method()==="PATCH");
  await facing.selectOption("right");
  const orientationWrite=await saveFacing;assert.ok(orientationWrite.ok());
  assert.deepEqual(orientationWrite.request().postDataJSON(),{naturalFacing:"right"});
  assert.equal(enemy.naturalFacing,"right");
  await page.waitForFunction(()=>document.querySelector('[data-testid="enemy-parts-facing"]').value==="right");
  for(const [i,type] of ["body","left_wing","right_wing"].entries()){
    await editor.getByTestId("enemy-add-part").tap();
    const choices=await editor.getByTestId("enemy-part-type").locator("option").evaluateAll(options=>options.map(option=>option.value));
    assert.ok(choices.includes("eyes")&&choices.includes("open_mouth")&&choices.includes("closed_mouth"));
    assert.ok(!choices.includes("closed_eyes"));
    await editor.getByTestId("enemy-part-type").selectOption(type);
    await editor.getByTestId("enemy-part-upload").setInputFiles({name:type+".png",mimeType:"image/png",buffer:png});
    await editor.getByTestId("enemy-active-part").waitFor();
    assert.equal(await editor.getByRole("spinbutton",{name:"Width",exact:true}).count(),0);
    assert.equal(await editor.getByRole("spinbutton",{name:"Height",exact:true}).count(),0);
    await editor.getByRole("spinbutton",{name:"X position",exact:true}).fill(String(40+i*20));
    await editor.getByRole("spinbutton",{name:"Layer",exact:true}).fill(String(i+1));
    const saved=page.waitForResponse(res=>res.url().endsWith("/"+enemy.id)&&res.request().method()==="POST");
    await editor.getByTestId("enemy-part-save").tap();assert.ok((await saved).ok());
    await editor.getByText("Saved parts ("+(i+1)+"/24)",{exact:true}).waitFor();
    assert.equal(writes.at(-1).body.width,200);
    assert.equal(writes.at(-1).body.height,100);
  }
  const placed=page.getByTestId("placed-preview");
  const wing=placed.locator("[data-enemy-part=left_wing]");
  await wing.waitFor();
  assert.equal(await wing.evaluate(el=>getComputedStyle(el).animationName),"enemy-wing-left");
  assert.equal(await placed.locator("[data-enemy-part=right_wing]").evaluate(el=>getComputedStyle(el).animationName),"enemy-wing-right");
  await editor.getByRole("button",{name:"Edit Left Wing"}).tap();
  await editor.getByRole("spinbutton",{name:"Layer",exact:true}).fill("8");
  assert.equal(await canvas.locator("[data-enemy-part=left_wing]").evaluate(el=>getComputedStyle(el).animationName),"none","editing freezes animation");
  const saved=page.waitForResponse(res=>res.request().method()==="PATCH");
  await editor.getByTestId("enemy-part-save").tap();assert.ok((await saved).ok());
  await editor.getByText("Layer 8",{exact:true}).waitFor();
  assert.equal(await canvas.locator("[data-enemy-part-id]").evaluateAll(els=>els.at(-1).dataset.enemyPart),"left_wing");
  await page.emulateMedia({reducedMotion:"reduce"});
  assert.equal(await wing.evaluate(el=>getComputedStyle(el).animationName),"none");
  page.once("dialog",dialog=>dialog.accept());
  await editor.getByRole("button",{name:"Remove Right Wing"}).tap();
  await editor.getByText("Saved parts (2/24)",{exact:true}).waitFor();
  assert.equal(await placed.locator("[data-enemy-part=right_wing]").count(),0);
  await editor.getByRole("button",{name:"Close enemy parts"}).tap();
  await page.getByTestId("button-enemy-parts-"+enemy.id).tap();
  await editor.getByText("Saved parts (2/24)",{exact:true}).waitFor();
  assert.equal(await editor.getByTestId("enemy-parts-facing").inputValue(),"right");
  assert.deepEqual(writes.map(w=>w.method),["POST","POST","POST","PATCH","DELETE"]);
  for (const [index,type] of ["closed_mouth","open_mouth"].entries()) {
    await editor.getByTestId("enemy-add-part").tap();
    await editor.getByTestId("enemy-part-type").selectOption(type);
    await editor.getByTestId("enemy-part-upload").setInputFiles({name:type+".png",mimeType:"image/png",buffer:png});
    await editor.getByTestId("enemy-active-part").waitFor();
    const newPart=page.waitForResponse(res=>res.url().endsWith("/"+enemy.id)&&res.request().method()==="POST");
    await editor.getByTestId("enemy-part-save").tap();
    assert.ok((await newPart).ok());
    await editor.getByText("Saved parts ("+(index+3)+"/24)",{exact:true}).waitFor();
  }
  assert.equal(await placed.locator('[data-enemy-part="closed_mouth"]').evaluate(el=>getComputedStyle(el).opacity),"1");
  assert.equal(await placed.locator('[data-enemy-part="open_mouth"]').evaluate(el=>getComputedStyle(el).opacity),"0");
  await editor.getByRole("button",{name:"Preview open mouth"}).tap();
  assert.equal(await editor.getByRole("button",{name:"Preview open mouth"}).getAttribute("aria-pressed"),"true");
  assert.equal(await canvas.locator('[data-enemy-part="open_mouth"]').evaluate(el=>getComputedStyle(el).opacity),"1");
  assert.equal(await canvas.locator('[data-enemy-part="closed_mouth"]').evaluate(el=>getComputedStyle(el).opacity),"0");
  assert.ok(writes.every(w=>!w.body||!Object.hasOwn(w.body,"enemyId")));
  await editor.getByRole("button",{name:"Close enemy parts"}).tap();
  await page.getByRole("button",{name:"Add",exact:true}).tap();
  await page.getByTestId("input-enemy-name").fill("New Enemy");
  assert.equal(await page.getByTestId("select-enemy-natural-facing").inputValue(),"right");
  await page.getByTestId("select-enemy-natural-facing").selectOption("left");
  await page.getByTestId("button-submit-enemy").tap();
  await page.getByRole("dialog",{name:"Enemy Parts: New Enemy"}).waitFor();
  assert.equal(await page.getByTestId("enemy-parts-facing").inputValue(),"left");
  assert.equal(catalog.at(-1).naturalFacing,"left");
  assert.deepEqual(errors,[]);
  console.log("PASS enemy part authoring, shared preview, animation, z-order, editing, deletion and reload");
  await context.close();
}finally{await browser.close();await server.close();}
