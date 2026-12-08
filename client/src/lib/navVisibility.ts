import { useSyncExternalStore } from "react";
import { domMutationsAffectTargets, domMutationsTouchNodes } from "@/lib/observeDomTargets";
import { enhanceHauntedCasinoRoot } from "@/components/world/HauntedCasinoRuntime";

let hidden = false;
const listeners = new Set<() => void>();

const HAUNTED_CASINO_SELECTOR = '[data-testid="haunted-casino-scroll-view"]';
const GLOBAL_HUD_BLOCKER_SELECTOR = [
  '[data-global-hud-blocker="true"]',
  '[aria-modal="true"]',
  '[data-quest-guide-blocker="true"]',
].join(",");

function getHauntedCasinoRoot(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const root = document.querySelector(HAUNTED_CASINO_SELECTOR);
  return root instanceof HTMLElement ? root : null;
}

function isPlayerMarketOpen(): boolean {
  if (typeof window === "undefined") return false;
  return window.location.pathname === "/market";
}

function findBlockers() {
  return Array.from(document.querySelectorAll<HTMLElement>(GLOBAL_HUD_BLOCKER_SELECTOR));
}

let observer: MutationObserver | null = null;
let casino: HTMLElement | null = null;
let blockers: HTMLElement[] = [];

function isGlobalHudBlockerOpen() {
  if (typeof document === "undefined") return false;
  const nodes = observer ? blockers : findBlockers();
  return nodes.some((node) => {
    const rect = node.getBoundingClientRect();
    if (rect.width <= 3 || rect.height <= 3) return false;
    const style = getComputedStyle(node);
    if (style.display === "none" || style.visibility === "hidden") return false;
    if (Number(style.opacity || "1") <= 0.05) return false;
    return node.getAttribute("aria-hidden") !== "true";
  });
}

export function setNavHidden(next: boolean) {
  if (hidden === next) return;
  hidden = next;
  listeners.forEach((l) => l());
}

const ownershipAttributes = ["aria-modal", "data-global-hud-blocker", "data-quest-guide-blocker", "data-testid"];
const visibilityAttributes = ["style", "class", "aria-hidden"];

function observeHud() {
  let watchingVisibility: boolean | undefined;
  let domHidden = false;
  function refreshTargets() {
    casino = getHauntedCasinoRoot();
    blockers = findBlockers();
    // Walking changes the style of the avatar, camera and scenery every frame.
    // Only subscribe to those attributes while a dialog could change visibility.
    const hasBlockers = blockers.length > 0;
    if (watchingVisibility !== hasBlockers) {
      watchingVisibility = hasBlockers;
      hudObserver.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: hasBlockers ? [...ownershipAttributes, ...visibilityAttributes] : ownershipAttributes,
      });
    }
    if (casino) enhanceHauntedCasinoRoot(casino);
  }
  const hudObserver = new MutationObserver(records => {
    const membershipChanged = domMutationsAffectTargets(records,
      GLOBAL_HUD_BLOCKER_SELECTOR + "," + HAUNTED_CASINO_SELECTOR, ownershipAttributes);
    if (membershipChanged) refreshTargets();
    else {
      // Keep a lazily mounted casino image discoverable. Ordinary world
      // mutations outside an existing HUD blocker require no layout read.
      if (casino && domMutationsTouchNodes(records, [casino])) enhanceHauntedCasinoRoot(casino);
      if (!domMutationsTouchNodes(records, blockers)) return;
    }
    const next = !!casino || isGlobalHudBlockerOpen();
    if (next !== domHidden) {
      domHidden = next;
      listeners.forEach(listener => listener());
    }
  });
  observer = hudObserver;
  refreshTargets();
  domHidden = !!casino || isGlobalHudBlockerOpen();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  if (!observer && typeof document !== "undefined" && typeof MutationObserver !== "undefined") observeHud();
  return () => {
    listeners.delete(cb);
    if (!listeners.size) {
      observer?.disconnect();
      observer = null;
      casino = null;
      blockers = [];
    }
  };
}

function getSnapshot() {
  return hidden || isPlayerMarketOpen() || !!(observer ? casino : getHauntedCasinoRoot()) || isGlobalHudBlockerOpen();
}

function getServerSnapshot() {
  return hidden;
}

export function useNavHidden(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
