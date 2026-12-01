import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_EXCHANGE_RATE, exchangeBalances, exchangeQuote, parseExchangeOrder, parseExchangeRate } from "../shared/worlds/worldBankExchange";
import { BANK_MAX_COINS } from "../shared/worlds/worldBanks";

const rate = { coins: 25, essence: 4, enabled: true, revision: 1 };
test("world bank exchange is paused until configured; exact reciprocal quotes", () => {
  assert.equal(exchangeQuote(DEFAULT_EXCHANGE_RATE, "coins-to-essence", 1), null);
  assert.equal(exchangeQuote(rate, "coins-to-essence", 50), 8);
  assert.equal(exchangeQuote(rate, "essence-to-coins", 8), 50);
  for (const amount of [0, -1, 25.5, 26, Infinity, BANK_MAX_COINS + 1]) assert.equal(exchangeQuote(rate, "coins-to-essence", amount), null);
  assert.equal(exchangeQuote({ ...rate, coins: 1, essence: BANK_MAX_COINS }, "coins-to-essence", 2), null);
  const state = { coins: 75, essence: 12, rate };
  const next = exchangeBalances(state, "coins-to-essence", 50)!;
  assert.deepEqual(next, { coins: 25, essence: 20 });
  assert.deepEqual(exchangeBalances({ ...next, rate }, "essence-to-coins", 8), { coins: 75, essence: 12 });
  assert.equal(exchangeBalances(state, "coins-to-essence", 100), null);
  assert.equal(exchangeBalances({ coins: BANK_MAX_COINS, essence: 10, rate }, "essence-to-coins", 4), null);
});
test("exchange inputs reject invalid amounts, spoofed directions and malformed rate settings", () => {
  assert.deepEqual(parseExchangeRate(rate), rate);
  for (const bad of [{ ...rate, coins: 0 }, { ...rate, essence: -1 }, { ...rate, enabled: "true" }, { ...rate, revision: -1 }, { ...rate, coins: 1.5 }]) assert.equal(parseExchangeRate(bad), null);
  const order = { direction: "coins-to-essence", amount: 25, revision: 1, actionId: "12345678-1234-1234-1234-123456789ABC" };
  assert.equal(parseExchangeOrder(order)?.actionId, order.actionId.toLowerCase());
  for (const bad of [{ ...order, direction: "mint" }, { ...order, amount: 0 }, { ...order, amount: "25" }, { ...order, revision: -1 }, { ...order, actionId: "not-a-uuid" }]) assert.equal(parseExchangeOrder(bad), null);
});
