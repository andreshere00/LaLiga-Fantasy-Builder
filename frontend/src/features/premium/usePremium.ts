import { useQuery } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";

import { getJson, paths } from "../../api/client";
import type { PremiumEntitlementsDto } from "../../api/schemas";
import { useAuth } from "../../auth/AuthProvider";
import { leagueId } from "../../api/mappers";
import { useLeague } from "../lineup/LeagueProvider";
import type { PremiumModule } from "../lineup/premium";

/** Entitlements can change at any time (the league admin), so they are refetched regularly. */
export const PREMIUM_STALE_MS = 60_000;
export const PREMIUM_REFETCH_MS = 5 * 60_000;

export interface PremiumState {
  /** True only once Fantasy has confirmed the selected league is Premium. */
  isPremium: boolean;
  /** Whether a module is on: Premium league and its flag is `true`. False while loading or on error. */
  has: (module: PremiumModule) => boolean;
  config: PremiumEntitlementsDto | null;
  isLoading: boolean;
}

/** Premium entitlements of the selected league, failing closed until they are known. */
export function usePremium(): PremiumState {
  const { selected } = useLeague();
  const { accessToken } = useAuth();
  const id = selected ? leagueId(selected) : "";
  const query = useQuery({
    queryKey: ["premium", id],
    enabled: accessToken != null && id !== "",
    staleTime: PREMIUM_STALE_MS,
    refetchInterval: PREMIUM_REFETCH_MS,
    refetchOnWindowFocus: true,
    queryFn: ({ signal }) =>
      getJson(paths.leaguePremium(id), accessToken ?? "", { signal }) as Promise<PremiumEntitlementsDto>,
  });
  // A failed refetch keeps stale data in the cache; an error must still switch everything off.
  const config = query.isError ? null : query.data ?? null;
  const isPremium = config?.premium === true;
  const has = useCallback(
    (module: PremiumModule) => isPremium && config?.modules[module] === true,
    [config, isPremium],
  );
  return useMemo(
    () => ({ isPremium, has, config, isLoading: query.isLoading }),
    [isPremium, has, config, query.isLoading],
  );
}
