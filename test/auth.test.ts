import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { requireAdmin, requireAuthenticated } from "../server/auth";
import { storage } from "../server/storage";

function response() {
  const result = { statusCode: 200, body: undefined as unknown };
  return {
    result,
    status(code: number) { result.statusCode = code; return this; },
    json(body: unknown) { result.body = body; return this; },
  };
}

function request(user?: Record<string, unknown>) {
  return {
    user,
    isAuthenticated: () => Boolean(user),
    logout: (callback: () => void) => callback(),
  };
}

test("authentication middleware rejects anonymous requests and admits active players", async () => {
  const anonymousResponse = response();
  await requireAuthenticated(request() as any, anonymousResponse as any, (() => assert.fail("next must not run")) as any);
  assert.deepEqual(anonymousResponse.result, { statusCode: 401, body: { message: "Unauthorized" } });

  let nextCalls = 0;
  await requireAuthenticated(request({ id: "player", isBanned: false }) as any, response() as any, (() => { nextCalls++; }) as any);
  assert.equal(nextCalls, 1);
});

test("verified-admin middleware requires a current verified administrator", async () => {
  const originalGetUser = storage.getUser;
  try {
    (storage as any).getUser = async () => ({ id: "admin", isAdmin: true, emailVerified: false, isBanned: false });
    const denied = response();
    await requireAdmin(request({ id: "admin" }) as any, denied as any, (() => assert.fail("next must not run")) as any);
    assert.deepEqual(denied.result, { statusCode: 403, body: { message: "Verified administrator access required" } });

    const currentAdmin = { id: "admin", isAdmin: true, emailVerified: true, isBanned: false };
    (storage as any).getUser = async () => currentAdmin;
    const req = request({ id: "admin" });
    let nextCalls = 0;
    await requireAdmin(req as any, response() as any, (() => { nextCalls++; }) as any);
    assert.equal(nextCalls, 1);
    assert.equal(req.user, currentAdmin);
  } finally {
    (storage as any).getUser = originalGetUser;
  }
});

test("client role claims, stale session roles, moderators, and banned users cannot authorize admin work", async () => {
  const originalGetUser = storage.getUser;
  let calls = 0;
  try {
    for (const current of [
      undefined,
      { id: "player", isAdmin: false, isModerator: false, emailVerified: true },
      { id: "player", isAdmin: false, isModerator: true, emailVerified: true },
      { id: "player", isAdmin: true, emailVerified: false },
      { id: "player", isAdmin: true, emailVerified: true, isBanned: true },
    ]) {
      (storage as any).getUser = async (id: string) => {
        assert.equal(id, "player");
        calls++;
        return current;
      };
      const req = { ...request({ id: "player", isAdmin: true, emailVerified: true }),
        body: { id: "different-admin", isAdmin: true, isModerator: true } };
      const res = response();
      await requireAdmin(req as any, res as any, (() => assert.fail("privileged work must not run")) as any);
      assert.equal(res.result.statusCode, 403);
    }
    const anonymous = response();
    await requireAdmin({ ...request(), body: { isAdmin: true } } as any, anonymous as any,
      (() => assert.fail("anonymous privileged work must not run")) as any);
    assert.equal(anonymous.result.statusCode, 401);
    assert.equal(calls, 5);
  } finally {
    (storage as any).getUser = originalGetUser;
  }
});

test("account privilege changes and recovery links are wired to the verified-admin guard", () => {
  const routes = readFileSync("server/routes.ts", "utf8");
  assert.match(routes, /const isAdmin = requireAdmin;/);
  assert.match(routes, /app\.patch\("\/api\/admin\/moderator\/:userId", isAdmin,/);
  assert.match(routes, /app\.post\("\/api\/admin\/reset-password\/:userId", isAdmin,/);
  assert.match(routes, /app\.post\("\/api\/admin\/ban\/:userId", isAdmin,/);
  assert.match(routes, /app\.post\("\/api\/admin\/coins\/:userId", isAdmin,/);
  const role = routes.slice(routes.indexOf('app.patch("/api/admin/moderator/:userId"'),
    routes.indexOf('app.post("/api/admin/reset-password/:userId"'));
  assert.match(role, /if \(target.isAdmin\)/);
  assert.match(role, /storage.setModerator\(target.id, isModerator\)/);
  assert.doesNotMatch(role, /\.\.\.req.body/);
});
