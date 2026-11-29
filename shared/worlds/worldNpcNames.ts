// Match a named NPC (including titles), not other similarly named artwork.
function npcFirstName(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase().split(/\s+/)[0] : "";
}

export function isRetiredWorldNpc(name: unknown): boolean {
  return npcFirstName(name) === "beau";
}

export function isJansonNpc(name: unknown): boolean {
  const first = npcFirstName(name);
  return first === "janson" || first === "jenson";
}
