import { useState, useCallback, useEffect, useId, type CSSProperties } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { getNextZ } from "@/lib/layerManager";
import { useLocation } from "wouter";
import { useNavHidden } from "@/lib/navVisibility";
import { setMainNavOpen } from "@/lib/mainNavState";
import { useToast } from "@/hooks/use-toast";
import { Lock } from "lucide-react";
import coinIconImg from "@assets/icon_coin.webp";
import closedNavIcon from "@assets/uploads/ClosedNavigationBook.png?url";
import openedNavIcon from "@assets/uploads/OpenedNavigationBook.png?url";
import supportIcon from "@assets/Photoroom_20260708_111738_PM_1783570684580.png";
import petHouseIcon from "@assets/generated_images/nav_icon_home.png";
import activePetIcon from "@assets/generated_images/nav_icon_active_pet_new.png";
import petsIcon from "@assets/generated_images/nav_icon_pets.png";
import marketIcon from "@assets/generated_images/nav_icon_market.png";
import fishbowlIcon from "@assets/icon_fishbowl.png";
import globeIcon from "@assets/icon_globe_world.webp";
import cardsIcon from "@/assets/cards-placeholder.svg";
import bagNavIcon from "@assets/icon_bag.png";
import { QuillBadge } from "@/components/QuillBadge";
import mapIcon from "@assets/generated_images/nav_icon_map_v3.png";
import questIcon from "@assets/generated_images/nav_icon_map.png";
import questScrollBg from "@assets/IMG_6427_1774545779530.png";
import pvpIcon from "@assets/generated_images/nav_icon_pvp.png";
import badgesIcon from "@assets/generated_images/nav_icon_badges.png";
import { AquariumPage } from "@/pages/AquariumPage";
import ViewportHudPortal from "@/components/ViewportHudPortal";
import ViewportModalPortal from "@/components/ViewportModalPortal";
import "./FloatingNavHome.css";

interface NavUser {
  id: string;
  username: string;
  email?: string;
  coins: number;
  profileImage: string | null;
  isAdmin: boolean;
  isModerator?: boolean;
  activePetId: string | null;
}

interface FloatingNavProps {
  user: NavUser;
  onUserUpdate?: (u: any) => void;
}

interface DailyQuestRow {
  id: string;
  quest_key: string;
  title: string;
  description: string;
  target_count: number;
  coin_reward: number;
  reward_item_id: string | null;
  reward_item_name: string | null;
  reward_item_image: string | null;
  progress: number;
  completed: boolean;
  reward_claimed: boolean;
}

interface QuestResponse {
  quests: DailyQuestRow[];
  today: string;
  lastOpenedDate: string | null;
  hasUnseenCompletion: boolean;
}

// Shared destinations: Home uses a left/down corner menu; other pages retain the fan.
const LEFT_ITEMS = [
  { id: "badges",    label: "Badges",    icon: badgesIcon },
  { id: "quest",     label: "Quest",     icon: questIcon  },
  { id: "pvp",       label: "PvP",       icon: pvpIcon    },
  { id: "inventory", label: "Pets",      icon: petsIcon   },
  { id: "map",       label: "Map",       icon: mapIcon },
];

const RIGHT_ITEMS = [
  { id: "cards",    label: "Cards",    icon: cardsIcon },
  { id: "bag",      label: "Bag",      icon: bagNavIcon },
  { id: "pethouse", label: "House",    icon: petHouseIcon },
  { id: "market",   label: "Market",   icon: marketIcon },
  { id: "aquarium", label: "Aquarium", icon: fishbowlIcon },
  { id: "keepers",  label: "Pet Park", icon: globeIcon },
  { id: "home",     label: "Main",     icon: activePetIcon },
];

// Home uses exactly three destinations to the left of the book, then
// the requested right-hand column. Main is redundant on this route only.
const HOME_NAV_ORDER = [
  "map", "quest", "pvp",
  "keepers", "badges", "pethouse", "market", "cards",
  "aquarium", "inventory", "bag", "support",
] as const;

const HOME_BUTTON_SIZE = 64;
const HOME_NAV_TILE_WIDTH = 50;
const HOME_NAV_TILE_HEIGHT = 62;
const HOME_NAV_MIN_TILE_HEIGHT = 44;
const HOME_NAV_LEFT_COUNT = 3;
const HOME_NAV_STEP = 54;
const HOME_NAV_GAP = 4;
// Old Map tile center: previous 52px book + 6px gap + 30px tile half.
const HOME_NAV_TOP = "clamp(164px, calc(env(safe-area-inset-top, 0px) + 150px), 184px)";

/** Keep Map, Quest and PvP next to the book on every supported viewport.
 * Fit all nine remaining destinations down the right edge wherever possible;
 * only wrap on short screens where 44px touch targets would otherwise clip. */
function homeNavPosition(index: number, hudHeight: number): CSSProperties {
  const leftCount = HOME_NAV_LEFT_COUNT;
  // Reserve the largest possible safe-area anchor, the book, gap and bottom margin.
  const availableHeight = Math.max(HOME_NAV_MIN_TILE_HEIGHT,
    hudHeight - 184 - HOME_BUTTON_SIZE - HOME_NAV_GAP - 12);
  const tileHeight = Math.min(HOME_NAV_TILE_HEIGHT, Math.max(HOME_NAV_MIN_TILE_HEIGHT,
    Math.floor(availableHeight / (HOME_NAV_ORDER.length - leftCount))));
  const downCount = Math.max(1, Math.floor(availableHeight / tileHeight));
  const downIndex = index - leftCount;
  const x = index < leftCount
    ? -(HOME_BUTTON_SIZE / 2 + HOME_NAV_TILE_WIDTH / 2 + HOME_NAV_GAP + index * HOME_NAV_STEP)
    : -Math.floor(downIndex / downCount) * HOME_NAV_STEP;
  const y = index < leftCount ? 0
    : HOME_BUTTON_SIZE / 2 + tileHeight / 2 + HOME_NAV_GAP + (downIndex % downCount) * tileHeight;
  return {
    left: (HOME_BUTTON_SIZE - HOME_NAV_TILE_WIDTH) / 2 + x,
    top: (HOME_BUTTON_SIZE - tileHeight) / 2 + y,
    height: tileHeight,
    "--nav-circle-size": `${tileHeight - 12}px`,
    "--nav-from-x": `${-x}px`,
    "--nav-from-y": `${-y}px`,
    animationDelay: `${Math.min(index * 18, 126)}ms`,
  } as CSSProperties;
}

const ICON_SIZE   = 50;
const BUTTON_SIZE = 58;
const NAV_RIGHT   = 12;

function calcSpacing(hudWidth: number): number {
  // The floating menu lives in #game-viewport-hud, not the old 390px stage.
  // Keep existing fan spacing limits while measuring the actual HUD owner.
  const available = hudWidth - NAV_RIGHT - BUTTON_SIZE - 4;
  return Math.min(62, Math.max(34, Math.floor(available / LEFT_ITEMS.length)));
}

/** One translucent L follows the measured fan spacing, including its labels,
 * without stacking two dark fills at the book or dimming the rest of the scene. */
function NavFanBacking({ spacing }: { spacing: number }) {
  const fadeId = useId();
  const padding = 6;
  const labelHeight = 14;
  // The upward rail leaves space for its labels beside the icons, so
  // compact-phone spacing never puts text beneath a neighboring icon.
  const columnWidth = ICON_SIZE + 72 + padding * 2;
  const rowHeight = ICON_SIZE + labelHeight + padding * 2;
  const width = spacing * LEFT_ITEMS.length + ICON_SIZE + padding * 2;
  const height = spacing * RIGHT_ITEMS.length + ICON_SIZE + padding * 2;
  const x = width - columnWidth;
  const y = height - rowHeight;
  const r = 10;
  const path = `M ${x + r} 0 H ${width - r} Q ${width} 0 ${width} ${r}
    V ${height - r} Q ${width} ${height} ${width - r} ${height}
    H ${r} Q 0 ${height} 0 ${height - r}
    V ${y + r} Q 0 ${y} ${r} ${y}
    H ${x - r} Q ${x} ${y} ${x} ${y - r}
    V ${r} Q ${x} 0 ${x + r} 0 Z`;
  return (
    <svg
      data-testid="floating-nav-fan-backing"
      aria-hidden="true" focusable="false"
      width={width} height={height} viewBox={`0 0 ${width} ${height}`}
      className="absolute pointer-events-none"
      style={{ right: -padding, bottom: -padding, zIndex: 95, overflow: "visible" }}
    >
      <defs>
        <filter id={fadeId} x="-25%" y="-25%" width="150%" height="150%" colorInterpolationFilters="sRGB">
          <feGaussianBlur stdDeviation="15" />
        </filter>
      </defs>
      <path d={path} fill="rgba(5,17,12,0.88)" filter={`url(#${fadeId})`} />
    </svg>
  );
}

function QuestRewardBadge({ style, testId }: { style?: CSSProperties; testId?: string }) {
  return (
    <span
      data-testid={testId}
      aria-label="Quest reward ready to claim"
      className="font-fantasy"
      style={{
        position: "absolute",
        zIndex: 200,
        width: 20,
        height: 20,
        borderRadius: "50%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#8a5c08",
        border: "1.5px solid #f0c040",
        color: "#fff3b0",
        fontSize: 14,
        fontWeight: 800,
        lineHeight: 1,
        boxShadow: "0 2px 5px rgba(0,0,0,0.65)",
        pointerEvents: "none",
        ...style,
      }}
    >
      !
    </span>
  );
}

/** Home-only corner navigation with the shared forest/gold circular treatment.
 * Labels, >=44px touch targets and route/badge logic stay in FloatingNav. */
function HomeNavTile({
  icon, label, onClick, testId, showQuestReward, position,
}: {
  icon: string;
  label: string;
  onClick: () => void;
  testId: string;
  showQuestReward: boolean;
  position: CSSProperties;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      className="home-realm-nav__tile"
      aria-label={label}
      style={position}
      onClick={onClick}
    >
      <span className="home-realm-nav__icon">
        <img src={icon} alt="" draggable={false} aria-hidden="true" />
      </span>
      <span className="home-realm-nav__tile-label">{label}</span>
      {showQuestReward && <QuestRewardBadge style={{ top: -7, right: -6 }} />}
    </button>
  );
}

export default function FloatingNav({ user, onUserUpdate }: FloatingNavProps) {
  const [location, navigate] = useLocation();
  const navHidden = useNavHidden();
  const isHome = location === "/";
  const [isOpen, setIsOpen]             = useState(false);
  // Warm the open-book artwork so the first tap can swap the icon promptly.
  useEffect(() => {
    const openBook = new Image();
    openBook.src = openedNavIcon;
  }, []);
  useEffect(() => {
    if (!isOpen) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [isOpen]);
  // Page-level quest guides observe the committed menu state, including
  // backdrop closes, pet-menu handoffs, and hiding the HUD for dialogs.
  useEffect(() => {
    setMainNavOpen(isOpen && !navHidden);
    return () => setMainNavOpen(false);
  }, [isOpen, navHidden]);
  useEffect(() => {
    const closeForPetMenu = () => setIsOpen(false);
    window.addEventListener("para-pets:pet-menu-open", closeForPetMenu);
    return () => window.removeEventListener("para-pets:pet-menu-open", closeForPetMenu);
  }, []);
  const [showQuest, setShowQuest]       = useState(false);
  const [showPvpNote, setShowPvpNote]   = useState(false);
  const [showAquarium, setShowAquarium] = useState(false);
  const [panelZ, setPanelZ]             = useState(300);
  const [claimingKey, setClaimingKey]   = useState<string | null>(null);
  const [spacing, setSpacing]   = useState(() => calcSpacing(typeof window !== "undefined" ? window.innerWidth : 390));
  const [hudHeight, setHudHeight] = useState(() => window.innerHeight);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  useEffect(() => {
    const hud = document.getElementById("game-viewport-hud");
    const measure = () => {
      const width = hud?.getBoundingClientRect().width || window.innerWidth;
      const height = hud?.getBoundingClientRect().height || window.innerHeight;
      setSpacing(calcSpacing(width));
      setHudHeight(height);
    };
    measure();
    const observer = hud && typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (hud && observer) observer.observe(hud);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  const openPanel = (fn: () => void) => { closeAll(); setPanelZ(getNextZ()); fn(); };

  const closeAll = () => {
    setIsOpen(false);
    setShowQuest(false);
    setShowPvpNote(false);
    setShowAquarium(false);
  };

  const NAV_DELAY = 360;

  // ── Quest data ────────────────────────────────────────────────────────────
  const { data: questData } = useQuery<QuestResponse>({
    queryKey: ["/api/quests/daily"],
    staleTime: 5000,
    refetchOnWindowFocus: true,
  });
  const { data: jansonData } = useQuery<{ quests: { status: string }[]; dailyQuest?: { status: string } }>({
    queryKey: ["/api/quests/janson"], staleTime: 5000, refetchOnWindowFocus: true,
  });
  const { data: ginnyData } = useQuery<{ status: string }>({
    queryKey: ["/api/quests/ginny-mini-pet"], staleTime: 5000, refetchOnWindowFocus: true,
  });

  // ── Friend-request count ──────────────────────────────────────────────────
  const { data: friendReqData } = useQuery<{ count: number }>({
    queryKey: ["/api/friends/requests/count"],
    staleTime: 30000,
    refetchInterval: 60000,
    refetchOnWindowFocus: true,
  });


  const claimMutation = useMutation({
    mutationFn: (questKey: string) => apiRequest("POST", `/api/quests/daily/claim/${questKey}`, {}),
    onSuccess: async (res, questKey) => {
      const data = await res.json();
      // Remove the successfully claimed card immediately; the server remains
      // authoritative when the background refresh completes.
      queryClient.setQueryData<QuestResponse>(["/api/quests/daily"], (current) =>
        current ? {
          ...current,
          quests: current.quests.map((quest) =>
            quest.quest_key === questKey
              ? { ...quest, reward_claimed: true }
              : quest
          ),
        } : current
      );
      queryClient.invalidateQueries({ queryKey: ["/api/quests/daily"] });
      if (onUserUpdate && data.newCoinBalance != null) {
        onUserUpdate({ ...user, coins: data.newCoinBalance });
      }
      toast({
        title: "Reward Claimed!",
        description: data.coinsGranted > 0 ? `+${data.coinsGranted} coins earned!` : "Quest complete!",
      });
    },
    onError: () => {
      toast({ title: "Failed to claim reward", variant: "destructive" });
    },
  });

  // Alert only when a completed quest has a reward waiting to be claimed.
  // Merely receiving a new set of daily quests should not create a login reminder.
  const visibleDailyQuests = questData?.quests.filter(q => !q.reward_claimed) ?? [];
  const hasCompletedUnclaimed = questData?.quests.some(q => q.completed && !q.reward_claimed) ?? false;
  const npcQuestInLog = !!ginnyData && (ginnyData.status === "accepted" || ginnyData.status === "completed")
    || !!jansonData?.quests.some(q => q.status === "accepted" || q.status === "completed")
    || jansonData?.dailyQuest?.status === "accepted" || jansonData?.dailyQuest?.status === "completed";
  const questRewardReady = hasCompletedUnclaimed || ginnyData?.status === "completed"
    || !!jansonData?.quests.some(q => q.status === "completed") || jansonData?.dailyQuest?.status === "completed";

  const friendRequestCount = friendReqData?.count ?? 0;

  const handleLeft = (id: string) => {
    closeAll();
    if (id === "map")       { setTimeout(() => navigate("/map"), NAV_DELAY); return; }
    if (id === "quest") {
      setTimeout(() => {
        openPanel(() => {
          setShowQuest(true);
        });
      }, NAV_DELAY);
      return;
    }
    if (id === "pvp")       { setTimeout(() => navigate("/pvp"), NAV_DELAY); return; }
    if (id === "inventory") { setTimeout(() => navigate("/pets"), NAV_DELAY); return; }
    if (id === "badges")    { setTimeout(() => navigate("/badges"), NAV_DELAY); return; }
  };

  const openPetPark = async () => {
    // Administrators must always be able to preview and edit a closed park.
    if (user.isAdmin) { navigate("/pet-park"); return; }
    try {
      // Check the current publishing state when tapped, rather than fetching
      // the full park scene or relying on a stale nav-time snapshot.
      const status = await queryClient.fetchQuery<{ enabledForPlayers: boolean; canEnterPark: boolean }>({
        queryKey: ["/api/pet-park/status"],
        queryFn: async () => (await apiRequest("GET", "/api/pet-park/status")).json(),
        staleTime: 0,
      });
      if (status.canEnterPark) {
        navigate("/pet-park");
      } else {
        toast({ title: "Pet Park is under construction" });
      }
    } catch {
      toast({ title: "Unable to check Pet Park availability", description: "Please try again shortly.", variant: "destructive" });
    }
  };

  const handleRight = (id: string) => {
    closeAll();
    if (id === "support")  {
      // Reuse Home's existing forest/gold Support modal, not a second popup.
      window.dispatchEvent(new Event("para-pets:open-support"));
      return;
    }
    if (id === "home")     { setTimeout(() => navigate("/"), NAV_DELAY); return; }
    if (id === "pethouse") { setTimeout(() => navigate("/pet-house"), NAV_DELAY); return; }
    if (id === "market")   { setTimeout(() => navigate("/market"), NAV_DELAY); return; }
    if (id === "aquarium") { setTimeout(() => openPanel(() => setShowAquarium(true)), NAV_DELAY); return; }
    if (id === "keepers") {
      setTimeout(() => { void openPetPark(); }, NAV_DELAY);
      return;
    }
    if (id === "cards")    { setTimeout(() => navigate("/cards"), NAV_DELAY); return; }
    if (id === "bag")      { setTimeout(() => navigate("/bag"), NAV_DELAY); return; }
  };

  if (navHidden) return null;

  const anyPanelOpen = showQuest || showPvpNote || showAquarium;
  // Move Home's larger book into the former Map slot; other pages stay put.
  const mainButtonSize = isHome ? HOME_BUTTON_SIZE : BUTTON_SIZE;
  return (
    <>
      <ViewportHudPortal>
      {/* ── Backdrop (closes nav) ─────────────────────────────────────────── */}
      {isOpen && (
        <div
          className="absolute inset-0 z-[90]"
          style={{ pointerEvents: "auto" }}
          onClick={closeAll}
        />
      )}

      {/* ── Nav container ─────────────────────────────────────────────────── */}
      <div
        className="absolute"
        style={{
          // Other pages retain the original bottom-right fan anchor.
          top: isHome ? HOME_NAV_TOP : undefined,
          bottom: isHome ? undefined : 16,
          right: isHome ? 6 : 12,
          width: mainButtonSize,
          height: mainButtonSize,
          zIndex: isOpen ? 9999 : (anyPanelOpen ? panelZ + 1 : 95),
          pointerEvents: "auto",
        }}
      >
        {/* Every Home destination rolls out from the book along the corner.
            No separate shortcuts stay on the scene when navigation is closed. */}
        {isHome && isOpen && (
          <nav id="home-realm-nav-panel" data-testid="home-realm-nav-panel"
            aria-label="Realm navigation" className="home-realm-nav">
            {HOME_NAV_ORDER.map((id, index) => {
              const leftItem = LEFT_ITEMS.find(item => item.id === id);
              const item = leftItem ?? RIGHT_ITEMS.find(item => item.id === id);
              const isSupport = id === "support";
              if (!item && !isSupport) return null;
              return (
                <HomeNavTile key={id}
                  icon={isSupport ? supportIcon : item!.icon}
                  label={isSupport ? "Support" : item!.label}
                  testId={`nav-item-${id}`}
                  position={homeNavPosition(index, hudHeight)}
                  showQuestReward={id === "quest" && questRewardReady}
                  onClick={() => isSupport ? handleRight("support")
                    : leftItem ? handleLeft(id) : handleRight(id)}
                />
              );
            })}
          </nav>
        )}

        {/* Non-Home pages retain the original left/up fan and its existing
            icon positioning, badges and route actions unchanged. */}
        {!isHome && isOpen && <NavFanBacking spacing={spacing} />}
        {!isHome && LEFT_ITEMS.map((item, i) => (
          <NavButton
            key={item.id}
            icon={item.icon}
            label={item.label}
            isOpen={isOpen}
            delay={i * 45}
            translateX={-(spacing * (i + 1))}
            translateY={0}
            fillIcon={!!(item as any).fill}
            badge={item.id === "quest" && questRewardReady ? "quest" : null}
            onClick={() => handleLeft(item.id)}
            testId={`nav-item-${item.id}`}
          />
        ))}

        {!isHome && RIGHT_ITEMS.map((item, i) => {
          const isLocked = false;
          return (
            <NavButton
              key={item.id}
              icon={item.icon}
              label={item.label}
              isOpen={isOpen}
              delay={i * 45}
              translateX={0}
              translateY={-(spacing * (i + 1))}
              labelSide="left"
              locked={isLocked}
              onClick={() => handleRight(item.id)}
              testId={`nav-item-${item.id}`}
            />
          );
        })}

        {/* Main artwork button: transparent target, silhouette-only outline. */}
        <button
          data-testid="button-floating-nav"
          aria-expanded={isOpen}
          aria-controls={isHome ? "home-realm-nav-panel" : undefined}
          aria-label="Main navigation"
          onClick={() => { if (!isOpen) window.dispatchEvent(new Event("para-pets:main-nav-open")); setIsOpen(v => !v); }}
          className="absolute inset-0 transition-transform duration-200 active:scale-90 flex items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#ffe5a1]"
          style={{
            zIndex: 99,
            background: "transparent",
            border: "none",
            boxShadow: "none",
            cursor: "pointer",
          }}
        >
          <img src={isOpen ? openedNavIcon : closedNavIcon} alt="" aria-hidden="true" draggable={false}
            style={{
              width: mainButtonSize,
              height: mainButtonSize,
              objectFit: "contain",
              transform: isOpen ? "scale(0.94)" : "scale(1)",
              transition: "transform 0.2s ease",
              // An alpha-mask outline follows only the artwork, not the hitbox.
              filter: isOpen
                ? "drop-shadow(1px 0 0 #e5c47c) drop-shadow(-1px 0 0 #e5c47c) drop-shadow(0 1px 0 #e5c47c) drop-shadow(0 0 6px rgba(234,198,115,0.75)) drop-shadow(0 2px 5px rgba(0,0,0,0.65))"
                : "drop-shadow(1px 0 0 rgba(231,194,112,0.88)) drop-shadow(-1px 0 0 rgba(231,194,112,0.8)) drop-shadow(0 1px 0 rgba(231,194,112,0.88)) drop-shadow(0 0 4px rgba(234,198,115,0.45)) drop-shadow(0 2px 5px rgba(0,0,0,0.65))",
            }}
          />
          {/* Quest notification badge — visible on main button when nav is closed */}
          {questRewardReady && !isOpen && (
            <QuestRewardBadge
              testId="badge-quest-notification"
              style={{ top: -5, ...(friendRequestCount > 0 ? { left: -5 } : { right: -5 }), zIndex: 100 }}
            />
          )}
          {/* Friend requests live in the Friends page; this badge keeps
              them visible without adding anything to the Active Pet layout. */}
          {friendRequestCount > 0 && !isOpen && (
            <span
              data-testid="badge-friend-request-count"
              aria-label={`${friendRequestCount} pending friend ${friendRequestCount === 1 ? "request" : "requests"}`}
              style={{
                position: "absolute",
                top: -6,
                right: -6,
                zIndex: 101,
                minWidth: 20,
                height: 20,
                padding: "0 5px",
                borderRadius: 10,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: "radial-gradient(circle, #4ade80 0%, #16a34a 100%)",
                border: "2px solid rgba(5,12,8,0.95)",
                boxShadow: "0 0 10px rgba(74,222,128,0.75), 0 2px 6px rgba(0,0,0,0.7)",
                color: "#fff",
                fontFamily: "Lora, serif",
                fontSize: 10,
                fontWeight: 700,
                lineHeight: 1,
                pointerEvents: "none",
              }}
            >
              {friendRequestCount > 99 ? "99+" : friendRequestCount}
            </span>
          )}
        </button>
      </div>
      </ViewportHudPortal>

      {/* ── Quest scroll overlay ─────────────────────────────────────────── */}
      {showQuest && (
        <ViewportModalPortal>
        <div
          data-testid="quest-log-viewport-overlay"
          className="absolute inset-0 flex items-center justify-center"
          style={{ zIndex: panelZ, pointerEvents: "auto" }}
        >
          <div
            data-testid="quest-log-viewport-backdrop"
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setShowQuest(false)}
          />
          <div
            data-testid="quest-log-canonical-scroll"
            className="relative w-[92%] max-w-[400px] scroll-unroll"
            style={{ filter: "drop-shadow(0 12px 40px rgba(0,0,0,0.8))" }}
          >
            {/* Close button */}
            <button
              onClick={() => setShowQuest(false)}
              className="absolute top-[13%] right-[4%] z-30 w-7 h-7 rounded-full flex items-center justify-center transition-transform active:scale-90"
              style={{ background: "linear-gradient(135deg, #5c3a1e 0%, #3a2010 100%)", border: "2px solid rgba(212,160,23,0.6)", color: "#f0c040", cursor: "pointer", fontSize: 14, fontWeight: "bold", boxShadow: "0 2px 10px rgba(0,0,0,0.6)" }}
            >
              ×
            </button>
            {/* Scroll image */}
            <img src={questScrollBg} alt="Quest scroll" className="w-full h-auto block select-none" draggable={false} />
            {/* Content layered on top of parchment area */}
            <div className="absolute inset-0 flex flex-col" style={{ paddingTop: "20%", paddingBottom: "20%", paddingLeft: "13%", paddingRight: "13%" }}>
              <div className="flex items-center justify-center gap-2 mb-3">
                <div className="flex-1 h-px" style={{ background: "linear-gradient(90deg, transparent, rgba(139,90,40,0.4))" }} />
                <h3 className="font-fantasy text-[#4a2a0e] text-sm tracking-[0.3em] font-bold">QUESTS</h3>
                <div className="flex-1 h-px" style={{ background: "linear-gradient(90deg, rgba(139,90,40,0.4), transparent)" }} />
              </div>

              <div className="flex-1 overflow-y-auto space-y-2.5" style={{ scrollbarWidth: "none" }}>
                {!questData || visibleDailyQuests.length === 0 ? (
                  !npcQuestInLog && <div className="rounded p-2.5" style={{ background: "rgba(92,58,30,0.07)", border: "1px solid rgba(139,90,40,0.3)" }}>
                    <p className="font-fantasy text-[#3a1800] text-[11.5px] tracking-wider leading-relaxed">No active quests. Explore the realm to discover adventures...</p>
                  </div>
                ) : (
                  visibleDailyQuests.map((quest) => {
                    const pct = Math.min(100, Math.round((quest.progress / quest.target_count) * 100));
                    const isDone = quest.completed;
                    const isClaimed = quest.reward_claimed;
                    const hasReward = quest.coin_reward > 0 || quest.reward_item_name;
                    return (
                      <div
                        key={quest.quest_key}
                        data-testid={`quest-card-${quest.quest_key}`}
                        className="rounded-md p-2"
                        style={{
                          position: "relative",
                          overflow: "hidden",
                          background: isClaimed
                            ? "rgba(10,6,2,0.58)"
                            : isDone
                            ? "rgba(120,80,10,0.18)"
                            : "rgba(92,58,30,0.1)",
                          border: isClaimed
                            ? "1px solid rgba(100,70,20,0.3)"
                            : isDone
                            ? "1px solid rgba(212,160,23,0.55)"
                            : "1px solid rgba(139,90,40,0.35)",
                        }}
                      >
                        {/* Gold strikethrough for fully claimed quests */}
                        {isClaimed && (
                          <div style={{
                            position: "absolute", top: "50%", left: "5%", right: "5%",
                            height: 2,
                            background: "linear-gradient(90deg, transparent, rgba(212,160,23,0.25) 15%, rgba(240,192,64,0.85) 40%, rgba(255,215,0,0.9) 50%, rgba(240,192,64,0.85) 60%, rgba(212,160,23,0.25) 85%, transparent)",
                            boxShadow: "0 0 6px rgba(240,192,64,0.5)",
                            transform: "translateY(-50%)",
                            zIndex: 25,
                            pointerEvents: "none",
                          }} />
                        )}
                        {/* Claim celebration burst */}
                        {claimingKey === quest.quest_key && (() => {
                          const PARTICLES = [
                            { tx: "0px",   ty: "-52px", char: "★", color: "#f0c040" },
                            { tx: "37px",  ty: "-37px", char: "✦", color: "#ffd700" },
                            { tx: "52px",  ty: "0px",   char: "★", color: "#f0c040" },
                            { tx: "37px",  ty: "37px",  char: "✦", color: "#ffd700" },
                            { tx: "0px",   ty: "52px",  char: "★", color: "#f0c040" },
                            { tx: "-37px", ty: "37px",  char: "✦", color: "#ffd700" },
                            { tx: "-52px", ty: "0px",   char: "★", color: "#f0c040" },
                            { tx: "-37px", ty: "-37px", char: "✦", color: "#ffd700" },
                          ];
                          return (
                            <div style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 20 }}>
                              {/* Golden flash overlay */}
                              <div style={{
                                position: "absolute", inset: 0, borderRadius: 6,
                                background: "radial-gradient(ellipse at center, rgba(240,192,64,0.45) 0%, rgba(240,192,64,0) 70%)",
                                animation: "quest-claim-flash 0.75s ease-out forwards",
                              }} />
                              {/* Expanding ring */}
                              <div style={{
                                position: "absolute", left: "50%", top: "50%",
                                width: 48, height: 48, borderRadius: "50%",
                                border: "2px solid rgba(240,192,64,0.8)",
                                animation: "quest-claim-ring 0.7s ease-out forwards",
                              }} />
                              {/* Particles */}
                              {PARTICLES.map((p, i) => (
                                <div
                                  key={i}
                                  style={{
                                    position: "absolute",
                                    left: "50%", top: "50%",
                                    fontSize: 11,
                                    lineHeight: 1,
                                    color: p.color,
                                    textShadow: `0 0 6px ${p.color}`,
                                    ["--tx" as any]: p.tx,
                                    ["--ty" as any]: p.ty,
                                    animation: `quest-claim-particle 0.75s cubic-bezier(0.2,0.8,0.4,1) ${i * 30}ms forwards`,
                                  }}
                                >{p.char}</div>
                              ))}
                            </div>
                          );
                        })()}
                        <div className="flex items-center justify-between gap-1 mb-0.5">
                          <div className="flex items-center gap-1.5 flex-1 min-w-0">
                            <span className="font-fantasy text-[8px] font-bold tracking-widest flex-shrink-0 px-1 py-px rounded" style={{ background: "rgba(139,90,40,0.18)", border: "1px solid rgba(139,90,40,0.35)", color: "#7a4a1a", textTransform: "uppercase", letterSpacing: "0.15em" }}>Daily</span>
                            <p className="font-fantasy text-[#2a1000] text-[12px] font-bold leading-tight min-w-0 truncate" style={{ paddingLeft: 1 }}>{quest.title}</p>
                          </div>
                          {(() => {
                            const goTarget =
                              quest.quest_key === "catch_fish"        ? "/world/swamp?fishHint=1" :
                              quest.quest_key === "feed_pet"          ? (user.activePetId ? "/?questHint=feed" : "/pet-house") :
                              quest.quest_key === "use_powerup"       ? (user.activePetId ? "/?questHint=powerup" : "/?action=powerup") :
                              quest.quest_key === "play_molten_blocks" ? "/world/volcanic?moltenHint=1" :
                              quest.quest_key === "sell_fish"         ? "/world/swamp?openFishMarket=1" :
                              null;
                            const isDisabled = isDone || goTarget === null;
                            return (
                              <button
                                data-testid={`button-go-quest-${quest.quest_key}`}
                                onClick={isDisabled ? undefined : (e) => {
                                  e.stopPropagation();
                                  closeAll();
                                  if (goTarget) setTimeout(() => navigate(goTarget), NAV_DELAY);
                                }}
                                disabled={isDisabled}
                                className="flex-shrink-0 transition-transform active:scale-90 rounded"
                                style={{
                                  background: isDisabled
                                    ? "rgba(80,60,30,0.35)"
                                    : "linear-gradient(135deg, #1a5c1a 0%, #2d8c2d 100%)",
                                  border: isDisabled
                                    ? "1px solid rgba(139,90,40,0.3)"
                                    : "1px solid rgba(100,220,100,0.55)",
                                  color: isDisabled ? "#7a6040" : "#dcfce7",
                                  fontFamily: "Lora, serif",
                                  fontSize: 9,
                                  fontWeight: 800,
                                  letterSpacing: "0.12em",
                                  cursor: isDisabled ? "default" : "pointer",
                                  padding: "3px 8px",
                                  marginRight: 3,
                                  boxShadow: isDisabled ? "none" : "0 0 8px rgba(60,180,60,0.3)",
                                }}
                              >
                                GO
                              </button>
                            );
                          })()}
                        </div>
                        <p className="font-fantasy text-[#5a2e0a] text-[10.5px] tracking-wide leading-snug mb-1.5">{quest.description}</p>

                        {/* Progress bar */}
                        <div
                          className="rounded-full overflow-hidden mb-1.5"
                          style={{ height: 5, background: "rgba(139,90,40,0.18)" }}
                        >
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${pct}%`,
                              background: isDone
                                ? "linear-gradient(90deg, #8b5a28, #c47a30)"
                                : "linear-gradient(90deg, #4a7a20, #7ab840)",
                            }}
                          />
                        </div>

                        <div className="flex items-center justify-between gap-1">
                          <span className="font-fantasy text-[#6a3a10] text-[10px] leading-tight">
                            {quest.progress}/{quest.target_count}
                            {hasReward && (
                              <span style={{ color: "#4a2808" }}>
                                {quest.coin_reward > 0 && <> · {quest.coin_reward}<img src={coinIconImg} alt="coins" style={{ width: 10, height: 10, objectFit: "contain", display: "inline-block", verticalAlign: "middle", marginLeft: 2 }} /></>}
                                {quest.reward_item_name && ` · ${quest.reward_item_name}`}
                              </span>
                            )}
                          </span>

                          {isDone && !isClaimed && (
                            <button
                              data-testid={`button-claim-quest-${quest.quest_key}`}
                              onClick={() => {
                                setClaimingKey(quest.quest_key);
                                setTimeout(() => setClaimingKey(null), 900);
                                claimMutation.mutate(quest.quest_key);
                              }}
                              disabled={claimMutation.isPending}
                              className="shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold font-fantasy active:scale-95 transition-transform disabled:opacity-60"
                              style={{
                                background: "linear-gradient(135deg, #8b5a00 0%, #c47a00 100%)",
                                color: "#fff8e0",
                                border: "1px solid rgba(212,160,23,0.75)",
                                boxShadow: "0 0 6px rgba(212,160,23,0.5)",
                                cursor: "pointer",
                              }}
                            >
                              Claim!
                            </button>
                          )}
                          {isClaimed && (
                            <span
                              className="shrink-0 font-fantasy text-[9px]"
                              style={{ color: "#7a8a50" }}
                            >
                              ✓ Done
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <p className="font-fantasy text-[#6a3a10] text-[8px] tracking-wider text-center mt-2 opacity-90">
                Resets at midnight · Central Time
              </p>
            </div>
          </div>
        </div>
        </ViewportModalPortal>
      )}

      {/* ── PvP notice overlay ───────────────────────────────────────────── */}
      {showPvpNote && (
        <ViewportModalPortal>
        <div data-testid="pvp-note-viewport-overlay" className="absolute inset-0 flex items-center justify-center" style={{ zIndex: panelZ, pointerEvents: "auto" }}>
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setShowPvpNote(false)} />
          <div className="relative w-[80%] max-w-xs rounded-lg p-5 animate-slide-up" style={{ background: "linear-gradient(135deg, rgba(20,10,3,0.98) 0%, rgba(45,25,8,0.98) 100%)", border: "1px solid rgba(212,160,23,0.5)", boxShadow: "0 8px 40px rgba(0,0,0,0.8)" }}>
            <button onClick={() => setShowPvpNote(false)} className="absolute -top-3 -right-3 w-8 h-8 rounded-full flex items-center justify-center" style={{ background: "linear-gradient(135deg, #5c3a1e 0%, #3a2010 100%)", border: "2px solid rgba(212,160,23,0.6)", color: "#f0c040", cursor: "pointer", fontSize: 14, fontWeight: "bold" }}>×</button>
            <div className="flex flex-col items-center text-center">
              <div className="w-14 h-14 rounded-full flex items-center justify-center mb-3" style={{ background: "radial-gradient(ellipse at center, rgba(139,0,0,0.3) 0%, rgba(60,10,10,0.5) 100%)", border: "2px solid rgba(200,50,50,0.3)" }}>
                <img src={pvpIcon} alt="PvP" className="w-9 h-9 object-contain" />
              </div>
              <h3 className="font-fantasy text-[#f0c040] text-base tracking-widest font-semibold mb-2" style={{ textShadow: "0 0 10px rgba(240,192,64,0.3)" }}>BATTLE ARENA</h3>
              <p className="font-fantasy text-[#c8b896] text-sm tracking-wider leading-relaxed mb-2">The arena is being forged...</p>
              <p className="font-fantasy text-[#a89878] text-xs tracking-wider leading-relaxed mb-4">PvP battles are coming soon! Train your pets and prepare for glorious combat.</p>
              <div className="w-full h-px mb-3" style={{ background: "linear-gradient(90deg, transparent, rgba(212,160,23,0.3), transparent)" }} />
              <p className="font-fantasy text-[#6a5840] text-[10px] tracking-widest">STAY TUNED FOR UPDATES</p>
            </div>
          </div>
        </div>
        </ViewportModalPortal>
      )}

      {/* ── Aquarium overlay ─────────────────────────────────────────────── */}
      {showAquarium && (
        <ViewportModalPortal>
          <div data-testid="aquarium-nav-viewport-overlay" className="absolute inset-0" style={{ zIndex: panelZ, pointerEvents: "auto" }}>
            <AquariumPage onClose={() => setShowAquarium(false)} userId={user.id} />
          </div>
        </ViewportModalPortal>
      )}

    </>
  );
}

// ── Sparkle burst directions (8 angles) ──────────────────────────────────────
const SPARK_DIRS = [
  { tx: "0px",   ty: "-52px" },
  { tx: "37px",  ty: "-37px" },
  { tx: "52px",  ty: "0px"   },
  { tx: "37px",  ty: "37px"  },
  { tx: "0px",   ty: "52px"  },
  { tx: "-37px", ty: "37px"  },
  { tx: "-52px", ty: "0px"   },
  { tx: "-37px", ty: "-37px" },
];
const SPARK_COLORS = ["#f0c040", "#ffd966", "#ffe599", "#f0c040", "#ffcc00", "#ffd966", "#f0c040", "#ffe599"];

// ── Individual nav icon button ────────────────────────────────────────────────
function NavButton({
  icon, label, isOpen, delay, translateX, translateY, labelSide = "top", fillIcon = false, badge = null, locked = false, onClick, testId,
}: {
  icon: string;
  label: string;
  isOpen: boolean;
  delay: number;
  translateX: number;
  translateY: number;
  labelSide?: "top" | "left";
  fillIcon?: boolean;
  badge?: "green" | "gold" | "quest" | null;
  locked?: boolean;
  onClick: () => void;
  testId?: string;
}) {
  const [sparks, setSparks] = useState<number[]>([]);

  const handleClick = useCallback(() => {
    if (locked) return;
    const id = Date.now();
    setSparks(prev => [...prev, id]);
    setTimeout(() => setSparks(prev => prev.filter(s => s !== id)), 650);
    onClick();
  }, [onClick, locked]);

  return (
    <button
      data-testid={testId}
      onClick={handleClick}
      className="absolute flex flex-col items-center justify-center rounded-full"
      style={{
        width: ICON_SIZE,
        height: ICON_SIZE,
        bottom: 0,
        right: 0,
        background: locked
          ? "radial-gradient(circle at 38% 35%, rgba(40,40,40,0.4) 0%, rgba(12,12,12,0.92) 75%)"
          : "radial-gradient(circle at 38% 35%, rgba(60,130,80,0.3) 0%, rgba(12,22,12,0.73) 75%)",
        border: locked
          ? "1.5px solid rgba(80,80,80,0.55)"
          : "1px solid rgba(212,160,23,0.42)",
        boxShadow: locked
          ? "0 2px 12px rgba(0,0,0,0.7), 0 0 10px rgba(0,0,0,0.15)"
          : "0 2px 8px rgba(0,0,0,0.55)",
        cursor: locked ? "not-allowed" : "pointer",
        overflow: "visible",
        transform: isOpen ? `translate(${translateX}px, ${translateY}px) scale(1)` : "translate(0,0) scale(0.5)",
        opacity: isOpen ? 1 : 0,
        pointerEvents: isOpen ? "auto" : "none",
        transition: `transform 0.28s cubic-bezier(0.34,1.56,0.64,1) ${delay}ms, opacity 0.22s ease ${delay}ms`,
        zIndex: 96,
      }}
    >
      <span style={fillIcon ? { display: "block", width: ICON_SIZE, height: ICON_SIZE, borderRadius: "50%", overflow: "hidden", flexShrink: 0 } : undefined}>
        <img
          src={icon}
          alt={label}
          style={{
            width: fillIcon ? ICON_SIZE : ICON_SIZE - 10,
            height: fillIcon ? ICON_SIZE : ICON_SIZE - 10,
            objectFit: fillIcon ? "cover" : "contain",
            borderRadius: fillIcon ? 0 : "50%",
            filter: locked
              ? "grayscale(0.85) brightness(0.5) drop-shadow(0 2px 4px rgba(0,0,0,0.7))"
              : "drop-shadow(0 2px 4px rgba(0,0,0,0.7))",
            display: "block",
          }}
        />
      </span>

      {/* Lock overlay */}
      {locked && (
        <div
          className="absolute inset-0 flex items-center justify-center rounded-full"
          style={{ background: "rgba(0,0,0,0.35)" }}
        >
          <Lock size={ICON_SIZE * 0.4} color="#f0c040" strokeWidth={2.5} />
        </div>
      )}

      {/* Badge indicator on individual icon (visible when nav is open) */}
      {badge === "quest" ? (
        <QuestRewardBadge style={{ top: -7, right: -7 }} />
      ) : badge ? (
        <QuillBadge
          size={15}
          glow={badge === "green" ? "#4ade80" : "#f0c040"}
          style={{ position: "absolute", top: -22, zIndex: 200 }}
        />
      ) : null}

      {/* Icon label */}
      <span data-nav-label style={{
        position: "absolute",
        top: labelSide === "left" ? "50%" : -14,
        left: labelSide === "top" ? "50%" : undefined,
        right: labelSide === "left" ? "calc(100% + 5px)" : undefined,
        transform: labelSide === "left" ? "translateY(-50%)" : "translateX(-50%)",
        fontSize: 10,
        fontFamily: "'Cinzel', 'Palatino Linotype', serif",
        fontWeight: 600,
        letterSpacing: "0.05em",
        color: "#f0c040",
        whiteSpace: "nowrap",
        textShadow: "0 1px 4px rgba(0,0,0,0.9), 0 0 8px rgba(0,0,0,0.8)",
        pointerEvents: "none",
        lineHeight: 1,
      }}>
        {label}
      </span>

      {/* Sparkle burst particles */}
      {sparks.map(id => (
        <span key={id} style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 200 }}>
          {/* Ring flash */}
          <span style={{
            position: "absolute",
            inset: "50%",
            width: ICON_SIZE * 0.9,
            height: ICON_SIZE * 0.9,
            marginLeft: -(ICON_SIZE * 0.9) / 2,
            marginTop: -(ICON_SIZE * 0.9) / 2,
            borderRadius: "50%",
            border: "1.5px solid rgba(240,192,64,0.7)",
            animation: "nav-spark-ring 0.5s ease-out forwards",
          }} />
          {/* Individual spark dots */}
          {SPARK_DIRS.map((dir, di) => (
            <span
              key={di}
              style={{
                position: "absolute",
                top: "50%",
                left: "50%",
                width: di % 2 === 0 ? 5 : 4,
                height: di % 2 === 0 ? 5 : 4,
                marginLeft: di % 2 === 0 ? -2.5 : -2,
                marginTop: di % 2 === 0 ? -2.5 : -2,
                borderRadius: "50%",
                background: SPARK_COLORS[di],
                boxShadow: `0 0 4px 1px ${SPARK_COLORS[di]}cc`,
                ["--spark-tx" as any]: dir.tx,
                ["--spark-ty" as any]: dir.ty,
                animation: `nav-spark ${0.5 + di * 0.02}s cubic-bezier(0.25,0.46,0.45,0.94) forwards`,
              }}
            />
          ))}
        </span>
      ))}
    </button>
  );
}
