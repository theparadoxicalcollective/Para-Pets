import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import type { RequestHandler } from "express";
import { requireAuthenticated } from "../server/auth";
import { registerVeridianWatcherQuoteRoutes } from "../server/routes/veridianWatcherQuote.routes";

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

  delete(path: string, ...handlers: RequestHandler[]) {
    this.routes.push({ method: "DELETE", path, handlers });
    return this;
  }
}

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

function setup(options: { fail?: "list" | "add" | "delete" } = {}) {
  const app = new RouteRecorder();
  const calls: any = { list: 0, add: [], delete: [] };

  registerVeridianWatcherQuoteRoutes(app as any, {
    isAuthenticated: requireAuthenticated,
    storage: {
      getVWQuotes: async () => {
        if (options.fail === "list") throw new Error("list failed");
        calls.list += 1;
        return [{ id: "q1", message: "Stay curious" }] as any;
      },
      addVWQuote: async (message: string, username: string) => {
        if (options.fail === "add") throw new Error("add failed");
        calls.add.push([message, username]);
        return { id: "q2", message } as any;
      },
      deleteVWQuote: async (id: string) => {
        if (options.fail === "delete") throw new Error("delete failed");
        calls.delete.push(id);
      },
    } as any,
  });

  return { app, calls };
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
  req: any = {},
) {
  const res = response();
  const handlers = route(app, method, path).handlers;
  const actual = { ...req, isAuthenticated: () => Boolean(req.user),
    logout: (callback: () => void) => callback() };
  let index = 0;
  const next = async () => {
    const handler = handlers[index++];
    if (handler) await handler(actual, res, next);
  };
  await next();
  return res;
}

test("Watcher quote routes preserve their three endpoints behind the active-session guard", () => {
  const { app } = setup();
  assert.deepEqual(
    app.routes.map(({ method, path }) => `${method} ${path}`),
    [
      "GET /api/admin/vw-quotes",
      "POST /api/admin/vw-quotes",
      "DELETE /api/admin/vw-quotes/:id",
    ],
  );
  for (const entry of app.routes) {
    assert.equal(entry.handlers.length, 2, entry.path);
    assert.equal(entry.handlers[0], requireAuthenticated);
  }
});

test("Watcher quote list remains available to admins and moderators only", async () => {
  for (const user of [
    undefined,
    { isAdmin: false, isModerator: false },
  ]) {
    const { app, calls } = setup();
    const res = await call(app, "GET", "/api/admin/vw-quotes", { user });
    assert.deepEqual(
      [res.statusCode, res.body],
      user ? [403, { message: "Forbidden" }] : [401, { message: "Unauthorized" }],
    );
    assert.equal(calls.list, 0);
  }

  for (const user of [
    { isAdmin: true, isModerator: false },
    { isAdmin: false, isModerator: true },
  ]) {
    const { app, calls } = setup();
    const res = await call(app, "GET", "/api/admin/vw-quotes", { user });
    assert.equal(calls.list, 1);
    assert.deepEqual(res.body, [{ id: "q1", message: "Stay curious" }]);
  }
});

test("Watcher quote creation preserves permission, validation, trimming, and username attribution", async () => {
  const { app, calls } = setup();

  const forbidden = await call(app, "POST", "/api/admin/vw-quotes", {
    user: { isAdmin: false, isModerator: false },
    body: { message: "Hello" },
  });
  assert.deepEqual(
    [forbidden.statusCode, forbidden.body],
    [403, { message: "Forbidden" }],
  );

  for (const message of ["", "   ", null]) {
    const invalid = await call(app, "POST", "/api/admin/vw-quotes", {
      user: { isModerator: true, username: "ModName" },
      body: { message },
    });
    assert.deepEqual(
      [invalid.statusCode, invalid.body],
      [400, { message: "Message is required" }],
    );
  }

  const ok = await call(app, "POST", "/api/admin/vw-quotes", {
    user: { isModerator: true, username: "ModName" },
    body: { message: "  Keep exploring  " },
  });
  assert.deepEqual(calls.add, [["Keep exploring", "ModName"]]);
  assert.deepEqual(ok.body, { id: "q2", message: "Keep exploring" });
});

test("Watcher quote deletion preserves moderator/admin permission and response", async () => {
  const { app, calls } = setup();

  const forbidden = await call(app, "DELETE", "/api/admin/vw-quotes/:id", {
    user: undefined,
    params: { id: "q1" },
  });
  assert.deepEqual(
    [forbidden.statusCode, forbidden.body],
    [401, { message: "Unauthorized" }],
  );

  const ok = await call(app, "DELETE", "/api/admin/vw-quotes/:id", {
    user: { isAdmin: true },
    params: { id: "q1" },
  });
  assert.deepEqual(calls.delete, ["q1"]);
  assert.deepEqual(ok.body, { ok: true });
});

test("Watcher quote storage errors keep their existing 500 response messages", async () => {
  const cases = [
    ["list", "GET", "/api/admin/vw-quotes", { user: { isAdmin: true } }, "list failed"],
    ["add", "POST", "/api/admin/vw-quotes", { user: { isModerator: true, username: "m" }, body: { message: "Hello" } }, "add failed"],
    ["delete", "DELETE", "/api/admin/vw-quotes/:id", { user: { isAdmin: true }, params: { id: "q1" } }, "delete failed"],
  ] as const;

  for (const [fail, method, path, req, message] of cases) {
    const { app } = setup({ fail });
    const res = await call(app, method, path, req);
    assert.deepEqual([res.statusCode, res.body], [500, { message }]);
  }
});

test("legacy route registry owns one Watcher quote registration boundary and no inline quote routes", () => {
  const root = fs.readFileSync("server/routes.ts", "utf8");
  assert.equal(
    (root.match(/registerVeridianWatcherQuoteRoutes\(app,/g) ?? []).length,
    1,
  );
  assert.equal(root.includes('app.get("/api/admin/vw-quotes"'), false);
  assert.equal(root.includes('app.post("/api/admin/vw-quotes"'), false);
  assert.equal(root.includes('app.delete("/api/admin/vw-quotes/:id"'), false);
  assert.match(
    root,
    /registerVeridianWatcherQuoteRoutes\(app, \{ storage, isAuthenticated \}\);[\s\S]*startVeridianWatcherBackgroundJobs\(\{ db, storage, postWatcherMessage \}\);/,
  );
});

test("banned moderators and dedicated player QA moderators cannot change global Watcher quotes", async () => {
  const oldEnv = { ...process.env };
  try {
    process.env.QA_MOD_ACCOUNT_ENABLED = "true";
    process.env.QA_MOD_USERNAME = "reserved_test";
    process.env.QA_MOD_EMAIL = "reserved-test@example.com";
    process.env.QA_MOD_PASSWORD = "test-password-no-real-credentials";
    const { app, calls } = setup();
    for (const user of [
      { id: "banned", username: "moderator", isModerator: true, isBanned: true },
      { id: "qa", username: "reserved_test", email: "reserved-test@example.com", isModerator: true, isAdmin: false, emailVerified: true, isBot: false },
    ]) {
      for (const [method, path] of [["GET", "/api/admin/vw-quotes"], ["POST", "/api/admin/vw-quotes"], ["DELETE", "/api/admin/vw-quotes/:id"]]) {
        const denied = await call(app, method, path, { user, body: { message: "not allowed" }, params: { id: "q1" } });
        assert.equal(denied.statusCode, 403);
      }
    }
    assert.deepEqual(calls, { list: 0, add: [], delete: [] });
  } finally {
    process.env = oldEnv;
  }
});
