import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { WORLD_BANK_EXCHANGE_ADMIN_URL, parseExchangeRate, type ExchangeRate } from "@shared/worlds/worldBankExchange";
import { bankRequest } from "@/lib/worldBankApi";
import WorldBankPanel from "@/components/world/WorldBankPanel";

const field = "min-h-10 w-full min-w-0 rounded-md border border-[#b99a4c]/60 bg-[#1c3a29] px-2 text-base text-amber-100";
const button = "min-h-11 rounded-lg border border-[#b99a4c]/70 bg-[#244b33] px-3 py-2 text-xs font-semibold text-[#ffe2a0] disabled:opacity-40";
export default function WorldBankExchangeAdmin({ onClose }: { onClose: () => void }) {
  const query = useQuery<ExchangeRate>({ queryKey: [WORLD_BANK_EXCHANGE_ADMIN_URL], queryFn: ({ signal }) => bankRequest(WORLD_BANK_EXCHANGE_ADMIN_URL, "GET", undefined, signal), staleTime: 0, retry: false, refetchOnMount: "always" });
  if (query.isFetching && !query.data) return <WorldBankPanel title="Exchange settings" onClose={onClose}><p className="pt-3 text-xs" role="status">Loading rate…</p></WorldBankPanel>;
  if (!query.data || query.isError) return <WorldBankPanel title="Exchange settings" onClose={onClose}><button className={button + " mt-3 w-full"} onClick={() => void query.refetch()}>Retry loading rate</button></WorldBankPanel>;
  return <ExchangeForm key={query.data.revision} rate={query.data} onClose={onClose}/>;
}
function ExchangeForm({ rate, onClose }: { rate: ExchangeRate; onClose: () => void }) {
  const cache = useQueryClient();
  const [coins, setCoins] = useState(rate.revision ? String(rate.coins) : "");
  const [essence, setEssence] = useState(rate.revision ? String(rate.essence) : "");
  const [enabled, setEnabled] = useState(rate.enabled);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const next = parseExchangeRate({ coins: Number(coins), essence: Number(essence), enabled, revision: rate.revision });
  return <WorldBankPanel title="Exchange settings" onClose={onClose} busy={busy}>
    <form className="space-y-3 pt-3 text-xs" onSubmit={async e => {
      e.preventDefault(); if (!next || busy) return;
      setBusy(true); setError("");
      try {
        const saved = await bankRequest<ExchangeRate>(WORLD_BANK_EXCHANGE_ADMIN_URL, "PUT", next);
        cache.setQueryData([WORLD_BANK_EXCHANGE_ADMIN_URL], saved);
        void cache.invalidateQueries({ predicate: q => typeof q.queryKey[0] === "string" && q.queryKey[0].endsWith("/bank/exchange") });
        onClose();
      } catch (err) { setError(err instanceof Error ? err.message : "Could not save the exchange rate."); }
      finally { setBusy(false); }
    }}>
      <p>This rate applies to every world bank in both directions, preventing profit from trading between banks. Only complete lots are exchanged.</p>
      <div className="grid grid-cols-2 items-center gap-2">
        <label className="space-y-1">Coins per lot<input aria-label="Coins per exchange lot" type="number" min="1" max="2147483647" step="1" required className={field} value={coins} onChange={e => setCoins(e.target.value)}/></label>
        <label className="space-y-1">Essence per lot<input aria-label="Essence per exchange lot" type="number" min="1" max="2147483647" step="1" required className={field} value={essence} onChange={e => setEssence(e.target.value)}/></label>
      </div>
      <label className="flex min-h-10 items-center justify-between gap-2 rounded-lg border border-[#b99a4c]/40 p-2"><span>Enable exchange in all banks</span><input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)}/></label>
      {error && <p role="alert">{error}</p>}
      <button type="submit" className={button + " w-full"} disabled={busy || !next}>{busy ? "Saving…" : "Save exchange rate"}</button>
    </form>
  </WorldBankPanel>;
}
