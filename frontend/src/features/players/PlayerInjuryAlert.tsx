import { asRecord, text } from "../../api/mappers";
import injuryIcon from "../../assets/button_injury_red.svg";
import { t, useTranslation } from "../../i18n";
import { dateFormatter } from "../../i18n/format";
import { normalizeSearchText } from "../../searchText";
import { expectedReturnLabel, injuryDiagnosisLabel, startedLabel } from "../teams/teamInjuryLabels";
import { ScrapedText } from "../translation/ScrapedText";
import "./PlayerInjuryAlert.css";

type Tone = "out" | "doubt";

const dayMonth = dateFormatter({ day: "numeric", month: "short", timeZone: "UTC" });

/** FutbolFantasy's own verdict when the Fantasy status still says available. */
function sourceVerdict(availabilityText: string | null): { title: string; tone: Tone } | null {
  const value = normalizeSearchText(availabilityText ?? "");
  if (value.startsWith("duda")) return { title: "Doubtful", tone: "doubt" };
  if (value.startsWith("sancion")) return { title: "Suspended", tone: "out" };
  if (value.startsWith("baja")) return { title: "Not available", tone: "out" };
  return null;
}

/** Normalised Fantasy statuses that mean the player can play. */
const AVAILABLE = new Set(["ok", "available", "fit", "active", ""]);

const normalizeStatus = (status: string | null) => status?.toLowerCase().replace(/[\s-]+/g, "_") ?? "";

/** Normalised Fantasy status becomes one short headline; unknown words read as "Not available". */
function headline(value: string, active: boolean, verdict: { title: string; tone: Tone } | null): { title: string; tone: Tone } {
  if (value === "injured") return { title: "Injured", tone: "out" };
  if (value === "suspended" || value === "sanctioned") return { title: "Suspended", tone: "out" };
  if (["doubtful", "questionable", "uncertain", "doubt"].includes(value)) return { title: "Doubtful", tone: "doubt" };
  if (AVAILABLE.has(value)) {
    return verdict ?? (active ? { title: "Injured", tone: "doubt" } : { title: "Not available", tone: "out" });
  }
  return { title: "Not available", tone: "out" };
}

function isoDay(value: unknown): string | null {
  const day = text(value)?.slice(0, 10) ?? null;
  return day && Number.isFinite(Date.parse(`${day}T12:00:00Z`)) ? day : null;
}

/** The ongoing record in the injury history, the newest first when several are open. */
function ongoingRecord(history: unknown): Record<string, unknown> | null {
  if (!Array.isArray(history)) return null;
  const open = history.map(asRecord).filter((row): row is Record<string, unknown> => row?.ongoing === true);
  open.sort((left, right) => (isoDay(right.start) ?? "").localeCompare(isoDay(left.start) ?? ""));
  return open[0] ?? null;
}

export type PlayerInjuryAlertProps = {
  /** Fantasy ``playerStatus`` from the catalog (injured, doubtful, suspended…). */
  playerStatus: string | null;
  /** Detail ``profile`` block: ``injury`` and ``injuryHistory`` feed the alert. */
  profile: Record<string, unknown> | null;
  now: number;
  /** Link to the News & injuries section once it is on the page. */
  sectionHref?: string | null;
};

/**
 * One notice for a player who cannot play or may not: what happened, since when and when the
 * sources expect them back. Nothing renders for an available player without an open injury.
 */
export function PlayerInjuryAlert({ playerStatus, profile, now, sectionHref = null }: PlayerInjuryAlertProps) {
  useTranslation();
  const injury = asRecord(profile?.injury);
  const record = ongoingRecord(profile?.injuryHistory);
  const status = normalizeStatus(text(playerStatus) ?? text(injury?.fantasyStatus));
  const diagnosis = text(injury?.diagnosis) ?? text(record?.diagnosis);
  // An explicit `active: false` wins over a stale open row in the history.
  const active = injury?.active === true
    || (injury?.active == null && (record != null || text(injury?.diagnosis) != null));
  const availabilityText = text(injury?.availabilityText);
  const verdict = sourceVerdict(availabilityText);
  const { title, tone } = headline(status, active, verdict);
  if (AVAILABLE.has(status) && !active && !verdict) return null;

  const since = isoDay(injury?.since) ?? isoDay(record?.start);
  const back = isoDay(injury?.expectedReturn);
  const today = new Date(now);
  const backLabel = back
    ? t("Expected back {{0}}", { 0: dayMonth.format(new Date(`${back}T12:00:00Z`)) })
    : null;
  // FutbolFantasy wording ("Baja hasta finales de noviembre") is translated when it is known.
  const returnLabel = expectedReturnLabel(availabilityText);
  const knownDiagnosis = injuryDiagnosisLabel(diagnosis);
  const rawReturn = !returnLabel && !backLabel && availabilityText &&
    !/^(available|disponible)$/i.test(availabilityText) ? availabilityText : null;

  return (
    <aside className={`player-injury-alert is-${tone}`} aria-label={t(title)}>
      <img className="player-injury-alert-icon" src={injuryIcon} alt="" aria-hidden="true" />
      <div className="player-injury-alert-body">
        <p className="player-injury-alert-title">
          <strong>{t(title)}</strong>
          {diagnosis ? <>
            <span aria-hidden="true"> · </span>
            {knownDiagnosis ? <span>{knownDiagnosis}</span> : <ScrapedText text={diagnosis} />}
          </> : null}
        </p>
        {returnLabel || backLabel || rawReturn || since ? (
          <p className="player-injury-alert-facts">
            {returnLabel || backLabel ? <span className="player-injury-alert-return">{returnLabel ?? backLabel}</span> : null}
            {rawReturn ? <span className="player-injury-alert-return"><ScrapedText text={rawReturn} /></span> : null}
            {since ? <span>{startedLabel(since, today)}</span> : null}
          </p>
        ) : null}
        {sectionHref ? <a className="player-injury-alert-link" href={sectionHref}>{t("News & injuries")} →</a> : null}
      </div>
    </aside>
  );
}
