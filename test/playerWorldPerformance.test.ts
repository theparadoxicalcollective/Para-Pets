import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { PgDialect } from "drizzle-orm/pg-core";
import { loadWorldDecorRoam } from "../server/routes/worldScenePublication.routes";
import type { db } from "../server/db";
import { WORLD_ARTWORK_SIZES, worldArtworkSize, worldArtworkUrl, worldRoomPreviewUrl } from "../shared/worlds/worldArtworkSize";
import { worldEditorCameraGeometry, worldEditorMinZoom } from "../client/src/lib/worldEditorCamera";
import { clampPlayerWorldZoom } from "../shared/worlds/worldScenePublication";
import { parkTerrainRasterTileWindow, parkTerrainWarmTileWindow, PARK_TERRAIN_TILE_PIXELS } from "../client/src/lib/petParkTerrain";
import { PLAYER_WORLD_INITIAL_ZOOM, PLAYER_WORLD_CULL_CELL, PLAYER_WORLD_CAMERA_PADDING, PLAYER_WORLD_CAMERA_COMMIT_DISTANCE, playerWorldCameraNeedsCommit, playerWorldCameraPreview, playerWorldCameraPreviewCoversViewport, playerWorldStableActorDepth, playerWorldCullOrigin, playerWorldRoomCamera, playerWorldArtworkVisibility, playerWorldSceneQuery, playerWorldPlacementIndex } from "../client/src/lib/playerWorldScene";
import { WorldArtworkQueue } from "../client/src/lib/worldArtworkQueue";
import type { WorldScenePlacement } from "../shared/worlds/worldSceneContent";
import { createWorldArtworkService, encodeWorldArtwork, WorldArtworkBusyError } from "../server/routes/worldArtworkMedia.routes";

const id = "12345678-1234-1234-1234-123456789abc";
const url = `/api/media/${id}`;
test("world artwork buckets match rendered physical pixels and only transform stored media", () => {
  assert.deepEqual(WORLD_ARTWORK_SIZES, [256, 512, 768, 1024, 1536, 2048, 2400]);
  assert.equal(worldArtworkSize(110, 3), 512);
  assert.equal(worldArtworkSize(300, 2), 768);
  assert.equal(worldArtworkSize(10000, 10), 2400);
  assert.equal(worldArtworkSize(NaN, NaN), 256);
  assert.equal(worldArtworkUrl(url, 300, 2), `${url}/world-v1/768`);
  for (const other of ["/assets/scene.png", "data:image/png;base64,hello", "https://example.org/art.png", "/api/media/invalid", `${url}?foo=1`])
    assert.equal(worldArtworkUrl(other, 300, 2), other);
});

test("room previews have a fixed cacheable URL and never prefetch an unscaled remote original", () => {
  assert.equal(worldRoomPreviewUrl(url), `${url}/world-v1/512`);
  assert.equal(worldRoomPreviewUrl("https://example.org/room.png"), undefined);
  assert.equal(worldRoomPreviewUrl("data:image/png;base64,abc"), undefined);
});

test("world viewport culls distant art while keeping adjacent art eligible for preloading", () => {
  const viewport = { width: 390, height: 844 };
  assert.deepEqual(playerWorldArtworkVisibility(200, 200, 100, 100, viewport), { visible: true, nearby: true });
  assert.deepEqual(playerWorldArtworkVisibility(450, 200, 100, 100, viewport), { visible: false, nearby: true });
  assert.deepEqual(playerWorldArtworkVisibility(700, 200, 100, 100, viewport), { visible: false, nearby: false });
  assert.deepEqual(playerWorldArtworkVisibility(-40, 200, 100, 100, viewport), { visible: true, nearby: true });
  assert.deepEqual(playerWorldArtworkVisibility(200, -250, 100, 400, viewport), { visible: false, nearby: true });
});

test("the original PNG stays untouched, transparent art gets a much smaller proportional copy", async () => {
  const pixels = Buffer.alloc(1200 * 600 * 4);
  for (let y = 0; y < 600; y++) for (let x = 0; x < 1200; x++) {
    const i = (y * 1200 + x) * 4;
    pixels[i] = x % 256; pixels[i+1] = y % 256; pixels[i+2] = (x * y) % 256;
    pixels[i+3] = x < 300 ? 0 : x < 600 ? 128 : 255;
  }
  const bytes = await sharp(pixels, { raw: { width: 1200, height: 600, channels: 4 } }).png().toBuffer();
  const copy = Buffer.from(bytes);
  const variant = await encodeWorldArtwork({ mime: "image/png", bytes }, 512);
  assert.equal(variant.mime, "image/webp");
  assert.ok(variant.cacheable);
  assert.ok(variant.bytes.length < bytes.length);
  const metadata = await sharp(variant.bytes).metadata();
  assert.equal(metadata.width, 512);
  assert.equal(metadata.height, 256);
  assert.equal(metadata.hasAlpha, true);
  const raster = await sharp(variant.bytes).raw().toBuffer();
  assert.equal(raster[3], 0);
  assert.equal(raster[(230 * 4) + 3], 128);
  assert.equal(raster[(480 * 4) + 3], 255);
  assert.deepEqual(bytes, copy);
  const small = await sharp(bytes).resize(32, 16).png().toBuffer();
  const smallVariant = await encodeWorldArtwork({ mime: "image/png", bytes: small }, 256);
  assert.equal((await sharp(smallVariant.bytes).metadata()).width, 32);
});

test("unsupported and failed artwork conversions retain the immutable original", async () => {
  const gif = { mime: "image/gif", bytes: Buffer.from("preserve animation") };
  assert.deepEqual(await encodeWorldArtwork(gif, 256), { ...gif, cacheable: true });
  const bad = { mime: "image/png", bytes: Buffer.from("not png") };
  assert.deepEqual(await encodeWorldArtwork(bad, 256), { ...bad, cacheable: false });
});

test("world image cache deduplicates requests, evicts oldest entries and bounds work", async () => {
  let reads = 0;
  let finish!: () => void;
  const blocked = new Promise<void>(resolve => { finish = resolve; });
  const service = createWorldArtworkService(async () => {
    reads++;
    await blocked;
    return { mime: "image/png", bytes: Buffer.alloc(8) };
  }, {
    maxBytes: 8, maxEntryBytes: 8, concurrency: 1, maxQueued: 1,
    encode: async artwork => ({ ...artwork, cacheable: true }),
  });
  const first = service.get(id, 256);
  assert.equal(first, service.get(id, 256));
  const queued = service.get(id, 512);
  await assert.rejects(service.get(id, 768), WorldArtworkBusyError);
  assert.equal(reads, 1);
  finish();
  await Promise.all([first, queued]);
  assert.equal(reads, 2);
  await service.get(id, 512);
  assert.equal(reads, 2);
  await service.get(id, 256);
  assert.equal(reads, 3);
});

test("player prefetch shares the live query cache and loading uses the actual new scene", () => {
  assert.deepEqual(playerWorldSceneQuery("haunted_woods","player").queryKey, ["/api/worlds", "haunted_woods", "player-scene", "player"]);
  assert.equal(playerWorldSceneQuery("haunted_woods").staleTime, 10_000);
  const app = readFileSync("client/src/App.tsx", "utf8");
  const map = readFileSync("client/src/pages/MapPage.tsx", "utf8");
  const player = readFileSync("client/src/pages/WorldScenePlayerPage.tsx", "utf8");
  const overlay = readFileSync("client/src/components/world/NewWorldLoadingOverlay.tsx", "utf8");
  assert.match(app, /enabled: isThemed && !newWorldActive/);
  assert.match(app, /newWorldActive\s*\? <NewWorldLoadingOverlay/);
  assert.match(map, /prefetchQuery\(playerWorldSceneQuery\(w.id,user\?\.id\)\);\s*navigate\(`\/world\/\$\{w.id\}`\)/);
  assert.match(player, /\.\.\.playerWorldSceneQuery\(worldId,userId\)/);
  assert.match(player, /refetchInterval: 20_000/);
  assert.match(player, /nearby && art && <WorldSceneArtwork/);
  assert.match(player, /!nearby && !effectsNearby && p.kind !== "npc" && !p.legacyLocationId/);
  assert.doesNotMatch(player, /player-world-zoom-(in|out)/);
  assert.match(player, /clampPlayerWorldZoom\(PLAYER_WORLD_INITIAL_ZOOM, minimum\)/);
  assert.doesNotMatch(player, /setZoom\(|changeZoom\(|zoomSettleTimer|worldEditorZoomAnchorPan/);
  assert.match(player, /bindWorldPointerInput\(target,/);
  assert.doesNotMatch(overlay, /WorldLoadingScreen|<img|MIN_MS|bgUrl/);
});

test("world input follows the held pointer across capture transfers and coalesces camera work", () => {
  const source = readFileSync("client/src/pages/WorldScenePlayerPage.tsx", "utf8");
  const input = readFileSync("client/src/lib/worldSceneInput.ts", "utf8");
  assert.match(input, /window.addEventListener\("pointermove", move, options\)/);
  assert.match(input, /window.addEventListener\("pointerup", end, options\)/);
  assert.match(input, /window.addEventListener\("pointercancel", end, options\)/);
  assert.doesNotMatch(input, /addEventListener\("lostpointercapture"/,
    "capture transfer is not the end of a held pointer");
  assert.match(source, /window.addEventListener\("blur", clear\)/);
  assert.match(source, /document.addEventListener\("visibilitychange", visibility\)/);
  assert.match(source, /playerWorldCameraNeedsCommit\(anchor, next, viewport, false\)/);
  assert.doesNotMatch(source, /drag.current.pan.x \+ dx/);
  assert.doesNotMatch(source, /worldEditorZoomAnchorPan|zoomSettleTimer/);
  assert.match(source, /if \(points.current.size === 2\) \{\s*event.preventDefault\(\)/);
  assert.match(source, /translate3d/);
});

test("published worlds capture touches immediately, separate taps from walking, and squash only the world avatar", () => {
  const page = readFileSync("client/src/pages/WorldScenePlayerPage.tsx", "utf8");
  const controller = readFileSync("client/src/hooks/usePetWalkController.ts", "utf8");
  const css = readFileSync("client/src/components/PlayerCharacterRenderer.css", "utf8");
  const pointerDown = page.slice(page.indexOf("  function onDown"), page.indexOf("  function onMove"));
  assert.match(pointerDown, /safeSetPointerCapture\(target, event.pointerId\)/);
  assert.match(pointerDown, /walkEnabled && walk.beginJoystickPointer\(event.pointerId, \{ x: event.clientX, y: event.clientY \}\)/);
  assert.match(pointerDown, /showJoystick\(origin\);[\s\S]*walk.updateJoystickPointer\(origin.id, held.x \+ rect.left, held.y \+ rect.top\)/);
  assert.match(pointerDown, /event.isPrimary && points.current.size/);
  assert.match(page, /walkEnabled && <WorldJoystick ref=\{joystickVisual\}/);
  assert.match(page, /enabled: walkEnabled, keyboardEnabled: false/);
  assert.doesNotMatch(pointerDown, /sceneHitAt\(/);
  assert.match(pointerDown, /control && target.contains\(control\) && !control.hasAttribute\("data-player-world-placement"\)/, "nested quest controls retain their own pointer ownership");
  assert.match(page, /joystickCenterRef.current = center/);
  assert.match(page, /data-gameplay-touch-gesture="true"/);
  assert.match(page, /renderMotion: false/);
  assert.doesNotMatch(page, /worldDoubleTap|pendingEmptyTap|registerEmptyTap/);
  assert.match(page, /document.elementsFromPoint\(clientX, clientY\)/);
  assert.match(page, /hit.placement.id === startHit.placement\?\.id/);
  assert.match(page, /if \(points.current.size === 1\) \{/);
  assert.match(controller, /capturePointer = true/);
  assert.match(controller, /if \(capturePointer\) \{/);
  assert.match(page, /className="world-scene-player-avatar absolute/);
  assert.match(css, /\.world-scene-player-avatar \.player-character-renderer \{[\s\S]*?transform-origin: 50% var\(--world-foot-anchor, 94%\);[\s\S]*?transform: scaleY\(var\(--world-body-squash, \.84\)\)/);
  assert.match(page, /"--world-head-inverse", String\(1 \/ pose.squash\)/);
  assert.match(page, /"--world-head-lean", pose.headLean \+ "deg"/);
  assert.match(css, /transform: scaleY\(var\(--world-head-inverse, 1\.19047619\)\) rotate\(var\(--world-head-lean, 0deg\)\)/);
  assert.doesNotMatch(css + page, /world-face-look/);
  assert.match(page, /const dx = \(position.x - previous.x\) \* worldSize.width, dy = \(position.y - previous.y\) \* worldSize.height/);
  assert.match(page, /advanceWorldWalkGait\(gait.current, dx, dy\)/);
  assert.match(page, /if \(rear !== rearFacing.current\)/);
  assert.match(page, /movingRig.current\?\.setRearFacing\(rear\)/);
  assert.match(css, /transform: scaleY\(var\(--world-left-scale, 1\)\) skewX\(var\(--world-left-inward, 0deg\)\)/);
  assert.match(css, /transform: scaleY\(var\(--world-right-scale, 1\)\) skewX\(var\(--world-right-inward, 0deg\)\)/);
  assert.doesNotMatch(css, /--world-step-x|--world-step-y/);
  assert.doesNotMatch(page, /walk.facingLeft/);
  assert.match(page, /topTucked=\{avatar.topTucked\}/);
  assert.match(readFileSync("client/src/components/world/WorldWalkVisuals.tsx","utf8"),/motion=\{attackArm\?"attack":moving\?"walk":"idle"\}[\s\S]*?rearFacing=\{!attackArm && moving && rearFacing && \(plan\.length === 0 \|\| !!images\)\} worldGait/);
  assert.doesNotMatch(css, /pc-world-walk-squash/);
});

test("world collision masks remain stable when placed artwork is culled or zoomed", () => {
  const page = readFileSync("client/src/pages/WorldScenePlayerPage.tsx", "utf8");
  assert.doesNotMatch(page, /artworkMasks\.current\.size >=/);
  assert.match(page, /const activeArt = new Set\(placements\.flatMap/);
  const masks = readFileSync("client/src/hooks/useWorldArtworkMasks.ts", "utf8");
  assert.match(masks, /if \(!active\.has\(url\)\) \{\s*masks\.current\.delete\(url\)/);
  assert.match(masks, /if \(collisionArtwork\.current\.has\(url\)\) collisionRevision\.current\+\+/);
  assert.match(page, /needsMask = importantMask \|\| \(p\.kind === "decor" && p\.decorSurface === "grass"\)/);
  assert.match(masks, /next\[1\]\.collision \|\| \(!activeInput\.current\(\)/);
  assert.doesNotMatch(page, /!needsMask \|\| \(!avatar/);
});

test("player plots reuse Pet Park actions with world-scoped state and protected player routes", () => {
  const page = readFileSync("client/src/pages/WorldScenePlayerPage.tsx", "utf8");
  const garden = readFileSync("server/routes/worldGarden.routes.ts", "utf8");
  const refill = readFileSync("server/routes/worldGardenRefill.routes.ts", "utf8");
  const access = readFileSync("server/worldGardenAccess.ts", "utf8");
  assert.match(page, /<PetParkGardenMenu/);
  assert.match(page, /<PetParkCropArtwork/);
  assert.match(page, /<PetParkWaterRefillPopup/);
  assert.match(page, /actionUrlPrefix=\{gardenPrefix\}/);
  assert.match(page, /isInteractive = [^;]*isGardenPlot/);
  for (const routes of [garden, refill]) {
    assert.match(routes, /"preview", "player"/);
    assert.match(routes, /worldGardenAccess\(tx, userId, worldId, mode,/);
  }
  assert.match(access, /effectiveWorldLocked\(worldId, saved\?\.value\)/);
  assert.match(access, /mode === "preview"/);
});


test("overscanned camera cells never omit an actually visible object during panning", () => {
  const viewport = { width: 390, height: 844 };
  const expanded = { width: viewport.width + 2 * PLAYER_WORLD_CULL_CELL, height: viewport.height + 2 * PLAYER_WORLD_CULL_CELL };
  for (const x of [-490, -193, -96, -1, 0, 1, 95, 96]) {
    for (const y of [-197, -1, 0, 96]) {
      for (const objectX of [0, 300, 390, 500, 750, 1000]) {
        for (const objectY of [0, 200, 900, 1100]) {
          if (!playerWorldArtworkVisibility(objectX + x, objectY + y, 100, 100, viewport).nearby) continue;
          assert.ok(playerWorldArtworkVisibility(objectX + playerWorldCullOrigin(x) + PLAYER_WORLD_CULL_CELL,
            objectY + playerWorldCullOrigin(y) + PLAYER_WORLD_CULL_CELL, 100, 100, expanded).nearby);
        }
      }
    }
  }
});

test("rooms fill phone and tablet viewports at their natural aspect and clamp both camera axes", () => {
  for (const viewport of [{ width: 390, height: 844 }, { width: 834, height: 1194 }, { width: 1194, height: 834 }]) {
    for (const aspect of [700 / 1100, 2, 800 / 1000]) {
      const room = playerWorldRoomCamera(viewport, aspect);
      assert.ok(room.width >= viewport.width - 1e-8 && room.height >= viewport.height - 1e-8);
      assert.ok(Math.abs(room.width / room.height - aspect) < 1e-8);
      assert.ok(Math.abs(room.pan.x + room.width / 2 - viewport.width / 2) < 1e-8);
      assert.ok(Math.abs(room.pan.y + room.height / 2 - viewport.height / 2) < 1e-8);
      const start = playerWorldRoomCamera(viewport, aspect, { x: -10, y: -10 });
      const end = playerWorldRoomCamera(viewport, aspect, { x: 10, y: 10 });
      assert.deepEqual(start.pan, { x: 0, y: 0 });
      assert.ok(Math.abs(end.pan.x - (viewport.width - room.width)) < 1e-8);
      assert.ok(Math.abs(end.pan.y - (viewport.height - room.height)) < 1e-8);
    }
  }
});

test("the player default camera is slightly wider without exposing beyond the world", () => {
  for (const viewport of [{ width:390,height:844 }, { width:834,height:1194 }, {width:1194,height:834}]) {
    for (const level of [0,1,2,3,4]) {
      const {width,height}=viewport;
      const minimum=worldEditorMinZoom(width,height,level);
      const previous=worldEditorCameraGeometry(width,height,level,clampPlayerWorldZoom(1,minimum));
      const next=worldEditorCameraGeometry(width,height,level,clampPlayerWorldZoom(PLAYER_WORLD_INITIAL_ZOOM,minimum));
      assert.ok(next.sceneWidth>=width-1e-6 && next.sceneHeight>=height-1e-6);
      assert.ok(next.scale<=previous.scale+1e-8 && next.scale>=previous.scale*.9-1e-8);
      if (minimum<=PLAYER_WORLD_INITIAL_ZOOM) assert.ok(Math.abs(next.scale/previous.scale-.9)<1e-8);
    }
  }
});

test("the terrain tile window covers both edges of any backing-pixel raster", () => {
  for (const [x,y,width,height] of [[-100,-200,800,1700],[513,1025,512,512],[0,0,512,512],[723,593,1700,2436]]) {
    const tiles=parkTerrainRasterTileWindow(x,y,width,height);
    const tileSize=PARK_TERRAIN_TILE_PIXELS;
    assert.equal(new Set(tiles.map(tile=>tile.x+":"+tile.y)).size,tiles.length);
    for (const px of [x,x+width-1]) for (const py of [y,y+height-1]) {
      assert.equal(tiles.filter(t=>px>=t.x&&px<t.x+tileSize&&py>=t.y&&py<t.y+tileSize).length,1);
    }
    for(const t of tiles) assert.ok(t.x%tileSize===0&&t.y%tileSize===0);
  }
});

test("camera anchors move only across a spatial threshold or on zoom changes", () => {
  const anchor = { pan: {x: -200, y: -300}, zoom: 1 };
  assert.equal(playerWorldCameraNeedsCommit(anchor, { pan: {x: -200 + PLAYER_WORLD_CAMERA_COMMIT_DISTANCE - 1, y: -301}, zoom: 1 }), false);
  assert.equal(playerWorldCameraNeedsCommit(anchor, { pan: {x: -200, y: -300 - PLAYER_WORLD_CAMERA_COMMIT_DISTANCE}, zoom: 1 }), true);
  assert.equal(playerWorldCameraNeedsCommit(anchor, {...anchor, zoom: 1.01}), true);
  assert.ok(PLAYER_WORLD_CAMERA_PADDING > PLAYER_WORLD_CAMERA_COMMIT_DISTANCE);
});

test("published-world gestures keep one pending camera and joystick owner, with accessible button activation", () => {
  const page = readFileSync("client/src/pages/WorldScenePlayerPage.tsx", "utf8");
  const controller = readFileSync("client/src/hooks/usePetWalkController.ts", "utf8");
  assert.doesNotMatch(page, /pendingCamera|walkingPointer|touchStartPlacement|onTerrainClick/);
  assert.match(page, /const anchor = requestedCamera.current \?\? renderedCamera.current/);
  assert.match(page, /playerWorldCameraNeedsCommit\(anchor, next, viewport, false\)/);
  assert.match(page, /commitCamera\(latestCamera.current, source === "walk"\)/);
  assert.match(page, /if \(event.detail === 0\) activateLatest.current\(p\)/);
  assert.doesNotMatch(controller, /onSceneClick|targetRef|joyActiveRef/);
  assert.match(controller, /if \(pointerId !== activePointerIdRef.current\) return/);
  assert.match(controller, /if \(e.pointerId === activePointerIdRef.current\) stopMovement\(\)/);
});

test("actor stacking only changes when crossing actual scenery depth", () => {
  const depths = [5_000_000,5_000_300,5_000_800];
  assert.equal(playerWorldStableActorDepth(4_999_999,depths),4_999_999);
  assert.equal(playerWorldStableActorDepth(5_000_020,depths),5_000_001);
  assert.equal(playerWorldStableActorDepth(5_000_299,depths),5_000_001);
  assert.equal(playerWorldStableActorDepth(5_000_300,depths),5_000_301);
  assert.equal(playerWorldStableActorDepth(5_000_900,depths),5_000_801);
});

test("pinch previews share an exact affine transform until overscan runs out, then refresh at rest", () => {
  const viewport = { width: 390, height: 844 };
  const anchor = { pan: {x: -300, y: -600}, zoom: 1 };
  const midpoint = { x: 195, y: 422 };
  const zoomAround = (zoom: number) => ({
    zoom, pan: { x: midpoint.x - (midpoint.x - anchor.pan.x) * zoom,
      y: midpoint.y - (midpoint.y - anchor.pan.y) * zoom },
  });
  for (const zoom of [1.01, 1.2, 1.6, .9]) {
    const next = zoomAround(zoom);
    const {ratio,dx,dy} = playerWorldCameraPreview(anchor,next);
    assert.ok(Math.abs(midpoint.x*ratio+dx-midpoint.x)<1e-8);
    assert.ok(Math.abs(midpoint.y*ratio+dy-midpoint.y)<1e-8);
    assert.ok(Math.abs((-PLAYER_WORLD_CAMERA_PADDING)*ratio+dx-
      (-PLAYER_WORLD_CAMERA_PADDING+dx+PLAYER_WORLD_CAMERA_PADDING*(1-ratio)))<1e-8,
      "terrain wrapper and artwork use the same transform");
    assert.equal(playerWorldCameraPreviewCoversViewport(anchor,next,viewport),true);
    assert.equal(playerWorldCameraNeedsCommit(anchor,next,viewport,true),false);
    assert.equal(playerWorldCameraNeedsCommit(anchor,next,viewport,false),true,"settling restores full-resolution art");
  }
  const approachingEdge = zoomAround(.8);
  assert.equal(playerWorldCameraPreviewCoversViewport(anchor, approachingEdge, viewport), true);
  assert.equal(playerWorldCameraNeedsCommit(anchor, approachingEdge, viewport, true), true,
    "request the next raster while the current raster still covers the screen");
  const zoomOut = zoomAround(.65);
  assert.equal(playerWorldCameraPreviewCoversViewport(anchor,zoomOut,viewport),false);
  assert.equal(playerWorldCameraNeedsCommit(anchor,zoomOut,viewport,true),true,"zoom out refreshes before cache edges are exposed");
  const farPan = { ...anchor, zoom: 1.1, pan: {x: -1200,y:-600} };
  assert.equal(playerWorldCameraNeedsCommit(anchor,farPan,viewport,true),true);
  const pending = zoomAround(.8);
  assert.equal(playerWorldCameraNeedsCommit(pending,anchor,viewport,false),true,
    "finishing at the original zoom replaces an older pending zoom request");
});

test("published-world terrain keeps an exact same-scale raster during camera motion", () => {
  const terrain = readFileSync("client/src/components/PetParkTerrain.tsx", "utf8");
  assert.match(terrain, /if \(!view.cacheRasterTiles \|\| Math.abs\(ratio - 1\) >= .0001\) \{[\s\S]*?setTimeout/);
  assert.match(terrain, /!parkTerrainPreviewCoversViewport[\s\S]*?paint\(\)/);
});

test("world artwork queue batches equal URLs, prioritizes collision/interaction, cancels distant pending work and caps loads",async()=>{
  const queue=new WorldArtworkQueue(2),started:string[]=[];
  const settle=()=>new Promise<void>(r=>queueMicrotask(r));
  const add=(key:string,priority:number)=>queue.subscribe(key,()=>priority,source=>started.push(key+"="+source));
  const cancel=add("distant",9);
  add("static",5); add("building",0);add("building",1);add("barrier",2);add("next",4);
  cancel(); await settle();
  assert.deepEqual(started,["building=building","building=building","barrier=barrier"]);
  queue.finish("building","building-original");await settle();
  assert.equal(started.at(-1),"next=next");
  add("building",0); assert.equal(started.at(-1),"building=building-original","revisited media uses the cached source");
  queue.finish("barrier","barrier");await settle();
  assert.equal(started.at(-1),"static=static");
  assert.ok(!started.some(v=>v.startsWith("distant")));
});

test("world placement index keeps rotated edges/effects/quest mounts while skipping distant ordinary artwork",()=>{
  const make=(id:string,xPct:number,yPct:number,extra:Partial<WorldScenePlacement>={})=>({id,xPct,yPct,size:100,rotation:0,kind:"decor",decorEffects:[],...extra} as WorldScenePlacement);
  const placements=[make("near",.5,.5),make("far",.95,.95),make("rotated",.61,.5,{rotation:45,size:250}),
    make("glow",.71,.5,{size:240,kind:"effect"}),make("quest",.99,.99,{legacyLocationId:"legacy"}),make("npc",.01,.01,{kind:"npc"})];
  const index=playerWorldPlacementIndex(placements,{width:1000,height:1000});
  assert.deepEqual(index({left:475,top:475,right:550,bottom:550}).map(p=>p.id),["near","rotated","glow","quest","npc"]);
});

test("warm terrain tiles are outside the displayed raster and lead camera travel",()=>{
  const visible=parkTerrainRasterTileWindow(100,100,900,900);
  const forward=parkTerrainWarmTileWindow(100,100,900,900,1,0);
  const back=parkTerrainWarmTileWindow(100,100,900,900,-1,0);
  assert.ok(forward.every(p=>!visible.some(t=>t.x===p.x&&t.y===p.y)));
  assert.equal(forward[0].x,1024);
  assert.equal(back[0].x,-512);
});


test("world artwork queue lowers new fetch concurrency during a press, then resumes",async()=>{
  const queue=new WorldArtworkQueue(),starts:string[]=[];
  const settle=()=>new Promise<void>(r=>queueMicrotask(r));
  queue.setInputActive(true);
  for(let i=0;i<5;i++)queue.subscribe(String(i),()=>i,source=>starts.push(source));
  await settle();
  assert.deepEqual(starts,["0","1"]);
  queue.finish("0","0");await settle();
  assert.deepEqual(starts,["0","1","2"]);
  queue.setInputActive(false);await settle();
  assert.deepEqual(starts,["0","1","2","3","4"]);
});


test("published outdoor decor roam reads only placed assets and referenced creature metadata in at most two batches", async () => {
  const keys: unknown[][] = [];
  const scene = (kind: string, id: string) => ({revision: 1, areas: [{id:"area", x:0, y:0, width:1, height:1,
    creatures: [{id:"creature",kind,assetId:id,size:20,speed:1}]}]});
  const bird = {id:"bird",name:"Bird",aspect:1,revision:1,layers:[]};
  const insect = {id:"bug",name:"Bug",aspect:1,revision:1,layers:[]};
  const settings = new Map([
    ["scene-roam:decor-world:tree", JSON.stringify(scene("bird","bird"))],
    ["scene-roam:decor-world:another-tree", JSON.stringify(scene("bird","bird"))],
    ["scene-roam:decor-world:flower", JSON.stringify(scene("insect","bug"))],
    ["scene-roam:decor-world:empty", JSON.stringify({revision:2,areas:[]})],
    ["scene-roam:decor-world:unused", JSON.stringify(scene("bird","private"))],
    ["animated-bird:bird", JSON.stringify(bird)],
    ["animated-insect:bug", JSON.stringify(insect)],
    ["animated-bird:private", JSON.stringify({...bird,id:"private"})],
  ]);
  const mock = {select:()=>({from:()=>({where:async(query: Parameters<PgDialect["sqlToQuery"]>[0])=>{
    const params=new PgDialect().sqlToQuery(query).params;
    keys.push(params);
    return params.flatMap(key=>settings.has(String(key))?[{key,value:settings.get(String(key))!}]:[]);
  }})})} as unknown as typeof db;
  const placed=[...Array.from({length:240},()=>({kind:"decor",assetId:"tree"})),
    ...["another-tree","flower","empty","no-record"].map(assetId=>({kind:"decor",assetId})),
    {kind:"building",assetId:"unused"},{kind:"effect",assetId:null}];
  const result=await loadWorldDecorRoam(mock,placed);
  assert.deepEqual(keys,[
    ["tree","another-tree","flower","empty","no-record"].map(id=>"scene-roam:decor-world:"+id),
    ["animated-bird:bird","animated-insect:bug"],
  ]);
  assert.deepEqual([...result.keys()],["tree","another-tree","flower"]);
  assert.deepEqual(result.get("tree"),{...scene("bird","bird"),catalog:{"bird:bird":bird}});
  assert.deepEqual(result.get("another-tree"),result.get("tree"));
  assert.deepEqual(result.get("flower"),{...scene("insect","bug"),catalog:{"insect:bug":insect}});
  keys.length=0;
  assert.equal((await loadWorldDecorRoam(mock,[{kind:"decor",assetId:"empty"}])).size,0);
  assert.equal(keys.length,1,"empty roam records do not read the catalog");
  keys.length=0;
  assert.equal((await loadWorldDecorRoam(mock,[{kind:"building",assetId:"unused"}])).size,0);
  assert.equal(keys.length,0,"no placed decor means no additional database work");
});

test("player speculative terrain work never evicts previously rendered tiles", () => {
  const terrain = readFileSync("client/src/components/PetParkTerrain.tsx", "utf8");
  const warm = terrain.slice(terrain.indexOf("const warmAdjacent ="), terrain.indexOf("const paint = () =>", terrain.indexOf("const warmAdjacent =")));
  assert.match(warm, /Math.min\(4,PARK_TERRAIN_TILE_LIMIT-visible.length\)/);
  assert.match(warm, /if\(cache.tiles.size>=PARK_TERRAIN_TILE_LIMIT\)return/);
  assert.doesNotMatch(warm, /cache.tiles.delete|discarded.width/);
});

test("welcome movement skips companion history while normal exploration keeps it", () => {
  const page = readFileSync("client/src/pages/WorldScenePlayerPage.tsx", "utf8");
  assert.match(page, /welcomeActive \? \[\] : sampleWorldFollowerTrail/);
  assert.match(page, /useWorldExplorationCombat\(worldId,userId,visitId,!!sceneContent&&!scene.isError,!welcomeActive,eventLive\)/);
});

test("a delayed camera anchor cannot freeze the scenery while the feet move", () => {
  const viewport = { width: 390, height: 844 };
  const rendered = { pan: { x: -300, y: -500 }, zoom: 1 };
  const pending = { pan: { x: -396, y: -500 }, zoom: 1 };
  const next = { pan: { x: -430, y: -500 }, zoom: 1 };
  assert.equal(playerWorldCameraNeedsCommit(pending, next, viewport), false);
  assert.equal(playerWorldCameraPreviewCoversViewport(rendered, next, viewport), false);
  const page = readFileSync("client/src/pages/WorldScenePlayerPage.tsx", "utf8");
  assert.match(page, /walking && !playerWorldCameraPreviewCoversViewport\(renderedCamera.current, next, viewport\)[\s\S]*?flushSync\(\(\) => setPan\(next.pan\)\)/);
  const controller = readFileSync("client/src/hooks/usePetWalkController.ts", "utf8");
  assert.match(controller, /onPositionChange\?\.\(clamped, "walk"\)/);
  assert.match(controller, /onPositionChange\?\.\(safe, "reset"\)/);
});
