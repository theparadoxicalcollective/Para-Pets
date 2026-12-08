import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { domMutationsAffectTargets, domMutationsTouchNodes } from "../client/src/lib/observeDomTargets";
import { WorldWalkPerformance } from "../client/src/lib/worldWalkPerformance";
import { worldWalkArtworkPlan } from "../client/src/lib/worldFacingArtwork";
import { DEFAULT_PLAYER_CHARACTER_TRANSFORMS, type PlayerCharacterPart } from "../shared/playerCharacter";

const selector = '[data-testid="quest-log-content"]';
const node = (matches = false, nested = false) => ({
  nodeType: 1,
  matches: () => matches,
  querySelector: () => nested ? {} : null,
}) as unknown as Node;
const children = (addedNodes: Node[], removedNodes: Node[] = []) =>
  ({ type: "childList", addedNodes, removedNodes }) as unknown as MutationRecord;
const attribute = (attributeName: string) => ({ type: "attributes", attributeName }) as MutationRecord;

test("thousands of camera/gait writes and unrelated scenery mounts never refresh portal targets", () => {
  const movement = Array.from({ length: 1000 }, () => [
    attribute("style"), attribute("class"), children([node()], [node()]),
  ]).flat();
  assert.equal(domMutationsAffectTargets(movement, selector, ["data-testid"]), false);
  assert.equal(domMutationsAffectTargets([children([node(true)])], selector), true);
  assert.equal(domMutationsAffectTargets([children([], [node(false, true)])], selector), true);
  assert.equal(domMutationsAffectTargets([attribute("data-testid")], selector, ["data-testid"]), true);
});

test("HUD modal visibility ignores the moving camera and avatar in sibling subtrees", () => {
  const camera = { contains: () => false } as unknown as Node;
  const blocker = { contains: () => false } as unknown as Node;
  const parent = { contains: (candidate: Node) => candidate === blocker } as unknown as Node;
  const record = (target: Node) => ({ type: "attributes", attributeName: "style", target }) as MutationRecord;
  assert.equal(domMutationsTouchNodes([record(camera)], [blocker]), false);
  assert.equal(domMutationsTouchNodes([record(parent)], [blocker]), true);
  assert.equal(domMutationsTouchNodes([record(blocker)], [blocker]), true);
});

test("quest alignment is active-only and NPC portals no longer poll route or mount state", () => {
  const guide = readFileSync("client/src/components/GinnyQuestOverlay.tsx", "utf8");
  const main = readFileSync("client/src/main.tsx", "utf8");
  assert.doesNotMatch(guide, /attributeFilter: \["style", "class"\]/);
  assert.match(guide, /<GinnyGuideAlignmentFix key=\{target.label\}/);
  assert.doesNotMatch(main, /GinnyGuideAlignmentFix/);
  for (const name of ["WorldNpcPlacementOverlay", "NpcQuestAwareDialogueBridge"]) {
    const source = readFileSync("client/src/components/" + name + ".tsx", "utf8");
    assert.match(source, /useLocation\(\)/);
    assert.match(source, /observeDomTargets\(/);
    assert.doesNotMatch(source, /setInterval\(/);
  }
});

test("unchanged direct-image joints and immutable variants are both prepared before mounting", () => {
  const original = "/api/media/12345678-1234-1234-1234-123456789abc";
  const head: PlayerCharacterPart = { ...DEFAULT_PLAYER_CHARACTER_TRANSFORMS.head, partType:"head", imageUrl:"/direct-head" };
  const foot: PlayerCharacterPart = { ...DEFAULT_PLAYER_CHARACTER_TRANSFORMS.left_foot, partType:"left_foot", imageUrl:original, backImageUrl:"/rear-foot" };
  const { plan, variants } = worldWalkArtworkPlan([head, foot], []);
  assert.deepEqual(new Map(plan.map(job => [job.url, job.geometry])), new Map([
    [original, true], ["/rear-foot", true], ["/direct-head", true],
  ]));
  assert.equal(variants.size, 1);
  assert.equal(variants.get(original), original + "/world-v1/512");
  const rig = readFileSync("client/src/components/world/WorldWalkVisuals.tsx", "utf8");
  const renderer = readFileSync("client/src/components/PlayerCharacterRenderer.tsx", "utf8");
  assert.match(rig, /waitingForArtwork = artwork.plan.length > 0 && !ready/);
  assert.match(renderer, /if \(hasPreparedGeometry\(part\)\) continue/);
  assert.match(renderer, /onLoad=\{!hasPreparedGeometry\(part\)/);
});

test("opt-in walk diagnostics preserve longest pause location and separate JS timings", () => {
  const stats = new WorldWalkPerformance();
  stats.record({ frameMs: 0, callbackMs: 0, collisionMs: 0, position: { x: 0, y: 0 } });
  stats.record({ frameMs: 16, callbackMs: 3, collisionMs: 2, position: { x: .1, y: .2 } });
  stats.record({ frameMs: 80, callbackMs: 2, collisionMs: 28, position: { x: .3, y: .4 } });
  stats.record({ frameMs: 50, callbackMs: 9, collisionMs: 3, position: { x: .5, y: .6 } });
  assert.equal(stats.frames, 3);
  assert.equal(stats.over50, 1);
  assert.equal(stats.longest, 80);
  assert.deepEqual(stats.longestAt, { x: .3, y: .4 });
  assert.equal(stats.collisionMax, 28);
  assert.equal(stats.callbackMax, 9);
  assert.match(stats.summary(), /worst 80.0 ms at 30.0%, 40.0%/);
});
