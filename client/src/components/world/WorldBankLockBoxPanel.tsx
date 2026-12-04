import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LockKeyhole, LockKeyholeOpen, ArrowDownToLine, ArrowUpFromLine } from "lucide-react";
import { GAME_ITEM_GROUPS, GAME_ITEM_CATEGORY_LABELS, gameItemCategoriesForGroup, type GameItemGroupKey, type GameItemCategoryKey } from "@shared/itemTaxonomy";
import { LOCK_BOX_CAPACITY, type LockBoxContents, type LockBoxItem, type LockBoxMutation, type LockBoxState } from "@shared/worlds/worldBankLockBoxes";
import type { BankState } from "@shared/worlds/worldBanks";
import { compareInventoryByRarityThenName } from "@/lib/inventorySort";
import { bankRequest, BankRequestError, usePlayerLockBoxes } from "@/lib/worldBankApi";
import { PLAYER_CURRENCY_QUERY_KEY } from "@/hooks/usePlayerCurrencyBalances";
import { PARA_PETS_COIN_IMAGE } from "@/lib/coinAssets";

const button = "game-message-choice game-message-choice--primary min-h-11 text-xs disabled:opacity-45";
const secondary = "game-message-choice min-h-11 text-xs disabled:opacity-45";
const coin = (amount: number) => <span className="inline-flex items-center gap-1 font-semibold tabular-nums"><img src={PARA_PETS_COIN_IMAGE} alt="" className="h-4 w-4 object-contain"/>{amount.toLocaleString()}</span>;
const numerals = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
export function lockBoxLabel(number: number) { return numerals[number - 1] ?? String(number); }
function ItemImage({ item }: { item: LockBoxItem }) {
  return item.imageUrl ? <img src={item.imageUrl} alt="" loading="lazy" className="h-11 w-full object-contain"/> : <LockKeyhole size={22} className="mx-auto text-[#633b09]"/>;
}
type Selection = { kind: "deposit" | "withdraw"; item: LockBoxItem; actionId: string };
export default function WorldBankLockBoxPanel({ url, userId, coins, initialNumber, onBack, onBusy, ownedOnly = false }: {
  url: string; userId: string; coins: number; initialNumber?: number; onBack: () => void; onBusy: (busy: boolean) => void; ownedOnly?: boolean;
}) {
  const cache = useQueryClient();
  const query = usePlayerLockBoxes(url, userId, true);
  const [number, setNumber] = useState<number | null>(initialNumber ?? null);
  const [purchase, setPurchase] = useState<{ number: number; price: number } | null>(null);
  const [mode, setMode] = useState<"box" | "deposit" | "withdraw">("box");
  const [group, setGroup] = useState<GameItemGroupKey>("items");
  const [category, setCategory] = useState<GameItemCategoryKey | "all">("all");
  const [selection, setSelection] = useState<Selection | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const sending = useRef(false);
  const [uncertain, setUncertain] = useState(false);
  const boxes = query.data?.boxes;
  const owned = number !== null && boxes?.owned.some(b => b.number === number);
  const boxUrl = url + "/lock-boxes/" + number;
  const contents = useQuery<LockBoxContents>({ queryKey: [boxUrl, userId], queryFn: ({ signal }) => bankRequest(boxUrl, "GET", undefined, signal),
    enabled: !!owned, staleTime: 0, retry: false });
  const inventory = useQuery<LockBoxItem[]>({ queryKey: [boxUrl + "/inventory", userId], queryFn: ({ signal }) => bankRequest(boxUrl + "/inventory", "GET", undefined, signal),
    enabled: !!owned && mode === "deposit", staleTime: 0, retry: false });
  const setBoxes = (next: LockBoxState) => cache.setQueryData<typeof query.data>([url + "/lock-boxes", userId], old => old ? { ...old, boxes: next } : old);
  function clear() { setError(""); setNotice(""); setSelection(null); setPurchase(null); setUncertain(false); }
  function choose(n: number) { clear(); setMode("box"); setNumber(n); }
  async function run(task: () => Promise<void>) {
    if (sending.current) return;
    sending.current = true; setBusy(true); onBusy(true); setError("");
    try { await task(); setUncertain(false); }
    catch (err) {
      const unknown = !(err instanceof BankRequestError) || err.status >= 500;
      setUncertain(unknown);
      setError(unknown ? "The reply was interrupted. Retry the same confirmation safely." : err instanceof Error ? err.message : "The banker could not complete the request.");
      void query.refetch(); if (owned) { void contents.refetch(); if (mode === "deposit") void inventory.refetch(); }
      void cache.invalidateQueries({ queryKey: PLAYER_CURRENCY_QUERY_KEY });
      void cache.invalidateQueries({ queryKey: [url, userId] });
    } finally { sending.current = false; setBusy(false); onBusy(false); }
  }
  function confirmPurchase() {
    if (!purchase || ownedOnly) return;
    void run(async () => {
      await Promise.all([cache.cancelQueries({ queryKey: [url, userId] }), cache.cancelQueries({ queryKey: [url + "/lock-boxes", userId] }), cache.cancelQueries({ queryKey: PLAYER_CURRENCY_QUERY_KEY })]);
      const receipt = await bankRequest<{ coins: number; boxes: LockBoxState }>(url + "/lock-boxes/" + purchase.number + "/purchase", "POST", { quotedPrice: purchase.price });
      setBoxes(receipt.boxes);
      cache.setQueryData<BankState | null>([url, userId], old => old ? { ...old, coins: receipt.coins } : old);
      cache.setQueryData(PLAYER_CURRENCY_QUERY_KEY, (old: any) => old ? { ...old, coins: receipt.coins } : old);
      void cache.invalidateQueries({ queryKey: PLAYER_CURRENCY_QUERY_KEY });
      void cache.invalidateQueries({ queryKey: [url, userId] });
      setPurchase(null); setNumber(purchase.number); setNotice("Your key is ready. This lock box is yours!");
    });
  }
  function confirmItem() {
    if (!selection) return;
    const payload: LockBoxMutation = { kind: selection.kind, actionId: selection.actionId, itemId: selection.item.id,
      ...(selection.kind === "deposit" ? { source: selection.item.source } : {}) };
    void run(async () => {
      const receipt = await bankRequest<{ contents: LockBoxContents; boxes: LockBoxState }>(boxUrl + "/items", "POST", payload);
      await Promise.all([cache.cancelQueries({ queryKey: [boxUrl, userId] }), cache.cancelQueries({ queryKey: [url + "/lock-boxes", userId] })]);
      cache.setQueryData([boxUrl, userId], receipt.contents); setBoxes(receipt.boxes);
      setNotice(selection.kind === "deposit" ? "Your treasure is safely stored." : "Your treasure is back in your bag.");
      setSelection(null); setMode("box");
      void cache.invalidateQueries({queryKey:["world-exploration-bag",userId]});
      for (const key of [boxUrl + "/inventory", "/api/inventory", "/api/fishing/inventory", "/api/pet-house/decor/inventory"])
        void cache.invalidateQueries({ queryKey: [key] });
    });
  }
  const slotCount = contents.data?.slots.length ?? 0;
  const picked = inventory.data?.filter(item => gameItemCategoriesForGroup(group).includes(item.category) &&
    (category === "all" || category === item.category)).sort(compareInventoryByRarityThenName) ?? [];
  return <div className="space-y-2 text-sm">
    <div className="flex items-center justify-between gap-2">
      <h3 className="font-serif font-semibold text-[#633b09]">{number === null ? "Lock boxes" : "Lock box " + lockBoxLabel(number)}</h3>
      <button type="button" className={secondary} disabled={busy || uncertain} onClick={() => {
        if (selection || purchase) { clear(); return; }
        if (mode !== "box") { clear(); setMode("box"); return; }
        if (number !== null) { clear(); setNumber(null); } else onBack();
      }}>Back</button>
    </div>
    {query.isError && <button className={button + " w-full"} onClick={() => void query.refetch()}>Retry loading lock boxes</button>}
    {!boxes && !query.isError && <p role="status">Preparing your keys…</p>}
    {boxes && number === null && <>
      <p className="text-xs text-[#633b09]">Choose a numbered box. Each holds {LOCK_BOX_CAPACITY} treasures.{!ownedOnly && <> A new key costs {coin(boxes.price)}.</>}</p>
      <div className="grid max-h-[44vh] grid-cols-4 gap-1.5 overflow-y-auto">
        {Array.from({ length: boxes.count }, (_, i) => {
          const n = i + 1, box = boxes.owned.find(b => b.number === n);
          if (ownedOnly && !box) return null;
          return <button key={n} className={button + " flex flex-col items-center gap-1 px-1"} onClick={() => choose(n)} aria-label={"Lock box " + n + (box ? ", owned" : ", available")}>
            {box ? <LockKeyholeOpen size={18}/> : <LockKeyhole size={18}/>}
            <strong>{lockBoxLabel(n)}</strong><span className="text-[10px] font-normal">{box ? box.occupied + "/13" : "Available"}</span>
          </button>;
        })}
      </div>
    </>}
    {!ownedOnly && boxes && number !== null && !owned && !purchase && <>
      {number > boxes.count ? <p>This box is no longer available.</p> : <>
        <div className="flex items-center gap-3 rounded-lg border border-[#b99a4c]/30 bg-[#a46a20]/10 p-3">
          <LockKeyhole size={30} className="shrink-0 text-[#633b09]"/><p>Shall we cut a key for this vault? Your own lock box can hold 13 treasured items.</p>
        </div>
        <button className={button + " w-full"} disabled={coins < boxes.price || query.isFetching} onClick={() => { setPurchase({ number, price: boxes.price }); setError(""); }}>Purchase · {coin(boxes.price)}</button>
        {coins < boxes.price && <p className="text-xs">You need more coins on hand.</p>}
      </>}
    </>}
    {!ownedOnly && purchase && <div className="space-y-2 rounded-lg border border-[#b99a4c]/40 bg-[#a46a20]/10 p-3">
      <p>Purchase lock box {lockBoxLabel(purchase.number)} for {coin(purchase.price)}?</p>
      <div className="grid grid-cols-2 gap-2"><button className={secondary} disabled={busy || uncertain} onClick={clear}>Cancel</button>
        <button className={button} disabled={busy || (!uncertain && !owned && (coins < purchase.price || boxes?.price !== purchase.price))}
          onClick={confirmPurchase}>{busy ? "Working…" : uncertain ? "Retry" : "Confirm purchase"}</button></div>
    </div>}
    {ownedOnly && boxes && number !== null && !owned && <p role="status">This lock box isn’t available.</p>}
    {owned && !purchase && <>
      {contents.isError && <button className={button + " w-full"} onClick={() => void contents.refetch()}>Retry loading contents</button>}
      {!contents.data && !contents.isError && <p role="status">Unlocking your box…</p>}
      {contents.data && !selection && mode !== "deposit" && <>
        <p className="text-xs text-[#633b09]">{slotCount} of {LOCK_BOX_CAPACITY} slots filled{mode === "withdraw" ? " · Choose a treasure to retrieve." : ""}</p>
        <div className="grid grid-cols-4 gap-1.5" aria-label="Lock box slots">
          {Array.from({ length: LOCK_BOX_CAPACITY }, (_, i) => {
            const item = contents.data!.slots.find(s => s.slot === i + 1);
            return <button key={i} type="button" aria-label={"Slot " + (i + 1) + (item ? ": " + item.name : ": Empty")}
              disabled={!item || mode !== "withdraw" || busy || contents.isFetching}
              className={"relative min-h-[59px] min-w-0 rounded-md border px-1 py-1 text-[10px] leading-tight " + (item ? "border-[#bd9b56]/70 bg-[#a46a20]/10" : "border-[#bd9b56]/25 bg-[#a46a20]/10")}
              onClick={() => item && setSelection({ kind: "withdraw", item, actionId: crypto.randomUUID() })}>
              {item ? <><ItemImage item={item}/><span className="line-clamp-2">{item.name}</span></> : <span className="text-[#775021]">{i + 1}</span>}
            </button>;
          })}
        </div>
        {mode === "box" && <div className="grid grid-cols-2 gap-2">
          <button className={button + " flex items-center justify-center gap-1"} disabled={slotCount >= LOCK_BOX_CAPACITY || contents.isFetching} onClick={() => { clear(); setMode("deposit"); }}><ArrowDownToLine size={15}/> Deposit</button>
          <button className={button + " flex items-center justify-center gap-1"} disabled={!slotCount || contents.isFetching} onClick={() => { clear(); setMode("withdraw"); }}><ArrowUpFromLine size={15}/> Withdrawal</button>
        </div>}
      </>}
      {mode === "deposit" && !selection && <>
        <p className="text-xs text-[#633b09]">Choose one item from your bag. Equipped, listed, placed and living pets or homes stay out of storage.</p>
        <select className="min-h-11 w-full rounded-lg border px-2 text-xs" aria-label="Bag group" value={group} onChange={e => { setGroup(e.target.value as GameItemGroupKey); setCategory("all"); }}>
          {GAME_ITEM_GROUPS.map(g => <option key={g.key} value={g.key}>{g.label}</option>)}
        </select>
        <div className="flex flex-wrap gap-1">{(["all", ...gameItemCategoriesForGroup(group)] as const).map(c =>
          <button key={c} className={"game-message-choice text-[11px] " + (c === category ? "game-message-choice--primary" : "")}
            aria-pressed={c === category} onClick={() => setCategory(c)}>{c === "all" ? "All" : GAME_ITEM_CATEGORY_LABELS[c]}</button>)}</div>
        {inventory.isError ? <button className={button} onClick={() => void inventory.refetch()}>Retry bag</button> :
          inventory.isLoading ? <p role="status">Opening your bag…</p> : !picked.length ? <p className="py-3 text-center text-xs">No storable items in this category.</p> :
          <div className="grid max-h-[38vh] grid-cols-3 gap-1.5 overflow-y-auto">
            {picked.map(item => <button key={item.source + item.id} className={button + " relative min-w-0 px-1 text-[10px] leading-tight"} disabled={inventory.isFetching}
              onClick={() => setSelection({ kind: "deposit", item, actionId: crypto.randomUUID() })}><ItemImage item={item}/><span className="line-clamp-2">{item.name}</span>
              {item.quantity > 1 && <span className="absolute right-1 top-1 rounded bg-[#a46a20]/10 px-1">×{item.quantity}</span>}</button>)}
          </div>}
      </>}
      {selection && <div className="space-y-2 rounded-lg border border-[#b99a4c]/40 bg-[#a46a20]/10 p-3">
        <ItemImage item={selection.item}/>
        <p className="text-center">{selection.kind === "deposit" ? "Deposit" : "Withdraw"} one <strong>{selection.item.name}</strong>?</p>
        <div className="grid grid-cols-2 gap-2">
          <button className={secondary} disabled={busy || uncertain} onClick={clear}>Cancel</button>
          <button className={button} disabled={busy} onClick={confirmItem}>{busy ? "Working…" : uncertain ? "Retry transfer" : "Confirm"}</button>
        </div>
      </div>}
    </>}
    {error && <p role="alert" className="rounded-lg bg-[#a46a20]/10 p-2 text-xs game-message-note">{error}</p>}
    {notice && <p role="status" className="text-center text-xs text-[#633b09]">{notice}</p>}
  </div>;
}
