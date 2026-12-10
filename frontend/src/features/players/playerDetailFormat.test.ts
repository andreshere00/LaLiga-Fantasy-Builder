import { i18n } from "../../i18n";
import { beforeEach } from "vitest";
beforeEach(() => { void i18n.changeLanguage("es"); });
import { describe, expect, it } from "vitest";

import {
  playerAge,
  formatChartAxisDate,
  formatInjuryHistoryEntry,
  formatMarketChartTick,
  statDisplay,
  mapDetailSegmentBlocks,
  marketChartDomain,
  newsItemHref,
  futbolFantasySourceHref,
  MISSING_STAT,
  NO_DATA_YET,
  statCount,
  windKmhFromMs,
} from "./playerDetailFormat";

// ---- Mocks, fixtures & helpers ---- #

// ---- Happy path ---- #

describe("playerAge", () => {
  it.each([
    ["1996-12-14", "2026-12-13T12:00:00Z", 29],
    ["1996-12-14", "2026-12-13T23:00:00Z", 30],
    ["1996-12-14", "2026-12-15T12:00:00Z", 30],
    [null, "2026-11-03T12:00:00Z", null],
    ["invalid", "2026-11-03T12:00:00Z", null],
    ["2026-02-30", "2026-11-03T12:00:00Z", null],
    ["2027-01-01", "2026-11-03T12:00:00Z", null],
  ])("calculates age for %s at %s", (birthDate, now, expected) => {
    expect(playerAge(birthDate, Date.parse(now))).toBe(expected);
  });
});

describe("windKmhFromMs_validMs_converts", () => {
  it("multiplies by 3.6", () => {
    expect(windKmhFromMs(10)).toBe(36);
  });
});

describe("statCount_unavailableSource_returnsDash", () => {
  it("returns dash for unavailable", () => {
    expect(statCount({ source: "unavailable", count: 1 })).toBe(MISSING_STAT);
  });
});

// ---- Error paths ---- #

describe("statCount_nullValue_returnsDash", () => {
  it("returns dash when missing", () => {
    expect(statCount(null)).toBe(MISSING_STAT);
  });
});

// ---- Edge cases ---- #

describe("windKmhFromMs_null_returnsNull", () => {
  it("returns null", () => {
    expect(windKmhFromMs(null)).toBeNull();
  });
});

describe("mapDetailSegmentBlocks_segmentError_nullsBlock", () => {
  it("mapDetailSegmentBlocks_keepsMarketWhenFixturesErrored", () => {
    const blocks = mapDetailSegmentBlocks({
      fixtures: null,
      market: { window: { series: [] } },
      segmentErrors: [{ segment: "fixtures", detail: "timeout" }],
    });
    expect(blocks.fixtures).toBeNull();
    expect(blocks.market).not.toBeNull();
  });
});

describe("NO_DATA_YET_constant", () => {
  it("mapDetailSegmentBlocks_exportsNoDataYetLabel", () => {
    expect(NO_DATA_YET).toBe("No data yet");
  });
});

describe("formatMarketChartTick_largeValue_usesMillions", () => {
  it("formatMarketChartTick_formatsCompactMillions", () => {
    expect(formatMarketChartTick(100_750_000)).toContain("M€");
  });
  it("keeps nearby high-value ticks distinct in a narrow window", () => {
    const ticks = [2_000_000, 2_030_000, 2_060_000, 2_090_000, 2_120_000];
    expect(new Set(ticks.map((value) => formatMarketChartTick(value, 132_000))).size)
      .toBe(ticks.length);
  });
});

describe("marketChartDomain_flatSeries_addsPadding", () => {
  it("marketChartDomain_spreadsWhenMinEqualsMax", () => {
    const [min, max] = marketChartDomain([100_000_000, 100_000_000]);
    expect(min).toBeLessThan(max);
  });
});

describe("formatChartAxisDate_isoDate_formats", () => {
  it("formatChartAxisDate_parsesIso", () => {
    expect(formatChartAxisDate("2025-09-01")).toMatch(/1/);
  });
});

describe("formatInjuryHistoryEntry_withDatesAndDuration", () => {
  it("formatInjuryHistoryEntry_showsPeriodAndDays", () => {
    const entry = formatInjuryHistoryEntry({
      diagnosis: "Edema en el bíceps femoral",
      start: "2025-10-01",
      end: "2025-10-04",
      durationDays: 3,
      ongoing: false,
    });
    expect(entry.diagnosis).toBe("Edema en el bíceps femoral");
    expect(entry.period).toContain("2025");
    expect(entry.duration).toBe("3 días");
  });
});

describe("formatInjuryHistoryEntry_datesWithoutDuration_computesInclusiveDays", () => {
  it("formatInjuryHistoryEntry_countsInclusiveDays", () => {
    const entry = formatInjuryHistoryEntry({
      diagnosis: "Contusión",
      start: "2026-01-17",
      end: "2026-01-19",
      ongoing: false,
    });
    expect(entry.duration).toBe("3 días");
  });
});

describe("statDisplay_daznField_readsDaznPoints", () => {
  it("statDisplay_usesDaznPointsNotCount", () => {
    expect(statDisplay({ count: null, daznPoints: 2, source: "futbolfantasy" }, "daznPoints")).toBe(
      "2",
    );
  });
});

describe("formatInjuryHistoryEntry_ongoing_showsOngoing", () => {
  it("formatInjuryHistoryEntry_marksOngoing", () => {
    expect(
      formatInjuryHistoryEntry({ diagnosis: "Test", ongoing: true }).duration,
    ).toBe("En curso");
  });
});

describe("newsItemHref_urlPresent_returnsHttps", () => {
  it("newsItemHref_readsUrlField", () => {
    expect(
      newsItemHref({
        title: "Headline",
        url: "https://www.futbolfantasy.com/laliga/noticias/1",
      }),
    ).toBe("https://www.futbolfantasy.com/laliga/noticias/1");
  });
});

describe("futbolFantasySourceHref", () => {
  it("futbolFantasySourceHref_playerPage_returnsUrl", () => {
    expect(futbolFantasySourceHref("https://www.futbolfantasy.com/jugadores/raphinha/laliga-26-27"))
      .toBe("https://www.futbolfantasy.com/jugadores/raphinha/laliga-26-27");
  });

  it.each([null, "", "not a url", "http://www.futbolfantasy.com/jugadores/x", "https://evil.example/jugadores/x",
    "javascript:alert(1)"])("futbolFantasySourceHref_untrusted_%s_returnsNull", (raw) => {
    expect(futbolFantasySourceHref(raw)).toBeNull();
  });
});
