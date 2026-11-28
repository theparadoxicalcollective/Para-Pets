import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

for (const [name, file, dialogId] of [
  ["Janson", "JansonQuestOverlay", "janson-quest-dialog"],
  ["Lonelle", "LonelleQuestOverlay", "lonelle-quest-dialog"],
  ["Ginny", "GinnyQuestOverlay", "ginny-quest-dialog"],
] as const) {
  test(`${name} quest overlay owns pointer input above the world`, () => {
    const source = readFileSync(`client/src/components/${file}.tsx`, "utf8");
    assert.match(source, /pointerEvents: "auto"/);
    assert.match(source, /onPointerDown=\{event => event\.stopPropagation\(\)\}/);
    assert.ok(source.includes(`data-testid="${dialogId}"`));
    assert.match(source, /onClick=\{\(\) => setDialogOpen\(false\)\}/);
  });
}


// The new-world placement wrapper is intentionally pointer-events:none.
// Its legacy NPC portal buttons must opt back in, just like Ginny's.
test("legacy NPC quest and talk buttons remain tappable inside the noninteractive artwork mount", () => {
  for (const [file, marker] of [
    ["JansonQuestOverlay", 'data-testid="button-talk-janson"'],
    ["LonelleQuestOverlay", 'data-testid="button-talk-lonelle"'],
    ["GinnyQuestOverlay", 'data-testid="ginny-quest-marker"'],
    ["WorldNpcPlacementOverlay", 'data-testid={`button-talk-npc-'],
  ]) {
    const source = readFileSync(`client/src/components/${file}.tsx`, "utf8");
    const start = source.indexOf(marker);
    assert.ok(start > 0, file);
    const button = source.slice(start, source.indexOf("touchAction:", start) + 30);
    assert.match(button, /pointerEvents: "auto"/, file);
  }
});
