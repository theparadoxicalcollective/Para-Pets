import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(resolve(here, "../client/src/components/GinnyGuideAlignmentFix.tsx"), "utf8");

test("Ginny alignment follows dynamic targets instead of retired Closet controls", () => {
  assert.doesNotMatch(source, /Open The Closet|restoreClosetStep/);
  assert.match(source, /rectOf\(highlight\)/);
  assert.match(source, /calculateGinnyGuidePlacement/);
});
