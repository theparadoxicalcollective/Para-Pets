import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Landmark, LockKeyhole, ArrowDownToLine, ArrowUpFromLine } from "lucide-react";
import { PARA_PETS_COIN_IMAGE } from "@/lib/coinAssets";
import { PLAYER_CURRENCY_QUERY_KEY } from "@/hooks/usePlayerCurrencyBalances";
import { BankRequestError, bankRequest } from "@/lib/worldBankApi";
import { bankerPhaseImage, bankTransfer, validBankAmount, type BankAction, type BankBalances, type Banker, type BankState, type BankTransferKind } from "@shared/worlds/worldBanks";
import type { NpcPhase } from "@shared/npcPhases";
import WorldBankLockBoxPanel, { lockBoxLabel } from "./WorldBankLockBoxPanel";
import WorldBankStarterBoxPicker, { type BankBoxRoomGeometry } from "./WorldBankStarterBoxPicker";
import type { LockBoxLayout, LockBoxState } from "@shared/worlds/worldBankLockBoxes";
import WorldBankExchangePanel from "./WorldBankExchangePanel";
import WorldBankPanel from "./WorldBankPanel";

const button = "game-message-choice game-message-choice--primary min-h-11 text-sm disabled:opacity-45";
const secondary = "game-message-choice min-h-11 text-sm disabled:opacity-45";
function Coins({ value, large = false }: { value: number; large?: boolean }) {
  return <span className={"inline-flex items-center justify-center gap-1.5 tabular-nums " + (large ? "text-3xl font-bold" : "font-semibold")}>
    <img src={PARA_PETS_COIN_IMAGE} alt="" className={large ? "h-8 w-8 object-contain" : "h-5 w-5 object-contain"}/>
    {value.toLocaleString()}
  </span>;
}
function useBankerExpression(banker: Banker | null, phase: NpcPhase) {
  const [blink, setBlink] = useState(false);
  useEffect(() => {
    setBlink(false);
    if (!banker || phase !== "talking_casual" || !banker.phases.talking_eyes_closed ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Preload both talking expressions before alternating. Slots never resize.
    for (const url of [bankerPhaseImage(banker, phase), banker.phases.talking_eyes_closed]) {
      const image = new Image(); image.src = url;
    }
    const cycle = window.setInterval(() => setBlink(old => !old), 1350);
    return () => window.clearInterval(cycle);
  }, [banker, phase]);
  return banker ? bankerPhaseImage(banker, blink && phase === "talking_casual" ? "talking_eyes_closed" : phase) : "";
}
export function BankerGuideFigure({ banker, phase, testId="banker-guide-figure" }: { banker: Banker; phase: NpcPhase; testId?:string }) {
  const imageUrl = useBankerExpression(banker, phase);
  return <img src={imageUrl} alt={banker.name} data-testid={testId} draggable={false}
    className="scene-npc-breath h-[150%] w-full object-cover object-top drop-shadow-[0_3px_5px_#0008]"
    onError={e => { if (e.currentTarget.getAttribute("src") !== banker.imageUrl) e.currentTarget.src = banker.imageUrl; }}/>
}
type View = "welcome" | "services" | "confirmJoin" | "chooseBox" | "restricted" | "menu" | "account" | "amount" | "exchange" | "lockboxes";
const memberView = (action: BankAction): View => action === "account" ? "menu" : action === "lockBoxes" ? "lockboxes" : "exchange";
const guideButton = (style: string) => style.replace("px-3", "px-2") + " min-w-0 break-words";
/** Small visible dialogue choices, with an invisible 44px-high hit target. */
export function GuideChoice({ children, onClick, disabled, primary = false }: {
  children: React.ReactNode; onClick: () => void; disabled?: boolean; primary?: boolean;
}) {
  return <button type="button" disabled={disabled} onClick={onClick}
    className="inline-flex min-h-11 min-w-[44px] max-w-full items-center justify-center rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#f4cf80] disabled:opacity-45">
    <span data-testid="bank-guide-choice-face"
      className={"inline-flex min-h-8 min-w-0 max-w-full items-center justify-center game-message-choice game-message-choice--face text-xs leading-tight text-center " +
        (primary ? "game-message-choice--primary" :
          "")}>{children}</span>
  </button>;
}

export default function WorldBankDialog({ url, userId, initialAction, initialNumber, state, refresh, refreshing, onClose,
  lockBoxes, boxGeometry, focusLockBoxes, restoreBankCamera, refreshLockBoxes, boxesRefreshing }: {
  url: string; userId: string; initialAction: BankAction; initialNumber?: number; state: BankState;
  refresh: () => Promise<unknown>; refreshing: boolean; onClose: () => void;
  lockBoxes?: { layout: LockBoxLayout; boxes: LockBoxState }; boxGeometry?: BankBoxRoomGeometry;
  focusLockBoxes: () => void; restoreBankCamera: () => void; refreshLockBoxes: () => Promise<unknown>; boxesRefreshing: boolean;
}) {
  const cache = useQueryClient();
  const [view, setView] = useState<View>(state.account ? memberView(initialAction) : initialAction === "account" ? "welcome" : "restricted");
  const [boxBusy, setBoxBusy] = useState(false);
  const [kind, setKind] = useState<BankTransferKind>("deposit");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const [notice, setNotice] = useState("");
  const [quote, setQuote] = useState<number | null>(null);
  const [freeBoxNumber, setFreeBoxNumber] = useState<number | null>(null);
  const sending = useRef(false);
  const actionId = useRef("");
  const show = (next: View) => { setError(""); setNotice(""); setView(next); };
  const run = async (path: "join" | "transfer", body: object, success: (receipt: BankBalances) => void) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true); setError("");
    try {
      await Promise.all([cache.cancelQueries({ queryKey: [url, userId] }), cache.cancelQueries({ queryKey: PLAYER_CURRENCY_QUERY_KEY })]);
      const receipt = await bankRequest<BankBalances>(url + "/" + path, "POST", body);
      cache.setQueryData<BankState | null>([url, userId], previous => previous ? { ...previous, ...receipt } : previous);
      // Only the wallet coin balance changes; never overwrite essence, XP or
      // other data that may have changed while the banker was open.
      cache.setQueryData(PLAYER_CURRENCY_QUERY_KEY, (old: any) => old ? { ...old, coins: receipt.coins } : old);
      void cache.invalidateQueries({ queryKey: PLAYER_CURRENCY_QUERY_KEY });
      if (path === "join") void cache.invalidateQueries({ queryKey: [url + "/lock-boxes", userId] });
      setUncertain(false);
      success(receipt);
    } catch (err) {
      const unknown = !(err instanceof BankRequestError) || err.status >= 500;
      setUncertain(path === "transfer" && unknown);
      setError(unknown && path === "transfer" ? "The reply was interrupted. Retry this same transfer safely, or check your refreshed balance before leaving." :
        err instanceof Error ? err.message : "The banker could not finish. Try again.");
      if (path === "join" && err instanceof BankRequestError && err.status === 409) {
        setView("services"); setQuote(null); setFreeBoxNumber(null);
      }
      // A lost response may actually have committed. Refresh both balances
      // without re-sending the request; the same transfer ID remains reusable.
      void refresh();
      if (path === "join") void refreshLockBoxes();
      void cache.invalidateQueries({ queryKey: PLAYER_CURRENCY_QUERY_KEY });
    } finally { sending.current = false; setBusy(false); }
  };
  const beginTransfer = (next: BankTransferKind) => {
    setKind(next); setAmount(""); actionId.current = crypto.randomUUID(); setUncertain(false); show("amount");
  };
  const parsed = Number(amount);
  const next = state.account && validBankAmount(parsed) && bankTransfer(kind, parsed, state.coins, state.account.balance);
  // A successful or recovered join immediately opens the account, not another
  // welcome screen. A visitor from a restricted hotspot never sees onboarding.
  const isGuide = view === "welcome" || view === "services" || view === "confirmJoin" || view === "chooseBox";
  const actualView = state.account && isGuide ? "account" :
    state.account && view === "restricted" ? memberView(initialAction) : view;
  const onboarding = actualView === "welcome" || actualView === "services" || actualView === "confirmJoin";
  const title = actualView === "welcome" ? `Welcome to the ${state.name}!` :
    actualView === "services" ? "Our services" :
    actualView === "confirmJoin" ? "Create an account" :
    actualView === "amount" ? kind === "deposit" ? "Deposit coins" : "Withdraw coins" :
    actualView === "account" ? "Your account" : actualView === "exchange" ? "Currency exchange" : state.name;
  const guidePhase: NpcPhase = actualView === "welcome" ? "happy" : "talking_casual";
  const speaking = onboarding || actualView === "menu" || actualView === "amount" || actualView === "exchange";
  const validFreeBox = freeBoxNumber !== null && !!lockBoxes && freeBoxNumber <= lockBoxes.boxes.count;
  if (actualView === "chooseBox" && lockBoxes) return <WorldBankStarterBoxPicker
    layout={lockBoxes.layout} count={lockBoxes.boxes.count} geometry={boxGeometry}
    onChoose={number => { restoreBankCamera(); setFreeBoxNumber(number); show("confirmJoin"); }}
    onBack={() => { restoreBankCamera(); show("confirmJoin"); }}/>;
  return <WorldBankPanel title={title} onClose={onClose} busy={busy || boxBusy} dialogue={onboarding}
    floatingPortrait={speaking && state.banker ? <BankerGuideFigure banker={state.banker} phase={guidePhase}/> : undefined}>
    <div className={speaking ? "space-y-3 pt-1 text-center" : "space-y-3 pt-3"}>
      {state.account && actualView !== "exchange" && !speaking && <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#633b09]">
        <span className="flex items-center gap-1">Coins on hand <Coins value={state.coins}/></span>
        {refreshing && <span role="status">Refreshing…</span>}
      </div>}
      {actualView === "restricted" && <div className="space-y-3 text-center">
        <p className="py-2 text-sm leading-relaxed">See Banker before using these services</p>
        <button type="button" className={button + " w-full"} onClick={onClose}>Okay</button>
      </div>}
      {actualView === "welcome" && <section aria-label="Banker introduction" className="space-y-3 py-3">
        <p className="text-base leading-relaxed">Would you like to learn about our services?</p>
        <div className="clear-both flex items-stretch justify-center gap-x-1.5">
          <GuideChoice primary onClick={() => show("services")}>Continue</GuideChoice>
          <GuideChoice onClick={onClose}>No Thank You</GuideChoice>
        </div>
      </section>}
      {actualView === "services" && <section aria-label="Bank services" className="space-y-3">
        <p className="text-sm leading-relaxed">For a small, one-time fee, you can open an account with us. Members can store special items in Lock Boxes, exchange essence into coins or coins into essence, and deposit or withdraw coins. Your first lock box is included when you open an account.</p>
        <div className="clear-both rounded-lg border border-[#b99a4c]/20 bg-[#a46a20]/10 py-2">
          <p className="text-xs text-[#633b09]">One-time account fee</p>
          {state.openingFee === null ? <p className="text-sm">Membership limit reached</p> : <Coins value={state.openingFee}/>}
        </div>
        <p className="text-sm font-semibold leading-relaxed">Would you like to create an account with us?</p>
        <div className="clear-both flex items-stretch justify-center gap-x-1.5">
          <GuideChoice primary disabled={busy || refreshing || state.openingFee === null || state.coins < state.openingFee}
            onClick={() => { setQuote(state.openingFee); setFreeBoxNumber(null); show("confirmJoin"); }}>Create account</GuideChoice>
          <GuideChoice onClick={onClose}>No Thank You</GuideChoice>
        </div>
        {state.openingFee !== null && state.coins < state.openingFee && <p className="text-xs">Bring a few more coins and I'll keep your vault ready.</p>}
      </section>}
      {actualView === "confirmJoin" && <>
        <p className="text-sm leading-relaxed">Pay the one-time fee to open your account. Choose one numbered lock box to keep for free; any additional boxes cost coins.</p>
        <div className="clear-both rounded-lg border border-[#b99a4c]/20 bg-[#a46a20]/10 py-2">
          <p className="text-xs text-[#633b09]">Membership fee</p>
          {quote !== null && <Coins value={quote}/>}
          <p className="mt-1 px-1 text-[11px] text-[#633b09]">Each future bank costs at least 200 coins more than the last.</p>
        </div>
        <div className="clear-both rounded-lg border border-[#b99a4c]/35 bg-[#a46a20]/10 p-2">
          {validFreeBox ? <p className="font-semibold text-[#365329]">Lock box {lockBoxLabel(freeBoxNumber!)} · Included (0 coins)</p> :
            <p className="text-sm">Choose your included lock box before joining.</p>}
          <button type="button" className={secondary + " mt-1 w-full"} disabled={busy || boxesRefreshing || !lockBoxes}
            onClick={() => { focusLockBoxes(); show("chooseBox"); }}>{validFreeBox ? "Change lock box" : "Choose lock box"}</button>
          {!lockBoxes && !boxesRefreshing && <button type="button" className={secondary + " mt-1 w-full"} onClick={() => void refreshLockBoxes()}>Retry loading lock boxes</button>}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={guideButton(secondary)} disabled={busy} onClick={() => show("services")}>Back</button>
          <button type="button" className={guideButton(button)} disabled={busy || refreshing || boxesRefreshing || !validFreeBox || quote === null || quote !== state.openingFee || state.coins < quote}
            onClick={() => quote !== null && freeBoxNumber !== null && void run("join", { quotedFee: quote, freeBoxNumber }, () => {
              show("account"); setNotice("Your account is open!");
            })}>{busy ? "Opening…" : "Confirm & join"}</button>
        </div>
        {quote !== state.openingFee && <p className="text-xs">The fee has changed. Go back to review the updated price.</p>}
      </>}
      {actualView === "menu" && <>
        <p className="text-sm leading-relaxed">Welcome back! How may I look after your treasures today?</p>
        <div className="clear-both text-xs">Coins on hand <Coins value={state.coins}/></div>
        <button type="button" className={button + " flex w-full items-center justify-center gap-2"} onClick={() => show("account")}><Landmark size={17}/> View account</button>
        <button type="button" className={secondary + " flex w-full items-center justify-between gap-2"} onClick={() => show("lockboxes")}>
          <span className="flex items-center gap-2"><LockKeyhole size={16}/> Purchase lock box</span>
        </button>
      </>}
      {actualView === "account" && state.account && <>
        <div className="space-y-1 rounded-xl border border-[#b99a4c]/30 bg-[#a46a20]/10 px-2 py-5 text-center">
          <p className="font-serif text-sm text-[#633b09]">{state.name}</p>
          <Coins value={state.account.balance} large/>
          <p className="text-xs text-[#633b09]">Bank balance · coins secured in your vault</p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={button + " flex items-center justify-center gap-1.5"} onClick={() => beginTransfer("deposit")}><ArrowDownToLine size={16}/> Deposit</button>
          <button type="button" className={button + " flex items-center justify-center gap-1.5"} onClick={() => beginTransfer("withdraw")}><ArrowUpFromLine size={16}/> Withdraw</button>
        </div>
        <button type="button" className={secondary + " w-full"} onClick={() => show("menu")}>Back to banker</button>
      </>}
      {actualView === "amount" && state.account && <form className="space-y-3" onSubmit={event => {
        event.preventDefault();
        if (validBankAmount(parsed) && (next || uncertain)) void run("transfer", { kind, amount: parsed, actionId: actionId.current }, () => {
          show("account"); setNotice(kind === "deposit" ? "Your coins are safely deposited." : "Your coins are back in your bag.");
        });
      }}>
        <p className="text-sm leading-relaxed">
          {kind === "deposit" ? "How much of your fortune shall we keep safe?" : "How much would you like to take on your next adventure?"}
        </p>
        <p className="clear-both text-xs">Available to {kind === "deposit" ? "deposit" : "withdraw"}: <Coins value={kind === "deposit" ? state.coins : state.account.balance}/></p>
        <label className="block space-y-1 text-xs">Amount
          <input autoFocus={false} type="text" inputMode="numeric" pattern="[0-9]+" aria-label="Coin amount" maxLength={10}
            className="min-h-11 w-full rounded-lg border border-[#b99a4c]/60 bg-[#a46a20]/10 px-3 text-center text-lg text-[#633b09]"
            value={amount} disabled={busy || uncertain} onChange={e => setAmount(e.target.value.replace(/[^0-9]/g, ""))} placeholder="0"/>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={secondary} disabled={busy} onClick={() => show("account")}>Back</button>
          <button type="submit" className={button} disabled={busy || refreshing || (!next && !uncertain)}>{busy ? "Working…" : uncertain ? "Retry transfer" : "Confirm"}</button>
        </div>
      </form>}
      {actualView === "lockboxes" && state.account && <WorldBankLockBoxPanel url={url} userId={userId} coins={state.coins} initialNumber={initialNumber} onBack={() => show("menu")} onBusy={setBoxBusy}/>}
      {actualView === "exchange" && state.account && <>
        <p className="text-sm leading-relaxed">Traveler, let us turn your coins into essence, or your essence into coin. What shall we trade today?</p>
        <div className="clear-both"><WorldBankExchangePanel url={url} userId={userId} onBack={() => show("menu")} onBusy={setBoxBusy}/></div>
      </>}
      {error && <p role="alert" className="rounded-lg border border-[#d9b45c]/50 bg-[#a46a20]/10 p-2 text-xs game-message-note">{error}</p>}
      {notice && <p role="status" className="text-center text-xs text-[#633b09]">{notice}</p>}
    </div>
  </WorldBankPanel>;
}
