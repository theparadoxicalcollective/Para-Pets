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
import {WorldBankRoomTools} from "@/components/world-editor/WorldBankAdminControls";
import "@/index.css";
createRoot(document.getElementById("root")).render(<QueryClientProvider client={queryClient}>
  {location.pathname==="/admin-bank" ? <div className="absolute inset-x-3 bottom-3 flex">
    <WorldBankRoomTools worldId="swamp" building={{id:"building"}} buttonClass="p-3 bg-green-900 text-white"/>
  </div> : <WorldScenePlayerPage worldId="swamp" userId="qa"/>}
</QueryClientProvider>);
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
const building = {id:"building",worldId,kind:"building",assetId:"art",npcId:null,effectType:null,effectColor:null,terrainKey:null,
  interiorDarkness:35,interiorNightDarkness:null,xPct:.5,yPct:.5,size:200,flipped:false,layer:0,decorEffects:[],
  isWaterSource:false,decorSurface:"barrier",isShop:false,isBank:true,legacyLocationId:null,shopItemIds:[],shopItemPlacements:[]};
const scene = {worldId,groundLevel:1,groundTheme:"swamp",assets:[{id:"art",worldId,kind:"building",name:"Elysian Bank",imageUrl:art,interiorImageUrl:room,nightInteriorImageUrl:null,tapImageUrl:null}],
  placements:[building],interiorItems:[],linkedPages:[],npcs:[]};

await server.listen();
let browser;
try {
  browser = await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]}:{})});
  for (const [width,height] of [[390,844],[834,1194]]) {
    const context = await browser.newContext({ viewport:{width,height}, isMobile:true, hasTouch:true, reducedMotion:"reduce" });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [], writes = [];
    page.on("pageerror", error => errors.push(error.message));
    let coins = 2000, account = null, config = {revision:1, accountOpeningPrice:100, lockBoxPrice:100, lockBoxCount:12, bankerNpcId:null};
    const balances = () => ({coins,account,openingFee:account?null:100});
    const banker = {id:"8b000000-0000-4000-8000-000000000001",name:"Sage",imageUrl:art,phases:{happy,talking_casual:talking}};
    await page.route("**/api/**", async route => {
      const req = route.request(), path = new URL(req.url()).pathname;
      if (path === "/api/worlds/swamp/player-scene") return route.fulfill({json:scene});
      if (path === "/api/auth/me") return route.fulfill({json:{id:"qa",username:"QA",coins,essence:1000}});
      if (path.includes("/api/player-character") || path.includes("/api/player-avatar")) return route.fulfill({json:{created:false,base:null,equipped:[],ownedClothing:[],unavailableEquipmentSlots:[]}});
      if (path === bankPath) return route.fulfill({json:{...balances(),name:"Elysian Bank",buttons,banker}});
      if (path === bankPath + "/join") {
        writes.push(req.postDataJSON()); assert.equal(writes.at(-1).quotedFee,100);
        account = {balance:0,openingFee:100}; coins -= 100; return route.fulfill({json:balances()});
      }
      if (path === bankPath + "/transfer") {
        const body = req.postDataJSON(); writes.push(body); assert.match(body.actionId,/^[a-f0-9-]{36}$/);
        const delta = body.kind === "deposit" ? body.amount : -body.amount;
        coins -= delta; account.balance += delta; return route.fulfill({json:balances()});
      }
      if (path === adminPath) {
        if (req.method() === "PUT") { const body=req.postDataJSON(); assert.equal(body.settings.bankerNpcId,banker.id); config={...body.settings,revision:2}; }
        return route.fulfill({json:config});
      }
      if (path === "/api/shop/__npc_catalog__") return route.fulfill({json:[{...banker,type:"npc",worldId:"__npc_catalog__"}]});
      return route.fulfill({json:[]});
    });
    await page.goto("http://127.0.0.1:4206/world/swamp");
    await page.getByTestId("player-new-world-object-building").tap();
    const lockBox=page.getByTestId("world-bank-hotspot-lockBoxes");
    await lockBox.waitFor();
    await lockBox.tap(); // Non-members must join before any bank service.
    const dialog=page.getByRole("dialog",{name:"Join Bank",exact:true});
    await dialog.waitFor();
    assert.equal(await dialog.getByAltText("Sage").getAttribute("src"),happy);
    const bounds=await dialog.boundingBox(); assert.ok(bounds && bounds.width<=340 && bounds.height<height*.85);
    await dialog.getByRole("button",{name:"Open my account"}).tap();
    assert.equal(writes.length,0);
    assert.equal(await dialog.getByAltText("Sage").getAttribute("src"),talking);
    await dialog.getByRole("button",{name:"Confirm & join"}).tap();
    await page.getByRole("button",{name:"View account"}).tap();
    assert.equal(coins,1900);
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
    await page.getByTestId("world-bank-hotspot-exchange").tap();
    await page.getByText("We're preparing this part of the bank.",{exact:false}).waitFor();
    await page.goto("http://127.0.0.1:4206/admin-bank");
    await page.getByRole("button",{name:"+ Add Banker",exact:true}).tap();
    await page.getByRole("combobox",{name:"Banker NPC"}).selectOption(banker.id);
    await page.getByRole("button",{name:"Save Banker"}).tap();
    await page.getByRole("button",{name:"Edit Banker"}).waitFor();
    assert.deepEqual(errors,[]);
    await context.close();
  }
  console.log("World bank mobile and tablet smoke passed");
} finally { await browser?.close(); await server.close(); }
