import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { calculateStageLayout, usesDeviceGameplaySurface } from "../client/src/lib/stage";

test("retired Clearing bookmarks redirect to the native-viewport Bayou scene", () => {
  const app = readFileSync("client/src/App.tsx", "utf8");
  assert.match(app, /location === "\/explore\/elysian-bayou-clearing" && \(\s*<Redirect to=\{`\/world\/\$\{ELYSIAN_BAYOU_WORLD_ID\}`\} replace/);
  assert.equal(existsSync("client/src/pages/ElysianBayouClearingPage.tsx"), false);
  assert.equal(usesDeviceGameplaySurface("/world/swamp"), true);
  for (const [width, height] of [[390, 844], [834, 1194], [1440, 900]]) {
    const layout = calculateStageLayout(width, height, 0, 0, { viewportSurface: true });
    assert.equal(layout.coordinateOwner, "viewport");
    assert.equal(layout.designWidth, width);
    assert.equal(layout.designHeight, height);
    assert.equal(layout.scale, 1);
  }
});
