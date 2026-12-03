import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { isJansonNpc, isRetiredWorldNpc } from "../shared/worlds/worldNpcNames";
import { getNpcQuestAssociations } from "../client/src/lib/npcMetadata";
import { isRetiredQuestScarf } from "../shared/costumeFeature";

test("retired beginning tutorial, Lonelle's old quest and Beau NPC are not mounted or registered", () => {
  const root = readFileSync("client/src/RootEntry.tsx", "utf8");
  const main = readFileSync("client/src/main.tsx", "utf8");
  const startup = readFileSync("server/startup/runStartup.ts", "utf8");
  assert.doesNotMatch(root, /LonelleQuestOverlay|BeginJourneyOverlay|NpcQuestDiscoveryGuide/);
  assert.doesNotMatch(main, /BeauPrizeWheelBridge/);
  assert.doesNotMatch(startup, /registerLonelleQuestRoutes|ensureLonelleReward/);
  assert.equal(existsSync("server/routes/lonelleQuest.routes.ts"), false);
  assert.deepEqual(getNpcQuestAssociations("Lonelle", "swamp").map(q=>q.title), ["Lost Scarf"]);
  assert.ok(getNpcQuestAssociations("Ginny", "haunted_woods").length);
});

test("retirement recognizes Beau, not unrelated names or the Haunted Spin decor", () => {
  for (const name of ["Beau", "  bEaU   ", "Beau the Ghost"]) assert.ok(isRetiredWorldNpc(name));
  for (const name of ["Beauty", "Beautiful Tree", "Haunted Spin", "Lonelle", "Jenson", null]) assert.equal(isRetiredWorldNpc(name), false);
  const publication = readFileSync("server/routes/worldScenePublication.routes.ts", "utf8");
  assert.match(publication, /placements: visiblePlacements/);
  assert.match(publication, /p.kind !== "npc" \|\| !retiredIds.has/);
});

test("Janson and the authored Jenson spelling both retain the fishing quest", () => {
  for (const name of ["Janson", "Jenson", "JENSON the Fisherman"]) {
    assert.equal(isJansonNpc(name), true);
    assert.deepEqual(getNpcQuestAssociations(name, "swamp").map(q => q.key), ["catch_fish", "sell_fish"]);
    assert.deepEqual(getNpcQuestAssociations(name, "haunted_woods"), []);
  }
  assert.equal(isJansonNpc("Jansonville"), false);
});

test("previously owned Lonelle scarf remains wearable without an active quest", () => {
  assert.ok(isRetiredQuestScarf("Lonelle’s Scarf"));
  assert.ok(isRetiredQuestScarf("Lonelle's Scarf"));
  assert.equal(isRetiredQuestScarf("Scarf"), false);
});
