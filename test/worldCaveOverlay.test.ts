import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { ELYSIAN_BAYOU_LOCATION_IDS, isRetiredBayouLocationId } from "../shared/worlds/elysianBayou";

test("retired Murk Cave and Clearing cannot open from legacy location links or battle routes", () => {
  const world = readFileSync("client/src/pages/WorldPage.tsx", "utf8");
  const routes = readFileSync("server/routes.ts", "utf8");
  const editor = readFileSync("server/routes/worldSceneContent.routes.ts", "utf8");
  assert.equal(existsSync("client/src/components/world/WorldCaveOverlay.tsx"), false);
  assert.doesNotMatch(world, /WorldCaveOverlay|showCaveEntry|cavePotionSlots/);
  assert.doesNotMatch(routes, /app\.(get|post)\("\/api\/cave\/|registerElysianClearingCombatRoutes\(app|registerClearingShopRoutes\(app/);
  assert.match(routes, /if \(isRetiredBayouLocationId\(locationId\)\) return res\.status\(410\)/);
  assert.match(editor, /pages\.filter\(page => !isRetiredBayouLocationId\(page.id\)\)/);
  assert.equal(isRetiredBayouLocationId(ELYSIAN_BAYOU_LOCATION_IDS.murkCave), true);
  assert.equal(isRetiredBayouLocationId(ELYSIAN_BAYOU_LOCATION_IDS.clearing), true);
  assert.equal(isRetiredBayouLocationId(ELYSIAN_BAYOU_LOCATION_IDS.bayousHeart), false);
});
