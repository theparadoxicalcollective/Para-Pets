import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path: string) => readFileSync(path, "utf8");
const hud = read("client/src/components/HomePlayerHud.tsx");
const hudCss = read("client/src/components/HomePlayerHud.css");
const nav = read("client/src/components/FloatingNav.tsx");

test("Home level lettering curves beneath the platform XP arc without changing XP math", () => {
  assert.match(hud, /className="home-player-hud__level-curved"/);
  assert.match(hud, /<textPath href="#home-player-level-curve" startOffset="50%">/);
  assert.match(hud, /player \? `Lvl \$\{player\.level\}`/);
  assert.match(hudCss, /\.home-player-hud--avatar-home \.home-player-hud__level-curved/);
  assert.doesNotMatch(hud, /home-player-hud__level-pill/);
  assert.match(hud, /totalXpRequiredForPlayerLevel\(player\.level\)/);
  assert.match(hud, /data-testid="home-player-xp-track"/);
  assert.doesNotMatch(hud, /<text data-testid="home-player-total-xp"/);
});
test("deep XP curve and lower pets preserve short-phone clearance", () => {
  assert.match(hudCss, /The SVG viewBox follows the saved curve depth/);
  assert.match(hudCss, /\.home-player-hud__xp-arc-track/);
  assert.match(hudCss, /\.home-player-hud--avatar-home \.home-player-hud__party-panel/);
  assert.match(hudCss, /bottom: calc\(16px \+ env\(safe-area-inset-bottom/);
  assert.match(hudCss, /\.home-player-hud--avatar-home \.home-player-hud__party-panel\s*\{[^}]*pointer-events: none/s);
  assert.match(hudCss, /\.home-player-hud--avatar-home \.home-player-hud__slot\s*\{[^}]*pointer-events: auto/s);
});

test("Home navigation moves to the bottom-right without changing non-Home anchors", () => {
  assert.match(nav, /const \[location, navigate\] = useLocation\(\)/);
  assert.match(nav, /const isHome = location === "\/"/);
  assert.doesNotMatch(nav, /HOME_NAV_TOP/);
  assert.match(nav, /bottom: isHome \? HOME_NAV_BOTTOM : REALM_NAV_BOOK_BOTTOM/);
  assert.match(nav, /right: 12/);
  assert.match(nav, /const panelId = isHome \? "home-realm-nav-panel" : "realm-nav-panel"/);
  assert.match(nav, /const HOME_BUTTON_SIZE = 54/);
  assert.match(nav, /const HOME_NAV_BOTTOM = "max\(12px, env\(safe-area-inset-bottom/);
  assert.match(nav, /navLayout\(isHome, hudWidth, hudHeight\)/);
  assert.match(nav, /aria-controls=\{panelId\}/);
  assert.match(nav, /aria-expanded=\{isOpen\}/);
  assert.match(nav, /if \(navHidden\) return null/);
  assert.match(nav, /setMainNavOpen\(isOpen && !navHidden\)/);
});

test("House follows Map visually in the bottom row and Support stays last", () => {
  const css = read("client/src/components/FloatingNavHome.css");
  assert.match(nav, /const HOME_NAV_ORDER = \[/);
  assert.match(nav, /"keepers", "badges", "market", "cards"/);
  assert.match(nav, /"aquarium", "inventory", "bag", "support"/);
  assert.match(nav, /const HOME_NAV_LEFT_COUNT = 4/);
  assert.match(nav, /"pethouse", "map", "quest", "pvp"/);
  assert.doesNotMatch(nav, /HOME_SHORTCUT_ITEMS|home-shortcut-/);
  assert.match(nav, /HOME_NAV_ORDER\.map\(id =>/);
  assert.match(nav, /showQuestReward=\{item.id === "quest" && questRewardReady\}/);
  assert.match(nav, /else handleRight\(id\)/);
  assert.match(nav, /if \(id === "support"\)/);
  assert.match(nav, /para-pets:open-support/);
  assert.match(nav, /aria-label="Realm navigation"/);
  assert.doesNotMatch(nav, /HOME_NAV_SECTIONS|data-testid="nav-item-coins"|<Compass/);
  assert.match(nav, /src=\{isOpen \? openedNavIcon : closedNavIcon\}/);
  assert.match(nav, /const horizontal = isHome \? HOME_ITEMS\.slice\(0, HOME_NAV_LEFT_COUNT\) : LEFT_ITEMS/);
  assert.match(nav, /const vertical = isHome \? HOME_ITEMS\.slice\(HOME_NAV_LEFT_COUNT\) : RIGHT_ITEMS/);
  assert.match(nav, /window\.dispatchEvent\(new Event\("para-pets:main-nav-open"\)\)/);
  assert.match(nav, /window\.addEventListener\("para-pets:pet-menu-open", closeForPetMenu\)/);
  assert.match(css, /\.realm-nav-panel\s*\{/);
  assert.match(css, /inset: 0/);
  assert.match(css, /pointer-events: none/);
  assert.match(css, /\.realm-nav-tile__art/);
  assert.doesNotMatch(css, /home-realm-nav__shortcut-row|home-realm-nav__section|home-realm-nav__grid/);
});
