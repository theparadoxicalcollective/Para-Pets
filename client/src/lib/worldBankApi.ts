import { useQuery } from "@tanstack/react-query";
import { adminBankUrl, playerBankUrl, type BankConfig, type BankState } from "@shared/worlds/worldBanks";

export class BankRequestError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export async function bankRequest<T>(url: string, method = "GET", body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { method, credentials: "include", cache: "no-store", signal,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body) });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new BankRequestError(response.status, error?.message ?? "The bank is unavailable. Please try again.");
  }
  return response.json();
}
export function useAdminWorldBank(worldId: string, buildingId: string, enabled = true) {
  const url = adminBankUrl(worldId, buildingId);
  return useQuery<BankConfig | null>({ queryKey: [url], enabled, queryFn: ({ signal }) => bankRequest(url, "GET", undefined, signal), staleTime: 0 });
}
export function usePlayerWorldBank(worldId: string, buildingId: string, userId: string | undefined, enabled: boolean) {
  const url = playerBankUrl(worldId, buildingId);
  return useQuery<BankState | null>({ queryKey: [url, userId], queryFn: ({ signal }) => bankRequest(url, "GET", undefined, signal),
    enabled: enabled && !!userId, staleTime: 0, retry: false, refetchOnMount: "always" });
}

export function usePlayerLockBoxes(url: string, userId: string | undefined, enabled: boolean) {
  return useQuery<{ layout: import("@shared/worlds/worldBankLockBoxes").LockBoxLayout; boxes: import("@shared/worlds/worldBankLockBoxes").LockBoxState }>({
    queryKey: [url + "/lock-boxes", userId], queryFn: ({ signal }) => bankRequest(url + "/lock-boxes", "GET", undefined, signal),
    enabled: enabled && !!userId, staleTime: 0, retry: false,
  });
}
