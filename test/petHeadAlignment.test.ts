import assert from "node:assert/strict";
import test from "node:test";
import { getHeadAlignmentParts, matchesHeadAlignmentSnapshot, headAlignmentSchema } from "../shared/petHeadAlignment";
import { suggestHeadAlignment } from "../client/src/lib/petHeadAlignment";

const part = (partType: string, posY = 0) => ({ id: partType, partType, posY, height: 1000 });
const parts = ["head", "eyes", "eyes_closed", "mouth", "mouth_closed", "back_hair", "head_wing_left", "body", "left_leg", "h2_head", "h2_eyes", "h2_neck", "h2_neck_back"].map(type => part(type));

test("head repair moves hidden face frames, hair and wings, not other heads, necks or body", () => {
  assert.deepEqual(getHeadAlignmentParts(parts, "head").map(p => p.id), ["head", "eyes", "eyes_closed", "mouth", "mouth_closed", "back_hair", "head_wing_left"]);
  assert.deepEqual(getHeadAlignmentParts(parts, "h2_head").map(p => p.id), ["h2_head", "h2_eyes"]);
  assert.deepEqual(getHeadAlignmentParts([...parts, { ...part("head"), id: "legacy-duplicate" }], "head"), []);
});

test("use visible bounds, not transparent 1000px image edges, for the snowman-like gap", () => {
  const headBounds = { top: 0, left: 0.32, width: 0.34, height: 0.28 };
  const bodyBounds = { top: 0.51, left: 0.28, width: 0.44, height: 0.36 };
  assert.equal(suggestHeadAlignment(part("head"), headBounds, part("body"), bodyBounds), 239);
  assert.equal(suggestHeadAlignment(part("head", 239), headBounds, part("body"), bodyBounds), null);
  assert.equal(suggestHeadAlignment({ ...part("head"), rotation: 10 }, headBounds, part("body"), bodyBounds), null);
});

test("snapshot rejects double application, partial groups and duplicate ids", () => {
  const group = getHeadAlignmentParts(parts, "head");
  const expected = group.map(({ id, posY }) => ({ id, posY }));
  assert.equal(matchesHeadAlignmentSnapshot(group, expected), true);
  assert.equal(matchesHeadAlignmentSnapshot(group.map(p => ({ ...p, posY: p.posY + 239 })), expected), false);
  assert.equal(matchesHeadAlignmentSnapshot(group, expected.slice(1)), false);
  assert.equal(matchesHeadAlignmentSnapshot(group, expected.map(() => expected[0])), false);
  assert.equal(headAlignmentSchema.safeParse({ form: "base", view: "front", head: "head", offsetY: 239, expected }).success, true);
  assert.equal(headAlignmentSchema.safeParse({ form: "base", view: "front", head: "body", offsetY: 239, expected }).success, false);
});

test("editor previews only the selected group and saves via the scoped atomic endpoint", async () => {
  const { readFileSync } = await import("node:fs");
  const editor = readFileSync("client/src/components/PetDatabasePanel.tsx", "utf8");
  const routes = readFileSync("server/routes.ts", "utf8");
  const runtime = readFileSync("client/src/components/PetAnimatorCore.tsx", "utf8");
  assert.match(editor, /part\.posY \+ \(alignmentIds\.has\(part\.id\) \? alignmentOffset : 0\)/);
  assert.match(editor, /expected: alignmentParts\.map/);
  assert.match(routes, /head-alignment", isAdmin/);
  assert.match(routes, /const updated = await db\.transaction\(async tx =>/);
  assert.match(routes, /matchesHeadAlignmentSnapshot\(group, expected\)/);
  assert.match(routes, /posY: sql`\$\{petTemplateParts\.posY\} \+ \$\{offsetY\}`/);
  assert.match(runtime, /topPct = \(part\.posY \/ CANVAS_SIZE\) \* 100/);
});
