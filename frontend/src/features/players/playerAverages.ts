import { asFiniteNumber, asRecord, text } from "../../api/mappers";

export type PlayerAverage = {
  code: string;
  label: string;
  value: number | null;
  source: "futbolfantasy" | "fantasy" | "unavailable";
  sampleSize: number | null;
};

type AverageSpec = {
  code: string;
  label: string;
  fantasyKeys?: readonly string[];
};

const AVERAGE_SPECS: readonly AverageSpec[] = [
  { code: "G", label: "Goals", fantasyKeys: ["goals"] },
  {
    code: "TaP",
    label: "Shots on target",
    fantasyKeys: ["total_scoring_att_on_target", "scoring_att_on_target", "shots_on_target"],
  },
  { code: "T", label: "Shots", fantasyKeys: ["total_scoring_att"] },
  { code: "CF", label: "Corners won", fantasyKeys: ["won_corners", "corners_won"] },
  { code: "Reg", label: "Successful dribbles", fantasyKeys: ["won_contest"] },
  { code: "C", label: "Crosses", fantasyKeys: ["crosses", "total_crosses"] },
  {
    code: "CP",
    label: "Accurate crosses",
    fantasyKeys: ["accurate_crosses", "crosses_accurate", "successful_crosses"],
  },
  { code: "A", label: "Assists", fantasyKeys: ["goal_assist"] },
  { code: "A SinGol", label: "Assists without a goal" },
  { code: "PC", label: "Key passes", fantasyKeys: ["key_passes", "key_pass"] },
  {
    code: "Pas",
    label: "Completed passes",
    fantasyKeys: [
      "accurate_passes",
      "passes_completed",
      "completed_passes",
      "passes_accurate",
      "passes",
    ],
  },
  { code: "-Pos", label: "Possessions lost", fantasyKeys: ["poss_lost_all"] },
  { code: "DE", label: "Effective clearances", fantasyKeys: ["effective_clearance"] },
  { code: "PI", label: "Interceptions", fantasyKeys: ["interceptions", "interception"] },
  { code: "BR", label: "Balls recovered", fantasyKeys: ["ball_recovery"] },
  { code: "FR", label: "Fouls won", fantasyKeys: ["fouls_won", "fouls_received", "was_fouled"] },
  {
    code: "-FC",
    label: "Fouls committed",
    fantasyKeys: ["fouls_committed", "committed_fouls", "fouls"],
  },
  { code: "S", label: "Saves", fantasyKeys: ["saves"] },
  { code: "GC", label: "Goals conceded", fantasyKeys: ["goals_conceded"] },
];

// Highlights use metrics every catalog player records, so each tile has a position baseline.
const OUTFIELD_HIGHLIGHTS = ["G", "A", "T", "Reg", "BR", "-Pos"] as const;
const DEFENDER_HIGHLIGHTS = ["DE", "BR", "-Pos", "G", "A", "Reg"] as const;
const GOALKEEPER_HIGHLIGHTS = ["S", "GC", "DE", "BR", "-Pos", "A"] as const;

/** Metrics where a lower figure is the better one. */
const LOWER_IS_BETTER = new Set(["-Pos", "-FC", "GC"]);
/** Played matchweeks a player needs before counting towards a position baseline. */
export const BASELINE_MIN_WEEKS = 3;
const BASELINE_MIN_PLAYERS = 5;

export type AverageBaseline = { value: number; players: number };
export type BaselineVerdict = "better" | "worse" | "par";

type FantasyWeek = {
  stats: Record<string, unknown>;
  totalPoints: number | null;
};

type FantasyAverage = {
  value: number;
  sampleSize: number;
};

function fantasyCount(stats: Record<string, unknown>, key: string): number | null {
  const raw = stats[key];
  const count = Array.isArray(raw) && raw.length === 2 ? asFiniteNumber(raw[0]) : null;
  return count != null && Number.isInteger(count) && count >= 0 ? count : null;
}

function playedWeek(week: FantasyWeek): boolean {
  const minutes = fantasyCount(week.stats, "mins_played");
  if (minutes != null) return minutes > 0;
  if (week.totalPoints != null && week.totalPoints !== 0) return true;
  return Object.values(week.stats).some(
    (value) => Array.isArray(value) && value.length === 2 && (asFiniteNumber(value[0]) ?? 0) > 0,
  );
}

function fantasyWeeks(catalogPlayer: unknown): FantasyWeek[] {
  const raw = asRecord(catalogPlayer)?.lastStats;
  if (!Array.isArray(raw)) return [];
  const weeks = new Map<number, FantasyWeek>();
  for (const item of raw) {
    const row = asRecord(item);
    const weekNumber = asFiniteNumber(row?.weekNumber);
    const stats = asRecord(row?.stats);
    if (weekNumber == null || stats == null || weeks.has(weekNumber)) continue;
    const week = { stats, totalPoints: asFiniteNumber(row?.totalPoints) };
    if (playedWeek(week)) weeks.set(weekNumber, week);
  }
  return [...weeks.values()];
}

function fantasyAverage(
  weeks: readonly FantasyWeek[],
  keys: readonly string[] | undefined,
): FantasyAverage | null {
  if (!keys || weeks.length === 0) return null;
  let total = 0;
  let sampleSize = 0;
  for (const week of weeks) {
    const count = keys
      .map((key) => fantasyCount(week.stats, key))
      .find((value) => value != null) ?? null;
    if (count == null) continue;
    total += count;
    sampleSize += 1;
  }
  return sampleSize > 0
    ? { value: Math.round((total / sampleSize) * 100) / 100, sampleSize }
    : null;
}

/** Prefer season totals and fill missing averages from played Fantasy matchweeks. */
export function playerAverages(scrapedRows: unknown, catalogPlayer: unknown): PlayerAverage[] {
  const scraped = new Map<string, { label: string; value: number | null }>();
  if (Array.isArray(scrapedRows)) {
    for (const item of scrapedRows) {
      const row = asRecord(item);
      const code = text(row?.code);
      if (!code) continue;
      scraped.set(code, {
        label: text(row?.label) ?? code,
        value: asFiniteNumber(row?.value),
      });
    }
  }
  const weeks = fantasyWeeks(catalogPlayer);
  const rows: PlayerAverage[] = AVERAGE_SPECS.map((spec) => {
    const published = scraped.get(spec.code);
    if (published?.value != null) {
      return {
        code: spec.code,
        label: published.label,
        value: published.value,
        source: "futbolfantasy",
        sampleSize: null,
      };
    }
    const fallback = fantasyAverage(weeks, spec.fantasyKeys);
    return {
      code: spec.code,
      label: published?.label ?? spec.label,
      value: fallback?.value ?? null,
      source: fallback != null ? "fantasy" : "unavailable",
      sampleSize: fallback?.sampleSize ?? null,
    };
  });
  for (const [code, published] of scraped) {
    if (AVERAGE_SPECS.some((spec) => spec.code === code)) continue;
    rows.push({
      code,
      label: published.label,
      value: published.value,
      source: published.value != null ? "futbolfantasy" : "unavailable",
      sampleSize: null,
    });
  }
  return rows;
}

export function highlightedAverages(
  rows: readonly PlayerAverage[],
  positionId: number | null,
): PlayerAverage[] {
  const codes = positionId === 1
    ? GOALKEEPER_HIGHLIGHTS
    : positionId === 2
      ? DEFENDER_HIGHLIGHTS
      : OUTFIELD_HIGHLIGHTS;
  const byCode = new Map(rows.map((row) => [row.code, row]));
  return codes.map((code) => byCode.get(code)).filter((row): row is PlayerAverage => row != null);
}

export function remainingAverages(
  rows: readonly PlayerAverage[],
  highlights: readonly PlayerAverage[],
): PlayerAverage[] {
  const highlighted = new Set(highlights.map((row) => row.code));
  return rows.filter((row) => !highlighted.has(row.code));
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * Typical per-match figure for each metric among catalog players in one position: the median
 * of players with at least `BASELINE_MIN_WEEKS` played matchweeks in LaLiga Fantasy data.
 */
export function positionBaselines(catalog: unknown, positionId: number | null): Map<string, AverageBaseline> {
  const baselines = new Map<string, AverageBaseline>();
  if (positionId == null || !Array.isArray(catalog)) return baselines;
  const samples = new Map<string, number[]>();
  for (const entry of catalog) {
    if (asFiniteNumber(asRecord(entry)?.positionId) !== positionId) continue;
    const weeks = fantasyWeeks(entry);
    if (weeks.length < BASELINE_MIN_WEEKS) continue;
    for (const spec of AVERAGE_SPECS) {
      const average = fantasyAverage(weeks, spec.fantasyKeys);
      if (average == null || average.sampleSize < BASELINE_MIN_WEEKS) continue;
      samples.set(spec.code, [...(samples.get(spec.code) ?? []), average.value]);
    }
  }
  for (const [code, values] of samples) {
    if (values.length < BASELINE_MIN_PLAYERS) continue;
    baselines.set(code, { value: Math.round(median(values) * 100) / 100, players: values.length });
  }
  return baselines;
}

/** Better, worse or level with the baseline; within 10% (or 0.05) counts as level. */
export function baselineVerdict(row: PlayerAverage, baseline: AverageBaseline | undefined): BaselineVerdict | null {
  if (row.value == null || baseline == null) return null;
  const gap = row.value - baseline.value;
  if (Math.abs(gap) <= Math.max(baseline.value * 0.1, 0.05)) return "par";
  const higher = gap > 0;
  return higher !== LOWER_IS_BETTER.has(row.code) ? "better" : "worse";
}
