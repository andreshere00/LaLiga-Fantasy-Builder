import { t, useTranslation } from "../../i18n";
import { Help } from "../../components/ui/Help";

import { formatTeamValue } from "../../api/format";
import moneyIconUrl from "../../assets/button_money.svg";
import {
  formatMarketValueStat,
  formatMarketValueWithChange,
} from "../market/marketValueStats";
import type { TeamValueEvolutionSnapshot } from "./teamValueEvolution";

type TeamValueBoxProps = {
  evolution: TeamValueEvolutionSnapshot | null;
  historyLoading?: boolean;
  onRequestHistory?: () => void;
};

function lookbackLine(
  reference: number | null,
  current: number | null,
  loading: boolean,
): string {
  if (loading) return t("Loading…");
  return formatMarketValueWithChange(reference, current);
}

export function TeamValueBox({
  evolution,
  historyLoading = false,
  onRequestHistory,
}: TeamValueBoxProps) {
  useTranslation();
  const display = formatTeamValue(evolution?.today ?? null);
  const requestHistory = () => onRequestHistory?.();

  return (
    <div className="value-box">
      <Help content={evolution ? <>
            <span className="team-value-tooltip-line">
              {t("Today team value: ")}{formatMarketValueStat(evolution.today)}
            </span>
            <span className="team-value-tooltip-line">
              {t("Yesterday team value:")}{" "}
              {lookbackLine(evolution.yesterday, evolution.today, historyLoading)}
            </span>
            <span className="team-value-tooltip-line">
              {t("Last 5 days team value:")}{" "}
              {lookbackLine(evolution.fiveDaysAgo, evolution.today, historyLoading)}
            </span>
            <span className="team-value-tooltip-line">
              {t("Last 14 days team value:")}{" "}
              {lookbackLine(evolution.fourteenDaysAgo, evolution.today, historyLoading)}
            </span>
            <span className="team-value-tooltip-line">
              {t("Last 30 days team value:")}{" "}
              {lookbackLine(evolution.thirtyDaysAgo, evolution.today, historyLoading)}
            </span>
      </> : t("Team value")} tapToOpen trigger={<span className="value-box-tooltip-wrap"
        tabIndex={0}
        onPointerEnter={requestHistory} onFocus={requestHistory} />}>
        {/* The money glyph replaces the visible "Team value" caption; the name stays for
            assistive tech, and the tooltip spells out the evolution. */}
        <img className="value-box-icon" src={moneyIconUrl} alt="" aria-hidden="true" />
        <span className="visually-hidden">{t("Team value")}{" "}</span>
        <span className="value-box-text">{display}</span>
      </Help>
    </div>
  );
}
