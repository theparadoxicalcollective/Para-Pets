// One inventory for CI and local preflight. Narrow, known feature paths select
// their actual regression fixtures; unknown or shared changes fall back to the
// complete essential suite rather than silently dropping coverage.
import { spawnSync, execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const home = [
  "avatar12a-account-isolation", "home-avatar-cutover", "home-team-initial-layout",
  "player-time-zone", "pet-inventory-showcase", "avatar11-exploration-walk",
  "browser", "coin-bundle-egg-artwork", "desktop-coming-soon", "level-up-game-layout",
  "player-avatar-wardrobe", "avatar-base-editor", "avatar-clothing-canvas", "home-player-hud",
];
const worlds = [
  "world-costume-bar", "world-hatchery", "welcome-hatchery", "tranquil-scene",
  "world-editor", "world-swim-fish", "decor-habitat-pixels", "aquarium-fish-motion",
  "world-access", "world-editor-attached-page", "world-attraction", "world-scene-player",
  "world-scene-walk", "world-exploration-combat", "world-pickup", "world-scene-raster",
  "world-scene-haunted-spin", "world-scene-haunted-fishing", "world-scene-soul-exchange",
  "world-bank", "park-world-scene-lamp-pixels", "world-interior-light-pixels",
];
const park = [
  "pet-park-placement", "pet-park-live-access", "pet-park-indoor-touch",
  "pet-park-interior-dimming", "pet-park-water-source", "pet-park-garden",
  "pet-park-shop-rotation", "shop-merchandise-motion", "mini-pet-accessory-layers",
  "enemy-parts", "scene-shop-catalog", "garden-stage-placement", "pet-park-isometric",
  "ginny-guide", "onboarding-retirement", "janson-quest", "lonelle-quest",
];
const visual = {
  "home-avatar": ["avatar-skin-tone-render", "floating-nav-book", "desktop-portrait-shell"],
  worlds: [],
  "park-story": ["pet-park-player-profile"],
};
// Previously standalone smoke scripts remain opt-in (or run if edited).
const standalone = { "home-avatar": [], worlds: ["world-door", "world-room-tools"], "park-story": ["artwork-joints"] };
const webkitEnvironment = {
  "avatar-skin-tone-render": "AVATAR_BROWSER",
  "decor-habitat-pixels": "DECOR_SWIM_BROWSER",
  "world-swim-fish": "SWIM_EDITOR_BROWSER",
  "park-world-scene-lamp-pixels": "SCENE_LIGHT_BROWSER",
  "world-interior-light-pixels": "SCENE_LIGHT_BROWSER",
  "world-scene-raster": "SCENE_LIGHT_BROWSER",
  "world-scene-walk": "WORLD_TOUCH_BROWSER",
  "world-editor": "WORLD_TOUCH_BROWSER",
  "tranquil-scene": "TRANQUIL_BROWSER",
};
export const groups = {
  "home-avatar": home,
  worlds,
  "park-story": park,
  "webkit-avatar": ["avatar-skin-tone-render"],
  "webkit-decor": ["decor-habitat-pixels", "world-swim-fish"],
  "webkit-scene": ["park-world-scene-lamp-pixels", "world-interior-light-pixels", "world-scene-raster", "world-scene-walk", "world-editor", "tranquil-scene"],
};
const inventory = new Set([...Object.values(groups).flat(), ...Object.values(visual).flat(), ...Object.values(standalone).flat()]);

const creator = ["avatar12a-account-isolation", "home-avatar-cutover", "player-avatar-wardrobe", "welcome-hatchery", "avatar-skin-tone-render"];
const welcome = [...creator, "world-pickup", "world-hatchery", "onboarding-retirement", "world-scene-player"];
const playerWorld = ["world-costume-bar", "world-hatchery", "welcome-hatchery", "world-attraction", "world-scene-player", "world-scene-walk", "world-exploration-combat", "world-pickup", "world-scene-haunted-spin", "world-scene-haunted-fishing", "world-scene-soul-exchange", "world-bank", "janson-quest", "lonelle-quest"];
const editorWorld = ["world-costume-bar", "world-hatchery", "world-editor", "world-swim-fish", "world-editor-attached-page", "world-attraction", "world-bank"];
const parkPage = ["pet-park-placement", "pet-park-live-access", "pet-park-indoor-touch", "pet-park-water-source", "pet-park-garden", "pet-park-isometric"];
const fish = ["world-swim-fish", "decor-habitat-pixels", "aquarium-fish-motion"];
const light = ["park-world-scene-lamp-pixels", "world-interior-light-pixels", "world-scene-raster", "pet-park-interior-dimming", "tranquil-scene"];
const shop = ["pet-park-shop-rotation", "shop-merchandise-motion", "scene-shop-catalog"];
const walk = ["avatar11-exploration-walk", "world-scene-walk", "world-scene-player", "world-editor", "welcome-hatchery", "world-exploration-combat", "world-pickup"];
const homePage = ["home-avatar-cutover", "home-team-initial-layout", "home-player-hud", "onboarding-retirement"];

// First matching rule wins for a path. Put specific feature modules before
// shared scene/editor surfaces. A PR selects the union across its changed files.
// Never use a blanket client/, server/, shared/, asset or test-helper exclusion.
const rules = [
  [/^client\/src\/(components\/EggRarityArtwork\.|lib\/eggRarityPresentation\.)/, ["pet-inventory-showcase", "coin-bundle-egg-artwork", "world-hatchery", "welcome-hatchery", "shop-merchandise-motion", "onboarding-retirement"]],
  [/^client\/src\/components\/world\/WorldHatchery\./, ["world-hatchery", "welcome-hatchery"]],
  [/^client\/src\/components\/world\/NewWorldLoadingOverlay\./, ["world-scene-walk", "world-scene-player", "world-access", "welcome-hatchery"]],
  [/^client\/src\/(pages\/PlayerAvatarPage\.|components\/AvatarColorWheel\.)/, creator],
  [/^client\/src\/lib\/playerAvatarWardrobe\./, [...creator, ...walk, "world-scene-raster", "avatar-clothing-canvas", ...homePage]],
  [/^(shared\/playerAvatarEquipment\.|server\/routes\/playerAvatar\.routes\.)/, creator],
  [/^(client\/src\/(components\/WelcomeQuestGuide|hooks\/useWelcomeQuest)|shared\/welcomeQuest\.|server\/routes\/welcomeQuest\.routes\.)/, welcome],
  [/^(client\/src\/components\/PlayerTimeZoneSelect\.|client\/src\/lib\/homeOutdoorLighting\.|shared\/playerTimeZone\.)/, ["player-time-zone", ...homePage, "park-world-scene-lamp-pixels"]],
  [/^client\/src\/components\/PlayerCharacterAdminPanel\./, ["avatar-base-editor", "world-pickup"]],
  [/^(client\/src\/components\/Player(Clothing|Armor)AdminPanel\.|shared\/playerClothingAdmin\.|server\/routes\/playerClothingAdmin\.routes\.)/, ["avatar-clothing-canvas", ...creator]],
  [/^client\/src\/components\/(HomePlayerHud|HomeAvatarStage)\.|^client\/src\/lib\/(homeAvatarLayout|homeTeamCarousel|playerPetTeam)\.|^server\/routes\/playerPetTeam\.routes\./, homePage],
  [/^client\/src\/pages\/HomePage\./, homePage],
  [/^client\/src\/(pages\/PetInventoryPage\.|components\/PetInventory(Showcase)?\.)/, ["pet-inventory-showcase", "home-avatar-cutover", "onboarding-retirement"]],
  [/^client\/src\/(pages\/PetLevelUpRoute\.|components\/PetLevelUpPage\.)/, ["level-up-game-layout"]],
  [/^client\/src\/(pages\/CoinShopPage\.|components\/CoinBundleEggArtworkEditor\.)/, ["coin-bundle-egg-artwork"]],
  [/^(client\/src\/pages\/PrivacyPolicyPage\.|server\/routes\/privacyPolicy\.routes\.)/, ["browser", "desktop-coming-soon"]],
  [/^client\/src\/(components\/DesktopComingSoonScreen\.|lib\/desktopComingSoon\.)/, ["desktop-coming-soon", "browser"]],
  [/^client\/src\/(components\/FloatingNav|lib\/(mainNavState|navVisibility|realmNavCorner)\.)/, ["home-avatar-cutover", "onboarding-retirement", "world-scene-player", "world-exploration-combat", "welcome-hatchery"]],
  [/^(client\/src\/components\/world(-editor)?\/WorldBank|client\/src\/lib\/worldBankApi\.|shared\/worlds\/worldBank|server\/routes\/worldBanks\.routes\.)/, ["world-bank", "world-editor", "world-hatchery", "welcome-hatchery"]],
  [/^(client\/src\/components\/world(-editor)?\/WorldHatchery|shared\/worlds\/worldHatchery\.|server\/routes\/worldHatchery\.routes\.)/, ["world-hatchery", "welcome-hatchery", "world-editor", "world-pickup"]],
  [/^(client\/src\/components\/world(-editor)?\/WorldCostume|shared\/worlds\/worldCostumeShop\.|attached_assets\/uploads\/[^/]*CostumeBar\.png$)/, ["world-costume-bar", "world-editor", "welcome-hatchery"]],
  [/^(client\/src\/components\/world\/(Haunted|BeauPrizeWheel|SlaughterSlots|SlotPrize)|shared\/(hauntedCasino|beauPrizeWheel)\.|server\/routes\/(hauntedCasino|beauPrizeWheel)\.routes\.)/, ["world-scene-haunted-spin"]],
  [/^client\/src\/components\/world\/(WorldSceneFishingDialog|FishingLeaderboardPanel|PondAdminModal)\.|^client\/src\/lib\/worldFishingSpot\./, ["world-scene-haunted-fishing"]],
  [/^client\/src\/components\/(world\/WorldSceneSoulExchange|SoulExchangeOverlay)\.|^server\/routes\/soulExchange\.routes\./, ["world-scene-soul-exchange"]],
  [/^(client\/src\/components\/world\/WorldExplorationLoot|shared\/worlds\/worldExplorationCombat\.|server\/routes\/worldExplorationCombat\.routes\.)/, ["world-exploration-combat", "world-pickup"]],
  [/^(client\/src\/components\/PlayerPickupAdminPanel\.|shared\/worlds\/worldQuestItems\.|server\/routes\/worldQuestItems\.routes\.)/, ["world-pickup", "welcome-hatchery", "world-exploration-combat"]],
  [/^(client\/src\/(components\/(DecorSwim|WorldSwimFish|world-editor\/WorldFishEditor)|lib\/(decorFishHabitat|worldFishMotion|fishSwimMotion)\.)|shared\/(decorSwimAreas|worlds\/worldSwimAreas)\.|server\/routes\/worldSwimAreas\.routes\.)/, fish],
  [/^client\/src\/(pages\/AquariumPage\.|lib\/aquariumFishMotion\.)/, ["aquarium-fish-motion"]],
  [/^(client\/src\/(components\/(HomeOutdoorAtmosphere|WorldOutdoorAtmosphere|HomeInteriorEffect|world\/WorldInteriorNightArtwork)\.|lib\/(parkSceneLighting|worldInteriorLighting|homeBundleLighting)\.)|shared\/(petParkAtmosphere|parkInteriorDarkness)\.)/, [...light, ...homePage, ...parkPage, ...playerWorld]],
  [/^(client\/src\/(components\/(world\/WorldWalkVisuals|world-editor\/WorldEntryMarker|WalkAroundScene|FloatingWalkJoystick)\.|lib\/(worldSceneInput|worldSceneWalk|worldWalkGait)\.|hooks\/usePetWalkController\.)|shared\/worlds\/worldEntryPoint\.)/, walk],
  [/^(client\/src\/pages\/TranquilPage\.|shared\/tranquilScene\.|server\/routes\/tranquil\.routes\.)/, ["tranquil-scene"]],
  [/^(client\/src\/(pages\/MapPage\.|components\/admin\/WorldAccessPanel\.)|shared\/worlds\/worldAccess\.)/, ["world-access", "world-scene-player", "welcome-hatchery"]],
  [/^client\/src\/hooks\/useWorldEntryReady\./, [...playerWorld, "world-scene-raster"]],
  [/^client\/src\/pages\/WorldScenePlayerPage\./, [...playerWorld, "world-scene-raster", "world-interior-light-pixels"]],
  [/^client\/src\/(pages\/WorldSceneEditorPage\.|components\/world-editor\/)/, editorWorld],
  [/^(shared\/worlds\/worldScene|server\/routes\/worldScene)/, [...playerWorld, ...editorWorld, "world-scene-raster", "world-access"]],
  [/^(client\/src\/(components\/PetPark(GardenMenu|CropArtwork|WaterRefillPopup)|components\/GardenStagePlacementEditor|components\/GardenAdminPanel)\.|shared\/garden\.|server\/routes\/(garden(Admin|Player|Refill)|worldGarden(Refill)?)\.routes\.)/, ["pet-park-garden", "pet-park-water-source", "garden-stage-placement", "world-editor", "world-scene-player"]],
  [/^client\/src\/components\/(PetParkShopShelf|ShopMerchandiseArtwork)\.|^shared\/(sceneShopCatalog|petParkShopPlacements)\./, shop],
  [/^(client\/src\/(components\/PetPark(BuildingDetails|InteriorRoom)\.|lib\/petParkInteriorDrop\.)|shared\/petParkRooms\.)/, [...parkPage, "pet-park-interior-dimming"]],
  [/^(client\/src\/(components\/PetParkTerrain|lib\/petPark(Terrain|Ground|Path|Depth))|shared\/petPark(Ground|TerrainDetails)\.)/, [...parkPage, "world-editor", "world-scene-raster", "park-world-scene-lamp-pixels"]],
  [/^(client\/src\/(pages\/PetParkPage\.|components\/PetParkAdminPanel\.)|server\/routes\/petPark)/, [...parkPage, ...shop, "pet-park-interior-dimming", "pet-park-isometric"]],
  [/^(client\/src\/components\/(MiniPetAdminPanel|MiniPetPartEditor)\.|server\/routes\/miniPet\.routes\.)/, ["mini-pet-accessory-layers", "shop-merchandise-motion"]],
  [/^(client\/src\/components\/(EnemyDatabasePanel|EnemyPartsEditor|EnemyPartArtwork)\.|shared\/enemyArtwork\.|server\/routes\/enemyAdmin\.routes\.)/, ["enemy-parts", "world-exploration-combat"]],
  [/^(client\/src\/components\/(GinnyQuestOverlay|GinnyGuideAlignmentFix)\.|client\/src\/lib\/ginnyGuidePosition\.|server\/routes\/ginnyQuest\.routes\.)/, ["ginny-guide", "onboarding-retirement", "home-avatar-cutover"]],
  [/^(client\/src\/components\/JansonQuestOverlay\.|server\/routes\/jansonQuest\.routes\.)/, ["janson-quest", "world-scene-player"]],
  [/^(client\/src\/components\/(LonelleQuestOverlay|world\/LonelleQuestDialog|world\/LonelleShopTour)\.|shared\/worlds\/lonelleQuest\.|server\/routes\/lonelleLostScarf\.routes\.)/, ["lonelle-quest"]],
  [/^client\/src\/components\/PetHomeTutorialOverlay\.|^server\/routes\/petHomeTutorial\.routes\./, ["onboarding-retirement", "home-avatar-cutover"]],
];

function optionalChecks(group) {
  return [...(visual[group] ?? []), ...(standalone[group] ?? [])];
}

export function planChecks(paths, { manual = false } = {}) {
  const selected = new Set();
  const reasons = [];
  let full = manual;
  for (const path of paths) {
    // Docs and ordinary Node unit tests are covered by general CI instead.
    if (/^(?:[^/]+\.md|MASTER_GAME_DOCUMENT\.txt|docs\/[^\n]*\.md|test\/[^/]+\.test\.ts)$/.test(path)) continue;
    if (path === ".github/workflows/avatar-color-webkit.yml") {
      groups["webkit-avatar"].forEach(check => selected.add(check)); continue;
    }
    if (path === ".github/workflows/decor-habitat-webkit.yml") {
      groups["webkit-decor"].forEach(check => selected.add(check)); continue;
    }
    if (path === ".github/workflows/scene-lighting-webkit.yml") {
      groups["webkit-scene"].forEach(check => selected.add(check)); continue;
    }
    const direct = /^script\/([^/]+)-smoke\.mjs$/.exec(path);
    if (direct && inventory.has(direct[1])) { selected.add(direct[1]); continue; }
    const rule = rules.find(([pattern]) => pattern.test(path));
    if (rule) { rule[1].forEach(check => selected.add(check)); continue; }
    // Shared app infrastructure, assets, build/test tooling and any unclassified
    // paths conservatively trigger the essential suite in all browsers.
    full = true;
    reasons.push(path);
  }
  return {
    full,
    reasons,
    groups: Object.fromEntries(Object.entries(groups).map(([group, essential]) => [
      group,
      [...essential.filter(check => full || selected.has(check)),
        ...optionalChecks(group).filter(check => (manual && (visual[group] ?? []).includes(check)) ||
          (paths.includes(`script/${check}-smoke.mjs`)))],
    ])),
  };
}

function changedPaths() {
  if (process.env.GITHUB_EVENT_NAME === "workflow_dispatch") return { paths: [], manual: true };
  if (process.env.GITHUB_EVENT_NAME !== "pull_request") throw new Error("Expected pull_request or workflow_dispatch");
  // Checkout uses GitHub's synthetic merge commit with fetch-depth: 2. Compare
  // the tested merge to its tested base parent (not a moving branch tip).
  const parents = execFileSync("git", ["rev-list", "--parents", "-n1", "HEAD"], { encoding: "utf8" }).trim().split(" ");
  if (parents.length !== 3 || parents[2] !== process.env.PR_HEAD_SHA) throw new Error("Expected the PR merge commit and its head parent; cannot safely select tests");
  const diff = execFileSync("git", ["diff", "--name-only", "-z", "--no-renames", parents[1], "HEAD"], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  return { paths: diff.split("\0").filter(Boolean), manual: false };
}

function run(group, raw) {
  if (!Object.hasOwn(groups, group)) throw new Error(`Unknown browser group: ${group}`);
  const checks = JSON.parse(raw ?? "");
  const allowed = new Set([...groups[group], ...optionalChecks(group)]);
  if (!Array.isArray(checks) || checks.some(check => !allowed.has(check)) || new Set(checks).size !== checks.length)
    throw new Error("Invalid browser check selection");
  for (const check of checks) {
    const env = { ...process.env };
    if (group.startsWith("webkit-")) env[webkitEnvironment[check]] = "webkit";
    const script = `script/${check}-smoke.mjs`;
    console.log(`\nRunning ${group}: ${script}`);
    const result = spawnSync(process.execPath, [script], { stdio: "inherit", env });
    if (result.error) throw result.error;
    if (result.status !== 0) process.exit(result.status ?? 1);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [command, group, ...paths] = process.argv.slice(2);
  if (command === "plan") {
    // Local use: node script/browser-checks.mjs plan --paths path1 path2 ...
    if (group !== "--paths" && group !== "--all") throw new Error("Use plan --paths [paths...] or plan --all");
    console.log(JSON.stringify(planChecks(paths, { manual: group === "--all" }), null, 2));
  } else if (command === "ci") {
    if (!Object.hasOwn(groups, group)) throw new Error(`Unknown browser group: ${group}`);
    const { paths, manual } = changedPaths();
    const plan = planChecks(paths, { manual });
    const checks = plan.groups[group];
    console.log(JSON.stringify({ group, paths, full: plan.full, reasons: plan.reasons, checks }, null, 2));
    appendFileSync(process.env.GITHUB_OUTPUT, `has_checks=${checks.length > 0}\nchecks=${JSON.stringify(checks)}\n`);
  } else if (command === "run") run(group, process.env.BROWSER_CHECKS);
  else throw new Error("Expected plan, ci, or run");
}
