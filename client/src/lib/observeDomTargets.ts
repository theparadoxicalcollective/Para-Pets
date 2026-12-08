/**
 * Compatibility portals still need to discover React-owned mount points
 * when pages lazy-load or rooms open/close. A body-wide refresh for every
 * scenery/avatar mutation makes that discovery part of the walking loop.
 * Inspect only the changed subtrees; no layout reads or whole-document scan
 * unless a relevant target actually appeared, disappeared or changed ID.
 */
export function domMutationsAffectTargets(records: readonly MutationRecord[], selector: string, attributeFilter: readonly string[] = []): boolean {
  const containsTarget = (node: Node) => node.nodeType === 1 &&
    ((node as Element).matches(selector) || !!(node as Element).querySelector(selector));
  for (const record of records) {
    // Callers opt in only to ownership attributes, never style/class.
    if (record.type === "attributes") {
      if (record.attributeName && attributeFilter.includes(record.attributeName)) return true;
      continue;
    }
    if (record.type !== "childList") continue;
    for (const node of record.addedNodes) if (containsTarget(node)) return true;
    for (const node of record.removedNodes) if (containsTarget(node)) return true;
  }
  return false;
}

/** Visibility/layout of an existing blocker can change through its ancestors
 * or content, but never from a sibling's camera transform. */
export function domMutationsTouchNodes(records: readonly MutationRecord[], nodes: readonly Node[]): boolean {
  return records.some(({ target }) => nodes.some(node =>
    node === target || node.contains(target) || target.contains(node)));
}

export function observeDomTargets(selector: string, refresh: () => void, attributeFilter: string[] = []) {
  refresh();
  const observer = new MutationObserver(records => {
    if (domMutationsAffectTargets(records, selector, attributeFilter)) refresh();
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    ...(attributeFilter.length ? { attributes: true, attributeFilter } : {}),
  });
  return () => observer.disconnect();
}

export const QUEST_LOG_MOUNT = '[data-testid="quest-log-content"]';
export const worldNpcMountSelector = (ids: readonly string[]) =>
  ids.map(id => '[data-testid="location-' + CSS.escape(id) + '"]').join(",");
