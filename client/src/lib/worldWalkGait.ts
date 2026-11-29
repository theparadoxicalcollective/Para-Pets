// Authored world units, not screen pixels or elapsed wall-clock time. The
// collision solver's accepted displacement is the only source of footfalls.
export const WORLD_GAIT_CYCLE = 88;
export const REST_WORLD_GAIT = {
  phase: 0, stepX: 0, stepY: 0, leftLift: 0, rightLift: 0, squash: .84,
};
export type WorldWalkGait = typeof REST_WORLD_GAIT;

export function advanceWorldWalkGait(previous: WorldWalkGait, dx: number, dy: number): WorldWalkGait {
  const distance = Math.hypot(dx, dy);
  if (!Number.isFinite(distance) || distance > 32) return REST_WORLD_GAIT; // spawn/recovery, not a step
  if (distance < .0001) return previous;
  const phase = (previous.phase + distance / WORLD_GAIT_CYCLE) % 1;
  const angle = phase * 2 * Math.PI;
  const reach = Math.sin(angle);
  const swing = Math.cos(angle);
  return {
    phase,
    // Facing is handled by the avatar's existing mirrored parent.
    stepX: reach * Math.abs(dx) / distance * 7.5,
    stepY: reach * dy / distance * 4.5,
    leftLift: Math.max(0, swing) * 1.35,
    rightLift: Math.max(0, -swing) * 1.35,
    squash: .84 + .011 * Math.cos(angle * 2),
  };
}
