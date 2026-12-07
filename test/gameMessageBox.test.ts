import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import test from "node:test";
const read = (path: string) => readFileSync(path, "utf8");

test("the shared message skin uses optimized copies of each uploaded piece and preserves borders at any panel size", () => {
  const css = read("client/src/components/GameMessageBox.css");
  assert.match(css, /parchment\.webp'\) 70 fill/);
  assert.match(css, /unselected\.webp'\) 42 70 fill/);
  assert.match(css, /selected\.webp/);
  assert.match(css, /aria-pressed='true'/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /:disabled/);
  assert.match(read("client/src/index.css"), /GameMessageBox\.css/);
  for (const name of ["parchment", "selected", "unselected"]) {
    const path = `client/src/assets/message-box/${name}.webp`;
    const data = readFileSync(path);
    assert.equal(data.subarray(8, 12).toString(), "WEBP");
    assert.ok(statSync(path).size < 100_000, `${name} stays mobile friendly`);
  }
});

test("message boxes are opt-in for quests, NPCs, bank, welcome and guides, not the generic admin/dialog primitive", () => {
  for (const name of ["components/world/WorldExploreBag.tsx", "components/ui/toast.tsx", "components/clearing/ClearingShopOverlay.tsx", "components/PetParkShopShelf.player.tsx", "components/world/WorldBankPanel.tsx", "components/world/WorldBankDialog.tsx", "components/GinnyQuestOverlay.tsx", "components/JansonQuestOverlay.tsx", "components/NpcQuestAwareDialogueBridge.tsx", "components/WorldNpcPlacementOverlay.tsx", "components/QuestGuideSpotlight.tsx", "components/PetHomeTutorialOverlay.tsx", "components/world/WorldSceneSoulExchange.tsx", "components/world/WorldSceneFishingDialog.tsx", "pages/WorldScenePlayerPage.tsx", "App.tsx"]) {
    assert.match(read(`client/src/${name}`), /game-message-(box|choice)/, name);
  }
});
