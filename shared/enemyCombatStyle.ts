import { z } from "zod";

/** Visual effect choices are presentation only; the existing combat rules
 * still decide whether an attack hits, does damage or is dodged. */
export const ENEMY_ATTACK_EFFECTS = [
  { id: "slash", label: "Crescent Slash", description: "Three sweeping magical claw arcs" },
  { id: "orb_beam", label: "Orb Beam", description: "A glowing orb fires a concentrated beam" },
  { id: "shadow_burst", label: "Spirit Burst", description: "An expanding ring of energy and sparks" },
  { id: "thorn_volley", label: "Thorn Volley", description: "A fan of enchanted projectiles" },
  { id: "lightning", label: "Lightning Strike", description: "A jagged elemental strike" },
] as const;
export const enemyAttackEffectSchema = z.enum(["slash", "orb_beam", "shadow_burst", "thorn_volley", "lightning"]);
export const enemyCombatStyleSchema = z.object({
  effect: enemyAttackEffectSchema,
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
}).strict();
export type EnemyCombatStyle = z.infer<typeof enemyCombatStyleSchema>;
export const DEFAULT_ENEMY_COMBAT_STYLE: EnemyCombatStyle = { effect: "slash", color: "#e8b55e" };
// Positive bounded integers protect health/damage calculations.
export const enemyStatSchema = z.number().int().min(1).max(1_000_000);
export const ENEMY_COMBAT_STYLE_PREFIX = "enemy-combat-style:";
export const enemyCombatStyleKey = (id: string) => ENEMY_COMBAT_STYLE_PREFIX + id;
export function readEnemyCombatStyle(raw: unknown): EnemyCombatStyle | undefined {
  try {
    const parsed = enemyCombatStyleSchema.safeParse(typeof raw === "string" ? JSON.parse(raw) : raw);
    return parsed.success ? parsed.data : undefined;
  } catch { return undefined; }
}

/** A saved style opts a catalog entry into its explicit stats; the historical
 * auto-scaled encounters are unchanged until the administrator configures it. */
export function enemyConfiguredStats(atk: unknown, health: unknown, style: EnemyCombatStyle | undefined) {
  const a = enemyStatSchema.safeParse(atk), h = enemyStatSchema.safeParse(health);
  return style && a.success && h.success ? { attack: a.data, maxHealth: h.data } : undefined;
}
export function enemyHealthBarVisible(health: number, maxHealth: number) {
  return Number.isFinite(health) && Number.isFinite(maxHealth) && health > 0 && health < maxHealth;
}
