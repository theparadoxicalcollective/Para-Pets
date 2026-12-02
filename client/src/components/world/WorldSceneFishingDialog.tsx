import { lazy, Suspense } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchAuthenticatedUser } from "@/lib/queryClient";
import ViewportModalPortal from "@/components/ViewportModalPortal";
import FishingLeaderboardPanel from "@/components/world/FishingLeaderboardPanel";
import { readWorldFishingSpot } from "@/lib/worldFishingSpot";
import { ELYSIAN_BAYOU_WORLD_ID } from "@shared/worlds/elysianBayou";
import type { WorldSceneFishingAction } from "@shared/worlds/worldSceneActions";

const FishingPage = lazy(() => import("@/pages/FishingPage"));
/** Reuse the normal fishing UI and leaderboard without mounting the old world
 * or fetching fishing equipment just to view the leaderboard. */
export default function WorldSceneFishingDialog({ worldId, action, onClose }: {
  worldId: string;
  action: WorldSceneFishingAction;
  onClose: () => void;
}) {
  const user = useQuery({
    queryKey: ["/api/auth/me"],
    queryFn: ({ signal }) => fetchAuthenticatedUser(signal),
    retry: false,
  });
  const spot = useQuery({
    queryKey: ["world-scene-fishing-spot", worldId],
    queryFn: ({ signal }) => readWorldFishingSpot(worldId, signal),
    enabled: action === "fishing-spot",
    // Keep this particular pond fixed for the entire open fishing session.
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
  const worldName = worldId === ELYSIAN_BAYOU_WORLD_ID ? "Elysian Bayou" : "Haunted Woods";
  const ready = !!user.data?.id && (action === "fishing-leaderboard" || !!spot.data);
  const failed = (!user.isPending && !user.data?.id) ||
    (action === "fishing-spot" && spot.isError);

  const statusPanel = (loading: boolean) => (
    <div className="absolute inset-0 grid place-items-center bg-black/75 p-6 text-center text-amber-100">
      <div className="game-message-box p-2">
        <p role={loading ? "status" : "alert"}>{loading ? "Opening fishing…" : "Couldn’t open fishing. Please try again."}</p>
        <div className="mt-4 flex justify-center gap-3">
          {!loading && <button type="button" className="game-message-choice game-message-choice--primary min-h-11" onClick={() => {
            if (!user.data?.id || user.isError) void user.refetch();
            if (action === "fishing-spot") void spot.refetch();
          }}>Retry</button>}
          <button type="button" className="game-message-choice min-h-11" onClick={onClose}>Back to world</button>
        </div>
      </div>
    </div>
  );

  return <ViewportModalPortal>
    <div role="dialog" aria-modal="true" aria-label={action === "fishing-spot" ? `${worldName} fishing` : `${worldName} fishing leaderboard`}
      data-testid="world-scene-fishing-dialog" className="absolute inset-0 z-40 overflow-hidden bg-black/60">
      {!failed && ready ? action === "fishing-leaderboard" ?
        <FishingLeaderboardPanel worldId={worldId} currentUserId={user.data.id} onClose={onClose} /> :
        <Suspense fallback={statusPanel(true)}>
          <FishingPage locationId={spot.data!.id} locationName={spot.data!.name} bgUrl={spot.data!.bgUrl}
            worldId={worldId} user={user.data} inlineBackdrop onClose={onClose} />
        </Suspense> : statusPanel(!failed || user.isFetching || (action === "fishing-spot" && spot.isFetching))}
    </div>
  </ViewportModalPortal>;
}
