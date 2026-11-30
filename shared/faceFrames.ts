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

/** Regular pets already use the historical "mouth"/"mouth_closed" keys.
 * Head 2 and Head 3 have their own independent frame pair. Never rename
 * those persisted keys or let one head's upload hide another head's mouth. */
export function petMouthFrame(partType: string | undefined): { prefix: string; open: boolean } | undefined {
  const match = /^(h[23]_)?(mouth|mouth_closed)$/.exec(partType ?? "");
  return match ? { prefix: match[1] ?? "", open: match[2] === "mouth" } : undefined;
}

/** In the authoring canvas, selecting a mouth for positioning reveals that
 * head's selected frame. All other heads use the neutral/preview pose. */
export function petEditorMouthVisible(
  partType: string, available: ReadonlySet<string>, mouthOpen = false, selectedPartType?: string,
): boolean {
  const frame = petMouthFrame(partType);
  if (!frame) return true;
  const selected = petMouthFrame(selectedPartType);
  const showOpen = selected?.prefix === frame.prefix ? selected.open : mouthOpen;
  return mouthFrameVisible(partType, available, showOpen, frame.prefix + "mouth", frame.prefix + "mouth_closed");
}
