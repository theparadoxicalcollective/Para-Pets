import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useSearch } from "wouter";
import { useWorldNpcAvailability } from "@/hooks/useWorldNpcAvailability";
import { WORLD_NPC_AWAY_MESSAGE } from "@shared/worlds/worldNpcAvailability";
import { detectedPlayerTimeZone } from "@shared/playerTimeZone";
import { isJansonNpc } from "@shared/worlds/worldNpcNames";
import { shouldUseLegacyWorld } from "@shared/worlds/worldAccess";
import { apiRequest } from "@/lib/queryClient";
import { chooseNpcMessage, parseNpcMetadata } from "@/lib/npcMetadata";
import { ELYSIAN_BAYOU_WORLD_ID } from "@shared/worlds/elysianBayou";
import { getQuestGuideSurface, guideDialogMaxHeight } from "@/lib/questGuideViewport";

type QuestStatus = "locked" | "available" | "accepted" | "completed" | "claimed";
interface Quest {
  questKey: "catch_fish" | "sell_fish" | "daily_catch_fish";
  title: string;
  description: string;
  targetCount: number;
  progress: number;
  status: QuestStatus;
  coinReward: number;
  rewardItemName: string | null;
  rewardItemQuantity: number;
}
interface JansonState { quests: Quest[]; dailyQuest: Quest; marketUnlocked: boolean }
interface WorldNpc { id: string; name: string; type: string; iconUrl?: string | null; description?: string | null }
interface CatalogNpc { name: string; type: string; worldId: string; imageUrl?: string | null; specialSkill?: string | null }
const API = "/api/quests/janson";
const WORLD = ELYSIAN_BAYOU_WORLD_ID;

function QuestCard({ quest, busy, npcsAvailable, onGo, onClaim }: {
  quest: Quest; busy: boolean; npcsAvailable: boolean; onGo: () => void; onClaim: () => void;
}) {
  return <div data-testid={`quest-card-janson-${quest.questKey}`} style={{ border: "1px solid rgba(99,143,73,.52)", borderRadius: 7, padding: 9, background: quest.status === "completed" ? "rgba(120,80,10,.18)" : "rgba(28,76,50,.13)", color: "#492b13", fontFamily: "Lora,serif" }}>
    <div style={{ display: "flex", justifyContent: "space-between", gap: 7, alignItems: "center" }}>
      <div>
        <span style={{ display: "block", fontSize: 7, textTransform: "uppercase", letterSpacing: ".13em" }}>{quest.questKey === "daily_catch_fish" ? "Daily · Janson" : "One-Time · Janson"}</span>
        <strong style={{ fontSize: 11 }}>{quest.title}</strong>
      </div>
      {quest.status === "completed" ? <button type="button" disabled={busy || !npcsAvailable} onClick={onClaim} data-testid={`button-claim-janson-${quest.questKey}`} className="game-message-choice game-message-choice--primary" style={actionStyle}>{busy ? "…" : "CLAIM"}</button>
        : <button type="button" disabled={!npcsAvailable && quest.status === "available"} onClick={onGo} data-testid={`button-go-janson-${quest.questKey}`} className="game-message-choice game-message-choice--primary" style={actionStyle}>{quest.status === "available" ? "GO" : "GUIDE"}</button>}
    </div>
    <div style={{ fontSize: 9, marginTop: 4 }}>{quest.description} · {Math.min(quest.progress, quest.targetCount)}/{quest.targetCount}</div>
    {!npcsAvailable && (quest.status === "available" || quest.status === "completed") && <p role="status" className="mt-1 text-[9px]">Janson returns at 6:00 AM.</p>}
    {(quest.coinReward > 0 || quest.rewardItemName) && <div style={{ fontSize: 8, marginTop: 3 }}>Reward: {quest.coinReward > 0 ? `${quest.coinReward} coins` : ""}{quest.rewardItemName ? ` ${quest.rewardItemQuantity} × ${quest.rewardItemName}` : ""}</div>}
  </div>;
}

const actionStyle: CSSProperties = { flexShrink: 0, padding: "5px 8px",  fontSize: 9, fontWeight: 800, cursor: "pointer" };

export default function JansonQuestOverlay() {
  const [pathname, navigate] = useLocation();
  const search = useSearch();
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [npcMount, setNpcMount] = useState<HTMLElement | null>(null);
  const [questListMount, setQuestListMount] = useState<HTMLElement | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [spokenMessage, setSpokenMessage] = useState<string | null>(null);
  const [showSellHint, setShowSellHint] = useState(false);
  const lastSpokenMessage = useRef<string | null>(null);
  const speechTimeout = useRef<number | null>(null);
  useEffect(() => () => { if (speechTimeout.current !== null) window.clearTimeout(speechTimeout.current); }, []);
  const { data: user } = useQuery<{ id: string; isAdmin: boolean; timeZone?: string | null } | null>({
    queryKey: ["/api/auth/me"], retry: false, staleTime: 5_000,
    queryFn: async () => {
      const response = await fetch("/api/auth/me", { credentials: "include" });
      if (response.status === 401) return null;
      if (!response.ok) throw new Error("Session unavailable");
      return response.json();
    },
  });
  const npcsAvailable = useWorldNpcAvailability(user?.timeZone, !!user);
  useEffect(() => {
    if (!npcsAvailable) {
      setDialogOpen(false); setSpokenMessage(null); setMessage(null);
      if (speechTimeout.current !== null) { window.clearTimeout(speechTimeout.current); speechTimeout.current = null; }
    }
  }, [npcsAvailable]);
  const { data: state } = useQuery<JansonState>({
    queryKey: [API], enabled: Boolean(user), staleTime: 2_000, refetchOnWindowFocus: true,
    refetchInterval: query => query.state.data?.quests.some(quest => quest.status === "accepted") || query.state.data?.dailyQuest?.status === "accepted" ? 5_000 : 60_000,
    queryFn: async () => (await apiRequest("GET", API)).json(),
  });
  const inBayou = pathname.startsWith(`/world/${WORLD}`);
  const inNewBayou = inBayou && !shouldUseLegacyWorld(WORLD, new URLSearchParams(search), !!user?.isAdmin);
  // The published scene is lazy-loaded; don't lose a quest action while it
  // is still mounting. The durable URL intent is consumed when ready.
  const sceneReady = () => inNewBayou && !!document.querySelector('[data-testid="player-new-world"]');
  useEffect(() => {
    setShowSellHint(
      inBayou && new URLSearchParams(search).get("jansonHint") === "1",
    );
  }, [inBayou, search]);
  const { data: locations = [] } = useQuery<WorldNpc[]>({
    queryKey: ["/api/world", WORLD, "locations"], enabled: Boolean(user && inBayou), staleTime: 5_000,
    queryFn: async () => {
      const response = await fetch(`/api/world/${WORLD}/locations`, { credentials: "include" });
      return response.ok ? response.json() : [];
    },
  });
  const janson = useMemo(() => locations.find(location => location.type === "npc" && isJansonNpc(location.name)) ?? null, [locations]);
  const { data: npcCatalog = [] } = useQuery<CatalogNpc[]>({
    queryKey: ["/api/shop/__npc_catalog__"], enabled: Boolean(user && inBayou), staleTime: 30_000,
    queryFn: async () => {
      const response = await fetch("/api/shop/__npc_catalog__", { credentials: "include" });
      return response.ok ? response.json() : [];
    },
  });
  const catalogJanson = npcCatalog.find(npc => npc.type === "npc" && npc.worldId === "__npc_catalog__" && isJansonNpc(npc.name));
  const npcMessages = parseNpcMetadata(catalogJanson?.specialSkill ?? janson?.description).messages;

  useEffect(() => {
    if (!inBayou) { setNpcMount(null); setDialogOpen(false); return; }
    const refresh = () => setNpcMount(document.querySelector<HTMLElement>('[data-new-world-janson="true"]') ??
      (janson ? document.querySelector<HTMLElement>(`[data-testid="location-${janson.id}"]`) : null));
    refresh();
    const observer = new MutationObserver(refresh);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [inBayou, janson?.id]);

  useEffect(() => {
    const refresh = () => {
      const heading = Array.from(document.querySelectorAll("h3")).find(node => node.textContent?.trim() === "QUESTS");
      setQuestListMount(heading?.parentElement?.parentElement?.querySelector<HTMLElement>(".overflow-y-auto") ?? null);
    };
    refresh();
    const observer = new MutationObserver(refresh);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!inBayou || !npcsAvailable) return;
    const talk = () => { setMessage(null); setDialogOpen(true); };
    window.addEventListener("para:talk-janson", talk);
    return () => window.removeEventListener("para:talk-janson", talk);
  }, [inBayou, npcsAvailable]);

  const start = useMutation({
    mutationFn: async (key: Quest["questKey"]) => {
      if (!npcsAvailable) throw new Error(WORLD_NPC_AWAY_MESSAGE);
      return (await apiRequest("POST", `${API}/${key}/start`, {npcTimeZone:detectedPlayerTimeZone()})).json() as Promise<JansonState>;
    },
    onSuccess: (data, key) => {
      queryClient.setQueryData([API], data);
      setMessage(null);
      if (key === "catch_fish" || key === "daily_catch_fish") {
        setDialogOpen(false);
        if (sceneReady()) window.dispatchEvent(new Event("para:show-fishing-spots"));
        else navigate(`/world/${WORLD}?fishHint=1`);
      } else if (key === "sell_fish") {
        // Starting the chapter should immediately take the player to the
        // market, not leave them hunting for a second indistinguishable button.
        setDialogOpen(false);
        if (sceneReady()) window.dispatchEvent(new Event("para:open-fish-market"));
        else navigate(`/world/${WORLD}?openFishMarket=1`);
      }
    },
    onError: (error: Error) => setMessage(error.message),
  });
  const claim = useMutation({
    mutationFn: async (key: Quest["questKey"]) => {
      if (!npcsAvailable) throw new Error(WORLD_NPC_AWAY_MESSAGE);
      return (await apiRequest("POST", `${API}/${key}/claim`, {npcTimeZone:detectedPlayerTimeZone()})).json() as Promise<JansonState & { newCoinBalance: number; coinsGranted: number; itemGranted: string | null }>;
    },
    onSuccess: data => {
      queryClient.setQueryData([API], data);
      queryClient.setQueryData(["/api/auth/me"], (current: any) => current ? { ...current, coins: data.newCoinBalance } : current);
      queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
      queryClient.invalidateQueries({ queryKey: ["/api/inventory"] });
      setMessage(data.coinsGranted > 0 || data.itemGranted
        ? "Reward claimed!" + (data.coinsGranted > 0 ? " +" + data.coinsGranted + " coins" : "") + (data.itemGranted ? " · " + data.itemGranted : "")
        : "Reward claimed!");
    },
    onError: (error: Error) => setMessage(error.message),
  });

  if (!user || !state) return null;
  const surface = getQuestGuideSurface();
  const overlayPosition = surface.inStage ? "absolute" : "fixed";
  const dialogWidth = Math.min(410, Math.max(280, surface.width - 24));
  const dialogMaxHeight = guideDialogMaxHeight(surface.height, 48);
  const firstTime = state.quests.find(quest => quest.status !== "claimed" && quest.status !== "locked");
  const repeatable = state.marketUnlocked ? state.dailyQuest : null;
  const current = firstTime ?? (repeatable?.status !== "locked" && repeatable?.status !== "claimed" ? repeatable : null);
  // A fresh daily offer belongs to Janson; the log appears only after accepting it.
  const logQuest = firstTime?.status === "accepted" || firstTime?.status === "completed"
    ? firstTime
    : repeatable?.status === "accepted" || repeatable?.status === "completed" ? repeatable : null;
  const canSell = state.marketUnlocked || state.quests.some(quest =>
    quest.questKey === "sell_fish" && (quest.status === "accepted" || quest.status === "completed"));
  const openMarket = () => {
    if (!canSell) return;
    setSpokenMessage(null);
    setDialogOpen(false);
    if (sceneReady()) window.dispatchEvent(new Event("para:open-fish-market"));
    else navigate(`/world/${WORLD}?openFishMarket=1`);
  };
  const speak = () => {
    const chosen = chooseNpcMessage(npcMessages, lastSpokenMessage.current);
    if (!chosen) { openMarket(); return; }
    lastSpokenMessage.current = chosen;
    setSpokenMessage(chosen);
    if (speechTimeout.current !== null) window.clearTimeout(speechTimeout.current);
    speechTimeout.current = window.setTimeout(() => setSpokenMessage(null), 4_500);
  };
  const onQuestGo = (quest: Quest) => {
    setDialogOpen(false);
    if (quest.questKey === "catch_fish" || quest.questKey === "daily_catch_fish") {
      if (sceneReady()) window.dispatchEvent(new Event("para:show-fishing-spots"));
      else navigate(`/world/${WORLD}?fishHint=1`);
    } else if (canSell) openMarket();
  };

  return <>
    <style>{`
      @keyframes ginnyQuestPulse { 0%,100% { transform: translate(-50%,-50%) scale(.92); filter: brightness(.92); } 50% { transform: translate(-50%,-50%) scale(1.12); filter: brightness(1.18); } }
      @media (prefers-reduced-motion: reduce) { [data-testid="janson-quest-marker-badge"] { animation: none !important; } }
    `}</style>
    {npcsAvailable && npcMount && createPortal(
      <><button type="button" data-testid="button-talk-janson" aria-label={state.marketUnlocked && repeatable?.status === "claimed" && npcMessages.length === 0 ? "Open Janson's fish market" : "Talk to Janson"}
        onPointerDown={event => event.stopPropagation()}
        onClick={event => {
          event.preventDefault(); event.stopPropagation(); setMessage(null);
          if (showSellHint) {
            setShowSellHint(false);
            const url = new URL(window.location.href);
            url.searchParams.delete("jansonHint");
            window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
          }
          if (state.marketUnlocked && repeatable?.status === "claimed") speak();
          else setDialogOpen(true);
        }}
        style={{ position: "absolute", inset: user.isAdmin ? "-10%" : "4%", zIndex: 32, background: "transparent", border: 0, pointerEvents: "auto", cursor: "pointer", touchAction: "manipulation" }}>
        {state.marketUnlocked && repeatable?.status === "claimed" ? (
          <span aria-hidden style={{ position: "absolute", left: "50%", top: "-8%", transform: "translate(-50%,-50%)", display: "grid", placeItems: "center", width: 40, height: 40, borderRadius: "50%", background: "#245a54", border: "2px solid #f6d587", color: "#fff8d4", fontSize: 23, boxShadow: "0 0 15px rgba(255,211,107,.65)", pointerEvents: "none" }}>🐟</span>
        ) : (
          <span
            aria-hidden
            data-testid="janson-quest-marker-badge"
            style={{
              position: "absolute", left: "50%", top: "-7%", transform: "translate(-50%,-50%)",
              width: "clamp(34px,22%,58px)", aspectRatio: "1", borderRadius: "50%", display: "grid", placeItems: "center",
              fontFamily: "Georgia,serif", fontWeight: 900, fontSize: "clamp(20px,14%,36px)",
              color: current?.status === "completed" ? "#d9ffe3" : "#fff3aa",
              background: current?.status === "completed" ? "rgba(20,112,57,.96)" : current?.status === "accepted" ? "rgba(72,52,126,.96)" : "rgba(89,52,8,.96)",
              border: "2px solid rgba(255,228,136,.94)",
              boxShadow: "0 0 0 5px rgba(255,218,90,.12),0 0 22px rgba(255,199,58,.85)",
              animation: "ginnyQuestPulse 1.7s ease-in-out infinite",
              pointerEvents: "none",
            }}
          >{current?.status === "completed" ? "✓" : "!"}</span>
        )}
      </button>
      {showSellHint && <div
        data-testid="janson-sell-fish-hint"
        className="pointer-events-none"
        style={{
          position: "absolute", left: "50%", bottom: "100%", transform: "translate(-50%, -10px)", zIndex: 35,
          width: "max-content", padding: "6px 10px", borderRadius: 9,
          border: "1.5px solid rgba(74,222,128,.72)", background: "rgba(8,22,8,.94)",
          boxShadow: "0 0 14px rgba(34,197,94,.4),0 4px 10px rgba(0,0,0,.7)",
          color: "#86efac", fontFamily: "Lora,serif", fontSize: 11, fontWeight: 700, letterSpacing: ".04em",
        }}
      >Sell Fish Here <span aria-hidden="true">↓</span></div>}
       {spokenMessage && <div className="game-message-box game-message-box--compact" role="status" aria-live="polite" data-testid="npc-message-janson" style={{
         position: "absolute", left: "50%", bottom: "98%", transform: "translate(-50%, -8px)", zIndex: 34,
         width: "max-content", maxWidth: "min(220px, 72vw)", padding: "3px 6px",
         fontFamily: "Lora, serif", fontSize: 10, lineHeight: 1.35, textAlign: "center", whiteSpace: "normal",
       }}><strong style={{ display: "block", marginBottom: 2, color: "#633b09", fontSize: 9 }}>Janson</strong>
         {spokenMessage}<button type="button" className="game-message-choice game-message-choice--primary" data-testid="button-janson-market-from-message" onClick={openMarket}
           style={{ fontSize: 10, display: "block", margin: "6px auto 0" }}>Open Fish Market</button>
       </div>}</>, npcMount)}
    {questListMount && logQuest && createPortal(<QuestCard quest={logQuest} busy={claim.isPending} npcsAvailable={npcsAvailable} onGo={() => onQuestGo(logQuest)} onClaim={() => claim.mutate(logQuest.questKey)} />, questListMount)}
    {npcsAvailable && dialogOpen && inBayou && createPortal(<div className={`${overlayPosition} inset-0 z-[2147482000] flex items-center justify-center p-3`} style={{ background: "rgba(2,10,7,.82)", pointerEvents: "auto" }} onPointerDown={event => event.stopPropagation()} onClick={() => setDialogOpen(false)}>
      <section className="game-message-box" role="dialog" aria-modal="true" aria-label="Janson's fishing quests" data-testid="janson-quest-dialog" onClick={event => event.stopPropagation()}
        style={{ width: dialogWidth, maxHeight: dialogMaxHeight, overflowY: "auto", padding: 4 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {(catalogJanson?.imageUrl || janson?.iconUrl) && <img src={catalogJanson?.imageUrl || janson?.iconUrl || ""} alt="" style={{ width: 66, height: 66, objectFit: "contain" }} />}
          <div style={{ flex: 1 }}><strong style={{ color: "#633b09", fontSize: 18 }}>Janson</strong>
            <p style={{ fontSize: 12, lineHeight: 1.45, margin: "5px 0" }}>
              {state.quests[0]?.status === "available" ? "The Bayou has plenty of fish. Catch a few and I'll show you the trade." :
                state.quests[0]?.status === "accepted" ? "Try your luck at a fishing spot. Come back when you've caught enough." :
                  state.quests[0]?.status === "completed" ? "Nice catch! Claim Gone Fishing here or in your quest log, then I'll teach you to sell." :
                    state.quests[1]?.status === "available" ? "Ready for the next step? Sell your catch here at the fish market." :
                      state.quests[1]?.status === "accepted" ? "Open my fish market and sell your catch." :
                        state.quests[1]?.status === "completed" ? "Well done! Claim your Sell Fish reward here or in your quest log." :
                        repeatable?.status === "available" ? "Choose today’s Gone Fishing quest, or open the fish market now. You can come back for the quest later today." :
                        repeatable?.status === "accepted" ? "Find a fishing spot and bring back your catch for today's Gone Fishing quest." :
                        repeatable?.status === "completed" ? "Nice work! Claim today's Gone Fishing reward here or in your quest log." :
                        "The fish market is open. Come back tomorrow for another Gone Fishing quest."}
            </p>
          </div>
          <button type="button" aria-label="Close Janson dialog" onClick={() => setDialogOpen(false)} style={{ alignSelf: "flex-start", border: 0, background: "transparent", color: "#633b09", fontSize: 24 }}>×</button>
        </div>
        {current?.status === "available" && <button type="button" className="game-message-choice game-message-choice--primary" data-testid={`button-start-janson-${current.questKey}`} disabled={start.isPending} onClick={() => start.mutate(current.questKey)} style={{ width: "100%", marginTop: 14, minHeight: 44 }}>{current.questKey === "catch_fish" || current.questKey === "daily_catch_fish" ? "! Gone Fishing" : "Start Sell Fish · Open Market"}</button>}
        {current?.status === "accepted" && (current.questKey === "catch_fish" || current.questKey === "daily_catch_fish") && <button type="button" className="game-message-choice game-message-choice--primary" onClick={() => onQuestGo(current)} style={{ width: "100%", marginTop: 14, minHeight: 44 }}>! Gone Fishing</button>}
        {canSell && <button type="button" className={"game-message-choice" + (repeatable?.status === "available" ? "" : " game-message-choice--primary")} data-testid="button-janson-fish-market" onClick={openMarket} style={{ width: "100%", marginTop: 14, minHeight: 44 }}>Sell Fish</button>}
        {current?.status === "completed" && <button type="button" className="game-message-choice game-message-choice--primary" data-testid={`button-claim-janson-at-npc-${current.questKey}`} disabled={claim.isPending} onClick={() => claim.mutate(current.questKey)} style={{ width: "100%", marginTop: 14, minHeight: 44 }}>{claim.isPending ? "CLAIMING…" : `CLAIM ${current.title.toUpperCase()} REWARD`}</button>}
        {message && <p role="status" style={{ color: "#733516", fontSize: 11 }}>{message}</p>}
      </section>
    </div>, surface.target)}
  </>;
}
