import assert from "node:assert/strict";
import test from "node:test";
import { defaultLockBoxTiles, parseLockBoxTiles, lockBoxTileBounds, validLockBoxNumber, LOCK_BOX_CAPACITY } from "../shared/worlds/worldBankLockBoxes";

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
