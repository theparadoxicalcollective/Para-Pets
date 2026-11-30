/** Mouth frames share the same face attachment. Keep the authored default
 * (closed) visible, and use the open frame only when requested. A single
 * supplied frame remains visible instead of leaving the character mouthless. */
export function mouthFrameVisible(
  slot: string | undefined, available: ReadonlySet<string>,
  mouthOpen = false, openSlot = "open_mouth", closedSlot = "closed_mouth",
): boolean {
  if (slot === openSlot) return mouthOpen || !available.has(closedSlot);
  if (slot === closedSlot) return !mouthOpen || !available.has(openSlot);
  return true;
}
