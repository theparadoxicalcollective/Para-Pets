import { isValidPlayerTimeZone, localClockMinutes } from "../playerTimeZone";

// Match the existing World/Park interior artwork clock, rather than the
// gradual lighting fade or the independent scenery-animal sleep schedule.
export const WORLD_NPC_DAY_START_MINUTE = 6 * 60;
export const WORLD_NPC_NIGHT_START_MINUTE = 19 * 60;
export const WORLD_NPC_AWAY_MESSAGE = "NPCs return at 6:00 AM. Come back during the day.";

export function worldNpcsAvailableAt(date: Date, timeZone?: string | null): boolean {
  const minute = localClockMinutes(date, timeZone);
  return minute >= WORLD_NPC_DAY_START_MINUTE && minute < WORLD_NPC_NIGHT_START_MINUTE;
}

/** NPC quest actions use server time and the saved player's zone. Older
 * accounts without a zone use the same detected device zone as the client;
 * an omitted or invalid fallback is UTC, never the server's host timezone. */
export function worldNpcQuestAvailableAt(date: Date, playerZone: unknown, deviceZone: unknown): boolean {
  return worldNpcsAvailableAt(date, isValidPlayerTimeZone(playerZone) ? playerZone :
    isValidPlayerTimeZone(deviceZone) ? deviceZone : "UTC");
}
