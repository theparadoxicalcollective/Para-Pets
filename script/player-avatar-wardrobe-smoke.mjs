import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "playwright";

// Exercise the REAL 08C player page against isolated account/avatar fixtures.
// No Railway connection, live game inventory or test-account mutation.
const moduleId = "/__player-avatar-wardrobe-fixture.tsx";
const fixture = [
  'import React from "react";',
  'import { createRoot } from "react-dom/client";',
  'import { QueryClient, QueryClientProvider } from "@tanstack/react-query";',
  'import { useLocation } from "wouter";',
  'import PlayerAvatarPage from "@/pages/PlayerAvatarPage";',
  'import { Toaster } from "@/components/ui/toaster";',
  'import { useWelcomeQuest } from "@/hooks/useWelcomeQuest";',
  'import "@/index.css";',
  'const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } });',
  'function Fixture(){',
  ' const [location,navigate]=useLocation();',
  ' const welcome=useWelcomeQuest("wardrobe-fixture-user",true);',
  ' return <><div>{location.startsWith("/player-avatar")',
  '   ? <PlayerAvatarPage userId="wardrobe-fixture-user"/>',
  '   : <><button data-testid="return-open-editor" onClick={()=>navigate("/player-avatar?from=home")}>Edit Character</button><span data-testid="welcome-stage">{welcome.view?.progress?.stage}</span></>}</div><Toaster/></>;',
  '}',
  'createRoot(document.getElementById("root")).render(<QueryClientProvider client={qc}><Fixture /></QueryClientProvider>);',
].join("\n");
const server = await createServer({
  server: { host: "127.0.0.1", port: 4197, strictPort: true },
  plugins: [{
    name: "avatar-08c-fixture",
    resolveId: id => id === moduleId ? id : null,
    load: id => id === moduleId ? fixture : null,
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.headers.accept?.includes("text/html")) return next();
        res.setHeader("Content-Type", "text/html");
        res.end(await server.transformIndexHtml(req.url,
          '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>' +
          '<div id="game-stage" data-coordinate-owner="viewport" style="position:fixed;inset:0">' +
          '<div id="root" style="position:absolute;inset:0"></div></div>' +
          '<script type="module" src="' + moduleId + '"></script></body></html>'));
      });
    },
  }],
});
const art = "data:image/svg+xml;base64," + Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="140" height="140"><ellipse cx="70" cy="70" rx="48" ry="60" fill="#e4c474"/></svg>',
).toString("base64");
const fit = { xPct: 50, yPct: 50, widthPct: 100, pivotXPct: 50, pivotYPct: 50, rotationDeg: 0, zIndex: 50 };
const part = (partType, index) => ({
  partType, imageUrl: art, ...fit, widthPct: 28, xPct: 50, yPct: 25 + index * 6, zIndex: index + 10,
});
const rig = ["head", "top", "left_arm", "right_arm", "left_leg", "right_leg", "left_foot", "right_foot"].map(part);
const item = (category, inventoryId, partTypes, overrides = {}) => ({
  category, inventoryId, shopItemId: "shop-" + inventoryId,
  name: inventoryId, imageUrl: art, quantity: 1, isListed: false, compatible: true,
  universal: ["head", "hair", "face", "back", "accessories"].includes(category),
  segments: partTypes.map(partType => ({ partType, imageUrl: art, fit, renderPlane: "with_part" })),
  ...overrides,
});
const owned = [
  item("head", "hat", ["head"]),
  item("head", "hat2", ["head"]),
  item("head", "hat3", ["head"]),
  item("head", "hat4", ["head"]),
  item("head", "hat5", ["head"]),
  item("hair", "hair", ["head"], {
    // Legacy hairstyle: two independent pieces, without the admin color flag.
    colorPickerEnabled: false,
    segments: [
      { slot: "hair_front", partType: "head", imageUrl: art, fit,
        renderPlane: "with_part", canvasAligned: true },
      { slot: "hair_back", partType: "head", imageUrl: art, fit,
        renderPlane: "behind_character", canvasAligned: true },
    ],
  }),
  item("face", "face", ["head"]),
  item("bottom", "pants", ["left_leg", "right_leg"]),
  item("top", "listed-top", ["top"], { isListed: true, compatible: false }),
  item("top", "plain-top", ["top"], { universal: true, colorPickerEnabled: true,
    segments: [{ partType: "top", slot: "piece_1", canvasAligned: true,
      imageUrl: art, fit, renderPlane: "with_part" }] }),
  item("bottom", "canvas-pants", ["top"], { universal: true, colorPickerEnabled: true,
    segments: [{ partType: "top", slot: "piece_1", canvasAligned: true,
      imageUrl: art, fit, renderPlane: "with_part" }] }),
  item("back", "free-back", ["top"], { free: true, universal: true }),
];
await server.listen();
const browser = await chromium.launch({ headless: true });
try {
  for (const [name, width, height] of [["compact phone", 320, 700], ["phone", 390, 844], ["tablet", 834, 1194]]) {
    const context = await browser.newContext({
      viewport: { width, height }, isMobile: true, hasTouch: true,
    });
    const page = await context.newPage();
    const errors = [];
    const writes = [];
    page.on("pageerror", error => errors.push(error.message));
    page.setDefaultTimeout(20000);
    let avatar = {
      created: false, revision: null, skinTone: null, topTucked: false,
      base: { id: "base-1", name: "Fem", publishedAt: new Date().toISOString(), parts: rig },
      availableBases: [
        { id: "base-1", name: "Fem", publishedAt: new Date().toISOString(), parts: rig },
        { id: "base-2", name: "Masc", publishedAt: new Date().toISOString(), parts: rig },
      ],
      ownedClothing: owned, equipped: [], unavailableEquipmentSlots: [],
    };
    let welcomeReads = 0;
    await page.route("**/api/welcome-quest", route => {
      welcomeReads++;
      return route.fulfill({ json: {
        progress: {stage: avatar.created ? "travel" : "avatar", starterInventoryId: "starter", avatarRevision: null},
        choices: [], hatcheryId: null, rewardId: null, rewardClaimed: true, watcher: null,
      } });
    });
    await page.route("**/api/player-avatar**", route => {
      const url = new URL(route.request().url());
      const method = route.request().method();
      if (url.pathname === "/api/player-avatar" && method === "GET") return route.fulfill({ json: avatar });
      if (url.pathname === "/api/player-avatar/create" && method === "POST") {
        const body = route.request().postDataJSON();
        assert.equal(body.baseId, "base-2", name + ": first save uses chosen Masc body");
        assert.equal(body.skinTone, "#d39a71", name + ": first save includes selected skin color");
        assert.deepEqual(Object.keys(body.outfit).sort(), ["back", "bottom", "face", "top"],
          name + ": initial save includes the three required categories and chosen optional Back");
        assert.equal(body.outfit.top.inventoryId, "plain-top");
        assert.equal(body.outfit.bottom.inventoryId, "canvas-pants");
        assert.equal(body.outfit.face.inventoryId, "face");
        writes.push({ method, kind: "create", body });
        avatar = { ...avatar, created: true, revision: 0, skinTone: body.skinTone,
          topTucked: body.topTucked,
          base: avatar.availableBases.find(entry => entry.id === body.baseId),
          equipped: Object.entries(body.outfit).map(([category, chosen]) => {
            const garment = owned.find(entry => entry.inventoryId === chosen.inventoryId);
            return { category, inventoryId: chosen.inventoryId,
              shopItemId: garment.shopItemId, name: garment.name,
              imageUrl: garment.imageUrl, segments: garment.segments,
              colorTint: chosen.colorTint ?? null,
              colorPickerEnabled: garment.colorPickerEnabled ?? false };
          }) };
        return route.fulfill({ json: avatar });
      }
      if (url.pathname === "/api/player-avatar/character" && method === "PUT") {
        const body = route.request().postDataJSON();
        assert.equal(body.expectedRevision, avatar.revision,
          name + ": one full-character save uses the latest revision");
        assert.deepEqual(Object.keys(body.outfit).sort(),
          ["accessories", "back", "bottom", "face", "hair", "head", "shoes", "top"].sort(),
          name + ": full save includes exactly eight explicit slots");
        const next = Object.entries(body.outfit).flatMap(([category, chosen]) => {
          if (!chosen) return [];
          const garment = owned.find(entry => entry.inventoryId === chosen.inventoryId);
          assert.ok(garment && garment.category === category &&
            !garment.isListed && garment.quantity > 0,
            name + ": full save only equips eligible owned items");
          return [{
            category, inventoryId: chosen.inventoryId,
            shopItemId: garment.shopItemId, name: garment.name,
            imageUrl: garment.imageUrl, segments: garment.segments,
            colorTint: chosen.colorTint ?? null,
            colorPickerEnabled: garment.colorPickerEnabled ?? false,
          }];
        });
        writes.push({ method, kind: "save-character", body });
        avatar = {
          ...avatar, revision: avatar.revision + 1, skinTone: body.skinTone,
          topTucked: body.topTucked,
          base: avatar.availableBases.find(entry => entry.id === body.baseId),
          equipped: next,
        };
        return route.fulfill({ json: avatar });
      }
      return route.fulfill({ status: 404, json: { message: "Unknown fixture route" } });
    });

    await page.goto("http://127.0.0.1:4197/player-avatar?from=home", { waitUntil: "commit" });
    await page.getByTestId("avatar-character-viewer").waitFor({ state: "visible" });
    await page.getByTestId("avatar-editor-stage").evaluate(el => Promise.all(el.getAnimations().map(a => a.finished.catch(() => {}))));
    const opening = await page.evaluate(() => {
      const box = selector => document.querySelector(selector)?.getBoundingClientRect();
      const header = box(".player-avatar-page__header");
      const ring = box(".player-avatar-page__showcase");
      const controls = box(".player-avatar-page__body-controls");
      const save = box(".player-avatar-page__save");
      const reset = box(".player-avatar-page__refresh");
      const content = box(".player-avatar-page__content");
      const details = box(".player-avatar-page__details");
      return header && ring && controls && save && reset && content && details ? {
        ringTop: ring.top,
        headerBottom: header.bottom,

        detailsHeight: details.height,
        saveLeftOfReset: save.right <= reset.left,
        saveInHeader: save.top >= header.top && save.bottom <= header.bottom,
        saveWidth: save.width,
      } : null;
    });
    assert.ok(opening && opening.ringTop - opening.headerBottom <= 14 && opening.ringTop >= opening.headerBottom - 1,
      name + ": avatar ring and body controls open directly beneath the header: "+JSON.stringify(opening));
    assert.ok(opening.detailsHeight <= 4,
      name + ": collapsed wardrobe has no visible details panel");
    assert.ok(opening.saveLeftOfReset && opening.saveInHeader && opening.saveWidth <= 100,
      name + ": a compact header Save sits immediately left of Reset");
    assert.equal(await page.locator('[data-testid^="avatar-category-"]').count(), 8,
      name + ": eight square artwork categories");
    const categoriesFit = await page.locator('[data-testid^="avatar-category-"]').evaluateAll(elements =>
      elements.every(el => {
        const r = el.getBoundingClientRect();
        return r.left >= -1 && r.right <= window.innerWidth + 1 && r.top >= 0 && r.width >= 44;
      }));
    assert.ok(categoriesFit, name + ": all category buttons are on screen and touchable");
    assert.equal(await page.locator('[data-testid^="avatar-category-"] img').count(), 8,
      name + ": every wardrobe button displays uploaded icon art");
    await page.waitForFunction(() =>
      [...document.querySelectorAll('[data-testid^="avatar-category-"] img')]
        .every(image => image.complete && image.naturalWidth > 0));
    const iconFit = await page.locator('[data-testid^="avatar-category-"]').evaluateAll(buttons =>
      buttons.every(button => {
        const icon = button.querySelector("img");
        if (!icon || !icon.getAttribute("src")?.startsWith("data:image/webp;base64,")) return false;
        const frame = button.getBoundingClientRect(), art = icon.getBoundingClientRect();
        return art.width > 30 && art.width <= frame.width
          && art.height <= frame.height
          && !!button.getAttribute("aria-label");
      }));
    assert.ok(iconFit, name + ": optimized transparent artwork fills all eight buttons");
    assert.equal(await page.locator(".player-avatar-page__header h1").count(), 0,
      name + ": no oversized header text");

    assert.equal(await page.getByTestId("avatar-body-selector").count(), 1,
      name + ": completed Fem/Masc choices visible");
    await page.getByTestId("avatar-choose-masc").tap();
    assert.equal(await page.getByTestId("avatar-choose-masc").getAttribute("aria-pressed"), "true");
    assert.equal(await page.getByTestId("avatar-skin-tone-picker").count(), 0,
      name + ": skin picker starts closed");
    assert.equal(await page.getByTestId("avatar-clothing-category-panel").count(), 0,
      name + ": clothing categories start closed");
    await page.getByTestId("avatar-category-back").tap();
    // Compare the actual stage before and after opening, before toggling the
    // reduced-motion preference (which restarts the stage entrance animation).
    const openRing = await page.locator(".player-avatar-page__showcase").boundingBox();
    assert.ok(Math.abs(openRing.y-opening.ringTop)<2,
      name + ": opening a panel never moves the stage: " + JSON.stringify({before:opening.ringTop,after:openRing.y}));
    const fx = await page.getByTestId("avatar-sparkle-burst").evaluate(el => ({
      count:el.children.length,
      pointerEvents:getComputedStyle(el).pointerEvents,
      animation:getComputedStyle(el.children[0]).animationName,
    }));
    assert.equal(fx.count,7,name + ": category tap creates only seven lightweight sparkles");
    assert.equal(fx.pointerEvents,"none",
      name + ": sparkles cannot intercept category or wardrobe taps");
    assert.ok(fx.animation.includes("avatar-choice-spark"),
      name + ": category tap triggers a brief CSS animation");
    await page.emulateMedia({ reducedMotion:"reduce" });
    assert.equal(await page.getByTestId("avatar-sparkle-burst").evaluate(
      el=>getComputedStyle(el).display),"none",
      name + ": reduced-motion users see no particle bursts");
    await page.emulateMedia({ reducedMotion:"no-preference" });
    await page.getByTestId("avatar-clothing-category-panel").waitFor({state:"visible"});
    assert.match(await page.getByTestId("avatar-clothing-category-panel").evaluate(el=>getComputedStyle(el).borderImageSource),/parchment/);
    assert.equal(await page.getByTestId("avatar-category-back").getAttribute("data-equipped"), "false");
    assert.match(await page.getByTestId("avatar-category-back").locator("img").evaluate(el=>getComputedStyle(el).filter),/grayscale/);
    assert.equal(await page.getByTestId("avatar-category-back").getAttribute("aria-pressed"),"true");

    assert.equal(await page.getByTestId("avatar-none-option").getAttribute("aria-pressed"),"true");
    assert.equal(await page.getByTestId("avatar-clothing-free-back").count(), 1,
      name + ": universally free back clothing is available before creation");
    await page.getByTestId("avatar-clothing-free-back").tap();
    assert.equal(await page.locator('[data-clothing-part="top"]').count(), 1,
      name + ": a free piece previews on an unsaved character");
    const backCheck = page.getByTestId("avatar-category-back").locator(".player-avatar-page__equipped-check");
    assert.equal(await backCheck.count(),1, name + ": selecting a garment shows an equipped check");
    assert.equal(await page.getByTestId("avatar-category-back").getAttribute("data-equipped"), "true");
    assert.equal(await backCheck.locator("svg").count(),1);
    await page.getByTestId("avatar-none-option").tap();
    assert.equal(await backCheck.count(),0, name + ": unequipping clears its category check");
    await page.getByTestId("avatar-clothing-free-back").tap();
    await page.getByTestId("avatar-choose-fem").tap();
    assert.equal(await page.locator('[data-clothing-part="top"]').count(), 1,
      name + ": a draft clothing preview survives switching bodies");
    await page.getByTestId("avatar-choose-masc").tap();
    await page.getByTestId("avatar-category-back").tap();
    assert.equal(await page.getByTestId("avatar-clothing-category-panel").count(), 0,
      name + ": tapping the active clothing category closes it");
    await page.getByTestId("avatar-skin-picker-toggle").tap();
    await page.getByTestId("avatar-skin-tone-picker").waitFor({ state: "visible" });
    assert.ok(await page.getByTestId("avatar-save-character-button").count() === 0,
      name + ": new character keeps its own single Save Character control");
    const wheel = page.getByTestId("avatar-custom-skin-wheel");
    await wheel.waitFor({state:"visible"});
    const wheelBounds = await wheel.boundingBox();
    const originalColor = await page.getByTestId("avatar-custom-skin").inputValue();
    await wheel.tap({position:{x:Math.round(wheelBounds.width * .8),y:Math.round(wheelBounds.height * .4)}});
    assert.notEqual(await page.getByTestId("avatar-custom-skin").inputValue(),originalColor,
      name + ": wheel touch updates its color");
    await page.getByTestId("avatar-custom-skin").fill("#d39a71");
    assert.equal(await page.locator('[data-testid="avatar-skin-tint"]').count(), 1,
      name + ": color preview tints the assembled eight-part body exactly once");
    await page.getByTestId("avatar-category-shoes").tap();
    assert.equal((await page.getByTestId("avatar-wardrobe-empty").textContent()).trim(),"None collected yet.");
    assert.equal(await page.getByTestId("avatar-none-option").count(),1);
    assert.equal(await page.getByTestId("avatar-unequip-button").count(),0);
    await page.getByTestId("avatar-category-top").tap();
    assert.equal(await page.getByTestId("avatar-top-tuck").isChecked(), false,
      name + ": untucked is the default");
    assert.equal(await page.locator(".player-avatar-page__tuck-check svg").count(), 0,
      name + ": untucked toggle is visibly empty");
    await page.getByTestId("avatar-top-tuck").check();
    assert.equal(await page.getByTestId("avatar-top-tuck").isChecked(), true,
      name + ": new character can choose tuck before first save");
    assert.equal(await page.locator(".player-avatar-page__tuck-check svg").count(), 1,
      name + ": a gold checked mark is visible when tucked");
    await page.getByTestId("avatar-category-head").tap();
    assert.equal(await page.getByTestId("avatar-skin-tone-picker").count(), 0,
      name + ": opening clothing hides skin colors");
    assert.equal(await page.getByTestId("avatar-create-button").isDisabled(), true,
      name + ": first save blocked until Top, Bottoms and Face are selected");
    await page.getByTestId("avatar-category-top").tap();
    await page.getByTestId("avatar-clothing-plain-top").tap();
    assert.equal(await page.getByTestId("avatar-clothing-plain-top").getAttribute("aria-pressed"),"true",
      name + ": first tap selects a Top without saving");
    assert.equal(await page.getByTestId("avatar-clothing-color-controls").count(),0,
      name + ": a selected Top has no permanent color row below its items");
    await page.getByTestId("avatar-clothing-color-toggle").tap();
    await page.getByTestId("avatar-clothing-color-controls").waitFor({state:"visible"});
    assert.match(await page.getByTestId("avatar-clothing-color-controls").textContent(),/Original Color/,
      name + ": the popup contains the original-color option");
    await page.getByTestId("avatar-clothing-custom-color").fill("#547e52");
    assert.equal(await page.getByTestId("avatar-clothing-reset-color").isEnabled(),true);
    await page.getByTestId("avatar-clothing-reset-color").tap();
    assert.equal(await page.getByTestId("avatar-clothing-reset-color").isDisabled(),true,
      name + ": Original Color restores the artist's untinted Top preview");
    await page.getByTestId("avatar-clothing-custom-color").fill("#547e52");
    await page.getByTestId("avatar-clothing-color-toggle").tap();
    assert.equal(await page.getByTestId("avatar-clothing-color-controls").count(),0,
      name + ": tapping the small color square closes its popup");
    assert.equal(await page.getByTestId("avatar-clothing-composite").count(), 1,
      name + ": colored Top renders as one composited garment");
    await page.getByTestId("avatar-clothing-plain-top").tap();
    assert.equal(await page.getByTestId("avatar-clothing-plain-top").getAttribute("aria-pressed"),"false",
      name + ": second tap unselects the Top in the first-save preview");
    assert.equal(await page.getByTestId("avatar-clothing-color-controls").count(), 0,
      name + ": removing a Top hides its color controls");
    assert.equal(await page.getByTestId("avatar-create-button").isDisabled(), true,
      name + ": selecting then removing Top still leaves Bottoms and Face required");
    await page.getByTestId("avatar-category-bottom").tap();
    await page.getByTestId("avatar-clothing-canvas-pants").tap();
    await page.getByTestId("avatar-clothing-color-toggle").tap();
    await page.getByTestId("avatar-clothing-color-controls").waitFor({state:"visible"});
    await page.getByTestId("avatar-clothing-custom-color").fill("#4c7180");
    assert.equal(await page.getByTestId("avatar-clothing-composite").count(), 1,
      name + ": enabled Bottoms also use one garment color pass");
    assert.equal(await page.getByTestId("avatar-create-button").isDisabled(), true,
      name + ": Face remains required");
    await page.getByTestId("avatar-category-face").tap();
    assert.equal(await page.getByTestId("avatar-none-option").count(),0);
    await page.getByTestId("avatar-clothing-face").tap();
    await page.getByTestId("avatar-clothing-face").tap();
    assert.equal(await page.getByTestId("avatar-clothing-face").getAttribute("aria-pressed"),"true");
    assert.equal(await page.getByTestId("avatar-create-button").isEnabled(), true,
      name + ": Masc permits first save with Bottoms and Face but no Top");
    await page.getByTestId("avatar-choose-fem").tap();
    assert.equal(await page.getByTestId("avatar-create-button").isDisabled(), true,
      name + ": Fem still requires a Top before saving");
    assert.equal(await page.getByTestId("avatar-category-top").locator(".player-avatar-page__required-dot").count(),1,
      name + ": Fem displays a gold required marker on missing Top");
    await page.getByTestId("avatar-category-top").tap();
    assert.equal(await page.getByTestId("avatar-none-option").count(),0,
      name + ": Fem Top cannot be removed");
    await page.getByTestId("avatar-category-top").tap();
    await page.getByTestId("avatar-choose-masc").tap();
    assert.equal(await page.getByTestId("avatar-create-button").isEnabled(), true,
      name + ": switching back to Masc removes the Top requirement");
    // Add the optional Top again so the rest of the fixture can verify
    // existing outfits and Tuck persistence exactly as before.
    await page.getByTestId("avatar-category-top").tap();
    await page.getByTestId("avatar-clothing-plain-top").tap();
    assert.equal(await page.getByTestId("avatar-clothing-composite").count(),2,
      name + ": selected Top and Bottom each use an independent single-pass tint");
    assert.ok(welcomeReads > 0, name + ": opening editor has loaded the Welcome Quest");
    const firstSaveReads = welcomeReads;
    await page.getByTestId("avatar-create-button").tap();
    const celebration=page.getByTestId("avatar-save-celebration");
    await celebration.waitFor({ state: "visible" });
    assert.equal(await page.getByRole("dialog",{name:"Character Saved!"}).count(),0,
      name + ": save feedback is inline, not a modal");
    assert.equal(await page.getByTestId("avatar-save-celebration-continue").count(),0);
    assert.equal(await page.locator(".player-avatar-page__saved-timer").count(),0);
    assert.equal(await page.locator(".player-avatar-page__sparkle-burst--save").count(),1,
      name + ": server success triggers a short gold sparkle");
    assert.equal(await page.getByTestId("avatar-save-character-button").isDisabled(),true,
      name + ": the confirmation cannot send a duplicate write");
    await page.getByTestId("return-open-editor").waitFor({ state: "visible" });
    assert.equal(new URL(page.url()).pathname, "/",name + ": save effect automatically closes editor to Home");
    await page.waitForFunction(() => document.querySelector('[data-testid="welcome-stage"]')?.textContent === "travel");
    assert.ok(welcomeReads > firstSaveReads, name + ": successful first save refetches the account's Welcome Quest and moves on to travel");
    assert.equal(await page.getByTestId("avatar-clothing-category-panel").count(), 0,
      name + ": successful first save unmounts the wardrobe");
    assert.equal(await page.getByTestId("avatar-skin-tone-picker").count(), 0,
      name + ": saving closes the editor and its skin picker");
    await page.getByTestId("return-open-editor").tap();
    await page.getByTestId("avatar-character-viewer").waitFor({state:"visible"});
    assert.equal(writes[0].kind, "create", name + ": save is explicit");
    assert.equal(writes[0].body.topTucked, true,
      name + ": first-save tuck preference persisted");
    assert.equal(writes[0].body.outfit.top.colorTint, "#547e52");
    assert.equal(writes[0].body.outfit.bottom.colorTint, "#4c7180");
    await page.getByTestId("avatar-category-head").tap();
    await page.getByTestId("avatar-owned-inventory").waitFor({ state: "visible" });
    const shelfFitsOrScrolls = await page.getByTestId("avatar-owned-inventory").evaluate(el => {
      const style = getComputedStyle(el);
      const rows = [...el.querySelectorAll("button")].map(item => Math.round(item.getBoundingClientRect().top));
      if (style.flexWrap !== "nowrap" || style.overflowX !== "auto" ||
          style.overflowY !== "hidden" || new Set(rows).size > 1) return false;
      if (el.scrollWidth > el.clientWidth + 1) {
        el.scrollLeft = el.scrollWidth;
        return el.scrollLeft > 0;
      }
      // Compact thumbnails can all fit on tablets. Verify that none are clipped.
      const area = el.getBoundingClientRect();
      return [...el.querySelectorAll("button")].every(button =>
        button.getBoundingClientRect().right <= area.right + 1);
    });
    assert.equal(shelfFitsOrScrolls, true,
      name + ": compact clothing tray fits or scrolls without clipping");

    const initialOutfitCount = avatar.equipped.length;
    assert.equal(initialOutfitCount, 4, name + ": initial chosen Top and optional Back persisted");
    await page.getByTestId("avatar-category-top").tap();
    await page.getByTestId("avatar-clothing-plain-top").tap();
    assert.equal(await page.getByTestId("avatar-clothing-plain-top").getAttribute("aria-pressed"),"false",
      name + ": tapping the already-saved Top previews removing it");
    // data-clothing-part is the character attachment (torso, head, etc.),
    // not the wardrobe category. Face/Back pieces can also attach to torso.
    assert.equal(await page.locator('[data-clothing-key^="top:"]').count(),0,
      name + ": every segment of the selected Top disappears when deselected");
    assert.ok(await page.locator('[data-clothing-key]').count()>0,
      name + ": unrelated equipped Face, Bottoms and Back remain visible");
    assert.equal(writes.length,1,name + ": unselecting clothing makes no API writes");
    await page.getByTestId("avatar-clothing-plain-top").tap();
    assert.equal(await page.getByTestId("avatar-clothing-plain-top").getAttribute("aria-pressed"),"true",
      name + ": tapping it again restores the previously saved garment");
    await page.getByTestId("avatar-category-head").tap();
    const editStartWrites = writes.length;
    const saveButton = page.getByTestId("avatar-save-character-button");
    await saveButton.waitFor({state:"visible"});
    const saveBounds = await saveButton.boundingBox();
    const editorLayout = await page.evaluate(() => {
      const rect = selector => {
        const el = document.querySelector(selector);
        if (!el) return null;
        const bounds = el.getBoundingClientRect();
        return { top: Math.round(bounds.top), bottom: Math.round(bounds.bottom),
          height: Math.round(bounds.height) };
      };
      return {
        viewportHeight: window.innerHeight,
        content: rect(".player-avatar-page__content"),
        stage: rect(".player-avatar-page__editor-stage"),
        details: rect(".player-avatar-page__details"),
        header: rect(".player-avatar-page__header"),
        display: getComputedStyle(document.querySelector(".player-avatar-page__content")).display,
        gridRows: getComputedStyle(document.querySelector(".player-avatar-page__content")).gridTemplateRows,
      };
    });
    assert.equal(editorLayout.display, "grid",
      name + ": loaded editor uses viewport-constrained header and content rows");
    assert.ok(saveBounds && saveBounds.y + saveBounds.height <= height + 1,
      name + ": Save stays visible inside the viewport: " +
      JSON.stringify({ saveBounds, editorLayout }));
    assert.ok(saveBounds && saveBounds.y >= 0 && saveBounds.y < 60 && saveBounds.width <= 100,
      name + ": Save Character stays accessible even while the wardrobe is open");

    // Trying items is reversible and local. Even body, tuck and hair color
    // edits must not send independent API mutations.
    await page.getByTestId("avatar-clothing-hat").tap();
    await page.getByTestId("avatar-clothing-hat").tap();
    assert.equal(await page.getByTestId("avatar-clothing-hat").getAttribute("aria-pressed"),"false",
      name + ": optional hat toggles off immediately in the preview");
    await page.getByTestId("avatar-clothing-hat").tap();
    assert.equal(avatar.equipped.length, initialOutfitCount,
      name + ": tapping Hat only changes the on-screen preview");
    assert.equal(await page.locator('[data-clothing-part="head"]').count(), 2,
      name + ": pending Hat and the saved Face render together");
    await page.getByTestId("avatar-category-hair").tap();
    await page.getByTestId("avatar-clothing-hair").tap();
    // Hair was mounted long after the base head and legacy face. All four
    // artwork planes must share the same phase/pivot from the first frame.
    const headSamples = await page.evaluate(async () => {
      const selectors = ['[data-character-part="head"]', '[data-clothing-key^="face:"]',
        '[data-clothing-slot="hair_front"]', '[data-clothing-slot="hair_back"]'];
      const wrappers = selectors.map(selector => document.querySelector(selector)?.closest(".player-character-renderer__synced-head"));
      if (wrappers.some(wrapper => !wrapper)) return [];
      const samples = [];
      const start = performance.now();
      do {
        await new Promise(resolve => requestAnimationFrame(resolve));
        samples.push(wrappers.map(wrapper => {
          const style = getComputedStyle(wrapper);
          return [style.transform, style.transformOrigin];
        }));
      } while (performance.now() - start < 420);
      return samples;
    });
    assert.ok(headSamples.length > 1 && headSamples.every(sample => sample.every(value =>
      value[0] === sample[0][0] && value[1] === sample[0][1])),
      name + ": head, legacy face and newly equipped canvas hair share phase and pivot");
    assert.ok(new Set(headSamples.map(sample => sample[0][0])).size > 1,
      name + ": synchronized head still sways rather than freezing");
    await page.emulateMedia({ reducedMotion:"reduce" });
    assert.ok(await page.locator(".player-character-renderer__synced-head").evaluateAll(elements =>
      elements.every(el => new DOMMatrix(getComputedStyle(el).transform).isIdentity)),
      name + ": reduced motion stops the shared sway");
    await page.emulateMedia({ reducedMotion:"no-preference" });
    await page.getByTestId("avatar-clothing-color-toggle").tap();
    await page.getByTestId("avatar-clothing-color-controls").waitFor({state:"visible"});
    await page.getByTestId("avatar-clothing-custom-color").evaluate(el => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(el, "#7744bb");
      el.dispatchEvent(new Event("input", {bubbles: true}));
      el.dispatchEvent(new Event("change", {bubbles: true}));
    });
    await page.waitForFunction(() => {
      const hair = [...document.querySelectorAll('[data-clothing-key^="hair:"]')];
      return hair.length === 2 && hair.every(el => {
        const filter = getComputedStyle(el).filter;
        return /grayscale\(1\).*sepia\(1\).*hue-rotate\(/.test(filter) &&
          !filter.includes("url(");
      });
    });
    assert.equal(await page.locator('[data-clothing-key^="hair:"]').count(), 2,
      name + ": front and back hair remain separate artwork with active recoloring");
    assert.equal(await page.getByTestId("avatar-clothing-tint").count(), 0,
      name + ": neither hair segment has an extra translucent masked copy");
    await page.getByTestId("avatar-category-bottom").tap();
    await page.getByTestId("avatar-clothing-pants").tap();
    assert.equal(await page.getByTestId("avatar-none-option").count(),0,
      name + ": Bottoms cannot be removed");
    await page.getByTestId("avatar-clothing-pants").tap();
    assert.equal(await page.getByTestId("avatar-clothing-pants").getAttribute("aria-pressed"),"true",
      name + ": tapping required Bottoms again keeps them selected");
    await page.getByTestId("avatar-clothing-canvas-pants").tap();
    await page.getByTestId("avatar-clothing-color-toggle").tap();
    await page.getByTestId("avatar-clothing-color-controls").waitFor({state:"visible"});
    await page.getByTestId("avatar-clothing-custom-color").fill("#7b5a3e");
    await page.getByTestId("avatar-category-top").tap();
    assert.equal(await page.getByTestId("avatar-clothing-listed-top").isDisabled(),true,
      name + ": listed Tops cannot be selected");
    await page.getByTestId("avatar-top-tuck").uncheck();
    assert.equal(await page.locator(".player-avatar-page__tuck-check svg").count(),0,
      name + ": unchecked Tuck is visually empty");
    await page.getByTestId("avatar-top-tuck").check();
    assert.equal(await page.locator(".player-avatar-page__tuck-check svg").count(),1,
      name + ": checked Tuck has a visible gold checkmark");

    await page.getByTestId("avatar-skin-picker-toggle").tap();
    await page.getByTestId("avatar-custom-skin").fill("#42291f");
    const skinBlend = await page.locator('[data-testid="avatar-skin-tint"]').first()
      .evaluate(el => ({mode:getComputedStyle(el).mixBlendMode,
        opacity:getComputedStyle(el).opacity,filter:getComputedStyle(el).filter}));
    assert.equal(skinBlend.mode,"normal",name + ": no pale luminosity-preserving Color blend");
    assert.equal(Number(skinBlend.opacity),1,
      name + ": dark skin is never diluted by overlay opacity");
    assert.match(skinBlend.filter,/grayscale\(1\).*sepia\(1\).*hue-rotate\(/,
      name + ": one native CSS filter recolors the complete assembled body");
    assert.doesNotMatch(skinBlend.filter,/url\(/,
      name + ": skin recoloring does not depend on an SVG URL filter");
    await page.getByTestId("avatar-choose-fem").tap();
    assert.equal(avatar.base.id,"base-2",
      name + ": switching Fem/Masc never saves an intermediate appearance");
    await page.getByTestId("avatar-category-hair").tap();
    assert.equal(await page.getByTestId("avatar-clothing-hair").getAttribute("aria-pressed"),"true",
      name + ": selected hair remains usable when switching body types");
    assert.equal(writes.length,editStartWrites,
      name + ": body, tone, clothing, hair and Tuck are all preview-only");

    await saveButton.tap();
    await page.getByTestId("avatar-save-celebration").waitFor({state:"visible"});
    assert.equal(await page.getByRole("dialog",{name:"Character Saved!"}).count(),0,
      name + ": edit Save uses the same nonmodal success effect");
    await page.getByTestId("return-open-editor").waitFor({state:"visible",timeout:9000});
    assert.equal(new URL(page.url()).pathname, "/",name + ": edit Save automatically returns Home");
    await page.getByTestId("return-open-editor").tap();
    await page.getByTestId("avatar-character-viewer").waitFor({state:"visible"});
    assert.equal(await page.getByTestId("avatar-choose-fem").getAttribute("aria-pressed"),"true",
      name + ": reentered editor reads saved Fem selection");
    assert.equal(await page.getByTestId("avatar-clothing-category-panel").count(),0,
      name + ": reentered editor starts with category closed");
    assert.equal(writes.length,editStartWrites+1,
      name + ": exactly one full-character transaction");
    const saved = writes.at(-1);
    assert.equal(saved.kind,"save-character");
    assert.equal(saved.body.baseId,"base-1");
    assert.equal(saved.body.skinTone,"#42291f");
    assert.equal(saved.body.topTucked,true);
    assert.equal(saved.body.outfit.hair.colorTint,"#7744bb");
    assert.equal(saved.body.outfit.head.inventoryId,"hat");
    assert.equal(saved.body.outfit.bottom.inventoryId,"canvas-pants");
    assert.equal(saved.body.outfit.bottom.colorTint,"#7b5a3e");
    assert.equal(saved.body.outfit.top.colorTint,"#547e52");
    assert.equal(avatar.base.id,"base-1",name + ": Fem body was committed");
    assert.equal(avatar.equipped.find(entry=>entry.category==="hair")?.colorTint,"#7744bb",
      name + ": hair color persisted with full outfit");
    assert.equal(avatar.ownedClothing.length,owned.length,
      name + ": saving never deletes owned inventory");

    // Reset is still a local bare-base preview; require a valid outfit before committing.
    const wornBeforeReset=avatar.equipped.length;
    assert.ok(wornBeforeReset>0);
    const writesBeforeReset=writes.length;
    await page.getByTestId("avatar-reset-character").tap();
    assert.equal(writes.length,writesBeforeReset,name + ": reset does not write");
    assert.equal(await page.locator('[data-clothing-key]').count(),0,
      name + ": reset previews bare body");
    assert.equal(await page.locator(".player-avatar-page__equipped-check").count(),0);
    assert.equal(await saveButton.isDisabled(),true,
      name + ": a reset cannot save a character missing required layers");
    for (const [slot,id] of [["top","plain-top"],["bottom","canvas-pants"],["face","face"]]) {
      await page.getByTestId("avatar-category-"+slot).tap();
      await page.getByTestId("avatar-clothing-"+id).tap();
    }
    assert.equal(await saveButton.isEnabled(),true);
    await saveButton.tap();
    await page.getByTestId("avatar-save-celebration").waitFor({state:"visible"});
    await page.getByTestId("return-open-editor").waitFor({state:"visible"});
    await page.getByTestId("return-open-editor").tap();
    await page.getByTestId("avatar-character-viewer").waitFor({state:"visible"});
    assert.ok(await page.locator('[data-clothing-key]').count()>0,
      name + ": required outfit is retained after reopening the character editor");
    assert.equal(await page.getByTestId("avatar-clothing-category-panel").count(),0);
    assert.equal(writes.length,writesBeforeReset+1);
    assert.deepEqual(Object.keys(writes.at(-1).body.outfit).filter(slot=>writes.at(-1).body.outfit[slot]).sort(),["bottom","face","top"],
      name + ": reset commits mandatory items and clears optional slots atomically");
    assert.equal(avatar.equipped.length,3);
    assert.equal(avatar.ownedClothing.length,owned.length);
    await page.getByTestId("avatar-category-head").tap();
    // Scrolling the wardrobe should not move the top-aligned stage.
    const showcaseRect=await page.getByTestId("avatar-character-viewer").boundingBox();
    const details = page.getByTestId("avatar-scrollable-details");
    await details.evaluate(el => { el.scrollTop = el.scrollHeight; });
    const finalRect = await page.getByTestId("avatar-character-viewer").boundingBox();
    assert.ok(Math.abs(finalRect.y - showcaseRect.y) < 2,
      name + ": preview never moves when clothing list scrolls");
    assert.deepEqual(errors, [], name + ": no runtime page errors");
    console.log("PASS " + name + ": 08C first-save, owned shelf, previews, eight slots, shared head art, pants and remove");
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
}
