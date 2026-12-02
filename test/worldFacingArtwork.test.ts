import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_PLAYER_CHARACTER_TRANSFORMS, type PlayerCharacterPart } from "../shared/playerCharacter";
import type { AvatarClothingLayer } from "../client/src/lib/playerAvatarWardrobe";
import type { PlayerClothingSegment } from "../shared/playerCharacterClothing";
import { prepareWorldFacingArtwork, worldFacingArtworkPlan } from "../client/src/lib/worldFacingArtwork";

const head: PlayerCharacterPart = { ...DEFAULT_PLAYER_CHARACTER_TRANSFORMS.head, partType: "head", imageUrl: "/head-front", backImageUrl: "/head-back" };
const piece = (imageUrl: string, backImageUrl?: string): PlayerClothingSegment => ({
  partType: "head", imageUrl, backImageUrl, fit: DEFAULT_PLAYER_CHARACTER_TRANSFORMS.head,
  renderPlane: "with_part", canvasAligned: true,
});
const layer = (category: AvatarClothingLayer["category"], ...segments: PlayerClothingSegment[]): AvatarClothingLayer => ({ category, inventoryId: category, segments });

test("warm both directions, including rear-only body art and returning face/armor, but not unchanged sprites", () => {
  const torso: PlayerCharacterPart = { ...DEFAULT_PLAYER_CHARACTER_TRANSFORMS.top, partType: "top", imageUrl: null, backImageUrl: "/torso-back" };
  const foot: PlayerCharacterPart = { ...DEFAULT_PLAYER_CHARACTER_TRANSFORMS.left_foot, partType: "left_foot", imageUrl: "/shared-foot" };
  const plan = worldFacingArtworkPlan([head, torso, foot], [
    layer("accessories", piece("/head-front", "/armor-back"), piece("/armor-front", "/armor-back")),
    layer("face", piece("/face-front", "/never-rendered-face-back")),
    layer("hair", piece("/front-only-hair")),
    layer("top", piece("/shared-top")),
  ]);
  const byUrl = new Map(plan.map(job => [job.url, job.geometry]));
  assert.equal(plan.length, byUrl.size);
  assert.equal(byUrl.get("/head-front"), true);
  assert.equal(byUrl.get("/head-back"), true);
  for (const url of ["/torso-back", "/armor-back", "/armor-front", "/face-front", "/front-only-hair"]) assert.equal(byUrl.get(url), false);
  for (const url of ["/shared-top", "/shared-foot", "/never-rendered-face-back"]) assert.equal(byUrl.has(url), false);
});

test("decode work is bounded, waits for every alternative, and omits failed artwork", async () => {
  const plan = Array.from({ length: 7 }, (_, i) => ({ url: String(i), geometry: false }));
  let active = 0, peak = 0;
  const result = await prepareWorldFacingArtwork(plan, new AbortController().signal, async job => {
    peak = Math.max(peak, ++active);
    await new Promise(resolve => setTimeout(resolve, 2));
    active--;
    if (job.url === "2") throw new Error("missing image");
    return job.url === "3" ? null : job.url;
  });
  assert.equal(peak, 2);
  assert.deepEqual([...result.keys()].sort(), ["0", "1", "4", "5", "6"]);
});

test("an obsolete world/outfit cannot publish decoded artwork after cancellation", async () => {
  const controller = new AbortController();
  let loads = 0;
  const result = await prepareWorldFacingArtwork(Array.from({ length: 12 }, (_, i) => ({ url: String(i), geometry: false })), controller.signal, async job => {
    loads++;
    controller.abort();
    return job.url;
  });
  assert.equal(loads, 1);
  assert.equal(result.size, 0);
});
