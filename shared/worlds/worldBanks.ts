import { isNpcPhase, type NpcPhase } from "../npcPhases";
import { validSceneId } from "./worldSceneContent";
import { ROOM_BUTTON_LIMIT, parseRoomButtons, type RoomButton } from "./worldRoomButtons";

export const BANK_MAX_COINS = 2_147_483_647;
export const BANK_OPENING_INCREMENT = 200;
export const BANK_MIN_OPENING_FEE = 100;
export const BANK_DEFAULTS = { accountOpeningPrice: 100, lockBoxPrice: 100, lockBoxCount: 12, bankerNpcId: null } as const;

// Fixed IDs are scoped to a single room's button list, never global actions.
// Existing ordinary room buttons remain inert even if they have the same label.
export const BANK_BUTTONS = [
  { id: "b0000000-0000-4000-8000-000000000001", label: "Open Account", x: .65, y: .42, width: .26, height: .14 },
  { id: "b0000000-0000-4000-8000-000000000002", label: "Lock Boxes", x: .36, y: .16, width: .28, height: .28 },
  { id: "b0000000-0000-4000-8000-000000000003", label: "Exchange", x: .05, y: .42, width: .26, height: .14 },
] as const;
export type BankAction = "account" | "lockBoxes" | "exchange";
export function bankButtonAction(id: string): BankAction | null {
  return id === BANK_BUTTONS[0].id ? "account" : id === BANK_BUTTONS[1].id ? "lockBoxes" : id === BANK_BUTTONS[2].id ? "exchange" : null;
}
export function bankButtonsValid(buttons: RoomButton[], enabled: boolean): boolean {
  return BANK_BUTTONS.every(base => enabled
    ? buttons.some(button => button.id === base.id && button.label === base.label)
    : !buttons.some(button => button.id === base.id));
}
/** Preserve geometry already authored for the three signs. Other, unrelated
 * buttons remain untouched. If the room is full, require the admin to free space. */
export function installBankButtons(buttons: RoomButton[]): RoomButton[] | null {
  const remaining = [...buttons];
  const installed = BANK_BUTTONS.map(base => {
    const name = (label: string) => {
      const normalized = label.trim().toLowerCase().replace(/\s+/g, " ");
      return ["lock box", "lockbox", "lockboxes"].includes(normalized) ? "lock boxes" : normalized;
    };
    const reservedIndex = remaining.findIndex(b => b.id === base.id);
    const existingIndex = reservedIndex >= 0 ? reservedIndex : remaining.findIndex(b => name(b.label) === name(base.label));
    const existing = existingIndex < 0 ? null : remaining.splice(existingIndex, 1)[0];
    return { ...base, ...(existing ? { x: existing.x, y: existing.y, width: existing.width, height: existing.height } : {}) };
  });
  const next = [...remaining, ...installed];
  return next.length <= ROOM_BUTTON_LIMIT && parseRoomButtons(next) ? next : null;
}

export type BankSettings = {
  accountOpeningPrice: number;
  lockBoxPrice: number;
  lockBoxCount: number;
  bankerNpcId: string | null;
};
export const BANKER_MIN_SIZE = 40;
export const BANKER_MAX_SIZE = 500;
// Stored independently from membership/settings and the room's three hotspots.
export type BankerPosition = { xPct: number; yPct: number; size: number; flipped: boolean };
export type BankerPlacement = BankerPosition & { revision: number };
export const DEFAULT_BANKER_PLACEMENT: BankerPlacement = { xPct: .5, yPct: .56, size: 180, flipped: false, revision: 0 };
export const bankerPlacementKey = (worldId: string, buildingId: string) => "world-bank-banker-placement:" + worldId + ":" + buildingId;
export function parseBankerPosition(value: unknown): BankerPosition | null {
  if (!value || typeof value !== "object") return null;
  const p = value as Partial<BankerPosition>;
  if (typeof p.xPct !== "number" || !Number.isFinite(p.xPct) || p.xPct < 0 || p.xPct > 1 ||
      typeof p.yPct !== "number" || !Number.isFinite(p.yPct) || p.yPct < 0 || p.yPct > 1 ||
      typeof p.size !== "number" || !Number.isInteger(p.size) || p.size < BANKER_MIN_SIZE || p.size > BANKER_MAX_SIZE ||
      typeof p.flipped !== "boolean") return null;
  return { xPct: p.xPct, yPct: p.yPct, size: p.size, flipped: p.flipped };
}
export type BankConfig = BankSettings & { revision: number; bankerPlacement: BankerPlacement };
export type BankAccount = { balance: number; openingFee: number };
export type BankBalances = { coins: number; account: BankAccount | null; openingFee: number | null };
export type Banker = { id: string; name: string; imageUrl: string; phases: Partial<Record<NpcPhase, string>> };
export type BankState = BankBalances & { name: string; buttons: RoomButton[]; banker: Banker | null; bankerPlacement: BankerPlacement | null };
export function validBankAmount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= BANK_MAX_COINS;
}
export function parseBankSettings(value: unknown): BankSettings | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Partial<BankSettings>;
  if (!validBankAmount(v.accountOpeningPrice) || v.accountOpeningPrice < BANK_MIN_OPENING_FEE ||
    !validBankAmount(v.lockBoxPrice) || typeof v.lockBoxCount !== "number" ||
    !Number.isInteger(v.lockBoxCount) || v.lockBoxCount < 1 || v.lockBoxCount > 100 ||
    !(v.bankerNpcId === null || validSceneId(v.bankerNpcId))) return null;
  return { accountOpeningPrice: v.accountOpeningPrice, lockBoxPrice: v.lockBoxPrice, lockBoxCount: v.lockBoxCount, bankerNpcId: v.bankerNpcId };
}
/** The configured opening fee is a floor, never a way to reset progression. */
export function bankOpeningFee(minimum: number, lastPaid: number | null): number | null {
  const fee = Math.max(minimum, BANK_MIN_OPENING_FEE, lastPaid === null ? 0 : lastPaid + BANK_OPENING_INCREMENT);
  return validBankAmount(fee) ? fee : null;
}

export type BankTransferKind = "deposit" | "withdraw";
export function bankTransfer(kind: BankTransferKind, amount: number, coins: number, balance: number):
  { coins: number; balance: number } | null {
  if (!validBankAmount(amount) || !Number.isInteger(coins) || coins < 0 || coins > BANK_MAX_COINS ||
      !Number.isInteger(balance) || balance < 0 || balance > BANK_MAX_COINS) return null;
  const next = kind === "deposit" ? { coins: coins - amount, balance: balance + amount }
    : kind === "withdraw" ? { coins: coins + amount, balance: balance - amount } : null;
  return next && next.coins >= 0 && next.balance >= 0 && next.coins <= BANK_MAX_COINS && next.balance <= BANK_MAX_COINS ? next : null;
}
export function bankerPhaseImage(banker: Banker, phase: NpcPhase): string {
  return isNpcPhase(phase) ? banker.phases[phase] || banker.imageUrl : banker.imageUrl;
}
export const adminBankUrl = (worldId: string, buildingId: string) => "/api/admin/world-editor/" + worldId + "/buildings/" + buildingId + "/bank";
export const playerBankUrl = (worldId: string, buildingId: string) => "/api/worlds/" + worldId + "/buildings/" + buildingId + "/bank";
