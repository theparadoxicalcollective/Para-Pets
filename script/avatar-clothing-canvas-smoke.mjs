import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "playwright";

// Real reorganized admin UI with isolated, disposable API fixtures.
// Verifies one save action, 12 independent slots, face requirements,
// Fem/Masc previews and reused media on edit. No Railway/database writes.
const fixtureId = "/__universal-clothing-fixture.tsx";
const fixture = [
  'import React from "react";',
  'import {createRoot} from "react-dom/client";',
  'import {QueryClientProvider,useQuery} from "@tanstack/react-query";',
  'import {queryClient} from "@/lib/queryClient";',
  'import PlayerClothingAdminPanel from "@/components/PlayerClothingAdminPanel";',
  'import PlayerArmorAdminPanel from "@/components/PlayerArmorAdminPanel";',
  'function ArmorFixture(){const {data}=useQuery({queryKey:["/api/admin/player-character/bases"]});return <PlayerArmorAdminPanel bases={data??[]} onDirtyChange={()=>{}}/>;}',
  'import "@/index.css";',
  'queryClient.setDefaultOptions({queries:{...queryClient.getDefaultOptions().queries,retry:false,refetchOnWindowFocus:false}});',
  'createRoot(document.getElementById("root")).render(<QueryClientProvider client={queryClient}>',
  '{location.pathname==="/armor" ? <ArmorFixture/> : <PlayerClothingAdminPanel />}',
  '</QueryClientProvider>);',
].join("\n");
const server = await createServer({
  server: { host: "127.0.0.1", port: 4299, strictPort: true },
  plugins: [{
    name: "universal-clothing-fixture",
    resolveId: id => id === fixtureId ? id : null,
    load: id => id === fixtureId ? fixture : null,
    configureServer(vite) {
      vite.middlewares.use(async (req, res, next) => {
        if (!req.headers.accept?.includes("text/html")) return next();
        res.setHeader("Content-Type", "text/html");
        res.end(await vite.transformIndexHtml(req.url,
          '<html><head><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"></head>' +
          '<body style="margin:0;background:#0a1e14;color:#f3dfac"><div id="root" style="padding:12px"></div>' +
          '<script type="module" src="' + fixtureId + '"></script></body></html>'));
      });
    },
  }],
});
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL/nwAAAABJRU5ErkJggg==", "base64");
const partTypes = ["head", "top", "left_arm", "right_arm", "left_leg", "right_leg", "left_foot", "right_foot"];
const depth = { head: 80, top: 70, left_arm: 60, right_arm: 50, left_leg: 40, right_leg: 30, left_foot: 20, right_foot: 10 };
const mediaId = n => "/api/media/00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const sourceParts = partTypes.map((partType, i) => ({
  partType, imageUrl: mediaId(i + 1), xPct: 50, yPct: 50,
  widthPct: 100, pivotXPct: 50, pivotYPct: 50, rotationDeg: 0, zIndex: depth[partType],
}));
const bases = ["Fem", "Masc"].map((name, i) => ({
  id: "00000000-0000-4000-8000-" + String(i + 1).padStart(12, "0"),
  name, publishedAt: null, publishedParts: null,
  updatedAt: "2026-11-11T04:00:00Z", draftParts: sourceParts,
}));
const fit = { xPct: 50, yPct: 50, widthPct: 100,
  pivotXPct: 50, pivotYPct: 50, rotationDeg: 0, zIndex: 1 };
await server.listen();
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH, args:["--no-sandbox","--disable-dev-shm-usage"] } : {}) });
try {
  for (const size of [
    { name: "compact phone", width: 320, height: 568 },
    { name: "phone", width: 390, height: 844 },
    { name: "tablet", width: 820, height: 1180 },
  ]) {
    let rows = [], nextId = 5, nextMedia = 50;
    const writes = [], armorWrites = [], errors = [];
    let armorArtwork={revision:0,shared:[{slot:"piece_1",partType:"left_foot",imageUrl:mediaId(20),fit,renderPlane:"with_part",canvasAligned:true}],fem:[],masc:[]};
    const ctx = await browser.newContext({
      viewport: { width: size.width, height: size.height }, isMobile: true, hasTouch: true,
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(20000);
    page.on("pageerror", e => errors.push(e.message));
    await page.route("**/api/**", async route => {
      const path = new URL(route.request().url()).pathname;
      const method = route.request().method();
      if (path === "/api/admin/player-character/bases" && method === "GET")
        return route.fulfill({ json: bases });
      if (path === "/api/admin/player-character/armor" && method === "GET")
        return route.fulfill({json:[{id:"armor-fixture",name:"Forest Boots",slot:"boots",imageUrl:mediaId(20),artwork:armorArtwork}]});
      if(path==="/api/admin/player-character/armor/armor-fixture/shared" && method==="PUT"){
        const body=route.request().postDataJSON();
        assert.equal(body.expectedRevision,armorArtwork.revision);
        armorWrites.push(body);
        armorArtwork={...armorArtwork,revision:armorArtwork.revision+1,shared:body.pieces.map(piece=>{
          const previous=armorArtwork.shared.find(saved=>saved.slot===piece.slot);
          return {slot:piece.slot,partType:piece.partType,
            imageUrl:piece.imageData?mediaId(nextMedia++):previous.imageUrl,
            backImageUrl:piece.removeBackImage?undefined:piece.backImageData?mediaId(nextMedia++):previous?.backImageUrl,
            fit:{...fit,widthPct:piece.sizePct},canvasAligned:true,renderPlane:"with_part"};
        })};
        return route.fulfill({json:armorArtwork});
      }
      if (path === "/api/admin/player-character/clothing" && method === "GET")
        return route.fulfill({ json: rows });
      if (path === "/api/admin/player-character/clothing/item" && method === "POST") {
        const body = route.request().postDataJSON();
        writes.push(body);
        assert.ok(body.name);
        assert.ok(Number.isInteger(body.price) && body.price >= 0,
          size.name + ": all clothing has a whole-coin price");
        const old = body.id ? rows.find(row => row.id === body.id) : null;
        if (body.price > 0)
          assert.ok(body.shopImageData?.startsWith("data:image/png;base64,") || old?.shopImageUrl,
            size.name + ": priced item has independent shop art");
        assert.ok(!body.id || old, size.name + ": edit must target a saved item");
        assert.ok(!old || old.revision === body.expectedRevision,
          size.name + ": optimistic save revision");
        const universal = ["hair", "face", "back", "accessories"].includes(body.category);
        assert.equal(body.colorPickerEnabled, body.category === "hair" ||
          (["top", "bottom"].includes(body.category) && body.colorPickerEnabled === true),
          size.name + ": only Hair or admin-enabled Tops/Bottoms may expose color");
        assert.equal(!!body.bodyVariants, !universal,
          size.name + ": only fitted clothing needs two upload sets");
        const fromParts = (partSet, source) => {
          const oldSegments = new Map(source.map(item => [item.slot, item]));
          const segments = [
            ...partSet.keep.map(keep => {
              const previous = oldSegments.get(keep.previousSlot);
              assert.ok(previous, "retained media must exist for this art set");
              return { ...previous, slot: keep.slot, partType: keep.partType,
                backImageUrl: keep.removeBackImage ? undefined : keep.backImageData ? mediaId(nextMedia++) : previous.backImageUrl,
                renderPlane: keep.renderPlane ?? "with_part" };
            }),
            ...partSet.images.map(img => ({
              slot: img.slot, partType: img.partType, imageUrl: mediaId(nextMedia++),
              ...(img.backImageData ? {backImageUrl:mediaId(nextMedia++)} : {}),
              fit, renderPlane: img.renderPlane ?? "with_part", canvasAligned: true,
              ...(body.category === "shoes" ? { shoesLayer: body.shoesLayer ?? "under" } : {}),
            })),
          ];
          assert.equal(new Set(segments.map(item => item.slot)).size, segments.length);
          assert.ok(segments.length > 0 && segments.length <= 13);
          if (body.category === "face")
            assert.deepEqual(segments.map(item => item.slot).sort(),
              ["face_open_eyes", "face_closed_eyes", "face_mouth", "face_open_mouth"].sort());
          return segments;
        };
        const variants = body.bodyVariants ? {
          fem: fromParts(body.bodyVariants.fem,
            old?.draftBodyVariants?.fem ?? old?.draftSegments ?? []),
          masc: fromParts(body.bodyVariants.masc,
            old?.draftBodyVariants?.masc ?? old?.draftSegments ?? []),
        } : null;
        if (variants) assert.notEqual(variants.fem[0].imageUrl, variants.masc[0].imageUrl,
          size.name + ": body-specific versions use distinct media");
        const segments = variants?.fem ?? fromParts(body,
          old?.draftBodyVariants?.fem ?? old?.draftSegments ?? []);
        const saved = {
          id: old?.id ?? "00000000-0000-4000-8000-" + String(nextId++).padStart(12, "0"),
          name: body.name, category: body.category, price: body.price,
          colorPickerEnabled: body.colorPickerEnabled ?? false,
          shopImageUrl: body.shopImageData ? mediaId(nextMedia++) : old?.shopImageUrl ?? null,
          revision: old ? old.revision + 1 : 0,
          shopItemId: old?.shopItemId ?? mediaId(nextMedia++),
          universal: true, draftSegments: segments, publishedSegments: segments,
          draftBodyVariants: variants, publishedBodyVariants: variants,
        };
        rows = old ? rows.map(row => row.id === old.id ? saved : row) : [...rows, saved];
        return route.fulfill({ json: saved });
      }
      if (path.startsWith("/api/admin/player-character/clothing/item/") &&
          method === "DELETE") {
        const targetId = path.split("/").at(-1);
        const row = rows.find(item => item.id === targetId);
        assert.ok(row, "delete must target a saved design");
        assert.equal(route.request().postDataJSON().expectedRevision, row.revision);
        rows = rows.filter(item => item.id !== targetId);
        return route.fulfill({ json: { id: targetId, deleted: true } });
      }
      if (path.startsWith("/api/media/"))
        return route.fulfill({ body: png, contentType: "image/png" });
      if (path.startsWith("/api/")) return route.fulfill({ json: [] });
      return route.continue();
    });
    await page.goto("http://127.0.0.1:4299/admin", { waitUntil: "domcontentloaded" });
    await page.getByTestId("avatar-clothing-create-screen").waitFor({ state: "visible" });
    await page.getByTestId("avatar-clothing-preview-masc").click();
    assert.equal(await page.getByTestId("avatar-clothing-preview-masc").getAttribute("aria-pressed"), "true");
    await page.getByTestId("avatar-clothing-preview-fem").click();

    async function newItem(name, category) {
      await page.getByRole("tab", { name: "Create" }).click();
      await page.getByTestId("avatar-new-clothing-name").fill(name);
      await page.getByTestId("avatar-new-clothing-category").selectOption(category);
      await page.getByTestId("avatar-clothing-preview-fem").click();
    }
    async function showBody(kind) {
      await page.getByTestId("avatar-clothing-preview-" + kind).click();
      assert.equal(await page.getByTestId("avatar-clothing-preview-" + kind).getAttribute("aria-pressed"), "true");
    }
    async function addPart(anchor) {
      const before = await page.getByTestId("avatar-clothing-uploaded-parts").locator('[data-testid^="clothing-part-"]').count();
      await page.getByTestId("avatar-clothing-add-part").setInputFiles({
        name: "part.png", mimeType: "image/png", buffer: png,
      });
      const slot = "piece_" + (before + 1);
      await page.getByTestId("clothing-part-" + slot).waitFor({ state: "visible" });
      await page.getByTestId("avatar-clothing-attach-" + slot).selectOption(anchor);
      return slot;
    }
    async function saveItem() {
      const before = writes.length;
      const reply = page.waitForResponse(r =>
        r.url().endsWith("/api/admin/player-character/clothing/item") &&
        r.request().method() === "POST" && r.status() === 200);
      await page.getByTestId("avatar-save-clothing-item").click();
      await reply;
      await page.getByTestId("avatar-clothing-view").waitFor({ state: "visible" });
      assert.equal(writes.length, before + 1, size.name + ": single catalog save request");
    }

    await newItem("Three Part Blouse", "top");
    const clothingColorFlag=page.getByTestId("avatar-clothing-color-picker-enabled");
    assert.equal(await clothingColorFlag.isChecked(),false,
      size.name+": new tops start with original art only");
    await clothingColorFlag.check();
    assert.equal(await page.getByTestId("avatar-clothing-color-preview-controls").count(),1,
      size.name+": checked Tops get a temporary preview color selector");
    await page.getByTestId("avatar-clothing-preview-color").fill("#744d8d");
    assert.equal(await page.getByTestId("avatar-clothing-composite").count(),0,
      size.name+": no composite until artwork is uploaded");
    await addPart("top"); await addPart("left_arm"); await addPart("right_arm");
    await page.getByTestId("avatar-clothing-back-piece_1").setInputFiles({name:"back.png",mimeType:"image/png",buffer:png});
    await page.getByAltText("Back artwork").waitFor();
    await page.getByRole("button",{name:"Back view",exact:true}).click();
    assert.equal(await page.getByTestId("player-character-renderer").getAttribute("data-rear-facing"),"true");
    await page.getByRole("button",{name:"Front view",exact:true}).click();
    assert.equal(await page.locator('[data-clothing-slot]').count(), 3);
    assert.equal(await page.getByTestId("avatar-clothing-uploaded-parts")
      .locator('[data-testid^="clothing-part-"]').count(), 3);
    assert.equal(await page.getByTestId("avatar-save-clothing-item").isDisabled(), true,
      size.name + ": Masc artwork required too");
    await showBody("masc");
    await addPart("top"); await addPart("left_arm"); await addPart("right_arm");
    assert.equal(await page.getByTestId("avatar-clothing-variant-masc-status").textContent(), "Masc: Complete");
    await showBody("fem");
    assert.equal(await page.getByTestId("avatar-clothing-uploaded-parts")
      .locator('[data-testid^="clothing-part-"]').count(), 3);
    assert.equal(await page.getByTestId("avatar-clothing-main-image-section").count(), 1,
      size.name + ": free items have an independent main-image upload");
    await page.getByTestId("avatar-clothing-main-image-upload").setInputFiles({
      name: "blouse-main.png", mimeType: "image/png", buffer: png,
    });
    await page.getByTestId("avatar-clothing-main-image-preview").waitFor({ state: "visible" });
    await saveItem();
    assert.equal(rows.at(-1).universal, true);
    assert.ok(rows.at(-1).draftBodyVariants.fem[0].backImageUrl,"Fem has its own rear artwork");
    assert.equal(rows.at(-1).draftBodyVariants.masc[0].backImageUrl,undefined,"Masc does not inherit Fem rear artwork");
    assert.equal(rows.at(-1).price, 0, size.name + ": free item auto-available");
    assert.equal(rows.at(-1).colorPickerEnabled,true,
      size.name+": colored blouse is opted-in on the item, not globally");
    assert.ok(rows.at(-1).shopImageUrl, size.name + ": free items also retain main art");
    assert.notEqual(rows.at(-1).shopImageUrl, rows.at(-1).draftSegments[0].imageUrl,
      size.name + ": main art is separate from worn clothing");
    assert.deepEqual(rows.at(-1).draftSegments.map(x => x.partType), ["top", "left_arm", "right_arm"]);

    await newItem("Expressive Face", "face");
    assert.equal(await page.getByTestId("avatar-clothing-color-picker-enabled").count(),0,
      size.name+": Face has no color checkbox");
    assert.equal(await page.getByTestId("avatar-save-clothing-item").isDisabled(), true);
    for (const [index, slot] of ["face_open_eyes", "face_closed_eyes", "face_mouth", "face_open_mouth"].entries()) {
      await page.getByTestId("avatar-clothing-upload-" + slot).setInputFiles({
        name: slot + ".png", mimeType: "image/png", buffer: png,
      });
      await page.getByTestId("clothing-part-" + slot).waitFor({ state: "visible" });
      if (index < 3) assert.equal(await page.getByTestId("avatar-save-clothing-item").isDisabled(), true);
    }
    assert.equal(await page.getByTestId("avatar-save-clothing-item").isEnabled(), true,
      size.name + ": one complete Face expression set is enough");
    assert.equal(await page.getByTestId("avatar-clothing-universal-artwork").count(), 1);
    await showBody("masc");
    assert.equal(await page.getByTestId("clothing-part-face_open_eyes").count(), 1,
      size.name + ": Masc preview uses universal Face image");
    await showBody("fem");
    const eyes = async () => page.evaluate(() => ({
      open: getComputedStyle(document.querySelector(".player-character-renderer__eyes-open")).opacity,
      closed: getComputedStyle(document.querySelector(".player-character-renderer__eyes-closed")).opacity,
    }));
    assert.deepEqual(await eyes(), { open: "1", closed: "0" });
    await page.getByRole("group", { name: "Face expression preview" })
      .getByRole("button", { name: "Closed Eyes", exact: true }).click();
    assert.deepEqual(await eyes(), { open: "0", closed: "1" });
    await page.getByRole("group", { name: "Face expression preview" })
      .getByRole("button", { name: "Open Eyes", exact: true }).click();
    const mouths = () => page.evaluate(() => ({
      closed: getComputedStyle(document.querySelector('[data-clothing-slot="face_mouth"] img')).opacity,
      open: getComputedStyle(document.querySelector('[data-clothing-slot="face_open_mouth"] img')).opacity,
    }));
    assert.deepEqual(await mouths(), { closed: "1", open: "0" });
    await page.getByRole("group", { name: "Face expression preview" })
      .getByRole("button", { name: "Open Mouth", exact: true }).click();
    assert.deepEqual(await mouths(), { closed: "0", open: "1" });
    await page.getByRole("group", { name: "Face expression preview" })
      .getByRole("button", { name: "Closed Mouth", exact: true }).click();
    assert.deepEqual(await mouths(), { closed: "1", open: "0" });
    await saveItem();

    await newItem("Two Hair Pieces", "hair");
    assert.equal(await page.getByTestId("avatar-clothing-color-picker-enabled").count(), 0,
      size.name + ": admin no longer needs a recolor checkbox for clothing or hair");
    await addPart("head"); await addPart("head");
    await page.getByTestId("avatar-hair-layer-piece_2").selectOption("back");
    const hairBackDepth = Number(await page.locator('[data-clothing-slot="piece_2"]')
      .evaluate(el => getComputedStyle(el).zIndex));
    const hairBodyDepth = Number(await page.locator('[data-character-part="head"]').first()
      .evaluate(el => getComputedStyle(el).zIndex));
    assert.ok(hairBackDepth < hairBodyDepth,
      size.name + ": back hair must be behind the character, regardless of the numeric depth");
    await showBody("masc");
    assert.equal(await page.getByTestId("clothing-part-piece_2").count(), 1,
      size.name + ": Masc preview shares Hair pieces");
    await showBody("fem");
    await saveItem();
    assert.equal(rows.at(-1).draftBodyVariants, null,
      size.name + ": hair is saved as a single universal image set");
    assert.deepEqual(rows.at(-1).draftSegments.map(x => x.partType), ["head", "head"]);
    assert.equal(rows.at(-1).draftSegments[1].renderPlane, "behind_character");
    assert.equal(rows.at(-1).colorPickerEnabled, true,
      size.name + ": the saved multi-piece hairstyle includes hair recoloring");

    await newItem("Boots", "shoes");
    assert.equal(await page.getByTestId("avatar-clothing-color-picker-enabled").count(),0,
      size.name+": Shoes keep the artist's original colors");
    await addPart("left_foot"); await addPart("right_foot");
    await page.getByTestId("avatar-shoes-over-pants").click();
    await showBody("masc");
    await addPart("left_foot"); await addPart("right_foot");
    await showBody("fem");
    await saveItem();
    assert.ok(rows.at(-1).draftSegments.every(x => x.shoesLayer === "over"));

    await newItem("Royal Cape", "back");
    await addPart("top");
    await showBody("masc");
    assert.equal(await page.getByTestId("clothing-part-piece_1").count(), 1,
      size.name + ": Back accessory stays visible for Masc");
    await showBody("fem");
    await page.getByTestId("avatar-clothing-price").fill("350");
    assert.equal(await page.getByTestId("avatar-save-clothing-item").isDisabled(), true,
      size.name + ": paid item requires shop artwork");
    await page.getByTestId("avatar-clothing-main-image-upload").setInputFiles({
      name: "cape-shop.png", mimeType: "image/png", buffer: png,
    });
    await page.getByTestId("avatar-clothing-main-image-preview").waitFor({ state: "visible" });
    await saveItem();
    assert.equal(rows.at(-1).price, 350);
    assert.ok(rows.at(-1).shopImageUrl);
    assert.notEqual(rows.at(-1).shopImageUrl, rows.at(-1).draftSegments[0].imageUrl,
      size.name + ": catalog image stays separate from equippable sprite");
    assert.equal(rows.at(-1).draftBodyVariants, null,
      size.name + ": back accessory uses one art set");
    await newItem("Pendant", "accessories");
    await addPart("top");
    assert.equal(await page.getByTestId("avatar-save-clothing-item").isEnabled(), true);
    await showBody("masc");
    assert.equal(await page.getByTestId("clothing-part-piece_1").count(), 1);
    await saveItem();
    assert.equal(rows.at(-1).draftBodyVariants, null,
      size.name + ": accessories use one art set");

    // Editing preserves media through previousSlot and cannot create duplicates.
    await page.getByTestId("avatar-clothing-view").getByRole("button", { name: /Three Part Blouse/ }).click();
    assert.equal(await page.getByTestId("avatar-clothing-color-picker-enabled").isChecked(),true,
      size.name+": editing an existing blouse restores its per-item color permission");
    assert.equal(await page.getByTestId("avatar-clothing-main-image-preview").count(), 1,
      size.name + ": main item image remains visible when editing");
    await showBody("fem");
    await page.getByAltText("Back artwork").waitFor();
    // Add rear artwork to an existing sleeve without re-uploading its front.
    await page.getByTestId("avatar-clothing-back-piece_2").setInputFiles({name:"back-sleeve.png",mimeType:"image/png",buffer:png});
    await page.getByAltText("Back artwork").nth(1).waitFor();
    // Remove a previously saved rear view; the front piece remains.
    await page.getByRole("button",{name:"Remove back of piece_1"}).click();
    await page.getByTestId("avatar-new-clothing-name").fill("Blouse Updated");
    await saveItem();
    assert.equal(writes.at(-1).bodyVariants.fem.keep.find(p=>p.slot==="piece_1").removeBackImage,true);
    assert.ok(writes.at(-1).bodyVariants.fem.keep.find(p=>p.slot==="piece_2").backImageData);
    assert.equal(writes.at(-1).bodyVariants.fem.keep.length, 3);
    assert.equal(writes.at(-1).bodyVariants.masc.keep.length, 3);
    assert.equal(writes.at(-1).bodyVariants.fem.images.length, 0);
    assert.equal(writes.at(-1).bodyVariants.masc.images.length, 0);
    assert.equal(rows.length, 6);
    const edited=rows.find(row=>row.name==="Blouse Updated");
    assert.equal(edited.draftBodyVariants.fem[0].backImageUrl,undefined);
    assert.ok(edited.draftBodyVariants.fem[1].backImageUrl);
    await page.getByTestId("avatar-clothing-view")
      .getByRole("button", { name: /Blouse Updated/ }).click();
    await page.getByTestId("avatar-delete-clothing-item").click();
    await page.getByTestId("avatar-delete-clothing-confirm-overlay").waitFor({ state: "visible" });
    await page.getByTestId("avatar-cancel-delete-clothing").click();
    assert.equal(rows.length, 6, size.name + ": cancel deletion leaves catalog unchanged");
    await page.getByTestId("avatar-delete-clothing-item").click();
    await page.getByTestId("avatar-confirm-delete-clothing").click();
    await page.getByTestId("avatar-clothing-view").waitFor({ state: "visible" });
    assert.equal(rows.length, 5, size.name + ": delete retires the selected item");
    assert.equal(await page.getByRole("button", { name: /Blouse Updated/ }).count(), 0);

    await page.goto("http://127.0.0.1:4299/armor");
    await page.getByTestId("avatar-armor-item-armor-fixture").click();
    const slider=page.getByRole("slider",{name:"Size of armor piece 1"});
    assert.equal(await slider.inputValue(),"100");
    await page.getByRole("button",{name:"Decrease armor piece 1 size"}).click();
    assert.equal(await slider.inputValue(),"95");
    await slider.fill("65");
    const armor=page.locator('[data-armor-slot="boots"] img');
    await page.waitForFunction(()=>document.querySelector('[data-armor-slot="boots"] img')?.style.transform==="scale(0.65)");
    await page.getByRole("button",{name:"Preview walking"}).click();
    const motion=await page.evaluate(()=>{
      const base=document.querySelector('[data-character-part="left_foot"]');
      const gear=document.querySelector('[data-armor-slot="boots"]');
      return [getComputedStyle(base).animationName,getComputedStyle(gear).animationName];
    });
    assert.deepEqual(motion,["pc-walk-left","pc-walk-left"],"armor follows the selected foot in walking preview");
    const uploadRear=page.getByLabel("Upload back of armor piece 1",{exact:true});
    const direction=page.getByRole("group",{name:"Preview armor direction"});
    const frontSrc=await armor.getAttribute("src");
    await uploadRear.setInputFiles({name:"boot-back.png",mimeType:"image/png",buffer:png});
    await direction.getByRole("button",{name:"Back",exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('[data-armor-slot="boots"] img')?.src.startsWith("data:image/png"));
    assert.equal(await armor.evaluate(el=>el.style.transform),"scale(0.65)");
    await direction.getByRole("button",{name:"Front",exact:true}).click();
    assert.equal(await armor.getAttribute("src"),frontSrc);
    const saveArmor=async()=>{
      const reply=page.waitForResponse(r=>r.url().endsWith("/armor/armor-fixture/shared") && r.status()===200);
      await page.getByTestId("save-avatar-armor").click();
      await reply;
      await page.waitForFunction(()=>document.querySelector('[data-testid="save-avatar-armor"]')?.disabled);
    };
    await saveArmor();
    assert.equal(armorArtwork.shared[0].fit.widthPct,65);
    assert.equal(armorArtwork.shared[0].partType,"left_foot");
    assert.ok(armorWrites.at(-1).pieces[0].backImageData);
    assert.equal(armorWrites.at(-1).pieces[0].imageData,undefined,"retained front need not be uploaded again");
    const savedRear=armorArtwork.shared[0].backImageUrl;
    await direction.getByRole("button",{name:"Back",exact:true}).click();
    assert.equal(await armor.getAttribute("src"),savedRear);
    await slider.fill("70");
    await saveArmor();
    assert.equal(armorArtwork.shared[0].backImageUrl,savedRear,"resize retains saved rear artwork");
    assert.equal(armorWrites.at(-1).pieces[0].backImageData,undefined);
    await uploadRear.setInputFiles({name:"replacement-back.png",mimeType:"image/png",buffer:png});
    await saveArmor();
    assert.notEqual(armorArtwork.shared[0].backImageUrl,savedRear,"replacement rear is saved");
    await page.getByRole("button",{name:"Remove back of armor piece 1",exact:true}).click();
    await saveArmor();
    assert.equal(armorArtwork.shared[0].backImageUrl,undefined);
    assert.equal(armorWrites.at(-1).pieces[0].removeBackImage,true);
    assert.equal(await armor.getAttribute("src"),frontSrc,"rear preview falls back to front artwork");
    await page.getByRole("button",{name:"+ Add armor piece",exact:true}).click();
    await page.getByLabel("Upload armor piece 2",{exact:true}).setInputFiles({name:"boot-front.png",mimeType:"image/png",buffer:png});
    await page.getByLabel("Upload back of armor piece 2",{exact:true}).setInputFiles({name:"boot-rear.png",mimeType:"image/png",buffer:png});
    await saveArmor();
    assert.equal(armorArtwork.shared.length,2);
    assert.ok(armorArtwork.shared[1].imageUrl && armorArtwork.shared[1].backImageUrl,"new pieces accept both images");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 2, size.name + ": clothing editor does not overflow the device viewport");
    assert.deepEqual(errors, [], size.name + ": no browser errors");
    console.log("PASS " + size.name + ": universal multi-part clothing, face, edit, previews, save item");
    await ctx.close();
  }
} finally {
  await browser.close();
  await server.close();
}
