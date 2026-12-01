import { and, eq } from "drizzle-orm";
import { gameSettings, users, worldBankAccounts } from "@shared/schema";
import { DEFAULT_EXCHANGE_RATE, EXCHANGE_RATE_KEY, exchangeBalances, parseExchangeRate, type ExchangeRate, type ExchangeOrder, type ExchangeState } from "@shared/worlds/worldBankExchange";
import { BankError, resolveBank, type Store, type Tx, type Viewer } from "./worldBanks";

export async function loadExchangeRate(db: Store | Tx, lock = false): Promise<ExchangeRate> {
  const query = db.select({ value: gameSettings.value }).from(gameSettings).where(eq(gameSettings.key, EXCHANGE_RATE_KEY));
  const [row] = await (lock ? query.for("share") : query);
  if (!row) return { ...DEFAULT_EXCHANGE_RATE };
  let rate: ExchangeRate | null = null;
  try { rate = parseExchangeRate(JSON.parse(row.value)); } catch {}
  if (!rate) throw new BankError(409, "The exchange rate needs an administrator's attention.");
  return rate;
}

export async function saveExchangeRate(db: Store, requested: ExchangeRate): Promise<ExchangeRate> {
  return db.transaction(async tx => {
    // The first enable and later updates serialize against all exchanges.
    await tx.insert(gameSettings).values({ key: EXCHANGE_RATE_KEY, value: JSON.stringify(DEFAULT_EXCHANGE_RATE) }).onConflictDoNothing();
    await tx.select({ key: gameSettings.key }).from(gameSettings).where(eq(gameSettings.key, EXCHANGE_RATE_KEY)).for("update");
    const rate = await loadExchangeRate(tx);
    if (rate.revision !== requested.revision) throw new BankError(409, "Another administrator changed the exchange rate. Reopen to review it.");
    const next = { ...requested, revision: rate.revision + 1 };
    if (!parseExchangeRate(next)) throw new BankError(400, "Invalid exchange rate.");
    await tx.update(gameSettings).set({ value: JSON.stringify(next) }).where(eq(gameSettings.key, EXCHANGE_RATE_KEY));
    return next;
  });
}

async function memberWallet(tx: Tx, worldId: string, buildingId: string, viewer: Viewer, lock: boolean) {
  const resolved = await resolveBank(tx, worldId, buildingId, viewer, lock);
  if (!resolved) throw new BankError(404, "Bank not found.");
  // Share the same row lock as joins, coin transfers and lock box purchases;
  // the player's wallet is global, while bank membership is local.
  const query = tx.select({ coins: users.coins, essence: users.essence }).from(users).where(eq(users.id, viewer.id));
  const [wallet] = await (lock ? query.for("update") : query);
  if (!wallet) throw new BankError(401, "Sign in to use the bank.");
  const [member] = await tx.select({ userId: worldBankAccounts.userId }).from(worldBankAccounts)
    .where(and(eq(worldBankAccounts.buildingId, buildingId), eq(worldBankAccounts.userId, viewer.id)));
  if (!member) throw new BankError(403, "Open an account with this bank first.");
  return wallet;
}

export async function getExchangeState(db: Store, worldId: string, buildingId: string, viewer: Viewer): Promise<ExchangeState> {
  return db.transaction(async tx => ({ ...await memberWallet(tx, worldId, buildingId, viewer, false), rate: await loadExchangeRate(tx) }));
}

export async function exchangeCurrency(db: Store, worldId: string, buildingId: string, viewer: Viewer, order: ExchangeOrder): Promise<ExchangeState> {
  return db.transaction(async tx => {
    const wallet = await memberWallet(tx, worldId, buildingId, viewer, true);
    // Persist a receipt in the existing keyed settings store (like world quest
    // item receipts). The wallet and receipt commit or roll back together.
    const key = "world-bank-exchange-receipt:" + viewer.id + ":" + order.actionId;
    const value = JSON.stringify({ buildingId, direction: order.direction, amount: order.amount, revision: order.revision });
    const [receipt] = await tx.select({ value: gameSettings.value }).from(gameSettings).where(eq(gameSettings.key, key));
    if (receipt) {
      if (receipt.value !== value) throw new BankError(409, "This exchange reference has already been used.");
      return { ...wallet, rate: await loadExchangeRate(tx) };
    }
    const rate = await loadExchangeRate(tx, true);
    if (!rate.enabled) throw new BankError(409, "The exchange counter is closed for now.");
    if (rate.revision !== order.revision) throw new BankError(409, "The exchange rate has changed. Review a new quote.");
    const next = exchangeBalances({ ...wallet, rate }, order.direction, order.amount);
    if (!next) throw new BankError(400, "Choose a complete exchange amount within your wallet balance and currency limit.");
    await tx.update(users).set(next).where(eq(users.id, viewer.id));
    await tx.insert(gameSettings).values({ key, value });
    return { ...next, rate };
  });
}
