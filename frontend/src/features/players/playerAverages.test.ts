import { describe, expect, it } from "vitest";

import { baselineVerdict, highlightedAverages, playerAverages, positionBaselines, remainingAverages } from "./playerAverages";

describe("player averages", () => {
  it("playerAverages_prefersSeasonTotalsAndAveragesOnlyPlayedFantasyWeeks", () => {
    const averages = playerAverages(
      [{ code: "G", label: "Goals", value: 1.25 }],
      {
        lastStats: [
          {
            weekNumber: 1,
            totalPoints: 8,
            stats: { mins_played: [90, 2], goals: [2, 12], saves: [4, 2] },
          },
          {
            weekNumber: 2,
            totalPoints: 0,
            stats: { mins_played: [0, 0], goals: [0, 0], saves: [0, 0] },
          },
          {
            weekNumber: 3,
            totalPoints: 4,
            stats: { mins_played: [70, 2], goals: [0, 0], saves: [6, 3] },
          },
        ],
      },
    );

    expect(averages.find((row) => row.code === "G")).toMatchObject({
      value: 1.25,
      source: "futbolfantasy",
    });
    expect(averages.find((row) => row.code === "S")).toMatchObject({
      value: 5,
      source: "fantasy",
      sampleSize: 2,
    });
    expect(averages.find((row) => row.code === "PI")?.value).toBeNull();
  });

  it("playerAverages_ignoresPointOnlyStatsWhenTheEventCountIsUnknown", () => {
    const averages = playerAverages(
      [],
      {
        lastStats: [
          {
            weekNumber: 1,
            totalPoints: 8,
            stats: { mins_played: [90, 2], goals: [6] },
          },
        ],
      },
    );

    expect(averages.find((row) => row.code === "G")).toMatchObject({
      value: null,
      source: "unavailable",
      sampleSize: null,
    });
  });

  it("highlightedAverages_selectsGoalkeeperMetricsAndHidesTheRestUntilDetails", () => {
    const averages = playerAverages([], null);
    const highlighted = highlightedAverages(averages, 1);
    const remaining = remainingAverages(averages, highlighted);

    expect(highlighted.map((row) => row.code)).toEqual(["S", "GC", "DE", "BR", "-Pos", "A"]);
    expect(remaining.some((row) => row.code === "PI")).toBe(true);
    expect(remaining.some((row) => row.code === "S")).toBe(false);
  });

  it("positionBaselines_withRegularPlayers_returnsMedianPerMetricForThatPosition", () => {
    // Arrange: five regular forwards scoring 0..4 goals a week, one cameo, one defender.
    const player = (positionId: number, goals: number, weeks = 3) => ({
      positionId,
      lastStats: Array.from({ length: weeks }, (_, index) => ({
        weekNumber: index + 1,
        stats: { mins_played: [90, 2], goals: [goals, 0], poss_lost_all: [10, 0] },
      })),
    });
    const catalog = [0, 1, 2, 3, 4].map((goals) => player(4, goals)).concat(player(4, 9, 1), player(2, 7));

    // Act
    const baselines = positionBaselines(catalog, 4);

    // Assert
    expect(baselines.get("G")).toEqual({ value: 2, players: 5 });
    expect(baselines.get("-Pos")).toEqual({ value: 10, players: 5 });
    expect(baselines.has("S")).toBe(false);
  });

  it("positionBaselines_withTooFewPlayers_returnsNoBaseline", () => {
    const catalog = [{ positionId: 4, lastStats: [1, 2, 3].map((weekNumber) => ({ weekNumber, stats: { mins_played: [90, 2], goals: [1, 0] } })) }];

    expect(positionBaselines(catalog, 4).size).toBe(0);
    expect(positionBaselines(catalog, null).size).toBe(0);
  });

  it("baselineVerdict_comparesAgainstTypicalAndFlipsForLowerIsBetter", () => {
    const row = (code: string, value: number | null) => ({ code, label: code, value, source: "fantasy" as const, sampleSize: 3 });
    const typical = { value: 1, players: 20 };

    expect(baselineVerdict(row("G", 1.5), typical)).toBe("better");
    expect(baselineVerdict(row("G", 0.5), typical)).toBe("worse");
    expect(baselineVerdict(row("G", 1.05), typical)).toBe("par");
    expect(baselineVerdict(row("-Pos", 1.5), typical)).toBe("worse");
    expect(baselineVerdict(row("GC", 0.5), typical)).toBe("better");
    expect(baselineVerdict(row("G", null), typical)).toBeNull();
    expect(baselineVerdict(row("G", 1), undefined)).toBeNull();
  });
});
