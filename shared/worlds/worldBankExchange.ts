import { BANK_MAX_COINS, validBankAmount } from "./worldBanks";

export type ExchangeDirection = "coins-to-essence" | "essence-to-coins";
export type ExchangeRate = { coins: number; essence: number; enabled: boolean; revision: number };
export type ExchangeState = { coins: number; essence: number; rate: ExchangeRate };
export type ExchangeOrder = { direction: ExchangeDirection; amount: number; revision: number; actionId: string };
export const DEFAULT_EXCHANGE_RATE: ExchangeRate = { coins: 1, essence: 1, enabled: false, revision: 0 };
export const WORLD_BANK_EXCHANGE_ADMIN_URL = "/api/admin/world-bank-exchange";
export const EXCHANGE_RATE_KEY = "world-bank-exchange-rate";

// One reciprocal rate, shared by every bank. Only complete whole-number
// lots can be exchanged: no rounding, fractional currency or cross-bank profit.
export function parseExchangeRate(value: unknown): ExchangeRate | null {
  if (!value || typeof value !== "object") return null;
  const r = value as Partial<ExchangeRate>;
  if (!validBankAmount(r.coins) || !validBankAmount(r.essence) || typeof r.enabled !== "boolean" ||
      typeof r.revision !== "number" || !Number.isSafeInteger(r.revision) || r.revision < 0 || r.revision >= BANK_MAX_COINS) return null;
  return { coins: r.coins, essence: r.essence, enabled: r.enabled, revision: r.revision };
}
export function parseExchangeOrder(value: unknown): ExchangeOrder | null {
  if (!value || typeof value !== "object") return null;
  const r = value as Partial<ExchangeOrder>;
  if ((r.direction !== "coins-to-essence" && r.direction !== "essence-to-coins") || !validBankAmount(r.amount) ||
      typeof r.revision !== "number" || !Number.isSafeInteger(r.revision) || r.revision < 0 ||
      typeof r.actionId !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(r.actionId)) return null;
  return { direction: r.direction, amount: r.amount, revision: r.revision, actionId: r.actionId.toLowerCase() };
}
export function exchangeUnits(rate: ExchangeRate, direction: ExchangeDirection) {
  return direction === "coins-to-essence" ? { from: rate.coins, to: rate.essence } : { from: rate.essence, to: rate.coins };
}
export function exchangeQuote(rate: ExchangeRate, direction: ExchangeDirection, amount: number): number | null {
  if (!rate.enabled || !validBankAmount(amount) || !validBankAmount(rate.coins) || !validBankAmount(rate.essence)) return null;
  const { from, to } = exchangeUnits(rate, direction);
  if (amount % from !== 0 || amount / from > Math.floor(BANK_MAX_COINS / to)) return null;
  return amount / from * to;
}
export function exchangeBalances(state: ExchangeState, direction: ExchangeDirection, amount: number) {
  const received = exchangeQuote(state.rate, direction, amount);
  if (received === null) return null;
  const coins = direction === "coins-to-essence" ? state.coins - amount : state.coins + received;
  const essence = direction === "coins-to-essence" ? state.essence + received : state.essence - amount;
  return [coins, essence].every(n => Number.isInteger(n) && n >= 0 && n <= BANK_MAX_COINS) ? { coins, essence } : null;
}
