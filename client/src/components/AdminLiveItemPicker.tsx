import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { SCENE_SHOP_FILTERS, sceneShopItemArt, sceneShopItemLabel, type GameCatalogPurpose,
  type SceneShopCatalogItem, type SceneShopFilter, type SceneShopCatalogPage } from "@shared/sceneShopCatalog";

export default function AdminLiveItemPicker({ purpose, selected, onChoose, disabled = false }: {
  purpose: GameCatalogPurpose; selected?: readonly string[]; onChoose: (item: SceneShopCatalogItem) => void; disabled?: boolean;
}) {
  const [search, setSearch] = useState(""), [term, setTerm] = useState(""), [page, setPage] = useState(0);
  const [filter, setFilter] = useState<SceneShopFilter>("all");
  useEffect(() => { const timer = setTimeout(() => { setTerm(search); setPage(0); }, 180); return () => clearTimeout(timer); }, [search]);
  const catalog = useQuery<SceneShopCatalogPage>({
    queryKey: ["/api/admin/live-item-catalog", purpose, term, filter, page],
    queryFn: async () => (await apiRequest("GET", "/api/admin/live-item-catalog?" +
      new URLSearchParams({ purpose, q: term, type: filter, page: String(page) }))).json(),
    staleTime: 0, refetchOnMount: "always",
  });
  const filters = purpose === "quest" ? SCENE_SHOP_FILTERS.filter(choice =>
    ["all", "edible", "gift", "costume", "accessory", "decor"].includes(choice.type)) : SCENE_SHOP_FILTERS;
  return <section data-testid="admin-live-item-picker" className="space-y-2 rounded-lg border border-amber-700/50 bg-[#10291d] p-2 text-amber-100">
    <div className="flex gap-2">
      <input aria-label="Search game items" value={search} onChange={e => setSearch(e.target.value)}
        className="min-w-0 flex-1 rounded border border-amber-700/40 bg-black/30 p-2 text-sm" placeholder="Search all items…" />
      <select aria-label="Item category" value={filter} onChange={e => { setFilter(e.target.value as SceneShopFilter); setPage(0); }}
        className="max-w-[44%] rounded border border-amber-700/40 bg-[#153523] p-1 text-xs">
        {filters.map(option => <option key={option.type} value={option.type}>{option.name}</option>)}
      </select>
    </div>
    {catalog.isError && <button type="button" onClick={() => void catalog.refetch()} className="text-red-200 text-xs">Could not load items. Retry</button>}
    {catalog.isFetching && <p className="text-xs text-amber-100/70">Loading live items…</p>}
    <div className="grid max-h-56 grid-cols-2 gap-1 overflow-y-auto">
      {catalog.data?.items.map(item => {
        const key = (item.source ?? "shop") + ":" + item.id;
        const added = selected?.includes(key);
        return <button key={key} type="button" disabled={disabled || added || catalog.isFetching || search !== term}
          data-testid={`admin-live-item-${item.id}`} onClick={() => onChoose(item)}
          className="flex min-h-12 items-center gap-2 rounded border border-amber-700/40 bg-black/20 p-1 text-left disabled:opacity-50">
          {sceneShopItemArt(item) && <img src={sceneShopItemArt(item)!} alt="" loading="lazy" className="h-9 w-9 shrink-0 object-contain" />}
          <span className="min-w-0 text-xs"><span className="block truncate">{item.name}</span><span className="text-[10px] text-amber-100/70">{added ? "Added" : sceneShopItemLabel(item)}</span></span>
        </button>;
      })}
    </div>
    {!catalog.isFetching && !catalog.isError && !catalog.data?.items.length && <p className="text-xs">No matching items.</p>}
    <div className="flex items-center justify-between text-xs">
      <button type="button" disabled={page === 0 || catalog.isFetching} onClick={() => setPage(n => n - 1)} className="rounded border px-2 py-1 disabled:opacity-40">Previous</button>
      <span>Page {page + 1}</span>
      <button type="button" disabled={!catalog.data?.hasMore || catalog.isFetching} onClick={() => setPage(n => n + 1)} className="rounded border px-2 py-1 disabled:opacity-40">Next</button>
    </div>
  </section>;
}
