import { t, useTranslation } from "../../../i18n";
import { formatEuro } from "../../../api/format";
import shieldIconUrl from "../../../assets/button_shield.svg";
import { Help } from "../../../components/ui/Help";
import { clauseUnlockTooltip } from "../marketMessages";
import { protectionDescription, type ReleaseClauseData } from "../model/protection";
import { clauseUnlockCountdown, remainingLabel } from "../model/valueSeries";

export function ReleaseClauseDetail({ row, now }: { row: ReleaseClauseData; now: number }) {
  useTranslation();
  const protection = protectionDescription(row, now);
  const countdown = row.sellerKind === "laliga" ? null : clauseUnlockCountdown(row.clauseUnlockAt, now);
  const value = row.buyoutClause != null && row.buyoutClause > 0
    ? formatEuro(row.buyoutClause) : row.sellerKind === "laliga" ? t("Not applicable") : t("Unavailable");
  return (
    <span className="market-release-clause">
      <span className="market-clause-detail">
        {protection ? <Help content={protection} className="market-clause-protection">
          <img className="market-clause-shield" src={shieldIconUrl} alt={protection} />
        </Help> : null}
        <span>
          {protection ? null : <svg className="market-clause-lock" viewBox="0 0 24 24" aria-hidden="true">
            <rect x="5" y="11" width="14" height="10" /><path d="M8 11V7a4 4 0 0 1 8 0v4" />
          </svg>}
          <span className="visually-hidden">{t("Release clause: ")}</span>
          <span className={row.buyoutClause != null && row.buyoutClause > 0 ? "market-clause-amount" : undefined}>{value}</span>
        </span>
      </span>
      {countdown != null ? <Help content={clauseUnlockTooltip(countdown)} className="market-clause-timer">
        <span aria-hidden="true">{remainingLabel(row.clauseUnlockAt, now)}</span>
      </Help> : null}
    </span>
  );
}
