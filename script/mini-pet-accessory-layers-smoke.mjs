import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "playwright";
import sharp from "sharp";

// Disposable catalog and API fixture: exercise the actual upload/position/save
// controls and all shared Mini Pet rendering modes without changing game data.
const png = await sharp({ create: { width: 24, height: 24, channels: 4, background: "#e7ba70" } }).png().toBuffer();
const imageUrl = "data:image/png;base64," + png.toString("base64");
const legacy = ["tail", "left_wing", "right_wing", "body", "left_ear", "right_ear", "head", "eyes", "closed_eyes", "head_accessory"];
const accessories = ["left_accessory_back", "right_accessory_back", "left_accessory_front", "right_accessory_front"];
const canonical = ["left_wing", "right_wing", "left_accessory_back", "right_accessory_back", "tail", "body",
  "left_ear", "right_ear", "head", "head_accessory", "left_accessory_front", "right_accessory_front", "eyes", "closed_eyes"];
const petId = "fixture-mini-pet";
const pet = { shopItemId: petId, name: "Accessory Fixture", imageUrl, rarity: 3, price: 100,
  atkBoost: 0, healthBoost: 0, defBoost: 0, animationStyle: "breath",
  parts: [...legacy].reverse().map(partType => ({ id: partType, partType, imageUrl })) };

const moduleId = "/__mini-pet-accessory-fixture.tsx";
const fixture = `
import React from "react";
import {createRoot} from "react-dom/client";
import {QueryClientProvider,useQuery} from "@tanstack/react-query";
import {queryClient} from "@/lib/queryClient";
import MiniPetAdminPanel from "@/components/MiniPetAdminPanel";
import {MiniPetArtwork,SceneCharacterMotionStyles} from "@/components/MiniPetRenderer";
import "@/components/ShopMerchandiseArtwork.css";
import "@/index.css";
function Fixture(){
 const {data:pets}=useQuery({queryKey:["/api/admin/mini-pets"]});
 const pet=pets?.[0];
 return <><MiniPetAdminPanel/><SceneCharacterMotionStyles/>
  {pet&&<div style={{display:"flex",gap:6,marginTop:12}}>
    <div data-testid="equipped-preview" style={{width:66,height:66}}><MiniPetArtwork pet={pet}/></div>
    <div data-testid="park-preview" style={{width:66,height:66}}><MiniPetArtwork pet={pet} scene/></div>
    <div data-testid="world-preview" style={{width:66,height:66}}><MiniPetArtwork pet={pet} scene worldRoam/></div>
    <div data-testid="shop-preview" style={{width:66,height:66}}><MiniPetArtwork pet={pet} shopDisplay/></div>
    <div data-testid="static-preview" style={{width:66,height:66}}><MiniPetArtwork pet={pet} animated={false}/></div>
  </div>}
 </>;
}
createRoot(document.getElementById("root")).render(<QueryClientProvider client={queryClient}><Fixture/></QueryClientProvider>);
`;
const server = await createServer({server:{host:"127.0.0.1",port:4299,strictPort:true},plugins:[{
  name:"mini-pet-accessory-fixture",
  resolveId:id=>id===moduleId?id:null,
  load:id=>id===moduleId?fixture:null,
  configureServer(s){s.middlewares.use(async(req,res,next)=>{
    if(!req.headers.accept?.includes("text/html"))return next();
    res.setHeader("Content-Type","text/html");
    res.end(await s.transformIndexHtml(req.url,
      '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head>'+
      '<body><div id="root"></div><script type="module" src="'+moduleId+'"></script></body></html>'));
  });}
}]});
await server.listen();
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE_PATH ? {
  executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]}: {})});
try {
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const page=await context.newPage();
  const errors=[], writes=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.route("**/api/admin/mini-pets**",async route=>{
    if(route.request().method()==="GET")return route.fulfill({json:[pet]});
    const data=route.request().postDataJSON();
    assert.equal(new URL(route.request().url()).pathname,"/api/admin/mini-pets/"+petId+"/parts");
    assert.ok([...accessories,"closed_mouth","open_mouth"].includes(data.partType));
    assert.match(data.imageData,/^data:image\/png;base64,/);
    const metadata=await sharp(Buffer.from(data.imageData.split(",")[1],"base64")).metadata();
    assert.equal(metadata.width,1000);
    assert.equal(metadata.height,1000);
    assert.equal(metadata.hasAlpha,true);
    writes.push(data.partType);
    const part={id:data.partType,partType:data.partType,imageUrl:data.imageData};
    pet.parts=[...pet.parts.filter(p=>p.partType!==data.partType),part];
    return route.fulfill({json:part});
  });
  await page.goto("http://127.0.0.1:4299/");
  await page.getByTestId("button-mini-pet-parts-"+petId).tap();
  await page.getByText("10/16 parts",{exact:false}).waitFor({state:"visible"});
  const canvas=page.getByTestId("mini-pet-part-canvas");
  const actualOrder=scope=>scope.locator("[data-mini-pet-part]").evaluateAll(els=>els.map(el=>el.dataset.miniPetPart));
  for(const partType of accessories){
    const upload=page.getByTestId("input-mini-pet-part-"+petId+"-"+partType);
    assert.equal(await upload.count(),1);
    await upload.setInputFiles({name:partType+".png",mimeType:"image/png",buffer:png});
    await page.getByTestId("mini-pet-active-part").waitFor({state:"visible"});
    assert.equal(await page.getByTestId("mini-pet-part-scale").count(),0);
    // Compare the actual preview stack rather than only checking slot labels.
    const present=new Set([...pet.parts.map(p=>p.partType),partType]);
    present.delete("closed_eyes");
    const hasFront=present.has("left_accessory_front")||present.has("right_accessory_front");
    const expected=canonical.filter(type=>present.has(type));
    if(!hasFront)expected.push(...expected.splice(expected.indexOf("head_accessory"),1));
    assert.deepEqual(await actualOrder(canvas),expected,partType+" preview is in the proper stack");
    if(partType==="left_accessory_back"){
      await page.getByRole("spinbutton",{name:"X position"}).fill("100");
      assert.equal(await page.getByTestId("mini-pet-active-part").evaluate(el=>el.style.left),"20%");
    }
    const saveResponse=page.waitForResponse(res=>res.url().endsWith("/parts")&&res.request().method()==="POST");
    await page.getByTestId("button-save-mini-pet-part").tap();
    assert.equal((await saveResponse).ok(),true);
    await canvas.waitFor({state:"hidden"});
    await page.getByTestId("button-edit-mini-pet-part-"+petId+"-"+partType).waitFor({state:"visible"});
  }
  assert.deepEqual(writes,accessories,"each slot uses its own stored part type");
  await page.getByText("14/16 parts",{exact:false}).waitFor({state:"visible"});
  for(const mode of ["equipped","park","world","shop","static"]){
    const scope=page.getByTestId(mode+"-preview");
    assert.deepEqual(await actualOrder(scope),canonical,mode+" shows the same full stack");
    for(const partType of accessories)assert.equal(
      await scope.locator('[data-mini-pet-part="'+partType+'"]').evaluate(el=>getComputedStyle(el).animationName),
      mode==="equipped" && partType.endsWith("_front")
        ? partType.startsWith("left") ? "miniPetFrontAccessoryLeft" : "miniPetFrontAccessoryRight"
        : "none",mode+" motion respects its accessory rendering policy");
    for(const side of ["left","right"])assert.equal(await scope.locator(`[data-mini-pet-part="${side}_wing"]`).evaluate(el=>getComputedStyle(el).animationName),
      mode==="equipped" ? `miniPetWing${side==="left"?"Left":"Right"}` : "none");
    if(mode!=="static")assert.ok((await scope.locator('[data-mini-pet-part="eyes"]').getAttribute("class")).includes(mode==="shop"?"shop-mini-eyes-open":"mini-pet-eyes-open"));
    else assert.equal(await scope.locator('[data-mini-pet-part="eyes"]').evaluate(el=>getComputedStyle(el).animationName),"none");
  }
  // Seek real CSS animations to identical phases and inspect the resulting
  // transform matrices, including the mirrored rotation and synchronized bob.
  const equipped=page.getByTestId("equipped-preview");
  for(const [parts,duration,minSwing] of [
    [["left_wing","right_wing"],2800,8],
    [["left_accessory_front","right_accessory_front"],3600,2.5],
  ]){
    const samples=await equipped.evaluate((root,parts)=>{
      const images=parts.map(part=>root.querySelector(`[data-mini-pet-part="${part}"]`));
      const animations=images.map(img=>img.getAnimations()[0]);
      const timings=animations.map(anim=>anim.effect.getTiming());
      animations.forEach(anim=>anim.pause());
      const frames=[.5,.98].map(fraction=>{
        animations.forEach((anim,i)=>{anim.currentTime=timings[i].delay+fraction*timings[i].duration;});
        return images.map(img=>{
          const matrix=new DOMMatrix(getComputedStyle(img).transform);
          return {angle:Math.atan2(matrix.b,matrix.a)*180/Math.PI,x:matrix.e,y:matrix.f,origin:getComputedStyle(img).transformOrigin};
        });
      });
      return {durations:timings.map(t=>t.duration),delays:timings.map(t=>t.delay),frames};
    },parts);
    assert.deepEqual(samples.durations,[duration,duration]);
    assert.equal(samples.delays[0],samples.delays[1],"paired motion has the same phase");
    for(const [left,right] of samples.frames){
      assert.ok(Math.abs(left.angle+right.angle)<.01,"opposite directions are exact mirrors");
      assert.ok(Math.abs(left.x+right.x)<.01 && Math.abs(left.y-right.y)<.01,"shared vertical travel with no lateral drift");
      assert.equal(left.origin,right.origin);
    }
    assert.ok(Math.abs(samples.frames[0][0].angle-samples.frames[1][0].angle)>minSwing,"artwork visibly moves between poses");
  }
  await page.emulateMedia({reducedMotion:"reduce"});
  for(const partType of ["left_wing","right_wing","left_accessory_front","right_accessory_front"]){
    assert.equal(await equipped.locator(`[data-mini-pet-part="${partType}"]`).evaluate(el=>getComputedStyle(el).animationName),"none");
  }
  await page.emulateMedia({reducedMotion:"no-preference"});
  // Re-open a saved front part and confirm it remains above the head accessory,
  // below the open eye frame, with closed eyes hidden during authoring.
  await page.getByTestId("button-edit-mini-pet-part-"+petId+"-left_accessory_front").tap();
  await page.getByTestId("mini-pet-active-part").waitFor({state:"visible"});
  assert.deepEqual(await actualOrder(canvas),canonical.filter(type=>type!=="closed_eyes"));
  await page.getByRole("button",{name:"Close part editor"}).tap();
  // Independent mouth uploads replace, rather than stack with, the opposite pose.
  for (const partType of ["closed_mouth","open_mouth"]) {
    await page.getByTestId("input-mini-pet-part-"+petId+"-"+partType)
      .setInputFiles({name:partType+".png",mimeType:"image/png",buffer:png});
    await page.getByTestId("mini-pet-active-part").waitFor({state:"visible"});
    assert.equal(await canvas.locator('[data-mini-pet-part="'+partType+'"]').count(),1);
    assert.equal(await canvas.locator('[data-mini-pet-part="'+(partType==="closed_mouth"?"open_mouth":"closed_mouth")+'"]').count(),0);
    const saved=page.waitForResponse(res=>res.url().endsWith("/parts")&&res.request().method()==="POST");
    await page.getByTestId("button-save-mini-pet-part").tap();
    assert.equal((await saved).ok(),true);
    await canvas.waitFor({state:"hidden"});
    await page.getByTestId("button-edit-mini-pet-part-"+petId+"-"+partType).waitFor({state:"visible"});
  }
  await page.getByText("16/16 parts",{exact:false}).waitFor({state:"visible"});
  for (const mode of ["equipped","park","world","shop","static"]) {
    const scope=page.getByTestId(mode+"-preview");
    assert.equal(await scope.locator('[data-mini-pet-part="closed_mouth"]').evaluate(el=>getComputedStyle(el).opacity),"1");
    assert.equal(await scope.locator('[data-mini-pet-part="open_mouth"]').evaluate(el=>getComputedStyle(el).opacity),"0");
  }
  const mouthPreview=page.getByTestId("mini-pet-mouth-preview");
  await page.getByTestId("preview-mini-mouth-open").tap();
  assert.equal(await mouthPreview.locator('[data-mini-pet-part="open_mouth"]').evaluate(el=>getComputedStyle(el).opacity),"1");
  assert.equal(await mouthPreview.locator('[data-mini-pet-part="closed_mouth"]').evaluate(el=>getComputedStyle(el).opacity),"0");
  await page.getByTestId("preview-mini-mouth-closed").tap();
  assert.equal(await mouthPreview.locator('[data-mini-pet-part="closed_mouth"]').evaluate(el=>getComputedStyle(el).opacity),"1");
  assert.equal(await mouthPreview.locator('[data-mini-pet-part="open_mouth"]').evaluate(el=>getComputedStyle(el).opacity),"0");
  assert.deepEqual(writes,[...accessories,"closed_mouth","open_mouth"]);
  assert.deepEqual(errors,[]);
  console.log("PASS Mini Pet admin uploads and positioning, all four layer slots, reload, equipped/shop/park/world/static rendering, mirrored motion, blinking and reduced-motion isolation");
  await context.close();
}finally{await browser.close();await server.close();}
