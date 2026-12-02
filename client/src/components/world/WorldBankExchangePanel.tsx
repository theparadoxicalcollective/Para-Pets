import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import { currencyAssets } from "@/lib/currencyAssets";
import { mergePlayerCurrencyBalances, PLAYER_CURRENCY_QUERY_KEY } from "@/hooks/usePlayerCurrencyBalances";
import { BankRequestError, bankRequest } from "@/lib/worldBankApi";
import { exchangeBalances, exchangeQuote, exchangeUnits, type ExchangeDirection, type ExchangeOrder, type ExchangeState } from "@shared/worlds/worldBankExchange";
import type { BankState } from "@shared/worlds/worldBanks";

const button = "game-message-choice game-message-choice--primary min-h-11 text-sm disabled:opacity-45";
const secondary = "game-message-choice min-h-11 text-sm disabled:opacity-45";
const fmt = (n: number) => n.toLocaleString();
const names = (direction: ExchangeDirection) => direction === "coins-to-essence" ? ["Coins", "Essence"] : ["Essence", "Coins"];
function Currency({ name, amount }: { name: string; amount: number }) {
  return <span className="inline-flex items-center gap-1 font-semibold tabular-nums"><img alt="" className="h-5 w-5 object-contain" src={name === "Coins" ? currencyAssets.coin : currencyAssets.essenceToken}/>{fmt(amount)} <span className="text-xs font-normal">{name}</span></span>;
}
type Confirmation = { order: ExchangeOrder; received: number };
export default function WorldBankExchangePanel({ url, userId, onBack, onBusy }: {
  url: string; userId: string; onBack: () => void; onBusy: (busy: boolean) => void;
}) {
  const cache = useQueryClient();
  const endpoint = url + "/exchange";
  const queryKey = [endpoint, userId];
  const query = useQuery<ExchangeState>({ queryKey, queryFn: ({ signal }) => bankRequest(endpoint, "GET", undefined, signal), staleTime: 0, retry: false, refetchOnMount: "always" });
  const [direction, setDirection] = useState<ExchangeDirection>("coins-to-essence");
  const [amount, setAmount] = useState("");
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false), [uncertain, setUncertain] = useState(false);
  const sending = useRef(false);
  const state = query.data;
  const [from, to] = names(direction);
  const units = state && exchangeUnits(state.rate, direction);
  const received = state && exchangeQuote(state.rate, direction, Number(amount));
  const valid = state && exchangeBalances(state, direction, Number(amount));
  function apply(next: ExchangeState) {
    cache.setQueryData(queryKey, next);
    cache.setQueryData<BankState | null>([url, userId], old => old ? { ...old, coins: next.coins } : old);
    cache.setQueryData(PLAYER_CURRENCY_QUERY_KEY, old => mergePlayerCurrencyBalances(old, next));
  }
  async function confirm() {
    if (!confirmation || sending.current) return;
    sending.current = true; setBusy(true); onBusy(true); setError("");
    try {
      await Promise.all([cache.cancelQueries({ queryKey }), cache.cancelQueries({ queryKey: [url, userId] }), cache.cancelQueries({ queryKey: PLAYER_CURRENCY_QUERY_KEY })]);
      const next = await bankRequest<ExchangeState>(endpoint, "POST", confirmation.order);
      apply(next);
      setConfirmation(null); setAmount(""); setUncertain(false);
      setNotice("Exchange complete! " + fmt(confirmation.received) + " " + names(confirmation.order.direction)[1].toLowerCase() + " are in your bag.");
    } catch (err) {
      const unknown = !(err instanceof BankRequestError) || err.status >= 500;
      setUncertain(unknown);
      if (!unknown) setConfirmation(null);
      setError(unknown ? "The reply was interrupted. Retry this same exchange safely." : err instanceof Error ? err.message : "Try again.");
      void query.refetch();
      void cache.invalidateQueries({ queryKey: [url, userId] });
    } finally {
      void cache.invalidateQueries({ queryKey: PLAYER_CURRENCY_QUERY_KEY });
      sending.current = false; setBusy(false); onBusy(false);
    }
  }
  return <div className="space-y-3">
    {state && <div className="grid grid-cols-2 gap-2 rounded-lg border border-[#b99a4c]/30 bg-[#a46a20]/10 p-2 text-center"><Currency name="Coins" amount={state.coins}/><Currency name="Essence" amount={state.essence}/></div>}
    {query.isError && !confirmation ? <div role="alert" className="space-y-2 text-xs">The exchange counter is unavailable.<button className={secondary + " w-full"} onClick={() => void query.refetch()}>Try again</button></div>
      : confirmation ? <>
        <div className="space-y-2 rounded-lg border border-[#b99a4c]/40 bg-[#a46a20]/10 p-3 text-center">
          <p className="text-xs">You'll give</p><Currency name={names(confirmation.order.direction)[0]} amount={confirmation.order.amount}/>
          <p className="text-xs">And receive</p><Currency name={names(confirmation.order.direction)[1]} amount={confirmation.received}/>
        </div>
        {!uncertain && state?.rate.revision !== confirmation.order.revision && <p role="alert" className="text-xs">The rate changed. Go back to review the new quote.</p>}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={secondary} disabled={busy || uncertain} onClick={() => { setConfirmation(null); setError(""); }}>Back</button>
          <button type="button" className={button} disabled={busy || (!uncertain && (query.isFetching || state?.rate.revision !== confirmation.order.revision))} onClick={() => void confirm()}>{busy ? "Exchanging…" : uncertain ? "Retry exchange" : "Confirm exchange"}</button>
        </div>
      </> : !state ? <p role="status" className="text-xs">Checking today's rates…</p>
      : !state.rate.enabled ? <p className="rounded-lg bg-[#a46a20]/10 p-3 text-sm">The exchange counter is closed for now. Come visit again soon.</p>
      : <form className="space-y-3" onSubmit={e => {
          e.preventDefault();
          if (!valid || !received || query.isFetching) return;
          setError(""); setNotice(""); setConfirmation({ order: { direction, amount: Number(amount), revision: state.rate.revision, actionId: crypto.randomUUID() }, received });
        }}>
        <p className="text-center text-xs text-[#633b09]">Today's rate: {fmt(state.rate.coins)} Coins = {fmt(state.rate.essence)} Essence</p>
        <button type="button" className={button + " flex w-full items-center justify-center gap-2"} aria-label="Switch exchange direction"
          onClick={() => { setDirection(direction === "coins-to-essence" ? "essence-to-coins" : "coins-to-essence"); setAmount(""); setError(""); setNotice(""); }}>{from} <ArrowLeftRight size={16}/> {to}</button>
        <label className="block space-y-1 text-xs">Amount of {from.toLowerCase()} to exchange
          <input aria-label="Exchange amount" type="text" inputMode="numeric" pattern="[0-9]+" maxLength={10} value={amount} onChange={e => { setAmount(e.target.value.replace(/[^0-9]/g, "")); setNotice(""); }}
            placeholder="0" className="min-h-11 w-full rounded-lg border border-[#b99a4c]/60 bg-[#a46a20]/10 px-3 text-center text-lg"/>
        </label>
        <p className="text-xs text-[#633b09]">Exchange in multiples of {fmt(units!.from)} {from.toLowerCase()}.</p>
        <div className="rounded-lg bg-[#a46a20]/10 p-2 text-center"><p className="text-xs">You'll receive</p><Currency name={to} amount={received ?? 0}/></div>
        {amount && !valid && <p role="status" className="text-xs">Choose a complete exchange amount within your balance and currency limit.</p>}
        <button type="submit" className={button + " w-full"} disabled={!valid || query.isFetching}>Review exchange</button>
      </form>}
    {error && <p role="alert" className="text-xs game-message-note">{error}</p>}
    {notice && <p role="status" className="text-xs text-[#633b09]">{notice}</p>}
    {!confirmation && <button type="button" className={secondary + " w-full"} onClick={onBack}>Back to banker</button>}
  </div>;
}
