import assert from "node:assert/strict";
import test from "node:test";
import {homeDecorSurfaceKey, readHomeDecorSurface, validHomeDecorName, validHomeDecorPrice} from "../shared/homeDecorCatalog";
import {decorDrawDepth, decorAllowsWalking} from "../shared/decorSurface";

test("Home Decor uses the same four traversal roles and safe defaults as worlds", () => {
  for (const value of ["barrier", "fence", "grass", "ground"]) assert.equal(readHomeDecorSurface(value), value);
  for (const value of [undefined, null, "water", "other"]) assert.equal(readHomeDecorSurface(value), "barrier");
  assert.equal(homeDecorSurfaceKey("item"), "home-decor-surface:item");
  assert.equal(decorDrawDepth({decorSurface:"ground"}, 6, 2), 2);
  assert.equal(decorDrawDepth({decorSurface:"fence"}, 6, 2), 6);
  assert.equal(decorAllowsWalking({decorSurface:"grass"}), true);
});

test("Home Decor pricing and naming reject blank names, invalid prices, and integer overflow", () => {
  assert.equal(validHomeDecorName(" Lantern "), true);
  assert.equal(validHomeDecorName("    "), false);
  assert.equal(validHomeDecorName("a".repeat(121)), false);
  for (const price of [0, 50, 2147483647]) assert.equal(validHomeDecorPrice(price), true);
  for (const price of [-1, 0.5, "10", null, Infinity, 2147483648]) assert.equal(validHomeDecorPrice(price), false);
});
