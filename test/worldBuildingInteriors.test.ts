import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import type { db } from "../server/db";
import { resolvePlayerWorldShop, readPlayerWorldShopStock, playerWorldShopSells } from "../server/worldSceneShop";

const read = (path: string) => readFileSync(path, "utf8");
const buildingId = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const stocked = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const other = "cccccccc-cccc-cccc-cccc-cccccccccccc";

// Exercise the actual Drizzle predicates without needing a production
// connection. Each query consumes an explicitly supplied fixture result.
function fixtureStore(...results: unknown[][]) {
  const predicates: ReturnType<PgDialect["sqlToQuery"]>[] = [];
  const dialect = new PgDialect();
  const store = {
    async execute(predicate:SQL) {
      assert.ok(results.length,"unexpected query");
      predicates.push(dialect.sqlToQuery(predicate));
      return {rows:results.shift()};
    },
    select() {
      assert.ok(results.length, "unexpected query");
      const rows = results.shift();
      return {
        from() { return this; },
        leftJoin() { return this; },
        where(predicate: SQL) {
          predicates.push(dialect.sqlToQuery(predicate));
          return this;
        },
        limit() { return Promise.resolve(rows); },
        then(resolve: (value: unknown) => unknown) { return Promise.resolve(rows).then(resolve); },
      };
    },
  } as unknown as typeof db;
  return { store, predicates, results };
}

test("player room is a viewport-owned gameplay gesture surface with a standard exit and shop shelf", () => {
  const page = read("client/src/pages/WorldScenePlayerPage.tsx");
  assert.match(page, /activeBuilding && <div[\s\S]*?<ViewportModalPortal><div className="pointer-events-auto absolute inset-0/);
  assert.match(page, /data-testid="player-new-world-building" data-gameplay-touch-gesture="true"/);
  assert.match(page, /aria-label=\{room \? "Leave room" : "Leave building"\} data-ios-edge-control="true"[\s\S]*?onClick=\{onClose\}>\{room \? "Back" : "Leave"\}/);
  assert.match(page, /onClose=\{\(\) => \{ touchTapPending.current = true; if \(subRoom\) setSubRoomId\(null\); else setInside\(null\); \}\}/);
  assert.match(page, /observeHomeViewport\(node, measure, "artwork-scene"\)/);
  assert.match(page, /roomMoved\.current && event\.target instanceof Node/);
  assert.match(page, /target.contains\(document.elementFromPoint\(event.clientX, event.clientY\)\)/);
  assert.match(page, /onTouchAction\(\);[\s\S]*?target.click\(\)/);
  assert.match(page, /onTouchAction=\{\(\) => \{ touchTapPending.current = true; \}\}/);
  assert.match(page, /!event\.currentTarget\.contains\(event\.target\)\) return;/);
  assert.match(page, /ready && building\.isShop && <PlayerPetParkShopShelf/);
  assert.match(page, /itemIds=\{building\.shopItemIds\} placements=\{building\.shopItemPlacements\}/);
  assert.match(page, /imageWidth=\{width\} imageHeight=\{height\}/);
  const shelf = read("client/src/components/PetParkShopShelf.player.tsx");
  assert.match(shelf, /\/api\/shop\/world-scene\/buy\//);
  assert.match(shelf, /worldShop \? \{ buildingId, quantity, worldId: worldShop\.worldId \}/);
  assert.match(shelf, /worldShop\?\.name \?\? "Pet Park Shop"/);
  assert.doesNotMatch(shelf, /\/api\/admin\/|canEditPark|selectedEdit|showPicker|safeSetPointerCapture/);
  assert.doesNotMatch(page, /from "@\/components\/PetParkShopShelf"/);
  const editor = read("client/src/components/PetParkShopShelf.tsx");
  assert.match(editor, /canEditPark && !props.worldShop[\s\S]*?<EditablePetParkShopShelf[\s\S]*?: <PlayerPetParkShopShelf/);
});

test("world shop stock is constrained to a real enterable shop in the requested unlocked world", async () => {
  const invalid = fixtureStore();
  assert.deepEqual(await resolvePlayerWorldShop(invalid.store, "not-a-world", buildingId), {
    ok: false, status: 400, message: "Choose a world shop",
  });
  const locked = fixtureStore([{ value: "true" }]);
  assert.deepEqual(await resolvePlayerWorldShop(locked.store, "swamp", buildingId, { isModerator: true }), {
    ok: false, status: 403, message: "Coming Soon",
  });
  assert.equal(locked.results.length, 0);
  const missing = fixtureStore([{ value: "false" }], []);
  assert.equal((await resolvePlayerWorldShop(missing.store, "swamp", buildingId)).ok, false);
  const [lock, building] = missing.predicates;
  assert.deepEqual(lock.params, ["world-locked:swamp"]);
  for (const column of ["id", "world_id", "kind", "is_shop"])
    assert.ok(building.sql.includes(`"world_scene_placements"."${column}"`), building.sql);
  assert.deepEqual(building.params, [buildingId, "swamp", "building", true]);
  const noRoom = fixtureStore([{ ids: [stocked], interior: null, linkedInterior: null }]);
  assert.equal((await resolvePlayerWorldShop(noRoom.store, "swamp", buildingId, { isAdmin: true })).ok, false);
  const accessible = fixtureStore([{ value: "false" }], [{ ids: [stocked], interior: "/room.png", linkedInterior: null }]);
  assert.deepEqual(await resolvePlayerWorldShop(accessible.store, "swamp", buildingId), { ok: true, ids: [stocked] });
  const fallback = fixtureStore([{ ids: [], interior: null, linkedInterior: "/legacy.png" }]);
  assert.deepEqual(await resolvePlayerWorldShop(fallback.store, "swamp", buildingId, { isAdmin: true }), { ok: true, ids: [] });
});

test("only stocked, permitted merchandise is returned or sold; the existing atomic checkout remains in use", async () => {
  const noQuery = fixtureStore();
  assert.equal(await playerWorldShopSells(noQuery.store, [stocked], other), false);
  assert.deepEqual(await readPlayerWorldShopStock(noQuery.store, []), []);
  const eligible = fixtureStore([{ id: stocked, name: "Potion", price: 25 }]);
  assert.deepEqual(await readPlayerWorldShopStock(eligible.store, [other, stocked]), [{ id: stocked, name: "Potion", price: 25 }]);
  const query = eligible.predicates[0];
  assert.ok(query.params.includes(stocked));
  assert.ok(query.params.includes(other));
  assert.ok(query.params.includes("potion"));
  assert.ok(!query.params.includes("garden_fruit"));
  assert.ok(query.sql.includes('"shop_items"."price" >= '));
  const forbidden = fixtureStore([]);
  assert.equal(await playerWorldShopSells(forbidden.store, [stocked], stocked), false);
  const sellable = fixtureStore([{ id: stocked }]);
  assert.equal(await playerWorldShopSells(sellable.store, [stocked], stocked), true);
  const publication = read("server/routes/worldScenePublication.routes.ts");
  assert.match(publication, /\/api\/worlds\/:worldId\/buildings\/:buildingId\/shop-items", isAuthenticated/);
  assert.match(publication, /resolvePlayerWorldShop\(db, req.params.worldId, req.params.buildingId/);
  const routes = read("server/routes.ts");
  assert.match(routes, /req.params.worldId === "world-scene"[\s\S]*?resolvePlayerWorldShop\(db, req.body\?\.worldId, req.body\?\.buildingId, user\)[\s\S]*?playerWorldShopSells\(db, shop.ids, itemId\)[\s\S]*?purchaseInventoryItem\(/);
  assert.match(routes, /req.params.worldId !== "pet-park" && req.params.worldId !== "world-scene"/);
});
