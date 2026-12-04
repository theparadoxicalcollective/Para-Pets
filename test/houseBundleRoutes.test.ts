import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { RequestHandler } from "express";
import { registerHouseBundleRoutes } from "../server/routes/houseBundle.routes";
import { gameSettings, houseBundles } from "../shared/schema";
import { homeTerrainSettingKey } from "../shared/homeBundleTerrain";
import { PgDialect } from "drizzle-orm/pg-core";

type Route = { method: string; path: string; handlers: RequestHandler[] };

class RouteRecorder {
  routes: Route[] = [];
  get(path: string, ...handlers: RequestHandler[]) {
    this.routes.push({ method: "GET", path, handlers });
    return this;
  }
  post(path: string, ...handlers: RequestHandler[]) {
    this.routes.push({ method: "POST", path, handlers });
    return this;
  }
  patch(path: string, ...handlers: RequestHandler[]) {
    this.routes.push({ method: "PATCH", path, handlers });
    return this;
  }
  delete(path: string, ...handlers: RequestHandler[]) {
    this.routes.push({ method: "DELETE", path, handlers });
    return this;
  }
}

const authenticated: RequestHandler = (_req, _res, next) => next();
const admin: RequestHandler = (_req, _res, next) => next();

function response() {
  const state: any = { statusCode: 200, body: undefined };
  return Object.assign(state, {
    status(code: number) {
      state.statusCode = code;
      return state;
    },
    json(body: unknown) {
      state.body = body;
      return state;
    },
  });
}

function route(app: RouteRecorder, method: string, path: string) {
  const found = app.routes.find(
    (candidate) => candidate.method === method && candidate.path === path,
  );
  assert.ok(found, `${method} ${path}`);
  return found;
}

async function call(
  app: RouteRecorder,
  method: string,
  path: string,
  req: any,
) {
  const res = response();
  await route(app, method, path).handlers.at(-1)!(req, res, (() => {}) as any);
  return res;
}

function setup(options: { activeBundleId?: string | null; ownsBundle?: boolean; lightingBuilding?: any; db?: any } = {}) {
  const app = new RouteRecorder();
  let activeBundleId = options.activeBundleId ?? null;
  const calls: any = {
    images: [],
    createdBundles: [],
    updatedBundles: [],
    updatedBuildings: [],
    createdBuildings: [],
    locationBundles: [],
    assignedBundles: [],
    unassignedBundles: [],
    storedScenes: [],
    activeChanges: [],
    lightingUpdates: [],
  };

  const storage: any = {
    getHouseBundles: async () => [],
    getUserHouseBundles: async () => [],
    getActiveBundleWithBuildings: async () => activeBundleId ? ({ id: activeBundleId, name: activeBundleId } as any) : null,
    hasUserHouseBundle: async () => options.ownsBundle ?? false,
    atomicDeductCoins: async () => true,
    grantUserHouseBundle: async () => ({ id: "owned" }),
    addCoins: async () => undefined,
    setActiveHouseBundle: async (userId: string, bundleId: string | null) => {
      calls.activeChanges.push([userId, bundleId]);
      activeBundleId = bundleId;
    },
    updateUserHouseLighting: async (userId: string, bundleId: string, patch: any) => {
      calls.lightingUpdates.push([userId, bundleId, patch]);
      return {
        outdoorMode: patch.outdoorMode ?? "auto",
        offInteriorEffectIds: patch.buildingId && patch.effectId && patch.off
          ? { [patch.buildingId]: [patch.effectId] }
          : {},
      };
    },
    createHouseBundle: async (data: any) => {
      calls.createdBundles.push(data);
      return { id: "bundle-1", ...data };
    },
    updateHouseBundle: async (id: string, data: any) => {
      calls.updatedBundles.push([id, data]);
      return { id, ...data };
    },
    deleteHouseBundle: async () => undefined,
    getAllUsers: async () => [],
    getHouseBundleBuildings: async () => [],
    createHouseBundleBuilding: async (data: any) => {
      calls.createdBuildings.push(data);
      return { id: "building-1", ...data };
    },
    updateHouseBundleBuilding: async (id: string, data: any) => {
      calls.updatedBuildings.push([id, data]);
      return { id, ...data };
    },
    deleteHouseBundleBuilding: async () => undefined,
    getHouseBundleBuilding: async () => options.lightingBuilding ?? null,
    getLocationHouseBundles: async (locationId: string) => {
      calls.locationBundles.push(locationId);
      return [
        { id: "stock-1", locationId, bundleId: "bundle-1", bundle: { id: "bundle-1", name: "Forest Home" } },
      ] as any;
    },
    addBundleToShop: async (locationId: string, bundleId: string) => {
      calls.assignedBundles.push([locationId, bundleId]);
      return { id: "stock-new", locationId, bundleId } as any;
    },
    removeBundleFromShop: async (locationId: string, bundleId: string) => {
      calls.unassignedBundles.push([locationId, bundleId]);
    },
  };

  const processWorldImage = async (data: string, maxSize: number, purpose?: "background") => {
    calls.images.push(purpose ? [data, maxSize, purpose] : [data, maxSize]);
    return `processed-${maxSize}`;
  };

  registerHouseBundleRoutes(app as any, {
    db: options.db ?? ({} as any),
    storage,
    isAuthenticated: authenticated,
    isAdmin: admin,
    processWorldImage,
    storeAllHomeScene: async (userId: string) => {
      calls.storedScenes.push(userId);
      return { returnedDecor: 1, returnedObjects: 1, returnedPets: 1 };
    },
    ensureIncludedItemsGranted: async () => undefined,
    applyIncludedItemTemplates: async () => undefined,
  });

  return { app, calls };
}

const expected = [
  "GET /api/house-bundles",
  "GET /api/users/:userId/house-bundles",
  "GET /api/users/:userId/active-house-bundle",
  "PATCH /api/house-bundles/:bundleId/player-lighting",
  "POST /api/house-bundles/:bundleId/purchase",
  "POST /api/house-bundles/:bundleId/activate",
  "POST /api/house-bundles/deactivate",
  "GET /api/admin/house-bundles",
  "POST /api/admin/house-bundles",
  "PATCH /api/admin/house-bundles/:id",
  "DELETE /api/admin/house-bundles/:id",
  // Terrain artwork endpoints are additive; only admins may paint or erase.
  "GET /api/house-bundles/:bundleId/terrain",
  "POST /api/admin/house-bundles/:bundleId/terrain-strokes",
  "POST /api/admin/house-bundles/:bundleId/terrain-erase",
  // Garden plot placement endpoints are additive; existing route order remains intact.
  "GET /api/house-bundles/:bundleId/garden-plots",
  "GET /api/admin/house-bundles/:bundleId/garden-plots",
  "POST /api/admin/house-bundles/:bundleId/garden-plots",
  "PATCH /api/admin/house-bundle-garden-plots/:id",
  "DELETE /api/admin/house-bundle-garden-plots/:id",
  "GET /api/admin/house-bundles/:bundleId/included-items",
  "POST /api/admin/house-bundles/:bundleId/included-items",
  "PATCH /api/admin/house-bundle-included-items/:id",
  "DELETE /api/admin/house-bundle-included-items/:id",
  "GET /api/admin/house-bundles/:bundleId/buildings",
  "POST /api/admin/house-bundles/:bundleId/buildings",
  "PATCH /api/admin/house-bundle-buildings/:id",
  "DELETE /api/admin/house-bundle-buildings/:id",
  "POST /api/admin/house-bundle-buildings/:id/duplicate",
  "GET /api/admin/location/:locationId/shop-bundles",
  "POST /api/admin/location/:locationId/assign-bundle/:bundleId",
  "DELETE /api/admin/location/:locationId/unassign-bundle/:bundleId",
  "GET /api/locations/:locationId/shop-bundles",
];

test("house bundle routes register once in the existing order and preserve auth boundaries", () => {
  const { app } = setup();

  assert.deepEqual(
    app.routes.map(({ method, path }) => `${method} ${path}`),
    expected,
  );
  assert.equal(new Set(expected).size, expected.length);

  for (const registered of app.routes) {
    if (registered.path.startsWith("/api/admin/")) {
      assert.equal(registered.handlers[0], admin);
    } else if (registered.path === "/api/locations/:locationId/shop-bundles") {
      assert.equal(registered.handlers[0], authenticated);
    } else {
      assert.equal(registered.handlers.length, 1);
    }
  }
});

test("Home terrain routes persist bundle-scoped artwork and erase only the selected material", async () => {
  const settings = new Map<string, string>();
  const bundles = new Set(["bundle-1", "bundle-2"]);
  let transactions = 0;
  let locks = 0;
  const dialect = new PgDialect();
  const db = {
    select() {
      return { from(table: unknown) {
        return { where(condition: Parameters<typeof dialect.sqlToQuery>[0]) {
          const [key] = dialect.sqlToQuery(condition).params as string[];
          if (table === houseBundles) return { for: async (mode: string) => {
            assert.equal(mode, "update");
            locks++;
            return bundles.has(key) ? [{ id: key }] : [];
          } };
          assert.equal(table, gameSettings);
          return Promise.resolve(settings.has(key) ? [{ value: settings.get(key) }] : []);
        } };
      } };
    },
    insert(table: unknown) {
      assert.equal(table, gameSettings);
      return { values(data: { key: string; value: string }) {
        return { onConflictDoUpdate: async (update: { target: unknown; set: { value: string } }) => {
          assert.equal(update.target, gameSettings.key);
          assert.equal(update.set.value, data.value);
          settings.set(data.key, data.value);
        } };
      } };
    },
    async transaction<T>(work: (tx: unknown) => Promise<T>): Promise<T> {
      transactions++;
      return work(db);
    },
  };
  const { app } = setup({ db });
  const read = (bundleId: string) => call(app, "GET", "/api/house-bundles/:bundleId/terrain", { params: { bundleId } });
  const paint = (bundleId: string, body: unknown, erase = false) => call(app, "POST",
    `/api/admin/house-bundles/:bundleId/${erase ? "terrain-erase" : "terrain-strokes"}`, { params: { bundleId }, body });
  const dirt = { type: "dirt_path_sand", size: 150, worldWidth: 800, points: [{ xPct: .5, yPct: .5 }] };
  const water = { ...dirt, type: "water_path_blue" };
  assert.deepEqual((await read("bundle-1")).body, []);
  assert.equal((await paint("bundle-1", { ...dirt, type: "garden_plot" })).statusCode, 400);
  assert.equal((await paint("bundle-1", { ...dirt, size: 0 }, true)).statusCode, 400);
  assert.equal(transactions, 0, "invalid strokes never enter the database transaction");
  assert.equal((await paint("unknown", dirt)).statusCode, 404);
  assert.equal(settings.size, 0);
  const first = await paint("bundle-1", dirt);
  assert.equal(first.statusCode, 200);
  assert.equal(first.body.length, 1);
  assert.equal(first.body[0].effectType, dirt.type);
  assert.deepEqual((await paint("bundle-1", dirt)).body, first.body, "repeat paint is idempotent");
  const second = await paint("bundle-1", water);
  assert.equal(second.statusCode, 200);
  assert.equal(second.body.length, 2);
  assert.deepEqual((await read("bundle-1")).body, second.body);
  assert.deepEqual((await read("bundle-2")).body, [], "another bundle cannot inherit painted tiles");
  assert.deepEqual([...settings.keys()], [homeTerrainSettingKey("bundle-1")]);
  const erased = await paint("bundle-1", dirt, true);
  assert.equal(erased.statusCode, 200);
  assert.deepEqual(erased.body, second.body.filter((tile: { effectType: string }) => tile.effectType === water.type));
  assert.deepEqual((await read("bundle-1")).body, erased.body);
  assert.equal(locks, transactions, "each valid mutation locks the bundle before modifying its artwork");
});

test("player purchase route keeps its existing request-level authentication check", async () => {
  const { app } = setup();
  const res = await call(
    app,
    "POST",
    "/api/house-bundles/:bundleId/purchase",
    {
      isAuthenticated: () => false,
      params: { bundleId: "bundle-1" },
    },
  );

  assert.deepEqual(
    [res.statusCode, res.body],
    [401, { message: "Unauthorized" }],
  );
});

test("player lighting route keeps Home settings owner-scoped and validates overrides", async () => {
  const unauth = setup({ ownsBundle: true });
  const unauthRes = await call(unauth.app, "PATCH", "/api/house-bundles/:bundleId/player-lighting", {
    isAuthenticated: () => false,
    params: { bundleId: "bundle-1" },
    body: { outdoorMode: "night" },
  });
  assert.deepEqual([unauthRes.statusCode, unauthRes.body], [401, { message: "Unauthorized" }]);

  const notOwned = setup({ ownsBundle: false });
  const notOwnedRes = await call(notOwned.app, "PATCH", "/api/house-bundles/:bundleId/player-lighting", {
    isAuthenticated: () => true,
    user: { id: "player-1" },
    params: { bundleId: "bundle-1" },
    body: { outdoorMode: "night" },
  });
  assert.deepEqual([notOwnedRes.statusCode, notOwnedRes.body], [403, { message: "Bundle not owned" }]);

  const invalid = setup({ ownsBundle: true });
  const invalidRes = await call(invalid.app, "PATCH", "/api/house-bundles/:bundleId/player-lighting", {
    isAuthenticated: () => true,
    user: { id: "player-1" },
    params: { bundleId: "bundle-1" },
    body: { outdoorMode: "midnight" },
  });
  assert.deepEqual([invalidRes.statusCode, invalidRes.body], [400, { message: "outdoorMode must be auto, day, or night" }]);

  const valid = setup({ ownsBundle: true });
  const validRes = await call(valid.app, "PATCH", "/api/house-bundles/:bundleId/player-lighting", {
    isAuthenticated: () => true,
    user: { id: "player-1" },
    params: { bundleId: "bundle-1" },
    body: { outdoorMode: "night" },
  });
  assert.equal(validRes.statusCode, 200);
  assert.deepEqual(valid.calls.lightingUpdates, [["player-1", "bundle-1", { outdoorMode: "night" }]]);
  assert.equal(validRes.body.playerLighting.outdoorMode, "night");
});

test("player interior light updates validate the exact saved building effect", async () => {
  const light = { id: "lamp-1", type: "warm_glow", x: 0.5, y: 0.5, size: 18 };
  const valid = setup({
    ownsBundle: true,
    lightingBuilding: { id: "building-1", bundleId: "bundle-1", interiorEffects: [light] },
  });
  const res = await call(valid.app, "PATCH", "/api/house-bundles/:bundleId/player-lighting", {
    isAuthenticated: () => true,
    user: { id: "player-1" },
    params: { bundleId: "bundle-1" },
    body: { buildingId: "building-1", effectId: "lamp-1", off: true },
  });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(valid.calls.lightingUpdates, [[
    "player-1",
    "bundle-1",
    { buildingId: "building-1", effectId: "lamp-1", off: true },
  ]]);
  assert.deepEqual(res.body.playerLighting.offInteriorEffectIds, { "building-1": ["lamp-1"] });

  const wrongBuilding = setup({
    ownsBundle: true,
    lightingBuilding: { id: "building-1", bundleId: "other-bundle", interiorEffects: [light] },
  });
  const wrongRes = await call(wrongBuilding.app, "PATCH", "/api/house-bundles/:bundleId/player-lighting", {
    isAuthenticated: () => true,
    user: { id: "player-1" },
    params: { bundleId: "bundle-1" },
    body: { buildingId: "building-1", effectId: "lamp-1", off: true },
  });
  assert.deepEqual([wrongRes.statusCode, wrongRes.body], [404, { message: "Building not found" }]);

  const nonLight = setup({
    ownsBundle: true,
    lightingBuilding: {
      id: "building-1",
      bundleId: "bundle-1",
      interiorEffects: [{ id: "mist-1", type: "soft_mist", x: 0.5, y: 0.5, size: 18 }],
    },
  });
  const nonLightRes = await call(nonLight.app, "PATCH", "/api/house-bundles/:bundleId/player-lighting", {
    isAuthenticated: () => true,
    user: { id: "player-1" },
    params: { bundleId: "bundle-1" },
    body: { buildingId: "building-1", effectId: "mist-1", off: true },
  });
  assert.deepEqual([nonLightRes.statusCode, nonLightRes.body], [404, { message: "Light effect not found" }]);
});

test("switching Home Bundles stores the old scene before activating the new bundle", async () => {
  const { app, calls } = setup({ activeBundleId: "old-home", ownsBundle: true });
  const res = await call(app, "POST", "/api/house-bundles/:bundleId/activate", {
    isAuthenticated: () => true,
    user: { id: "owner" },
    params: { bundleId: "new-home" },
  });

  assert.deepEqual(calls.storedScenes, ["owner"]);
  assert.deepEqual(calls.activeChanges, [["owner", "new-home"]]);
  assert.equal(res.body.id, "new-home");
});

test("re-activating the same Home Bundle preserves its current placements", async () => {
  const { app, calls } = setup({ activeBundleId: "same-home", ownsBundle: true });
  const res = await call(app, "POST", "/api/house-bundles/:bundleId/activate", {
    isAuthenticated: () => true,
    user: { id: "owner" },
    params: { bundleId: "same-home" },
  });

  assert.deepEqual(calls.storedScenes, []);
  assert.deepEqual(calls.activeChanges, [["owner", "same-home"]]);
  assert.equal(res.body.id, "same-home");
});

test("deactivating a Home Bundle stores all placements before clearing the active bundle", async () => {
  const { app, calls } = setup({ activeBundleId: "old-home" });
  const res = await call(app, "POST", "/api/house-bundles/deactivate", {
    isAuthenticated: () => true,
    user: { id: "owner" },
  });

  assert.deepEqual(calls.storedScenes, ["owner"]);
  assert.deepEqual(calls.activeChanges, [["owner", null]]);
  assert.deepEqual(res.body, { ok: true });
});

test("house bundle shop stock keeps admin mutations and authenticated player listing", async () => {
  const { app, calls } = setup();

  const adminList = await call(
    app,
    "GET",
    "/api/admin/location/:locationId/shop-bundles",
    { params: { locationId: "bayou-shop" } },
  );
  assert.equal(adminList.body[0].bundleId, "bundle-1");

  const assigned = await call(
    app,
    "POST",
    "/api/admin/location/:locationId/assign-bundle/:bundleId",
    { params: { locationId: "bayou-shop", bundleId: "bundle-2" } },
  );
  assert.equal(assigned.body.bundleId, "bundle-2");

  const playerList = await call(
    app,
    "GET",
    "/api/locations/:locationId/shop-bundles",
    { params: { locationId: "bayou-shop" } },
  );
  assert.deepEqual(playerList.body, [{ id: "bundle-1", name: "Forest Home" }]);

  await call(
    app,
    "DELETE",
    "/api/admin/location/:locationId/unassign-bundle/:bundleId",
    { params: { locationId: "bayou-shop", bundleId: "bundle-2" } },
  );

  assert.deepEqual(calls.locationBundles, ["bayou-shop", "bayou-shop"]);
  assert.deepEqual(calls.assignedBundles, [["bayou-shop", "bundle-2"]]);
  assert.deepEqual(calls.unassignedBundles, [["bayou-shop", "bundle-2"]]);
});

test("admin bundle creation requests high-detail scenery without changing shop thumbnails", async () => {
  const { app, calls } = setup();
  const res = await call(app, "POST", "/api/admin/house-bundles", {
    body: {
      name: "Autumn Cottage",
      price: 1500,
      shopImageData: "shop-data",
      bgImageData: "bg-data",
    },
  });

  assert.deepEqual(calls.images, [
    ["shop-data", 1000],
    ["bg-data", 3000, "background"],
  ]);
  assert.deepEqual(calls.createdBundles, [
    {
      name: "Autumn Cottage",
      price: 1500,
      shopImageUrl: "processed-1000",
      bgImageUrl: "processed-3000",
      maxOutdoorPets: 6,
      maxOutdoorDecor: 8,
    },
  ]);
  assert.equal(res.statusCode, 201);
});

test("bundle outdoor effects sanitize coordinates and preserve Sleep Square interaction regions", async () => {
  const { app, calls } = setup();

  const res = await call(app, "PATCH", "/api/admin/house-bundles/:id", {
    params: { id: "bundle-1" },
    body: {
      exteriorEffects: [
        { id: "fire", type: "fire", x: -1, y: 2, size: 90 },
        { id: "sleep", type: "sleep", x: 0.5, y: 0.5, size: 18 },
        { id: "mist", type: "soft_mist", x: 0.4, y: 0.6, size: 20 },
      ],
    },
  });

  assert.equal(res.statusCode, 200);
  assert.deepEqual(calls.updatedBundles, [[
    "bundle-1",
    {
      exteriorEffects: [
        { id: "fire", type: "fire", x: 0, y: 1, size: 40 },
        { id: "sleep", type: "sleep", x: 0.5, y: 0.5, size: 18 },
        { id: "mist", type: "soft_mist", x: 0.4, y: 0.6, size: 20 },
      ],
    },
  ]]);

  const invalid = await call(app, "PATCH", "/api/admin/house-bundles/:id", {
    params: { id: "bundle-1" },
    body: { exteriorEffects: "mist" },
  });
  assert.deepEqual([invalid.statusCode, invalid.body], [400, { message: "exteriorEffects must be an array" }]);
  assert.equal(calls.updatedBundles.length, 1);
});

test("bundle limits and building/mailbox types preserve the requested admin contract", async () => {
  const { app, calls } = setup();

  const created = await call(app, "POST", "/api/admin/house-bundles/:bundleId/buildings", {
    params: { bundleId: "bundle-1" },
    body: { name: "Cottage", imageData: "building-image", buildingType: "building", size: "large" },
  });
  assert.equal(created.statusCode, 201);
  assert.deepEqual(calls.createdBuildings[0], {
    bundleId: "bundle-1",
    name: "Cottage",
    imageUrl: "processed-1000",
    buildingType: "building",
    size: "large",
  });

  const mailbox = await call(app, "POST", "/api/admin/house-bundles/:bundleId/buildings", {
    params: { bundleId: "bundle-1" },
    body: { name: "Forest Post", imageData: "mailbox-image", buildingType: "mailbox", size: "small" },
  });
  assert.equal(mailbox.statusCode, 201);
  assert.deepEqual(calls.createdBuildings[1], {
    bundleId: "bundle-1",
    name: "Forest Post",
    imageUrl: "processed-1000",
    buildingType: "mailbox",
  });

  const invalid = await call(app, "POST", "/api/admin/house-bundles/:bundleId/buildings", {
    params: { bundleId: "bundle-1" },
    body: { name: "Bad", imageData: "bad", buildingType: "building", size: "giant" },
  });
  assert.deepEqual([invalid.statusCode, invalid.body], [400, { message: "size must be small, medium, or large" }]);

  const invalidType = await call(app, "POST", "/api/admin/house-bundles/:bundleId/buildings", {
    params: { bundleId: "bundle-1" },
    body: { name: "Bad Type", imageData: "bad", buildingType: "shed" },
  });
  assert.deepEqual([invalidType.statusCode, invalidType.body], [400, { message: "buildingType must be building or mailbox" }]);
});

test("building editing keeps current size and placement clamps", async () => {
  const { app, calls } = setup();
  await call(app, "PATCH", "/api/admin/house-bundle-buildings/:id", {
    params: { id: "building-1" },
    body: {
      width: 999,
      leaveButtonX: -2,
      leaveButtonY: 3,
      maxPets: -5,
      imageData: "outside",
      interiorImageData: "inside",
    },
  });

  assert.deepEqual(calls.images, [
    ["outside", 1000],
    ["inside", 2000, "background"],
  ]);
  assert.deepEqual(calls.updatedBuildings, [
    [
      "building-1",
      {
        width: 600,
        imageUrl: "processed-1000",
        interiorImageUrl: "processed-2000",
        leaveButtonX: 0,
        leaveButtonY: 1,
        maxPets: 0,
      },
    ],
  ]);
});

test("building interior effects are clamped and invalid effect entries are dropped", async () => {
  const { app, calls } = setup();
  const res = await call(app, "PATCH", "/api/admin/house-bundle-buildings/:id", {
    params: { id: "building-1" },
    body: {
      interiorEffects: [
        { id: "fire-1", type: "fire", x: -2, y: 3, size: 90 },
        { id: "bad", type: "lightning", x: 0.5, y: 0.5, size: 10 },
        { id: "glow-1", type: "warm_glow", x: 0.4, y: 0.6, size: 2 },
      ],
    },
  });

  assert.equal(res.statusCode, 200);
  assert.deepEqual(calls.updatedBuildings, [
    [
      "building-1",
      {
        interiorEffects: [
          { id: "fire-1", type: "fire", x: 0, y: 1, size: 40 },
          { id: "glow-1", type: "warm_glow", x: 0.4, y: 0.6, size: 4 },
        ],
      },
    ],
  ]);
});

test("building interior effects reject non-array payloads", async () => {
  const { app, calls } = setup();
  const res = await call(app, "PATCH", "/api/admin/house-bundle-buildings/:id", {
    params: { id: "building-1" },
    body: { interiorEffects: "fire" },
  });

  assert.deepEqual([res.statusCode, res.body], [400, { message: "interiorEffects must be an array" }]);
  assert.deepEqual(calls.updatedBuildings, []);
});

test("legacy route registry only registers the extracted house bundle module", () => {
  const root = readFileSync("server/routes.ts", "utf8");

  assert.equal(
    (root.match(/registerHouseBundleRoutes\(app,/g) ?? []).length,
    1,
  );

  for (const entry of expected) {
    const path = entry.slice(entry.indexOf(" ") + 1);
    assert.equal(root.includes(`"${path}"`), false, path);
  }
});
