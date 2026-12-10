import { materialIconPaths } from "../../assets/material-icons/paths";
import { t, useTranslation } from "../../i18n";
import { numberFormatter } from "../../i18n/format";
import { baselineVerdict, type AverageBaseline, type BaselineVerdict, type PlayerAverage } from "./playerAverages";
import "./PlayerAverageBaseline.css";

const VERDICT_LABEL: Record<BaselineVerdict, string> = {
  better: "Better than typical", worse: "Worse than typical", par: "In line with typical",
};
const VERDICT_ICON: Record<BaselineVerdict, string> = {
  better: materialIconPaths.trending_up, worse: materialIconPaths.trending_down, par: "M4 9h16v2H4zm0 4h16v2H4z",
};

/** Verdict and the typical figure; the arrow, word and colour all carry the verdict. */
export function BaselineReading({ row, baseline }: { row: PlayerAverage; baseline?: AverageBaseline }) {
  useTranslation();
  const verdict = baselineVerdict(row, baseline);
  if (verdict == null || baseline == null) return null;
  return (
    <span className={`player-average-baseline is-${verdict}`}>
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={VERDICT_ICON[verdict]} /></svg>
      <span>{t(VERDICT_LABEL[verdict])}</span>
      <span className="player-average-baseline-value">{t("Typical: {{0}}", { 0: numberFormatter({ minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(baseline.value) })}</span>
    </span>
  );
}
