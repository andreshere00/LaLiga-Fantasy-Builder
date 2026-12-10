import { decimal } from "../../i18n/format";
import { locale, language } from "../../i18n";
import { formatEuro } from "../../api/format";
import { asFiniteNumber, asRecord, text } from "../../api/mappers";

export const MISSING_STAT = "-";
export const NO_DATA_YET = "No data yet";

/** Completed years on the current calendar date in Madrid. */
export function playerAge(birthDate: unknown, now: number): number | null {
  if (typeof birthDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return null;
  const parsed = new Date(`${birthDate}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== birthDate) return null;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value);
  const [year, month, day] = birthDate.split("-").map(Number);
  const age = part("year") - year - (part("month") < month || part("month") === month && part("day") < day ? 1 : 0);
  return age >= 0 ? age : null;
}

/** Formats wind speed from m/s to km/h for display. */
export function windKmhFromMs(speedMs: number | null | undefined): number | null {
  if (speedMs == null || !Number.isFinite(speedMs)) return null;
  return Math.round(speedMs * 3.6 * 10) / 10;
}

export function statCount(value: unknown): string {
  const record = asRecord(value);
  if (!record) return MISSING_STAT;
  const source = text(record.source);
  if (source === "unavailable") return MISSING_STAT;
  const count = asFiniteNumber(record.count);
  return count != null ? String(count) : MISSING_STAT;
}

/** Count plus fantasy points. DAZN is stored on `daznPoints`, not `count`. */
export function statDisplay(value: unknown, key?: string): string {
  const record = asRecord(value);
  if (!record) return MISSING_STAT;
  if (text(record.source) === "unavailable") return MISSING_STAT;
  if (key === "daznPoints") {
    const dazn = asFiniteNumber(record.daznPoints);
    return dazn != null ? String(dazn) : MISSING_STAT;
  }
  const count = asFiniteNumber(record.count);
  const points = asFiniteNumber(record.fantasyPoints);
  if (count == null && points == null) return MISSING_STAT;
  const countText = count != null ? String(count) : MISSING_STAT;
  if (points == null) return countText;
  return `${countText} (${points} p)`;
}

/** Match date, or the matchweek when the fixtures row has no date yet. */
export function fixtureDateLabel(fixture: Record<string, unknown> | null): string {
  const raw = text(fixture?.date);
  if (raw) return raw.slice(0, 10);
  const week = asFiniteNumber(fixture?.matchweek);
  return week != null ? `J${week}` : MISSING_STAT;
}

export function scoreLabel(fixture: Record<string, unknown> | null): string | null {
  const home = asFiniteNumber(fixture?.homeScore);
  const away = asFiniteNumber(fixture?.awayScore);
  if (home == null || away == null) return null;
  return `${home}-${away}`;
}

/** Green at or above 5%, yellow from 0, red below. Same scale as the market value cell. */
export function marketChangeTone(percent: number | null | undefined): string {
  if (percent == null || !Number.isFinite(percent)) return "";
  if (percent >= 5) return "is-up";
  if (percent >= 0) return "is-mid";
  return "is-down";
}

export function withMarketTrend<T extends { value: number }>(
  series: readonly T[],
): (T & { trend: number })[] {
  const count = series.length;
  if (count === 0) return [];
  if (count === 1) return [{ ...series[0], trend: series[0].value }];
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  series.forEach((point, index) => {
    sumX += index;
    sumY += point.value;
    sumXY += index * point.value;
    sumXX += index * index;
  });
  const denom = count * sumXX - sumX * sumX || 1;
  const slope = (count * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / count;
  return series.map((point, index) => ({
    ...point,
    trend: Math.round(intercept + slope * index),
  }));
}

/** Short Y-axis labels for large market values (avoids duplicate full-euro ticks). */
export function formatMarketChartTick(value: number, range?: number): string {
  if (!Number.isFinite(value)) return "";
  const abs = Math.abs(value);
  const unit = abs >= 1_000_000 ? 1_000_000 : abs >= 10_000 ? 1_000 : null;
  if (unit != null) {
    // Retain enough precision to distinguish ticks for small changes in a high price.
    const precision = range != null && Number.isFinite(range) && range > 0
      ? Math.min(6, Math.max(1, Math.ceil(Math.log10(unit / (range / 4))))) : 1;
    const formatted = new Intl.NumberFormat(locale(), { maximumFractionDigits: precision });
    return `${formatted.format(value / unit)} ${unit === 1_000_000 ? "M€" : "k€"}`;
  }
  return formatEuro(value);
}

/** Padded [min, max] so Recharts spreads Y ticks when values are flat or tight. */
export function marketChartDomain(values: readonly number[]): [number, number] {
  const finite = values.filter((entry) => Number.isFinite(entry));
  if (finite.length === 0) return [0, 1];
  let min = Math.min(...finite);
  let max = Math.max(...finite);
  if (min === max) {
    const pad = Math.max(1, Math.abs(min) * 0.05);
    return [min - pad, max + pad];
  }
  const pad = (max - min) * 0.1;
  return [min - pad, max + pad];
}

/** X-axis label from API ISO date strings. */
export type InjuryHistoryDisplay = {
  diagnosis: string;
  period: string | null;
  duration: string | null;
};

/** Formats one injury history API row for the detail list. */
export function formatInjuryHistoryEntry(
  item: Record<string, unknown> | null,
): InjuryHistoryDisplay {
  const diagnosis = text(item?.diagnosis) ?? MISSING_STAT;
  const start = formatInjuryHistoryDate(item?.start ?? item?.startDate);
  const end = formatInjuryHistoryDate(item?.end ?? item?.endDate);
  const ongoing = item?.ongoing === true;
  const durationDays =
    asFiniteNumber(item?.durationDays) ??
    inclusiveInjuryDays(item?.start ?? item?.startDate, item?.end ?? item?.endDate);

  let period: string | null = null;
  if (start && end) period = `${start} – ${end}`;
  else if (start) period = start;

  let duration: string | null = null;
  if (ongoing) duration = language() === "es" ? "En curso" : "Ongoing";
  else if (durationDays != null && durationDays > 0) {
    duration = language() === "es" ? `${durationDays} ${durationDays === 1 ? "día" : "días"}` : `${durationDays} ${durationDays === 1 ? "day" : "days"}`;
  }

  return { diagnosis, period, duration };
}

function inclusiveInjuryDays(startRaw: unknown, endRaw: unknown): number | null {
  const start = text(startRaw)?.slice(0, 10);
  const end = text(endRaw)?.slice(0, 10);
  if (!start || !end) return null;
  const startMs = Date.parse(`${start}T00:00:00Z`);
  const endMs = Date.parse(`${end}T00:00:00Z`);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) return null;
  return Math.round((endMs - startMs) / 86_400_000) + 1;
}

function formatInjuryHistoryDate(raw: unknown): string | null {
  const value = text(raw);
  if (!value) return null;
  const parsed = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return value.slice(0, 10);
  return parsed.toLocaleDateString(locale(), {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/** External article URL from a profile news row. */
export function newsItemHref(item: Record<string, unknown> | null): string | null {
  if (!item) return null;
  for (const key of ["url", "link", "href"] as const) {
    const raw = text(item[key]);
    if (!raw) continue;
    if (raw.startsWith("//")) return `https:${raw}`;
    if (/^https?:\/\//i.test(raw)) return raw;
  }
  return null;
}

/** FutbolFantasy player page URL, or null when it is not an https link on that site. */
export function futbolFantasySourceHref(raw: unknown): string | null {
  const value = text(raw);
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "www.futbolfantasy.com" ? url.href : null;
  } catch {
    return null;
  }
}

export function formatChartAxisDate(raw: string): string {
  if (!raw) return "";
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw.slice(0, 10);
  return parsed.toLocaleDateString(locale(), { timeZone: "UTC", day: "2-digit", month: "short" });
}

export function deltaRelPercent(value: number | null | undefined): string | null {
  if (value == null || !Number.isFinite(value)) return null;
  return `${value > 0 ? "+" : ""}${decimal(value, 2)}%`;
}

export type DetailSegmentBlocks = {
  fixtures: Record<string, unknown> | null;
  market: Record<string, unknown> | null;
  profile: Record<string, unknown> | null;
};

/** Nulls segments listed in `segmentErrors`; other segments stay when present. */
export function mapDetailSegmentBlocks(body: unknown): DetailSegmentBlocks {
  const detail = asRecord(body);
  const errors = new Set<string>();
  if (Array.isArray(detail?.segmentErrors)) {
    for (const entry of detail.segmentErrors) {
      const segment = text(asRecord(entry)?.segment);
      if (segment) errors.add(segment);
    }
  }
  const pick = (key: string): Record<string, unknown> | null => {
    if (errors.has(key)) return null;
    const value = detail?.[key];
    if (value == null) return null;
    return asRecord(value);
  };
  return {
    fixtures: pick("fixtures"),
    market: pick("market"),
    profile: pick("profile"),
  };
}
