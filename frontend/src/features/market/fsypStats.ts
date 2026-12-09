import { decimal } from "../../i18n/format";
/** Mean score across the newest ``count`` form entries (empty → null). */
export function averageLastPerformances(
  recent: readonly number[],
  count = 3,
): number | null {
  const values = recent.slice(0, count).filter((value) => Number.isFinite(value));
  if (values.length === 0) return null;
  const total = values.reduce((sum, value) => sum + value, 0);
  return total / values.length;
}

export function formatScoreAverage(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return decimal(value, 2);
}

export type FsypTone = "strong" | "good" | "neutral" | "weak";

/** Average-points bands for the FSYP accent: ≥7 strong, 5–7 good, 3–5 neutral, below 3 weak. */
const FSYP_TONE_BANDS: readonly [number, FsypTone][] = [[7, "strong"], [5, "good"], [3, "neutral"]];

/** Tone of a season average per match, or null when there is no average to judge. */
export function fsypTone(average: number | null | undefined): FsypTone | null {
  if (average == null || !Number.isFinite(average)) return null;
  return FSYP_TONE_BANDS.find(([minimum]) => average >= minimum)?.[1] ?? "weak";
}
