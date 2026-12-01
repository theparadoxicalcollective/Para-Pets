import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { BANK_BUTTONS, BANK_DEFAULTS, BANK_MAX_COINS, bankButtonAction, bankButtonsValid, bankOpeningFee, bankTransfer, bankerPhaseImage, installBankButtons, parseBankSettings, validBankAmount } from "../shared/worlds/worldBanks";
import { parseRoomButtons, ROOM_BUTTON_LIMIT } from "../shared/worlds/worldRoomButtons";

test("bank buttons retain existing Elysian geometry and leave unrelated room buttons inert", () => {
  const open = { id: randomUUID(), label: "Open Account", x: .2, y: .4, width: .17, height: .11 };
  const extra = { ...open, id: randomUUID(), label: "Secret room" };
  const buttons = installBankButtons([open, extra])!;
  assert.ok(bankButtonsValid(buttons, true));
  assert.equal(bankButtonsValid(buttons, false), false);
  assert.equal(bankButtonAction(extra.id), null);
  assert.deepEqual(buttons.find(b => bankButtonAction(b.id) === "account"), { ...open, id: BANK_BUTTONS[0].id });
  assert.deepEqual(buttons.find(b => b.id === extra.id), extra);
  assert.deepEqual(installBankButtons(buttons), buttons);
  assert.ok(parseRoomButtons(buttons));
  assert.equal(bankButtonsValid(buttons.slice(0, -1), true), false);
  assert.equal(bankButtonsValid(buttons.map(b => b.id === BANK_BUTTONS[0].id ? { ...b, label: "Other" } : b), true), false);
  assert.equal(installBankButtons(Array.from({ length: ROOM_BUTTON_LIMIT }, () => ({ ...extra, id: randomUUID() }))), null);
});
test("opening fees advance globally from last paid amount and honor each bank minimum", () => {
  assert.equal(bankOpeningFee(100, null), 100);
  assert.equal(bankOpeningFee(100, 100), 300);
  assert.equal(bankOpeningFee(100, 300), 500);
  assert.equal(bankOpeningFee(800, 300), 800);
  assert.equal(bankOpeningFee(100, 800), 1000);
  assert.equal(bankOpeningFee(100, BANK_MAX_COINS), null);
});
test("settings accept only explicit integral prices, valid box counts and catalog identity", () => {
  assert.deepEqual(parseBankSettings(BANK_DEFAULTS), BANK_DEFAULTS);
  for (const changes of [{accountOpeningPrice: 99}, {lockBoxPrice: "100"}, {lockBoxPrice: 0},
    {lockBoxCount: 0}, {lockBoxCount: 101}, {lockBoxCount: 1.5}, {bankerNpcId: "/wrong/path"}])
    assert.equal(parseBankSettings({ ...BANK_DEFAULTS, ...changes }), null);
  assert.equal(parseBankSettings({ ...BANK_DEFAULTS, bankerNpcId: randomUUID() })?.lockBoxCount, 12);
});
test("whole-coin transfers conserve the combined balance and reject overflow and overspending", () => {
  for (const invalid of [0, -1, 0.5, NaN, Infinity, "100", BANK_MAX_COINS + 1]) assert.equal(validBankAmount(invalid), false);
  assert.deepEqual(bankTransfer("deposit", 400, 500, 200), { coins: 100, balance: 600 });
  assert.deepEqual(bankTransfer("withdraw", 600, 100, 600), { coins: 700, balance: 0 });
  assert.equal(bankTransfer("deposit", 501, 500, 200), null);
  assert.equal(bankTransfer("withdraw", 201, 500, 200), null);
  assert.equal(bankTransfer("withdraw", 1, BANK_MAX_COINS, 1), null);
  assert.equal(bankTransfer("deposit", 1, 1, BANK_MAX_COINS), null);
});
test("banker phases use the uploaded expression and gracefully fall back to base artwork", () => {
  const banker = { id: randomUUID(), name: "Teller", imageUrl: "/base.png", phases: { happy: "/happy.png", talking_casual: "/talk.png" } };
  assert.equal(bankerPhaseImage(banker, "happy"), "/happy.png");
  assert.equal(bankerPhaseImage(banker, "talking_casual"), "/talk.png");
  assert.equal(bankerPhaseImage(banker, "talking_eyes_closed"), "/base.png");
});
