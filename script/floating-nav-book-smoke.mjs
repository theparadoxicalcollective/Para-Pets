import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "playwright";

// Use the actual shared HUD component, with read-only fixture API responses.
const moduleId = "/__floating-nav-book-fixture.tsx";
const fixture = [
  'import React from "react";',
  'import {createRoot} from "react-dom/client";',
  'import {QueryClientProvider} from "@tanstack/react-query";',
  'import {queryClient} from "@/lib/queryClient";',
  'import FloatingNav from "@/components/FloatingNav";',
  'import "@/index.css";',
  'const user={id:"fixture",username:"Fixture",coins:0,profileImage:null,isAdmin:false,activePetId:null};',
  'createRoot(document.getElementById("root")).render(<QueryClientProvider client={queryClient}><FloatingNav user={user}/></QueryClientProvider>);',
].join("\n");

const server = await createServer({
  server:{host:"127.0.0.1",port:4196,strictPort:true},
  plugins:[{
    name:"floating-nav-book-fixture",
    resolveId:id=>id===moduleId?id:null,
    load:id=>id===moduleId?fixture:null,
    configureServer(server) {
      server.middlewares.use(async(req,res,next)=>{
        if(!req.headers.accept?.includes("text/html"))return next();
        res.setHeader("Content-Type","text/html");
        res.end(await server.transformIndexHtml(req.url,
          '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>'+
          '<div id="game-stage" style="position:fixed;inset:0">'+
          '<div id="root" style="position:absolute;inset:0"></div>'+
          '<div id="game-viewport-hud" style="position:absolute;inset:0;pointer-events:none"></div>'+
          '</div><script type="module" src="'+moduleId+'"></script></body></html>'));
      });
    },
  }],
});

await server.listen();
const browser = await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE_PATH?
  {executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]}:{})});
try {
  for (const [label,width,height] of [["phone",390,844],["tablet",834,1194]]) {
    const context = await browser.newContext({viewport:{width,height},hasTouch:true,isMobile:true});
    try {
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror",error=>errors.push(error.message));
      await page.route("**/api/**",route=>{
        const path=new URL(route.request().url()).pathname;
        return route.fulfill({json:path==="/api/quests/daily"?{quests:[]}:path==="/api/quests/janson"?{quests:[]}:{}});
      });
      const button=page.getByTestId("button-floating-nav");
      async function checkBook(open) {
        await page.waitForFunction(open=>{
          const button=document.querySelector('[data-testid="button-floating-nav"]');
          const image=button?.querySelector("img");
          return button?.getAttribute("aria-expanded")===String(open) &&
            image?.currentSrc.includes(open?"OpenedNavigationBook.png":"ClosedNavigationBook.png") &&
            image.complete && image.naturalWidth>0;
        },open);
      }
      for (const route of ["/","/map"]) {
        await page.goto("http://127.0.0.1:4196"+route);
        await checkBook(false);
        const before=await button.boundingBox();
        await button.tap(); await checkBook(true);
        assert.equal(await page.getByTestId(route==="/"?"home-realm-nav-panel":"nav-item-home").isVisible(),true);
        await page.waitForFunction(before=>{
          const r=document.querySelector('[data-testid="button-floating-nav"]').getBoundingClientRect();
          return [r.x-before.x,r.y-before.y,r.width-before.width,r.height-before.height].every(delta=>Math.abs(delta)<0.1);
        },before);
        await button.tap(); await checkBook(false);
        await button.tap(); await checkBook(true);
        await page.touchscreen.tap(5,height/2); await checkBook(false);
        await button.tap(); await checkBook(true);
        await page.keyboard.press("Escape"); await checkBook(false);
        await button.tap(); await checkBook(true);
        await page.evaluate(()=>window.dispatchEvent(new Event("para-pets:pet-menu-open")));
        await checkBook(false);
        if(route==="/map") {
          await button.tap(); await checkBook(true);
          await page.getByTestId("nav-item-home").tap();
          await page.waitForURL(url=>url.pathname==="/");
          await checkBook(false);
        }
        console.log("PASS "+label+" "+route+": real book artwork, same hit target, toggle, backdrop, Escape, pet-menu handoff");
      }
      assert.deepEqual(errors,[]);
    } finally { await context.close(); }
  }
} finally { await browser.close(); await server.close(); }
