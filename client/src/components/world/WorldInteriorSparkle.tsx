import type { CSSProperties } from "react";
import "./WorldInteriorSparkle.css";

/** A purely visual cue inside an existing scene button. It cannot change the
 * button's hitbox, camera gestures, accessible name, or action. */
export default function WorldInteriorSparkle({ id, small = false, edge = false }: {
  id: string; small?: boolean; edge?: boolean;
}) {
  // Scatter the sparkle timing deterministically, without timers or rerenders.
  const phase = [...id].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) % 99, 0);
  return <span aria-hidden="true" data-testid="world-interior-sparkle"
    className={"world-interior-sparkle" + (small ? " world-interior-sparkle-small" : "") + (edge ? " world-interior-sparkle-edge" : "")}
    style={{ "--sparkle-delay": -(phase / 99 * 3.6) + "s" } as CSSProperties}/>;
}
