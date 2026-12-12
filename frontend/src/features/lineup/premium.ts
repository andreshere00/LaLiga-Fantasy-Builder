import type { FantasyLeague } from "../../api/mappers";

/** Premium modules a league admin can switch on, named as Fantasy flags them. */
export type PremiumModule = "formations" | "captain" | "bench" | "coach" | "loan" | "ideal";

/**
 * Whether a premium module is available in a league.
 *
 * Mirrors the API's fail-closed rule (`GET /leagues/{id}/premium`): on only when the league is
 * Premium and its flag is `true`. Anything missing or `null` is off, so the UI never offers what
 * the API would reject.
 */
export function hasPremiumModule(
  league: FantasyLeague | null | undefined,
  module: PremiumModule,
): boolean {
  return league?.premium === true && league.config?.premiumFeatures?.[module] === true;
}
