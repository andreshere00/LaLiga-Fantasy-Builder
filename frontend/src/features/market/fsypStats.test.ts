import { describe, expect, it } from "vitest";

import { averageLastPerformances, fsypTone } from "./fsypStats";

describe("averageLastPerformances", () => {
  it("averageLastPerformances_mean_of_newest_three", () => {
    expect(averageLastPerformances([6, 4, 2, 0])).toBe(4);
  });

  it("averageLastPerformances_returns_null_when_empty", () => {
    expect(averageLastPerformances([])).toBe(null);
  });
});

describe("fsypTone", () => {
  it("fsypTone_band_edges_map_to_tones", () => {
    expect([7, 6.99, 5, 4.99, 3, 2.99, -1].map(fsypTone))
      .toEqual(["strong", "good", "good", "neutral", "neutral", "weak", "weak"]);
  });

  it("fsypTone_missing_average_returns_null", () => {
    expect(fsypTone(null)).toBe(null);
    expect(fsypTone(Number.NaN)).toBe(null);
  });
});
