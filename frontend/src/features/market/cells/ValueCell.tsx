import { t, useTranslation } from "../../../i18n";
import type { ReactElement } from "react";
import { Help } from "../../../components/ui/Help";
import { materialIconPaths } from "../../../assets/material-icons/paths";

import { formatEuro, formatPercent, formatSignedEuro } from "../../../api/format";
import {
  formatMarketValueStat,
  formatMarketValueWithChange,
  marketValueSnapshot,
} from "../marketValueStats";
import type { ValuePoint } from "../model/valueSeries";

const VALUE_RISE_GREEN_MIN_PERCENT = 5;

function variationPercentTone(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return "is-flat";
  if (value >= VALUE_RISE_GREEN_MIN_PERCENT) return "is-up";
  if (value >= 0) return "is-mid";
  return "is-down";
}

export function ValueCell({
  marketValue,
  variation,
  variationPercent,
  valueHistory,
}: {
  marketValue: number | null;
  variation: number | null;
  variationPercent: number | null;
  valueHistory: readonly ValuePoint[];
}): ReactElement {
  useTranslation();
  const absolute = formatSignedEuro(variation);
  const percent = formatPercent(variationPercent);
  const tone = variationPercentTone(variationPercent);
  const stats = marketValueSnapshot(valueHistory, marketValue);

  // The row shows the relative change with a trend line; the absolute amount is in the tooltip.
  const trend = variation == null || variation === 0 ? null : variation > 0 ? "up" : "down";
  const change = percent ?? absolute ?? "—";

  return (
    <Help className="market-value-line" content={<>
        {absolute ? <span className="market-value-tooltip-line">
          {t("Change: ")}{absolute}{percent ? ` (${percent})` : null}
        </span> : null}
        <span className="market-value-tooltip-line">
          {t("Last market value: ")}{formatMarketValueStat(stats.last)}
        </span>
        <span className="market-value-tooltip-line">
          {t("Highest market value: ")}{formatMarketValueWithChange(stats.best, stats.last)}
        </span>
        <span className="market-value-tooltip-line">
          {t("Lowest market value: ")}{formatMarketValueWithChange(stats.lowest, stats.last)}
        </span>
        <span className="market-value-tooltip-line">
          {t("Last 5 days market value: ")}{formatMarketValueWithChange(stats.fiveDaysAgo, stats.last)}
        </span>
        <span className="market-value-tooltip-line">
          {t("Last 14 days market value:")}{" "}
          {formatMarketValueWithChange(stats.fourteenDaysAgo, stats.last)}
        </span>

    </>}>
      <span className="market-value-primary">{formatEuro(marketValue)}</span>
      <span className={`market-value-change ${tone}`}>
        {trend ? (
          <svg className={`market-value-trend is-${trend}`} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d={trend === "up" ? materialIconPaths.trending_up : materialIconPaths.trending_down} />
          </svg>
        ) : null}
        {change}
      </span>
    </Help>
  );
}
