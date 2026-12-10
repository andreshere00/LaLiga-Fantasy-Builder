import { useState } from "react";

import { t, useTranslation } from "../../i18n";
import { dateFormatter } from "../../i18n/format";
import { useCompetitionStandingsQuery, useCurrentWeekQuery, useWeekFixturesQuery } from "../../api/queries";
import { clubMediaFromId } from "../../api/clubMedia";
import { useAuth } from "../../auth/AuthProvider";
import { useNow } from "../../hooks/useNow";
import { BadgeImage } from "../../components/BadgeImage";
import { FIXTURE_TIME_ZONE, normalizeRound, validWeek } from "./fixturePanelModel";

const OPEN_KEY = "lfb-next-matchweek-open";
const kickoffFormat = dateFormatter({
  timeZone: FIXTURE_TIME_ZONE, weekday: "short", day: "numeric", month: "short",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

/** Better LALIGA position is the favourite; two places or fewer apart is "even". */
export function favourite(home?: number, away?: number): "home" | "away" | "even" | null {
  if (home == null || away == null) return null;
  return Math.abs(home - away) <= 2 ? "even" : home < away ? "home" : "away";
}

function storedOpen(): boolean {
  try { return localStorage.getItem(OPEN_KEY) !== "0"; } catch { return true; }
}

/** Next matchweek fixtures with standings favourites; failures never block the builder. */
export function NextMatchweekSummary() {
  useTranslation();
  const { accessToken } = useAuth();
  const now = useNow(60_000);
  const [open, setOpen] = useState(storedOpen);
  const current = useCurrentWeekQuery(accessToken != null);
  const week = validWeek(current.data?.weekNumber);
  const currentFixtures = useWeekFixturesQuery(week, current.data != null);
  const started = normalizeRound(currentFixtures.data, now)?.started === true;
  const nextCandidate = validWeek(current.data?.nextWeek);
  // Once the current round has kicked off, the next matchweek is the one after it.
  const targetWeek = !started ? week : nextCandidate != null && week != null && nextCandidate > week ? nextCandidate : null;
  const nextFixtures = useWeekFixturesQuery(started ? targetWeek : null, started);
  const fixtures = started ? nextFixtures : currentFixtures;
  const standings = useCompetitionStandingsQuery();
  const positions = new Map((standings.data?.rows ?? []).map((row) => [String(row.team.id), row.position]));
  const matches = normalizeRound(fixtures.data, now)?.matches;

  let body;
  if (current.isError || fixtures.isError) {
    body = <p role="status">{t("Next matchweek unavailable")}</p>;
  } else if (current.data == null || (targetWeek != null && matches == null) || (week != null && currentFixtures.data == null)) {
    body = <p role="status">{t("Loading calendar…")}</p>;
  } else if (targetWeek == null || !matches?.length) {
    body = <p role="status">{t("No upcoming matchweek")}</p>;
  } else {
    body = <ul className="next-matchweek-list">
      {matches.map((match) => {
        const homePos = positions.get(String(match.homeId));
        const awayPos = positions.get(String(match.awayId));
        const pick = favourite(homePos, awayPos);
        return <li key={match.key}>
          <time className="next-matchweek-time" dateTime={match.kickoff ?? undefined}>
            {match.kickoffMs != null ? kickoffFormat.format(match.kickoffMs) : t("Date TBC")}
          </time>
          <span className="next-matchweek-team is-home" data-favourite={pick === "home"}>
            {match.home.name}{homePos != null && <small>{homePos}º</small>}
            <BadgeImage media={clubMediaFromId(match.homeId)} className="next-matchweek-badge" />
          </span>
          <span className="next-matchweek-vs">{t("vs")}</span>
          <span className="next-matchweek-team" data-favourite={pick === "away"}>
            <BadgeImage media={clubMediaFromId(match.awayId)} className="next-matchweek-badge" />
            {awayPos != null && <small>{awayPos}º</small>}{match.away.name}
          </span>
          <span className="next-matchweek-pick" data-pick={pick ?? undefined}>
            {pick && <span className="visually-hidden">{t("Favourite")}: </span>}
            {pick === "even" ? t("Even") : pick === "home" ? t("Home") : pick === "away" ? t("Away") : null}
          </span>
        </li>;
      })}
    </ul>;
  }

  return <details className="next-matchweek" open={open} onToggle={(event) => {
    const next = event.currentTarget.open;
    setOpen(next);
    try { localStorage.setItem(OPEN_KEY, next ? "1" : "0"); } catch { /* Preference stays in memory. */ }
  }}>
    <summary>{targetWeek != null ? t("Matchweek {{0}} favourites", { 0: targetWeek }) : t("Next matchweek")}</summary>
    {body}
  </details>;
}
