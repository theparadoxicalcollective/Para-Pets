import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Landmark, LockKeyhole, ArrowDownToLine, ArrowUpFromLine } from "lucide-react";
import { PARA_PETS_COIN_IMAGE } from "@/lib/coinAssets";
import { PLAYER_CURRENCY_QUERY_KEY } from "@/hooks/usePlayerCurrencyBalances";
import { BankRequestError, bankRequest } from "@/lib/worldBankApi";
import { bankerPhaseImage, bankTransfer, validBankAmount, type BankAction, type BankBalances, type Banker, type BankState, type BankTransferKind } from "@shared/worlds/worldBanks";
import type { NpcPhase } from "@shared/npcPhases";
import WorldBankLockBoxPanel from "./WorldBankLockBoxPanel";
import WorldBankExchangePanel from "./WorldBankExchangePanel";
import WorldBankPanel from "./WorldBankPanel";

const button = "min-h-11 rounded-lg border border-[#b99a4c]/75 bg-[#244931] px-3 py-2 text-sm font-semibold text-[#ffe2a0] disabled:opacity-45";
const secondary = "min-h-11 rounded-lg border border-[#b99a4c]/45 bg-[#193525] px-3 py-2 text-sm text-[#f6e0ac] disabled:opacity-45";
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
function BankerGuideFigure({ banker, phase }: { banker: Banker; phase: NpcPhase }) {
  const imageUrl = useBankerExpression(banker, phase);
  return <img src={imageUrl} alt={banker.name} data-testid="banker-guide-figure" draggable={false}
    className="scene-npc-breath h-full w-full object-contain object-bottom drop-shadow-[0_3px_5px_#000b]"
    onError={e => { if (e.currentTarget.getAttribute("src") !== banker.imageUrl) e.currentTarget.src = banker.imageUrl; }}/>
}
function BankerPortrait({ banker, phase, children }: { banker: Banker | null; phase: NpcPhase; children: React.ReactNode }) {
  const imageUrl = useBankerExpression(banker, phase);
  return <div className="flex items-center gap-2 rounded-xl border border-[#b99a4c]/25 bg-[#193827] p-2">
    {banker ? <img key={banker.id} src={imageUrl} alt={banker.name} className="h-[92px] w-[82px] shrink-0 object-contain object-bottom"
      onError={e => { if (e.currentTarget.getAttribute("src") !== banker.imageUrl) e.currentTarget.src = banker.imageUrl; }}/>
      : <Landmark aria-hidden="true" className="h-10 w-10 shrink-0 text-[#d7b366]"/>}
    <div className="min-w-0 space-y-1 text-sm leading-relaxed">
      <p className="font-serif font-semibold text-[#f4cf80]">{banker?.name ?? "The Banker"}</p>
      <div>{children}</div>
    </div>
  </div>;
}
type View = "join" | "confirmJoin" | "joined" | "menu" | "account" | "amount" | "exchange" | "lockboxes";
export default function WorldBankDialog({ url, userId, initialAction, initialNumber, state, refresh, refreshing, onClose }: {
  url: string; userId: string; initialAction: BankAction; initialNumber?: number; state: BankState;
  refresh: () => Promise<unknown>; refreshing: boolean; onClose: () => void;
}) {
  const cache = useQueryClient();
  const [view, setView] = useState<View>(state.account ? initialAction === "account" ? "menu" : initialAction === "lockBoxes" ? "lockboxes" : "exchange" : "join");
  const [guideStep, setGuideStep] = useState(0);
  const [boxBusy, setBoxBusy] = useState(false);
  const [kind, setKind] = useState<BankTransferKind>("deposit");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const [notice, setNotice] = useState("");
  const [quote, setQuote] = useState<number | null>(null);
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
      setUncertain(false);
      success(receipt);
    } catch (err) {
      const unknown = !(err instanceof BankRequestError) || err.status >= 500;
      setUncertain(path === "transfer" && unknown);
      setError(unknown && path === "transfer" ? "The reply was interrupted. Retry this same transfer safely, or check your refreshed balance before leaving." :
        err instanceof Error ? err.message : "The banker could not finish. Try again.");
      if (path === "join" && err instanceof BankRequestError && err.status === 409) { setView("join"); setGuideStep(2); setQuote(null); }
      // A lost response may actually have committed. Refresh both balances
      // without re-sending the request; the same transfer ID remains reusable.
      void refresh();
      void cache.invalidateQueries({ queryKey: PLAYER_CURRENCY_QUERY_KEY });
    } finally { sending.current = false; setBusy(false); }
  };
  const beginTransfer = (next: BankTransferKind) => {
    setKind(next); setAmount(""); actionId.current = crypto.randomUUID(); setUncertain(false); show("amount");
  };
  const parsed = Number(amount);
  const next = state.account && validBankAmount(parsed) && bankTransfer(kind, parsed, state.coins, state.account.balance);
  // If a join response was lost but the subsequent fetch confirms membership,
  // the member's menu is immediately available, with no further fee.
  const actualView = state.account && (view === "join" || view === "confirmJoin") ? "menu" : view;
  const title = actualView === "join" || actualView === "confirmJoin" ? "Join Bank" :
    actualView === "amount" ? kind === "deposit" ? "Deposit coins" : "Withdraw coins" :
    actualView === "account" ? "Your account" : actualView === "exchange" ? "Currency exchange" : state.name;
  const onboarding = actualView === "join" || actualView === "confirmJoin";
  const guidePhase: NpcPhase = guideStep === 0 && actualView === "join" ? "happy" : "talking_casual";
  return <WorldBankPanel title={title} onClose={onClose} busy={busy || boxBusy}
    floatingPortrait={onboarding && state.banker ? <BankerGuideFigure banker={state.banker} phase={guidePhase}/> : undefined}>
    <div className="space-y-3 pt-3">
      {actualView !== "exchange" && <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#e4c990]">
        <span className="flex items-center gap-1">Coins on hand <Coins value={state.coins}/></span>
        {refreshing && <span role="status">Refreshing…</span>}
      </div>}
      {actualView === "join" && <>
        <section aria-label="Banker introduction" aria-live="polite" className="space-y-1.5 border-l-2 border-[#c5a360] py-1 pl-3">
          <div className="flex items-center justify-between gap-2 text-xs text-[#d9bf83]">
            <strong className="font-serif text-sm text-[#f5d18a]">{state.banker?.name ?? "The Banker"}</strong>
            <span>Our little tour · {guideStep + 1} of 3</span>
          </div>
          {guideStep === 0 && <p className="text-sm leading-relaxed">Welcome, traveler! I'm here to guard your treasures at {state.name}. Shall I show you around before we open your ledger?</p>}
          {guideStep === 1 && <p className="text-sm leading-relaxed">Your account keeps coins safe while you explore. Deposit your spare coins whenever you like, and withdraw them when adventure calls.</p>}
          {guideStep === 2 && <p className="text-sm leading-relaxed">Need somewhere for keepsakes? Once you're a member, you can buy lock boxes, each holding up to 13 items. Your account comes first!</p>}
        </section>
        {guideStep === 2 && <div className="rounded-lg border border-[#b99a4c]/20 bg-[#1b3827] py-2 text-center">
          <p className="text-xs text-[#d7bd84]">One-time membership fee</p>
          {state.openingFee === null ? <p>Membership limit reached</p> : <Coins value={state.openingFee}/>}
          <p className="mt-1 text-[11px] text-[#d9c8a4]">Each future bank costs at least 200 coins more than the last.</p>
        </div>}
        <div className="grid grid-cols-2 gap-2">
          {guideStep > 0 && <button type="button" className={secondary} disabled={busy} onClick={() => setGuideStep(step => step - 1)}>Back</button>}
          {guideStep < 2 ? <button type="button" className={button + (guideStep === 0 ? " col-span-2" : "")} onClick={() => setGuideStep(step => step + 1)}>
            {guideStep === 0 ? "Tell me more" : "And the lock boxes?"}
          </button> : <button type="button" className={button} disabled={busy || refreshing || state.openingFee === null || state.coins < state.openingFee}
            onClick={() => { setQuote(state.openingFee); show("confirmJoin"); }}>Open my account</button>}
        </div>
        {guideStep === 2 && state.openingFee !== null && state.coins < state.openingFee && <p className="text-center text-xs">Bring a few more coins and I'll keep your vault ready.</p>}
      </>}
      {actualView === "confirmJoin" && <>
        <div className="space-y-1 border-l-2 border-[#c5a360] py-1 pl-3 text-sm leading-relaxed">
          <p className="font-serif font-semibold text-[#f4cf80]">{state.banker?.name ?? "The Banker"}</p>
          <p>Shall I inscribe your name in our ledger? Your coin vault will be ready as soon as we seal the agreement.</p>
        </div>
        <div className="text-center">Membership fee: {quote !== null && <Coins value={quote}/>}</div>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={secondary} disabled={busy} onClick={() => show("join")}>Back</button>
          <button type="button" className={button} disabled={busy || refreshing || quote === null || quote !== state.openingFee || state.coins < quote}
            onClick={() => quote !== null && void run("join", { quotedFee: quote }, () => show("joined"))}>{busy ? "Opening…" : "Confirm & join"}</button>
        </div>
        {quote !== state.openingFee && <p className="text-xs text-center">The fee has changed. Go back to review the updated price.</p>}
      </>}
      {actualView === "joined" && <>
        <BankerPortrait banker={state.banker} phase="happy">It is done! Your account is open. May your fortune grow with every adventure.</BankerPortrait>
        <button type="button" className={button + " w-full"} onClick={() => show("account")}>View account</button>
      </>}
      {actualView === "menu" && <>
        <BankerPortrait banker={state.banker} phase="talking_casual">Welcome back! How may I look after your treasures today?</BankerPortrait>
        <button type="button" className={button + " flex w-full items-center justify-center gap-2"} onClick={() => show("account")}><Landmark size={17}/> View account</button>
        <button type="button" className={secondary + " flex w-full items-center justify-between gap-2"} onClick={() => show("lockboxes")}>
          <span className="flex items-center gap-2"><LockKeyhole size={16}/> Purchase lock box</span>
        </button>
      </>}
      {actualView === "account" && state.account && <>
        <div className="space-y-1 rounded-xl border border-[#b99a4c]/30 bg-[#193827] px-2 py-5 text-center">
          <p className="font-serif text-sm text-[#e6c47f]">{state.name}</p>
          <Coins value={state.account.balance} large/>
          <p className="text-xs text-[#d6c094]">Coins secured in your vault</p>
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
        <BankerPortrait banker={state.banker} phase="talking_casual">
          {kind === "deposit" ? "How much of your fortune shall we keep safe?" : "How much would you like to take on your next adventure?"}
        </BankerPortrait>
        <p className="text-xs">Available to {kind === "deposit" ? "deposit" : "withdraw"}: <Coins value={kind === "deposit" ? state.coins : state.account.balance}/></p>
        <label className="block space-y-1 text-xs">Amount
          <input autoFocus={false} type="text" inputMode="numeric" pattern="[0-9]+" aria-label="Coin amount" maxLength={10}
            className="min-h-11 w-full rounded-lg border border-[#b99a4c]/60 bg-[#193827] px-3 text-center text-lg text-[#ffe2a0]"
            value={amount} disabled={busy || uncertain} onChange={e => setAmount(e.target.value.replace(/[^0-9]/g, ""))} placeholder="0"/>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={secondary} disabled={busy} onClick={() => show("account")}>Back</button>
          <button type="submit" className={button} disabled={busy || refreshing || (!next && !uncertain)}>{busy ? "Working…" : uncertain ? "Retry transfer" : "Confirm"}</button>
        </div>
      </form>}
      {actualView === "lockboxes" && state.account && <WorldBankLockBoxPanel url={url} userId={userId} coins={state.coins} initialNumber={initialNumber} onBack={() => show("menu")} onBusy={setBoxBusy}/>}
      {actualView === "exchange" && state.account && <>
        <BankerPortrait banker={state.banker} phase="talking_casual">Traveler, let us turn your coins into essence, or your essence into coin. What shall we trade today?</BankerPortrait>
        <WorldBankExchangePanel url={url} userId={userId} onBack={() => show("menu")} onBusy={setBoxBusy}/>
      </>}
      {error && <p role="alert" className="rounded-lg border border-[#d9b45c]/50 bg-[#352c20] p-2 text-xs text-[#ffe0ad]">{error}</p>}
      {notice && <p role="status" className="text-center text-xs text-[#f4d58e]">{notice}</p>}
    </div>
  </WorldBankPanel>;
}
