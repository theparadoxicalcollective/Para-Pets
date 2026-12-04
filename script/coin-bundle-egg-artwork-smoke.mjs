import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium, webkit } from "playwright";
import sharp from "sharp";

const moduleId = "/__coin-bundle-egg-fixture.tsx";
const fixture = `
import React from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { TooltipProvider } from "@/components/ui/tooltip";
import CoinShopPage from "@/pages/CoinShopPage";
import "@/index.css";
const mode=new URLSearchParams(location.search).get("mode");
const user=mode==="guest"?null:{id:"qa-"+mode,username:"QA",email:"qa@example.test",profileImage:null,coins:100,isAdmin:mode==="admin",activePetId:null,lastUsernameChange:null,lastProfilePicChange:null};
createRoot(document.getElementById("root")).render(<QueryClientProvider client={queryClient}><TooltipProvider><CoinShopPage user={user}/></TooltipProvider></QueryClientProvider>);
`;
const server = await createServer({server:{host:"127.0.0.1",port:4323,strictPort:true},plugins:[{
  name:"coin-bundle-egg-fixture",resolveId:id=>id===moduleId?id:null,load:id=>id===moduleId?fixture:null,
  configureServer(server){server.middlewares.use(async(req,res,next)=>{
    if(!req.headers.accept?.includes("text/html"))return next();
    res.setHeader("Content-Type","text/html");
    res.end(await server.transformIndexHtml(req.url,'<html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="game-stage" data-coordinate-owner="viewport" style="position:absolute;inset:0"><div id="root" style="position:absolute;inset:0"></div><div id="game-viewport-hud" style="position:absolute;inset:0;pointer-events:none;z-index:50"></div></div><script type="module" src="'+moduleId+'"></script></body></html>'));
  });}
}]});
const png=async background=>sharp({create:{width:60,height:80,channels:4,background}}).png().toBuffer();
const old=await png("#f5c051"), other=await png("#cb90ee"), replacement=await png("#4baf76");
const image=data=>"data:image/png;base64,"+data.toString("base64");
const fifty={id:"pack_v2_20000",coins:20000,priceUsd:50,label:"20,000 Coins",eggBonus:{itemName:"Midnight Juggler Egg",catalogItemId:"juggler",itemImageUrl:image(old)}};
const hundred={id:"pack_v2_50000",coins:50000,priceUsd:100,label:"50,000 Coins",eggBonus:{itemName:"The Paradox Egg",catalogItemId:"paradox",itemImageUrl:image(other)}};
const ordinary={id:"pack_v2_100",coins:100,priceUsd:1,label:"100 Coins"};
await server.listen();
let browser;
try{
  const engine=process.env.COIN_BUNDLE_BROWSER==="webkit"?webkit:chromium;
  browser=await engine.launch({headless:true,...(engine===chromium&&process.env.CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]}:{})});
  for(const [width,height] of [[390,844],[834,1194]]){
    fifty.eggBonus.itemImageUrl=image(old);
    let writes=[],checkouts=[],failSave=true;
    const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:"reduce"});
    let mode="admin";
    await page.route("**/api/**",async route=>{
      const req=route.request(),path=new URL(req.url()).pathname;
      if(path==="/api/coins/packs")return route.fulfill({json:{packs:[ordinary,fifty,hundred],dailySpent:mode==="admin"?200:0,dailyLimit:200,sessionLimit:100}});
      if(path==="/api/coins/progress")return route.fulfill({json:{monthYear:"2026-12",points:0,claimedMilestones:[],milestoneRewards:[]}});
      if(path.startsWith("/api/admin/shop/")&&req.method()==="PATCH"){
        assert.equal(mode,"admin");
        const itemId=decodeURIComponent(path.split("/").at(-1));
        const body=req.postDataJSON();
        assert.equal(itemId,"juggler");
        assert.deepEqual(Object.keys(body).sort(),["eggImageData","imageData"]);
        assert.equal(body.eggImageData,image(replacement));
        assert.equal(body.imageData,body.eggImageData);
        writes.push(itemId);
        if(failSave)return route.fulfill({status:400,json:{message:"Invalid image"}});
        fifty.eggBonus.itemImageUrl=image(replacement);
        return route.fulfill({json:{id:itemId,eggImageUrl:image(replacement)}});
      }
      if(path==="/api/coins/checkout"){
        checkouts.push(req.postDataJSON());
        return route.fulfill({status:503,json:{message:"Fixture: no payment taken"}});
      }
      return route.fulfill({json:[]});
    });
    const go=async next=>{mode=next;await page.goto("http://127.0.0.1:4323/coins?mode="+next,{waitUntil:"domcontentloaded"});await page.getByTestId("coin-pack-card-"+fifty.id).waitFor();};
    const slot=pack=>page.getByTestId("limited-egg-spotlight-"+pack.id).locator("img");
    const edit=pack=>page.getByTestId("edit-bundle-egg-"+pack.id);
    await go("admin");
    assert.equal(await page.getByTestId("button-buy-pack-"+fifty.id).isDisabled(),true,"daily buying limit cannot disable the egg editor");
    assert.equal(await slot(fifty).getAttribute("src"),image(old));
    assert.equal(await slot(hundred).getAttribute("src"),image(other));
    await edit(hundred).tap();
    await page.getByTestId("coin-bundle-egg-editor").waitFor();
    assert.equal(await page.getByTestId("coin-bundle-egg-preview").getAttribute("src"),image(other));
    await page.getByRole("button",{name:"Close egg editor"}).tap();
    assert.equal(writes.length,0);
    await edit(fifty).tap();
    await page.getByTestId("coin-bundle-egg-editor").waitFor();
    await page.getByTestId("coin-bundle-egg-upload").setInputFiles({name:"updated.png",mimeType:"image/png",buffer:replacement});
    await page.getByTestId("coin-bundle-egg-save").tap();
    await page.getByRole("alert").filter({hasText:"Could not confirm the save"}).waitFor();
    assert.equal(await slot(fifty).getAttribute("src"),image(old));
    failSave=false;
    await page.getByTestId("coin-bundle-egg-save").tap();
    await page.getByTestId("coin-bundle-egg-editor").waitFor({state:"hidden"});
    assert.equal(await slot(fifty).getAttribute("src"),image(replacement));
    assert.equal(await slot(hundred).getAttribute("src"),image(other));
    assert.deepEqual(writes,["juggler","juggler"]);
    assert.equal(checkouts.length,0,"editing never starts Stripe checkout");
    await go("player");
    assert.equal(await edit(fifty).count(),0);
    assert.equal(await edit(hundred).count(),0);
    assert.equal(await slot(fifty).getAttribute("src"),image(replacement));
    const price=page.getByTestId("pack-price-"+fifty.id);
    await price.scrollIntoViewIfNeeded();
    const priceRect=await price.boundingBox();
    assert.ok(priceRect);
    await Promise.all([
      page.waitForResponse(response=>response.url().endsWith("/api/coins/checkout")),
      page.touchscreen.tap(priceRect.x+priceRect.width/2,priceRect.y+priceRect.height/2),
    ]);
    assert.deepEqual(checkouts,[{packId:fifty.id}],"normal player checkout remains package-only");
    await go("guest");
    assert.equal(await edit(fifty).count(),0);
    assert.equal(await slot(fifty).getAttribute("src"),image(replacement));
    assert.equal(await page.getByTestId("pack-price-"+fifty.id).textContent(),"Sign In to Purchase");
    await page.getByTestId("button-buy-pack-"+fifty.id).tap();
    await page.waitForURL("**/auth");
    assert.equal(checkouts.length,1,"signed-out visitors cannot initiate checkout");
    console.log(engine.name(),width,height,"bundle art updates, admin-only editor, failed save retry, separate checkout, guest visibility passed");
    await page.close();
  }
}finally{await browser?.close();await server.close();}
