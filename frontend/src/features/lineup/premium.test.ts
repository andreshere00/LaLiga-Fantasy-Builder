// ---- Mocks, fixtures & helpers ---- //

import { describe, expect, it } from "vitest";

import type { FantasyLeague } from "../../api/mappers";
import { hasPremiumModule } from "./premium";

function league(premium: boolean | null, formations: boolean | null): FantasyLeague {
  return { id: "lg1", premium, config: { premiumFeatures: { formations } } };
}

// ---- Happy path ---- //

describe("hasPremiumModule", () => {
  it("hasPremiumModule_premium_league_with_flag_on_returns_true", () => {
    expect(hasPremiumModule(league(true, true), "formations")).toBe(true);
  });

  // ---- Error paths ---- //

  it.each([
    [false, true],
    [null, true],
    [true, false],
    [true, null],
  ])("hasPremiumModule_premium_%s_flag_%s_returns_false", (premium, flag) => {
    expect(hasPremiumModule(league(premium, flag), "formations")).toBe(false);
  });

  // ---- Edge cases ---- //

  it("hasPremiumModule_missing_league_or_config_returns_false", () => {
    expect(hasPremiumModule(null, "captain")).toBe(false);
    expect(hasPremiumModule({ id: "lg1", premium: true }, "captain")).toBe(false);
  });
});
