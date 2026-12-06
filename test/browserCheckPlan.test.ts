import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

type Plan = { full: boolean; reasons: string[]; groups: Record<string, string[]> };
const selector = resolve("script/browser-checks.mjs");
const { planChecks } = await import(pathToFileURL(selector).href) as {
  planChecks(paths: string[], options?: { manual?: boolean }): Plan;
};
const plan = (...paths: string[]): Plan => planChecks(paths);
const all = (): Plan => planChecks([], { manual: true });
const names = (result: Plan) => [...new Set(Object.values(result.groups).flat())].sort();

test("character creator PR checks only avatar editing, required layers, welcome and WebKit pixels", () => {
  const result = plan(
    "AGENTS.md", "client/src/pages/PlayerAvatarPage.tsx", "client/src/pages/PlayerAvatarPage.css",
    "client/src/components/AvatarColorWheel.tsx", "client/src/components/AvatarColorWheel.css",
    "script/avatar12a-account-isolation-smoke.mjs", "script/home-avatar-cutover-smoke.mjs",
    "script/player-avatar-wardrobe-smoke.mjs", "test/avatarFirstSaveRequiredClothing.test.ts",
  );
  assert.equal(result.full, false);
  assert.deepEqual(result.groups["home-avatar"], ["avatar12a-account-isolation", "home-avatar-cutover", "player-avatar-wardrobe"]);
  assert.deepEqual(result.groups.worlds, ["welcome-hatchery"]);
  assert.deepEqual(result.groups["webkit-avatar"], ["avatar-skin-tone-render"]);
  assert.deepEqual(result.groups["park-story"], []);
  assert.deepEqual(result.groups["webkit-decor"], []);
  assert.deepEqual(result.groups["webkit-scene"], []);
});

test("one feature does not trigger unrelated game fixtures; multiple changed features accumulate", () => {
  const bank = plan("client/src/components/world/WorldBankDialog.tsx");
  assert.ok(bank.groups.worlds.includes("world-bank"));
  assert.ok(!bank.groups.worlds.includes("world-scene-haunted-fishing"));
  assert.deepEqual(bank.groups["home-avatar"], []);
  assert.deepEqual(bank.groups["park-story"], []);
  const fishing = plan("client/src/components/world/WorldSceneFishingDialog.tsx");
  assert.deepEqual(fishing.groups.worlds, ["world-scene-haunted-fishing"]);
  const combined = plan("client/src/components/world/WorldBankDialog.tsx", "client/src/components/world/WorldSceneFishingDialog.tsx");
  assert.deepEqual(names(combined), [...new Set([...names(bank), ...names(fishing)])].sort());

  assert.ok(plan("attached_assets/uploads/ForestCostumeBar.png").groups.worlds.includes("world-costume-bar"));
  assert.equal(plan("attached_assets/uploads/ForestCostumeBar.png").full, false);
  assert.deepEqual(plan("client/src/pages/CoinShopPage.tsx").groups["home-avatar"], ["coin-bundle-egg-artwork"]);
  assert.deepEqual(plan("client/src/pages/PrivacyPolicyPage.tsx").groups["home-avatar"], ["browser", "desktop-coming-soon"]);
  assert.doesNotMatch(readFileSync("script/browser-smoke.mjs", "utf8"), /import\("\.\/coin-bundle-egg-artwork-smoke\.mjs"\)/);
});

test("egg artwork and hatchery checks stay focused on the existing egg and welcome fixtures", () => {
  const artwork = plan("client/src/components/EggRarityArtwork.css", "client/src/components/EggRarityArtwork.tsx");
  assert.equal(artwork.full, false);
  assert.deepEqual(artwork.groups["home-avatar"], ["pet-inventory-showcase", "coin-bundle-egg-artwork"]);
  assert.deepEqual(artwork.groups.worlds, ["world-hatchery", "welcome-hatchery"]);
  assert.deepEqual(artwork.groups["park-story"], ["shop-merchandise-motion", "onboarding-retirement"]);
  assert.deepEqual(artwork.groups["webkit-scene"], []);
  assert.deepEqual(names(plan("client/src/components/world/WorldHatchery.tsx")), ["welcome-hatchery", "world-hatchery"]);
});

test("new-world loading presentation and hatchery trail have explicit affected fixtures", () => {
  const loading=plan("client/src/components/world/NewWorldLoadingOverlay.tsx");
  assert.equal(loading.full,false);
  assert.deepEqual(loading.groups.worlds,["welcome-hatchery","world-access","world-scene-player","world-scene-walk"]);
  assert.deepEqual(loading.groups["webkit-scene"],["world-scene-walk"]);
  const entry=plan("client/src/hooks/useWorldEntryReady.ts");
  assert.equal(entry.full,false);
  for (const check of ["world-scene-player","world-scene-walk","world-scene-raster","welcome-hatchery"])
    assert.ok(entry.groups.worlds.includes(check),check);
  assert.deepEqual(entry.groups["webkit-scene"],["world-scene-raster","world-scene-walk"]);
  assert.deepEqual(entry.groups["home-avatar"],[]);
  const compass=plan("client/src/components/world/WorldHatchery.Trail.tsx");
  assert.equal(compass.full,false);
  assert.deepEqual(compass.groups.worlds,["world-hatchery","welcome-hatchery"]);
  assert.deepEqual(compass.groups["home-avatar"],[]);
});

test("shared world/editor code includes the real editor, player, tutorial and WebKit fixtures", () => {
  const editor = plan("client/src/components/world-editor/WorldSceneControls.tsx");
  assert.ok(editor.groups.worlds.includes("world-editor"));
  assert.ok(editor.groups["webkit-scene"].includes("world-editor"));
  assert.ok(editor.groups.worlds.includes("world-editor-attached-page"));
  const player = plan("client/src/pages/WorldScenePlayerPage.tsx");
  for (const check of ["world-scene-walk", "world-bank", "welcome-hatchery", "world-pickup"])
    assert.ok(player.groups.worlds.includes(check), check);
  assert.ok(player.groups["park-story"].includes("janson-quest"));
  assert.ok(player.groups["park-story"].includes("lonelle-quest"));
  assert.ok(player.groups["webkit-scene"].includes("world-scene-walk"));
  assert.ok(!player.groups.worlds.includes("aquarium-fish-motion"));
});

test("ordinary documentation and unit-only changes start no browser; direct fixture edits run that fixture", () => {
  assert.deepEqual(names(plan("AGENTS.md", "PARA_PETS_PROJECT_HUB.md", "MASTER_GAME_DOCUMENT.txt", "docs/guide.md", "test/avatarFirstSaveRequiredClothing.test.ts")), []);
  const direct = plan("script/pet-park-garden-smoke.mjs");
  assert.deepEqual(names(direct), ["pet-park-garden"]);
  assert.deepEqual(names(plan("script/world-scene-walk-smoke.mjs")), ["world-scene-walk"]);
  assert.deepEqual(plan("script/world-scene-walk-smoke.mjs").groups["webkit-scene"], ["world-scene-walk"]);
  assert.deepEqual(names(plan("script/world-door-smoke.mjs")), ["world-door"]);
});

test("unclassified, shared, asset, or CI planning changes keep every existing essential regression", () => {
  const full = plan("client/src/App.tsx");
  const essential = Object.fromEntries(Object.entries(full.groups).map(([group, values]) => [group, values.length]));
  assert.deepEqual(essential, { "home-avatar": 14, worlds: 22, "park-story": 17, "webkit-avatar": 1, "webkit-decor": 2, "webkit-scene": 6 });
  for (const path of ["client/src/index.css", "client/src/lib/queryClient.ts", "shared/schema.ts", "package-lock.json", "vite.config.ts",
    "attached_assets/uploads/new-artwork.png", "client/src/components/UnmappedFeature.tsx", "script/browser-checks.mjs", ".github/workflows/browser-smoke-pilot.yml"]) {
    const result = plan(path, "client/src/pages/PlayerAvatarPage.tsx");
    assert.equal(result.full, true, path);
    assert.deepEqual(result.groups, full.groups, path);
    assert.deepEqual(result.reasons, [path]);
  }
});

test("all 60 existing smoke fixtures remain inventoried, with visual and standalone checks still callable", () => {
  const manual = all();
  assert.ok(manual.full);
  assert.ok(manual.groups["home-avatar"].includes("floating-nav-book"));
  assert.ok(manual.groups["park-story"].includes("pet-park-player-profile"));
  const inventory = new Set(names(manual));
  for (const file of readdirSync("script").filter(file => file.endsWith("-smoke.mjs"))) {
    const check = file.replace(/-smoke\.mjs$/, "");
    const direct = plan("script/" + file);
    assert.ok(names(direct).includes(check), file + " must be registered in the selector");
    inventory.add(check);
  }
  assert.equal(inventory.size, readdirSync("script").filter(file => file.endsWith("-smoke.mjs")).length);
});

test("actual CI selector reads the tested merge diff, handles deletions, and refuses the wrong head", () => {
  const repo = mkdtempSync(join(tmpdir(), "para-browser-plan-"));
  const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  try {
    git("init", "-b", "main");
    git("config", "user.name", "CI Fixture");
    git("config", "user.email", "ci@example.invalid");
    writeFileSync(join(repo, "AGENTS.md"), "base");
    git("add", ".");
    git("commit", "-m", "base");
    git("switch", "-c", "feature");
    git("rm", "AGENTS.md");
    writeFileSync(join(repo, "client-only.txt"), "unknown");
    git("add", ".");
    git("commit", "-m", "feature");
    const head = git("rev-parse", "HEAD");
    git("switch", "main");
    git("merge", "--no-ff", "feature", "-m", "tested merge");
    // Match actions/checkout fetch-depth: 2, not just an unshallow local git repository.
    const checkout = join(repo, "checkout");
    git("clone", "--depth=2", "--no-tags", pathToFileURL(repo).href, checkout);
    assert.equal(execFileSync("git", ["rev-parse", "--is-shallow-repository"], { cwd: checkout, encoding: "utf8" }).trim(), "true");
    const output = join(repo, "outputs.txt");
    const env = { ...process.env, GITHUB_EVENT_NAME: "pull_request", PR_HEAD_SHA: head, GITHUB_OUTPUT: output };
    const raw = execFileSync(process.execPath, [selector, "ci", "home-avatar"], { cwd: checkout, env, encoding: "utf8" });
    const summary = JSON.parse(raw);
    assert.deepEqual(summary.paths, ["AGENTS.md", "client-only.txt"]);
    assert.equal(summary.full, true);
    assert.match(readFileSync(output, "utf8"), /has_checks=true/);
    const bad = spawnSync(process.execPath, [selector, "ci", "home-avatar"], { cwd: checkout, env: { ...env, PR_HEAD_SHA: "wrong" }, encoding: "utf8" });
    assert.notEqual(bad.status, 0);
    assert.match(bad.stderr, /cannot safely select tests/);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test("runner rejects unknown scripts and checks outside its group", () => {
  for (const selection of [["world-bank"], ["../../untrusted"], ["browser", "browser"]]) {
    const result = spawnSync(process.execPath, [selector, "run", "home-avatar"], { env: { ...process.env, BROWSER_CHECKS: JSON.stringify(selection) }, encoding: "utf8" });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Invalid browser check selection/);
  }
});

test("all four workflows use the same selector before browser setup and keep existing group names", () => {
  for (const file of ["browser-smoke-pilot", "avatar-color-webkit", "decor-habitat-webkit", "scene-lighting-webkit"]) {
    const workflow = readFileSync(`.github/workflows/${file}.yml`, "utf8");
    assert.match(workflow, /fetch-depth: 2/);
    assert.match(workflow, /PR_HEAD_SHA: \$\{\{ github\.event\.pull_request\.head\.sha \}\}/);
    assert.match(workflow, /id: selection/);
    assert.ok(workflow.indexOf("browser-checks.mjs ci") < workflow.indexOf("npm ci"));
    assert.match(workflow, /if: steps\.selection\.outputs\.has_checks == 'true'\s+run: npm ci/);
    assert.match(workflow, /BROWSER_CHECKS: \$\{\{ steps\.selection\.outputs\.checks \}\}/);
    assert.match(workflow, /browser-checks\.mjs run/);
  }
  const chromium = readFileSync(".github/workflows/browser-smoke-pilot.yml", "utf8");
  assert.match(chromium, /group: \[home-avatar, worlds, park-story\]/);
  assert.match(chromium, /public-route-smoke:\s+.*\s+needs: browser-smoke-group/);
  assert.match(chromium, /GROUP_RESULT.*\n.*\n.*test "\$GROUP_RESULT" = success/);
});

test("runner passes the original WebKit environment and stops on a failed fixture", () => {
  const repo = mkdtempSync(join(tmpdir(), "para-browser-run-"));
  try {
    const scriptDir = join(repo, "script");
    // Use the real runner with small isolated stand-ins, never the game backend.
    mkdirSync(scriptDir);
    writeFileSync(join(scriptDir, "world-scene-walk-smoke.mjs"),
      "console.log('browser=' + process.env.WORLD_TOUCH_BROWSER); process.exit(7);");
    writeFileSync(join(scriptDir, "world-editor-smoke.mjs"), "console.log('SHOULD NOT RUN');");
    const result = spawnSync(process.execPath, [selector, "run", "webkit-scene"], {
      cwd: repo, env: { ...process.env, BROWSER_CHECKS: '["world-scene-walk","world-editor"]' }, encoding: "utf8",
    });
    assert.equal(result.status, 7);
    assert.match(result.stdout, /browser=webkit/);
    assert.doesNotMatch(result.stdout, /SHOULD NOT RUN/);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});
