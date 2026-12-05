import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "playwright";

const moduleId = "/__world-bank-fixture.tsx";
const fixture = `
import React from "react";
import {createRoot} from "react-dom/client";
import {QueryClientProvider} from "@tanstack/react-query";
import {queryClient} from "@/lib/queryClient";
import WorldScenePlayerPage from "@/pages/WorldScenePlayerPage";
import WorldRoomButtonEditor from "@/components/world-editor/WorldRoomButtonEditor";
import WorldSceneEditorPage from "@/pages/WorldSceneEditorPage";
import {TooltipProvider} from "@/components/ui/tooltip";
import "@/index.css";
createRoot(document.getElementById("root")).render(<QueryClientProvider client={queryClient}><TooltipProvider>
  {location.pathname==="/admin-boxes" ? <div className="absolute inset-0 bg-[#213d2a]">
    <WorldRoomButtonEditor worldId="swamp" buildingId="building" width={window.innerWidth} height={window.innerHeight} panX={0} viewportWidth={window.innerWidth} center={{xPct:.5,yPct:.5}} onClose={()=>{}}/>
  </div> : location.pathname==="/admin-bank" ? <WorldSceneEditorPage worldId="swamp"/> : <WorldScenePlayerPage worldId="swamp" userId="qa"/>}
</TooltipProvider></QueryClientProvider>);
`;
const server = await createServer({ server: { host: "127.0.0.1", port: 4206, strictPort: true },
  plugins: [{ name: "world-bank-fixture", resolveId: id => id === moduleId ? id : null, load: id => id === moduleId ? fixture : null,
    configureServer(server) { server.middlewares.use(async (req, res, next) => {
      if (!req.headers.accept?.includes("text/html")) return next();
      res.setHeader("Content-Type", "text/html");
      res.end(await server.transformIndexHtml(req.url, '<html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="game-stage" data-coordinate-owner="viewport" style="position:absolute;inset:0"><div id="root" style="position:absolute;inset:0"></div><div id="game-viewport-hud" style="position:absolute;inset:0;pointer-events:none;z-index:50"></div></div><script type="module" src="' + moduleId + '"></script></body></html>'));
    }); } }] });
const image = (w,h,color) => "data:image/svg+xml;base64," + Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${color}"/></svg>`).toString("base64");
const art = image(200,200,"#b6a36c"), room = image(700,1100,"#273c25"), happy = image(100,130,"#e4bc60"), talking = image(100,130,"#6bc79f");
const worldId = "swamp", bankPath = "/api/worlds/swamp/buildings/building/bank";
const adminPath = "/api/admin/world-editor/swamp/buildings/building/bank";
const buttons = ["Open Account", "Lock Boxes", "Exchange"].map((label,i) => ({
  id: "b0000000-0000-4000-8000-00000000000" + (i+1), label, x: .15 + i * .23, y: .35, width: .21, height: .18,
}));
let layout = {revision:0,tiles:Array.from({length:12},(_,i)=>{const x=i%4/4,y=Math.floor(i/4)/3;return {number:i+1,corners:[{x,y},{x:x+.25,y},{x:x+.25,y:y+1/3},{x,y:y+1/3}]};})};
const building = {id:"building",worldId,kind:"building",assetId:"art",npcId:null,effectType:null,effectColor:null,terrainKey:null,
  interiorDarkness:35,interiorNightDarkness:null,xPct:.5,yPct:.5,size:200,flipped:false,layer:0,decorEffects:[],
  isWaterSource:false,decorSurface:"barrier",isShop:false,isBank:true,legacyLocationId:null,shopItemIds:[],shopItemPlacements:[]};
const scene = {worldId,groundLevel:1,groundTheme:"swamp",assets:[{id:"art",worldId,kind:"building",name:"Elysian Bank",imageUrl:art,interiorImageUrl:room,nightInteriorImageUrl:null,tapImageUrl:null}],
  placements:[building],interiorItems:[],linkedPages:[],npcs:[]};

await server.listen();
let browser;
try {
  browser = await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]}:{})});
  for (const [width,height] of [[320,568],[390,844],[834,1194]]) {
    const context = await browser.newContext({ viewport:{width,height}, isMobile:true, hasTouch:true, reducedMotion:"reduce" ,timezoneId:"UTC"});
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date("2026-11-27T12:00:00Z"));
    page.setDefaultTimeout(15000);
    const errors = [], writes = [];
    page.on("pageerror", error => errors.push(error.message));
    let owned = [], stored = [], bagQuantity = 2;
    const item = {id:"8b000000-0000-4000-8000-000000000002",source:"inventory",name:"Moon Potion",imageUrl:art,category:"potions",quantity:2};
    const boxes = () => ({count:12,price:100,owned:owned.map(number=>({number,occupied:number===1?stored.length:0}))});
    let essence = 1000, rate = {coins:25,essence:4,enabled:true,revision:1}, exchanges = [];
    let coins = 2000, account = null, config = {revision:1, accountOpeningPrice:100, lockBoxPrice:100, lockBoxCount:12, bankerNpcId:"8b000000-0000-4000-8000-000000000001",bankerPlacement:{xPct:.5,yPct:.56,size:180,flipped:false,revision:0}};
    const balances = () => ({coins,account,openingFee:account?null:100});
    const banker = {id:"8b000000-0000-4000-8000-000000000001",name:"Sage",imageUrl:art,phases:{happy,talking_casual:talking}};
    await page.route("**/api/**", async route => {
      const req = route.request(), path = new URL(req.url()).pathname;
      if (path === "/api/worlds/swamp/player-scene") return route.fulfill({json:scene});
      if (path === "/api/auth/me") return route.fulfill({json:{id:"qa",username:"QA",coins,essence}});
      if (path.includes("/api/player-character") || path.includes("/api/player-avatar")) return route.fulfill({json:{created:false,base:null,equipped:[],ownedClothing:[],unavailableEquipmentSlots:[]}});
      if (path === bankPath) return route.fulfill({json:{...balances(),name:"Elysian Bank",buttons,banker:config.bankerNpcId?banker:null,bankerPlacement:config.bankerNpcId?config.bankerPlacement:null}});
      if (path === "/api/admin/world-editor/swamp/draft") return route.fulfill({json:{worldId,groundLevel:1,groundTheme:"swamp",hasSavedDraft:true,updatedAt:null}});
      if (path === "/api/admin/world-editor/swamp/scene") return route.fulfill({json:scene});
      if (path === adminPath + "/banker-placement") {
        const body=req.postDataJSON(); assert.equal(body.npcId,banker.id);
        assert.equal(body.bankRevision,config.revision); assert.equal(body.revision,config.bankerPlacement.revision);
        config={...config,bankerPlacement:{...body.position,revision:body.revision+1}};
        return route.fulfill({json:config.bankerPlacement});
      }
      if (path === "/api/admin/world-bank-exchange") {
        if (req.method()==="PUT") { const body=req.postDataJSON(); assert.equal(body.revision,rate.revision); rate={...body,revision:rate.revision+1}; }
        return route.fulfill({json:rate});
      }
      if (path === bankPath + "/exchange") {
        if (!account) return route.fulfill({status:403,json:{message:"Open an account first."}});
        if (req.method()==="POST") {
          const order=req.postDataJSON(); assert.equal(order.revision,rate.revision); exchanges.push(order);
          if (order.direction==="coins-to-essence") { coins-=order.amount; essence+=order.amount/rate.coins*rate.essence; }
          else { essence-=order.amount; coins+=order.amount/rate.essence*rate.coins; }
        }
        return route.fulfill({json:{coins,essence,rate}});
      }
      if (path === bankPath + "/lock-boxes") return route.fulfill({json:{layout,boxes:boxes()}});
      if (path === bankPath + "/lock-boxes/1/purchase") {
        assert.equal(req.postDataJSON().quotedPrice, 100);
        if (!owned.includes(1)) { owned.push(1); coins -= 100; }
        return route.fulfill({json:{boxes:boxes(),coins}});
      }
      if (path === bankPath + "/lock-boxes/1") return route.fulfill({json:{number:1,slots:stored}});
      if (path === bankPath + "/lock-boxes/1/inventory") return route.fulfill({json:bagQuantity?[{...item,quantity:bagQuantity}]:[]});
      if (path === bankPath + "/lock-boxes/1/items") {
        const body = req.postDataJSON(); assert.match(body.actionId,/^[a-f0-9-]{36}$/);
        if (body.kind === "deposit") { assert.equal(body.itemId,item.id); assert.equal(body.source,"inventory"); bagQuantity--; stored=[{...item,id:"8b000000-0000-4000-8000-000000000003",slot:1,quantity:1}]; }
        else { assert.equal(body.itemId,stored[0].id); stored=[]; bagQuantity++; }
        return route.fulfill({json:{contents:{number:1,slots:stored},boxes:boxes()}});
      }
      if (path === adminPath + "/lock-boxes/layout") {
        if (req.method()==="PUT") { const body=req.postDataJSON(); assert.equal(body.revision,layout.revision); layout={revision:layout.revision+1,tiles:body.tiles}; }
        return route.fulfill({json:layout});
      }
      if (path === adminPath.replace("/bank","/buttons")) return route.fulfill({json:{revision:1,buttons}});
      if (path === bankPath + "/join") {
        writes.push(req.postDataJSON()); assert.equal(writes.at(-1).quotedFee,100);
        assert.equal(writes.at(-1).freeBoxNumber,4);
        if (!account) { account = {balance:0,openingFee:100}; coins -= 100; owned.push(writes.at(-1).freeBoxNumber); }
        return route.fulfill({json:balances()});
      }
      if (path === bankPath + "/transfer") {
        const body = req.postDataJSON(); writes.push(body); assert.match(body.actionId,/^[a-f0-9-]{36}$/);
        const delta = body.kind === "deposit" ? body.amount : -body.amount;
        coins -= delta; account.balance += delta; return route.fulfill({json:balances()});
      }
      if (path === adminPath) {
        if (req.method() === "PUT") { const body=req.postDataJSON(); assert.equal(body.settings.bankerNpcId,banker.id); config={...config,...body.settings,revision:config.revision+1}; }
        return route.fulfill({json:config});
      }
      if (path === "/api/shop/__npc_catalog__") return route.fulfill({json:[{...banker,type:"npc",worldId:"__npc_catalog__"}]});
      return route.fulfill({json:[]});
    });
    const clock=async iso=>{
      await page.clock.setFixedTime(new Date(iso));
      assert.equal(await page.evaluate(()=>Date.now()),Date.parse(iso),"bank fixture must use the intended time");
      await page.evaluate(()=>window.dispatchEvent(new Event("pageshow")));
    };
    const enterPlayerBank=async iso=>{
      await page.goto("http://127.0.0.1:4206/world/swamp");
      // Each full navigation creates a fresh document. Reassert the clock on
      // that document rather than relying on replay of earlier night/day changes.
      await clock(iso);
      const entrance=page.getByTestId("player-new-world-object-building");
      // A physical tap intentionally ignores undecoded world artwork.
      await entrance.locator('img[data-world-artwork-status="ready"]').waitFor({state:"visible"});
      await entrance.tap();
      await page.getByTestId("player-new-world-room-viewport").waitFor({state:"visible"});
      await page.getByTestId("player-new-world-interior").waitFor({state:"visible"});
    };
    await enterPlayerBank("2026-11-27T12:00:00Z");
    const playerBanker=page.getByTestId("world-player-banker-artwork").locator("img");
    await playerBanker.waitFor({state:"visible"});
    assert.equal(await playerBanker.getAttribute("alt"),"Sage");
    // Reduced motion is honored, and ordinary motion uses the existing NPC breath.
    assert.equal(await playerBanker.evaluate(el=>getComputedStyle(el).animationName),"none");
    await page.emulateMedia({reducedMotion:"no-preference"});
    assert.equal(await playerBanker.evaluate(el=>getComputedStyle(el).animationName),"sceneNpcBreath");
    await page.emulateMedia({reducedMotion:"reduce"});
    const lockBox=page.getByTestId("world-bank-lockbox-1");
    await lockBox.waitFor();
    const sparkles=page.getByTestId("world-interior-sparkle");
    assert.equal(await sparkles.count(),14,"two bank counters and twelve numbered lock boxes sparkle");
    const sparkle=lockBox.getByTestId("world-interior-sparkle");
    const sparkleStyle=()=>sparkle.evaluate(el=>({pointer:getComputedStyle(el).pointerEvents,animation:getComputedStyle(el,"::before").animationName,hidden:el.getAttribute("aria-hidden")}));
    assert.deepEqual(await sparkleStyle(),{pointer:"none",animation:"none",hidden:"true"});
    await page.emulateMedia({reducedMotion:"no-preference"});
    assert.equal((await sparkleStyle()).animation,"world-interior-sparkle-twinkle");
    await page.emulateMedia({reducedMotion:"reduce"});
    // Non-members who tap either service are directed to the banker,
    // not into the account-opening flow or a service with a wallet balance.
    const dialog=page.getByTestId("player-new-world-room-viewport").getByRole("dialog");
    await lockBox.tap();await dialog.waitFor();
    await clock("2026-11-27T19:00:00Z");
    await playerBanker.waitFor({state:"detached"});await dialog.waitFor({state:"hidden"});
    assert.equal(await lockBox.count(),0);
    await page.getByText("The banker returns at 6:00 AM.",{exact:true}).waitFor();
    await clock("2026-11-28T06:00:00Z");
    await playerBanker.waitFor();await lockBox.waitFor();
    for (const hotspot of [lockBox, page.getByTestId("world-bank-hotspot-exchange")]) {
      await hotspot.tap();
      await dialog.getByText("See Banker before using these services",{exact:true}).waitFor();
      assert.equal(await dialog.getByText("Coins on hand",{exact:false}).count(),0);
      assert.equal(await dialog.getByRole("button",{name:"Continue",exact:true}).count(),0);
      await dialog.getByRole("button",{name:"Okay",exact:true}).tap();
      await dialog.waitFor({state:"detached"});
    }
    assert.equal(writes.length,0);
    assert.equal(exchanges.length,0);
    const accountHotspot=page.getByTestId("world-bank-hotspot-account");
    await accountHotspot.tap();
    await dialog.getByRole("heading",{name:"Welcome to the Elysian Bank!",exact:true}).waitFor();
    const prompt=dialog.getByText("Would you like to learn about our services?",{exact:true});
    await prompt.waitFor();
    assert.equal(await dialog.getByAltText("Sage").getAttribute("src"),happy);
    assert.match(await dialog.evaluate(el=>getComputedStyle(el).borderImageSource), /parchment\.webp/, "uses the uploaded parchment artwork");
    assert.equal(await dialog.evaluate(el=>getComputedStyle(el).color), "rgb(66, 40, 9)", "parchment has dark readable text");
    const bounds=await dialog.boundingBox();
    assert.ok(bounds && bounds.width<=400 && bounds.height<=height*.88+1);
    const figure=await dialog.getByTestId("banker-floating-portrait").boundingBox();
    const heading=await dialog.getByRole("heading",{name:"Welcome to the Elysian Bank!"}).boundingBox();
    const promptBounds=await prompt.boundingBox();
    assert.ok(figure && heading && promptBounds && bounds);
    assert.ok(figure.width >= Math.min(108, width*.32) && figure.height >= 124,
      "banker is a larger close-up portrait on the parchment");
    assert.ok(figure.y>=heading.y+heading.height && figure.x>=bounds.x && figure.x+figure.width<=bounds.x+bounds.width,
      "portrait stays beneath the centered heading and inside the parchment");
    assert.ok(await prompt.evaluate(el=>{
      const portrait=el.closest('[role="dialog"]').querySelector('[data-testid="banker-floating-portrait"]').getBoundingClientRect();
      const range=document.createRange(); range.selectNodeContents(el);
      return [...range.getClientRects()].every(rect=>rect.bottom<=portrait.top+1 || rect.top>=portrait.bottom-1 || rect.left>=portrait.right-2);
    }),"actual message text wraps beside or below the banker, not behind their face");
    assert.ok(figure.x>=0 && figure.y>=0 && figure.x+figure.width<=width && figure.y+figure.height<=height,
      "the figure remains inside the real viewport");
    assert.equal(await dialog.getByText("Coins on hand",{exact:false}).count(),0);
    assert.equal(await dialog.getByText("Our little tour",{exact:false}).count(),0);
    const continueButton=dialog.getByRole("button",{name:"Continue",exact:true});
    const decline=dialog.getByRole("button",{name:"No Thank You",exact:true});
    assert.match(await continueButton.getByTestId("bank-guide-choice-face").evaluate(el=>getComputedStyle(el).borderImageSource), /\/selected\.webp/);
    assert.match(await decline.getByTestId("bank-guide-choice-face").evaluate(el=>getComputedStyle(el).borderImageSource), /\/unselected\.webp/);
    const [continueBounds,declineBounds]=await Promise.all([continueButton.boundingBox(),decline.boundingBox()]);
    assert.ok(continueBounds && declineBounds && continueBounds.x+continueBounds.width<=declineBounds.x &&
      Math.abs(continueBounds.y-declineBounds.y)<1,"welcome choices are side by side");
    // The smaller visible buttons keep full-size invisible touch targets.
    for (const choice of [continueButton,decline]) {
      const target=await choice.boundingBox();
      const face=await choice.getByTestId("bank-guide-choice-face").boundingBox();
      assert.ok(target && face && target.width>=44 && target.height>=44 &&
        face.height<=36 && face.height<target.height,"compact face with a comfortable mobile hit area");
    }
    assert.ok(continueBounds && declineBounds && continueBounds.width+declineBounds.width<promptBounds.width,
      "welcome choices no longer stretch across the dialogue");
    await decline.tap();
    await dialog.waitFor({state:"detached"});
    assert.equal(writes.length,0,"declining cannot buy membership");
    await accountHotspot.tap();
    await continueButton.tap();
    await dialog.getByRole("heading",{name:"Our services",exact:true}).waitFor();
    await dialog.getByText("Would you like to create an account with us?",{exact:true}).waitFor();
    await dialog.getByText(/store special items in Lock Boxes/).waitFor();
    await dialog.getByText(/exchange essence into coins or coins into essence/).waitFor();
    await dialog.getByText(/deposit or withdraw coins/).waitFor();
    await dialog.getByText("One-time account fee",{exact:true}).waitFor();
    assert.equal(await dialog.getByAltText("Sage").getAttribute("src"),talking);
    assert.equal(await dialog.getByText("Coins on hand",{exact:false}).count(),0);
    assert.equal(await dialog.getByText("Our little tour",{exact:false}).count(),0);
    const createAccount=dialog.getByRole("button",{name:"Create account",exact:true});
    const [createBounds,serviceDeclineBounds]=await Promise.all([createAccount.boundingBox(),decline.boundingBox()]);
    assert.ok(createBounds && serviceDeclineBounds && createBounds.x+createBounds.width<=serviceDeclineBounds.x &&
      Math.abs(createBounds.y-serviceDeclineBounds.y)<1,"service choices also stay side by side");
    await createAccount.tap();
    await dialog.getByRole("heading",{name:"Create an account",exact:true}).waitFor();
    await dialog.getByText("at least 200 coins more",{exact:false}).waitFor();
    assert.equal(writes.length,0,"reviewing the fee cannot buy membership");
    assert.equal(await dialog.getByText("Coins on hand",{exact:false}).count(),0);
    await dialog.getByRole("button",{name:"Back",exact:true}).tap();
    await dialog.getByText("Would you like to create an account with us?",{exact:true}).waitFor();
    await dialog.getByRole("button",{name:"Create account",exact:true}).tap();
    const join=dialog.getByRole("button",{name:"Confirm & join",exact:true});
    assert.equal(await join.isDisabled(),true,"join requires a chosen starter box");
    const oldCamera=await page.getByTestId("player-new-world-interior").evaluate(el=>el.style.transform);
    await dialog.getByRole("button",{name:"Choose lock box",exact:true}).tap();
    const picker=page.getByTestId("world-bank-starter-box-picker");
    await picker.getByRole("heading",{name:"Choose your free lock box"}).waitFor();
    assert.equal(await picker.locator('[data-testid^="world-bank-starter-lock-"]').count(),12);
    await picker.getByTestId("world-bank-starter-box-arrow").waitFor();
    assert.equal(await picker.getByRole("button",{name:"Choose lock box 12",exact:true}).count(),1,"all box numbers are offered even for clipped wall art");
    const wall=picker.getByTestId("world-bank-starter-lock-4");
    await page.waitForFunction(()=>{
      const tile=document.querySelector('[data-testid="world-bank-starter-lock-4"]');
      const original=document.querySelector('[data-testid="world-bank-lockbox-4"]');
      if(!tile||!original)return false;
      const a=tile.getBoundingClientRect(), b=original.getBoundingClientRect();
      return Math.abs(a.x-b.x)<1&&Math.abs(a.y-b.y)<1&&Math.abs(a.width-b.width)<1&&Math.abs(a.height-b.height)<1;
    });
    await wall.tap();
    await dialog.getByText("Lock box IV · Included (0 coins)",{exact:true}).waitFor();
    assert.equal(writes.length,0,"selecting the box does not spend coins");
    assert.equal(await page.getByTestId("player-new-world-interior").evaluate(el=>el.style.transform),oldCamera,"camera returns to its prior position");
    await dialog.getByRole("button",{name:"Change lock box",exact:true}).tap();
    await picker.getByRole("button",{name:"Choose lock box 4",exact:true}).tap();
    await dialog.getByText("Lock box IV · Included (0 coins)",{exact:true}).waitFor();
    await join.tap();
    // No intermediate "View account" button after a successful payment.
    await dialog.getByRole("heading",{name:"Your account",exact:true}).waitFor();
    await dialog.getByText("Coins on hand",{exact:false}).waitFor();
    await dialog.getByText("1,900",{exact:true}).waitFor();
    await dialog.getByText("Bank balance · coins secured in your vault",{exact:true}).waitFor();
    assert.equal(await dialog.getByRole("button",{name:"View account",exact:true}).count(),0);
    assert.equal(coins,1900);
    assert.deepEqual(owned,[4],"joining gives exactly the selected box for no extra coin cost");
    await page.getByRole("button",{name:"Deposit",exact:true}).tap();
    await page.getByRole("textbox",{name:"Coin amount"}).fill("250");
    await page.getByRole("button",{name:"Confirm",exact:true}).tap();
    await page.getByText("Your coins are safely deposited.").waitFor();
    assert.equal(coins,1650); assert.equal(account.balance,250);
    await page.getByRole("button",{name:"Withdraw",exact:true}).tap();
    await page.getByRole("textbox",{name:"Coin amount"}).fill("50");
    await page.getByRole("button",{name:"Confirm",exact:true}).tap();
    await page.getByText("Your coins are back in your bag.").waitFor();
    assert.equal(coins,1700); assert.equal(account.balance,200);
    assert.equal(writes.length,3);
    await page.getByRole("button",{name:"Close bank panel"}).tap();
    await page.getByTestId("world-bank-hotspot-account").tap();
    await page.getByRole("button",{name:"Purchase lock box"}).tap();
    await page.getByRole("button",{name:"Lock box 4, owned",exact:true}).waitFor();
    await page.getByRole("button",{name:"Lock box 1, available",exact:true}).tap();
    await page.getByRole("button",{name:"Purchase · 100"}).tap();
    assert.equal(coins,1700);
    await page.getByRole("button",{name:"Confirm purchase"}).tap();
    await page.getByText("Your key is ready.",{exact:false}).waitFor();
    assert.equal(coins,1600); assert.deepEqual(owned,[4,1]);
    await page.getByRole("button",{name:"Slot 13: Empty"}).waitFor();
    assert.equal(await page.locator("[aria-label^='Slot ']").count(),13);
    await page.getByRole("button",{name:"Close bank panel"}).tap();
    await clock("2026-11-28T19:00:00Z");
    await playerBanker.waitFor({state:"detached"});
    assert.equal(await page.getByTestId("world-bank-hotspot-exchange").count(),0);
    assert.equal(await page.getByTestId("world-bank-lockbox-2").count(),0);
    await lockBox.locator("polygon").waitFor({state:"visible"});
    assert.equal(await lockBox.getAttribute("data-owned"),"true");
    await lockBox.tap();
    await page.getByRole("button",{name:"Back",exact:true}).tap();
    assert.equal(await page.getByRole("button",{name:/available/}).count(),0);
    await page.getByRole("button",{name:"Lock box 1, owned",exact:true}).tap();
    await page.getByRole("button",{name:"Slot 13: Empty"}).waitFor();
    await page.getByRole("button",{name:"Deposit",exact:true}).tap();
    await page.getByRole("button",{name:"Potion",exact:true}).tap();
    await page.getByRole("button",{name:/Moon Potion/}).tap();
    await page.getByText("Deposit one",{exact:false}).waitFor();
    assert.equal(bagQuantity,2);
    await page.getByRole("button",{name:"Confirm",exact:true}).tap();
    await page.getByText("Your treasure is safely stored.").waitFor();
    assert.equal(bagQuantity,1);
    const boxBounds=await page.getByTestId("player-new-world-room-viewport").getByRole("dialog").boundingBox(); assert.ok(boxBounds && boxBounds.width<=340 && boxBounds.height<=height*.88+1);
    await page.getByRole("button",{name:"Close bank panel"}).tap();
    await page.getByTestId("world-bank-lockbox-1").tap();
    await page.getByRole("button",{name:"Withdrawal",exact:true}).tap();
    await page.getByRole("button",{name:"Slot 1: Moon Potion"}).tap();
    await page.getByRole("button",{name:"Confirm",exact:true}).tap();
    await page.getByText("Your treasure is back in your bag.").waitFor();
    assert.equal(bagQuantity,2);
    await page.getByRole("button",{name:"Close bank panel"}).tap();
    await clock("2026-11-29T06:00:00Z");
    await page.getByTestId("world-bank-hotspot-exchange").tap();
    const exchange=page.getByRole("dialog",{name:"Currency exchange"});
    await exchange.getByText("Today's rate:",{exact:false}).waitFor();
    const exchangeBounds=await exchange.boundingBox(); assert.ok(exchangeBounds && exchangeBounds.width<=340 && exchangeBounds.height<=height*.88+1);
    await exchange.getByRole("textbox",{name:"Exchange amount"}).fill("49");
    assert.ok(await exchange.getByRole("button",{name:"Review exchange"}).isDisabled());
    await exchange.getByRole("textbox",{name:"Exchange amount"}).fill("50");
    await exchange.getByRole("button",{name:"Review exchange"}).tap();
    assert.equal(exchanges.length,0);
    await exchange.getByRole("button",{name:"Confirm exchange"}).tap();
    await exchange.getByText("Exchange complete!",{exact:false}).waitFor();
    assert.equal(coins,1550); assert.equal(essence,1008);
    await exchange.getByRole("button",{name:"Switch exchange direction"}).tap();
    await exchange.getByRole("textbox",{name:"Exchange amount"}).fill("8");
    await exchange.getByRole("button",{name:"Review exchange"}).tap();
    await exchange.getByRole("button",{name:"Confirm exchange"}).tap();
    await exchange.getByText("Exchange complete!",{exact:false}).waitFor();
    assert.equal(coins,1600); assert.equal(essence,1000); assert.equal(exchanges.length,2);
    // A newly assigned banker should appear immediately in the actual admin room.
    config={...config,bankerNpcId:null};
    await page.goto("http://127.0.0.1:4206/admin-bank");
    await page.getByTestId("world-scene-placement-building").waitFor({state:"visible"});
    await page.getByTestId("world-scene-placement-building").focus();
    await page.getByTestId("world-scene-placement-building").press("Enter");
    await page.getByRole("button",{name:"Enter Building",exact:true}).tap();
    await page.getByRole("button",{name:"Bank Settings",exact:true}).tap();
    await page.getByRole("button",{name:"Exchange settings (all banks)",exact:true}).tap();
    await page.getByRole("spinbutton",{name:"Coins per exchange lot"}).fill("30");
    await page.getByRole("button",{name:"Save exchange rate",exact:true}).tap();
    await page.getByRole("button",{name:"+ Add Banker",exact:true}).tap();
    assert.equal(rate.coins,30); assert.equal(rate.revision,2);
    await page.getByRole("combobox",{name:"Banker NPC"}).selectOption(banker.id);
    await page.getByRole("button",{name:"Save Banker"}).tap();
    await page.getByTestId("world-banker-placement-editor").waitFor();
    const editorBanker=page.getByTestId("world-editor-banker-artwork").locator("img");
    await editorBanker.waitFor({state:"visible"});
    await page.emulateMedia({reducedMotion:"no-preference"});
    assert.equal(await editorBanker.evaluate(el=>getComputedStyle(el).animationName),"sceneNpcBreath");
    await page.emulateMedia({reducedMotion:"reduce"});
    const handle=await page.getByTestId("world-banker-drag-handle").boundingBox();
    assert.ok(handle);
    await page.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2);
    await page.mouse.down();
    await page.mouse.move(handle.x+handle.width/2+28,handle.y+handle.height/2-35,{steps:5});
    await page.mouse.up();
    await page.getByRole("button",{name:"Flip facing",exact:true}).tap();
    await page.getByRole("slider",{name:"Banker size"}).focus();
    await page.getByRole("slider",{name:"Banker size"}).press("ArrowRight");
    await page.getByRole("button",{name:"Save placement",exact:true}).tap();
    await page.getByRole("button",{name:"Move Banker",exact:true}).waitFor();
    assert.ok(config.bankerPlacement.xPct>.5 && config.bankerPlacement.yPct<.56);
    assert.equal(config.bankerPlacement.flipped,true);
    assert.ok(config.bankerPlacement.size>180);
    assert.equal(config.bankerPlacement.revision,1);
    await page.getByTestId("world-editor-banker-artwork").waitFor({state:"visible"});
    await page.getByRole("button",{name:"Move Banker",exact:true}).tap();
    await page.getByTestId("world-banker-placement-editor").waitFor();
    assert.equal(await page.getByRole("slider",{name:"Banker size"}).inputValue(),String(config.bankerPlacement.size));
    await page.getByRole("button",{name:"Cancel",exact:true}).tap();
    await enterPlayerBank("2026-11-29T06:00:00Z");
    await page.getByTestId("world-player-banker-artwork").locator("img").waitFor({state:"visible"}).catch(async error=>{
      // If this still fails, distinguish clock, banker response/artwork, and
      // rendering without relaxing any of the downstream placement checks.
      console.error("Banker after editor return",{fixtureBanker:config.bankerNpcId,placement:config.bankerPlacement,errors,
        ...await page.evaluate(()=>({now:new Date().toISOString(),nightMessage:document.querySelector('[data-testid="world-npc-away-message"]')?.textContent,
          banker:document.querySelector('[data-testid="world-player-banker-artwork"]')?.outerHTML.slice(0,800),
          room:document.querySelector('[data-testid="player-new-world-interior"]')?.getAttribute("style")}))});
      throw error;
    });
    const savedPosition=await page.getByTestId("world-player-banker-artwork").evaluate(el=>{
      const room=el.closest('[data-testid="player-new-world-interior"]');
      return {x:parseFloat(el.style.left)/room.clientWidth,y:parseFloat(el.style.top)/room.clientHeight,size:parseFloat(el.style.width)/room.clientWidth*850};
    });
    assert.ok(Math.abs(savedPosition.x-config.bankerPlacement.xPct)<.002);
    assert.ok(Math.abs(savedPosition.y-config.bankerPlacement.yPct)<.002);
    assert.ok(Math.abs(savedPosition.size-config.bankerPlacement.size)<.5);
    await page.getByTestId("world-bank-hotspot-account").tap();
    await page.getByRole("button",{name:"View account",exact:true}).waitFor();
    await page.goto("http://127.0.0.1:4206/admin-boxes");
    await page.getByRole("button",{name:"Edit numbered lock boxes"}).tap();
    await page.getByRole("combobox",{name:"Lock box number"}).selectOption("1");
    await page.getByRole("button",{name:"Reset grid"}).tap();
    assert.equal(await page.locator('[data-testid^="bank-lockbox-marker-"]').count(),12);
    await page.getByRole("button",{name:"Space targets"}).tap();
    const marker=page.getByTestId("bank-lockbox-marker-1");
    const markerBounds=await marker.boundingBox();
    assert.ok(markerBounds);
    await page.mouse.move(markerBounds.x+markerBounds.width/2,markerBounds.y+markerBounds.height/2);
    await page.mouse.down();
    await page.mouse.move(markerBounds.x+markerBounds.width/2+width*.21*.02,markerBounds.y+markerBounds.height/2+height*.18*.02,{steps:3});
    await page.mouse.up();
    await page.getByRole("button",{name:"Save",exact:true}).tap();
    await page.getByText("Lock box layout saved.").waitFor();
    assert.ok(layout.tiles[0].corners[0].x>.035&&layout.tiles[0].corners[0].y>1/3*.14,"dragging the number translates the whole box");
    assert.equal(layout.tiles[0].number,1);
    await page.getByRole("button",{name:"Fit corners"}).tap();
    const corner=await page.getByRole("button",{name:"Top right corner of lock box 1"}).boundingBox();
    assert.ok(corner);
    await page.mouse.move(corner.x+corner.width/2,corner.y+corner.height/2);
    await page.mouse.down();
    await page.mouse.move(corner.x+corner.width/2-3,corner.y+corner.height/2+2,{steps:3});
    await page.mouse.up();
    await page.getByRole("button",{name:"Save",exact:true}).tap();
    await page.getByText("Lock box layout saved.").waitFor();
    assert.ok(layout.tiles[0].corners[1].x < .25);
    assert.deepEqual(errors,[]);
    await context.close();
  }
  console.log("World bank mobile and tablet smoke passed");
} finally { await browser?.close(); await server.close(); }
