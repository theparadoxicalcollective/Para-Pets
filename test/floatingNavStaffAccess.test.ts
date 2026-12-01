import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const navSource = readFileSync("client/src/components/FloatingNav.tsx", "utf8");

test("Pet House remains available and Pet Park is open in nav for all players", () => {
  assert.match(navSource, /label: "Pet Park"/);
  assert.match(navSource, /id: "pethouse",\s*label: "House"/);
  assert.match(navSource, /disabled=\{!isOpen\}/);
  assert.match(navSource, /if \(id === "pethouse"\) \{ setTimeout\(\(\) => navigate\("\/pet-house"\), NAV_DELAY\)/);
  assert.match(navSource, /if \(id === "keepers"\) \{[\s\S]*?openPetPark\(\)/);
  assert.doesNotMatch(navSource, /item\.id === "keepers" && !isStaff/);
});
