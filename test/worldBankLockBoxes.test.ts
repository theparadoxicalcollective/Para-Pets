import assert from "node:assert/strict";
import test from "node:test";
import { defaultLockBoxTiles, parseLockBoxTiles, lockBoxTileBounds, lockBoxCenter, translateLockBoxCorners, insetLockBoxCorners, validLockBoxNumber, LOCK_BOX_CAPACITY } from "../shared/worlds/worldBankLockBoxes";

test("every supported lock box count produces numbered, nonoverlapping convex targets", () => {
  for (let count = 1; count <= 100; count++) {
    const tiles = defaultLockBoxTiles(count);
    assert.deepEqual(parseLockBoxTiles(tiles, count), tiles);
    assert.equal(tiles.at(-1)?.number, count);
    for (const { corners } of tiles) {
      const bounds = lockBoxTileBounds(corners);
      assert.ok(bounds.width > 0 && bounds.height > 0);
      assert.ok(bounds.x >= 0 && bounds.y >= 0 && bounds.x + bounds.width <= 1.000001);
    }
  }
  assert.equal(LOCK_BOX_CAPACITY, 13);
  assert.equal(validLockBoxNumber(0), false);
  assert.equal(validLockBoxNumber("1"), false);
  assert.equal(validLockBoxNumber(101), false);
});
test("corner edits support perspective but reject duplicate numbers, overlaps, out-of-bounds and collapsed polygons", () => {
  const tiles = defaultLockBoxTiles(12);
  tiles[0].corners[1].x -= .02;
  tiles[0].corners[2].y -= .01;
  assert.ok(parseLockBoxTiles(tiles, 12));
  assert.equal(parseLockBoxTiles(tiles, 11), null);
  let bad = structuredClone(tiles); bad[0].number = 2;
  assert.equal(parseLockBoxTiles(bad, 12), null);
  bad = structuredClone(tiles); bad[0].corners[1].x = .4;
  assert.equal(parseLockBoxTiles(bad, 12), null);
  bad = structuredClone(tiles); bad[0].corners[1].x = -1;
  assert.equal(parseLockBoxTiles(bad, 12), null);
  bad = structuredClone(tiles); bad[0].corners[2] = { ...bad[0].corners[0] };
  assert.equal(parseLockBoxTiles(bad, 12), null);
});

test("numbered handles translate the entire polygon, preserve shape and stay inside the parent", () => {
  const tiles = defaultLockBoxTiles(12);
  tiles[0].corners[1].x -= .02; // authored perspective
  const original = tiles[0].corners, initialCenter = lockBoxCenter(original);
  const inset = insetLockBoxCorners(original);
  const center = lockBoxCenter(inset);
  assert.ok(Math.abs(center.x - initialCenter.x) < 1e-9 && Math.abs(center.y - initialCenter.y) < 1e-9);
  const spaced = tiles.map(t => ({ ...t, corners: insetLockBoxCorners(t.corners) }));
  assert.ok(parseLockBoxTiles(spaced, 12));
  const moved = translateLockBoxCorners(spaced[0].corners, .02, .02);
  for (let i = 0; i < 4; i++) {
    assert.ok(Math.abs(moved[i].x - spaced[0].corners[i].x - .02) < 1e-9);
    assert.ok(Math.abs(moved[i].y - spaced[0].corners[i].y - .02) < 1e-9);
  }
  spaced[0] = { number: 1, corners: moved };
  assert.ok(parseLockBoxTiles(spaced, 12));
  const clamped = translateLockBoxCorners(moved, -100, 100), bounds = lockBoxTileBounds(clamped);
  assert.equal(bounds.x, 0);
  assert.ok(Math.abs(bounds.y + bounds.height - 1) < 1e-9);
  assert.ok(Math.abs(bounds.width - lockBoxTileBounds(moved).width) < 1e-9);
  assert.ok(Math.abs(bounds.height - lockBoxTileBounds(moved).height) < 1e-9);
  assert.ok(parseLockBoxTiles([{ number: 1, corners: clamped }], 1));
});
