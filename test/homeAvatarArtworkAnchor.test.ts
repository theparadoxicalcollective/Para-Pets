import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { HOME_AVATAR_DEFAULT_ANCHOR, isHomeAvatarAnchor } from "../shared/homeAvatarAnchor";
import { homeAvatarAnchorFromViewport, homeAvatarLandmark, homeAvatarPosition } from "../client/src/lib/homeAvatarLayout";

const art = { width: 1024, height: 1536 };

test("Home artwork anchor is finite, normalized and cannot carry an invalid point", () => {
  assert.ok(isHomeAvatarAnchor(HOME_AVATAR_DEFAULT_ANCHOR));
  for (const invalid of [null, [], {}, { xPct: -1, yPct: .5 }, { xPct: .5, yPct: 1.01 },
    { xPct: NaN, yPct: .5 }, { xPct: .5, yPct: Infinity }, { xPct: "0.5", yPct: .5 }]) {
    assert.equal(isHomeAvatarAnchor(invalid), false);
  }
});

test("new artwork center and saved drag position project and round-trip on phone and tablet", () => {
  for (const [width, height] of [[320, 568], [390, 844], [834, 1194]]) {
    const backdrop = { left: 12, top: 5, width, height };
    const origin = homeAvatarLandmark(HOME_AVATAR_DEFAULT_ANCHOR, art, backdrop)!;
    assert.equal(origin.x, width / 2 + backdrop.left);
    const position = homeAvatarPosition(origin, backdrop);
    assert.ok(position.standingY != null && position.x != null);
    const next = homeAvatarAnchorFromViewport({ x: origin.x + 15, y: origin.y + 15 }, art, backdrop)!;
    const projected = homeAvatarLandmark(next, art, backdrop)!;
    assert.ok(Math.abs(projected.x - origin.x - 15) < .001);
    assert.ok(Math.abs(projected.y - origin.y - 15) < .001);
    const edge = homeAvatarAnchorFromViewport({x: -10000, y: 10000}, art, backdrop)!;
    assert.ok(isHomeAvatarAnchor(edge));
    const edgeDisplay = homeAvatarPosition(homeAvatarLandmark(edge, art, backdrop), backdrop);
    assert.ok(edgeDisplay.x! > 0 && edgeDisplay.standingY! <= height - 228 + .001);
  }
  assert.equal(homeAvatarAnchorFromViewport({ x: 0, y: 0 }, {width: 0, height: 0}, {left: 0, top: 0, width: 0, height: 0}), null);
});

test("one existing game setting persists the admin-only Home character anchor, separate from XP and pet placements", () => {
  const routes = readFileSync("server/routes/petPresentation.routes.ts", "utf8");
  const page = readFileSync("client/src/pages/HomePage.tsx", "utf8");
  assert.match(routes, /app\.get\(HOME_AVATAR_ANCHOR_ROUTE, requireAuthenticated/);
  assert.match(routes, /app\.put\(HOME_AVATAR_ADMIN_ANCHOR_ROUTE, requireAdmin/);
  assert.match(routes, /if \(!isHomeAvatarAnchor\(value\)\) return res\.status\(400\)/);
  assert.match(routes, /storage\.setGameSetting\(homeAvatarAnchorKey, JSON\.stringify\(anchor\)\)/);
  assert.match(page, /avatarLandmark=\{activePetGroundViewport\}/);
  assert.match(page, /landmark=\{activePetGroundViewport\}/);
  assert.match(page, /avatarXpLandmark=\{defaultAvatarLandmark\}/);
});

test("real presentation route requires a verified admin for writes and returns the same saved anchor to players", async (t) => {
  const { registerPetPresentationRoutes } = await import("../server/routes/petPresentation.routes");
  const { storage } = await import("../server/storage");
  const handlers = new Map<string, Function[]>();
  const app = {
    get: (path: string, ...calls: Function[]) => handlers.set(`GET ${path}`, calls),
    put: (path: string, ...calls: Function[]) => handlers.set(`PUT ${path}`, calls),
  };
  // Isolate persistent settings and account reads without a production database.
  let stored: string | null = null;
  let writes = 0;
  t.mock.method(storage, "getGameSetting", async (key: string) => {
    assert.equal(key, "home_avatar_artwork_anchor:main_page_01");
    return stored;
  });
  t.mock.method(storage, "setGameSetting", async (key: string, value: string) => {
    assert.equal(key, "home_avatar_artwork_anchor:main_page_01");
    stored = value; writes++;
  });
  t.mock.method(storage, "getUser", async (id: string) => ({
    id, isAdmin: id !== "player", emailVerified: id !== "unverified", isBanned: false,
  }));
  registerPetPresentationRoutes(app as never);
  async function request(method: "GET" | "PUT", id: string | null, body?: unknown) {
    const path = method === "GET" ? "/api/settings/home-avatar-anchor" : "/api/admin/settings/home-avatar-anchor";
    const calls = handlers.get(`${method} ${path}`)!;
    assert.ok(calls?.length === 2);
    const req = { isAuthenticated: () => id !== null, user: { id }, body };
    let status = 200;
    let payload: unknown;
    const res = {
      status: (code: number) => { status = code; return res; },
      json: (data: unknown) => { payload = data; return res; },
    };
    const dispatch = (index: number): Promise<unknown> => Promise.resolve(calls[index](req, res, () => dispatch(index + 1)));
    await dispatch(0);
    return { status, payload };
  }
  const anchor = { xPct: .54, yPct: .49 };
  assert.equal((await request("GET", null)).status, 401);
  assert.deepEqual(await request("GET", "player"), { status: 200, payload: { anchor: null } });
  for (const id of [null, "player", "unverified"]) {
    assert.equal((await request("PUT", id, { anchor })).status, id === null ? 401 : 403);
  }
  assert.equal((await request("PUT", "admin", { anchor: { xPct: 2, yPct: .5 } })).status, 400);
  assert.equal(writes, 0);
  assert.deepEqual(await request("PUT", "admin", { anchor: { ...anchor, extra: "ignored" } }), { status: 200, payload: { anchor } });
  assert.equal(writes, 1);
  assert.deepEqual(await request("GET", "player"), { status: 200, payload: { anchor } });
  stored = "not valid JSON";
  assert.deepEqual(await request("GET", "player"), { status: 200, payload: { anchor: null } });
});
