import { durationLabel, numberFormatter, dateFormatter } from "../../i18n/format";
import { ClubLink } from "../../components/links/EntityLinks";
import { t, useTranslation, useLanguage, language as currentLanguage } from "../../i18n";
import { Fragment, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactElement } from "react";
import type { FixtureWeatherDto } from "../../api/schemas";
import { useAuth } from "../../auth/AuthProvider";
import { useCompetitionStandingsQuery } from "../../api/queries";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/Card";
import { Help } from "../../components/ui/Help";
import { PulseRing } from "../../components/ui/PulseRing";
import { ScrollArea } from "../../components/ui/ScrollArea";
import { WEATHER_CONDITIONS, weatherIcon, weatherReason } from "../../components/weather";
import { weatherConditionFromSnapshot } from "../players/playerDetailWidgets";
import { windKmhFromMs } from "../players/playerDetailFormat";
import { BadgeImage } from "../../components/BadgeImage";
import { clubMediaFromFixture } from "../../api/clubMedia";
import {
  FIXTURE_TIME_ZONE, compactCountdown, nextKickoff, weatherMatchesFixture, type PanelMatch,
} from "./fixturePanelModel";
import { useFixturePanel } from "./useFixturePanel";
import { UpdatedStamp } from "./UpdatedStamp";
import { useNow } from "../../hooks/useNow";
import "./FixtureMatchesPanel.css";

const dayFormat = dateFormatter({ timeZone: FIXTURE_TIME_ZONE, weekday: "short", day: "numeric", month: "short" });
const dayHeadingFormat = dateFormatter({ timeZone: FIXTURE_TIME_ZONE, weekday: "long", day: "numeric", month: "long" });
const timeFormat = dateFormatter({ timeZone: FIXTURE_TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const updatedFormat = dateFormatter({ timeZone: FIXTURE_TIME_ZONE, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZoneName: "short" });

type ForecastArgs = { match: PanelMatch; row: FixtureWeatherDto | undefined; loading: boolean; failed: boolean; now: number };

/** Message a card shows instead of a forecast, or null when it shows a forecast or nothing. */
function forecastPlaceholder({ match, row, loading, failed, now }: ForecastArgs): string | null {
  if (match.status === "finished" || row?.weather.snapshot) return null;
  if (row?.weather.reason === "beyond_forecast_horizon") return null;
  const past = match.kickoffMs != null && match.kickoffMs <= now;
  return loading && !row ? "Loading forecast…" : past ? "Kickoff forecast unavailable"
    : failed && !row ? "Forecast unavailable" : weatherReason(row?.weather.reason);
}

function MatchForecast({ match, row, loading, failed, now, sharedNote }: ForecastArgs & {
  /** The panel already shows this card's placeholder once for every match. */
  sharedNote: boolean;
}) {
  useTranslation();
  if (match.status === "finished") return null;
  const snapshot = row?.weather.snapshot;
  const updateFailed = failed || row?.weather.reason === "provider_unavailable";
  const past = match.kickoffMs != null && match.kickoffMs <= now;
  const condition = weatherConditionFromSnapshot(snapshot ?? null);
  const wind = windKmhFromMs(snapshot?.windSpeedMs);
  const probability = snapshot?.precipitationProbability;
  const rain = probability != null && probability >= 0 && probability <= 1 ? Math.round(probability * 100) : null;
  if (!snapshot) {
    const message = forecastPlaceholder({ match, row, loading, failed, now });
    return message == null || sharedNote ? null
      : <div className="fixture-match-weather is-placeholder"><p className="fixture-weather-meta">{t(message)}</p></div>;
  }
  return (
    <details className="fixture-match-weather">
      <summary className="fixture-weather-summary">
        {condition ? <span className="fixture-weather-icon" aria-hidden="true"
          style={{ "--weather-icon": `url("${weatherIcon(condition)}")` } as CSSProperties} /> : null}
        <span>{t("Forecast ")}{Math.round(snapshot.temperatureC)}{t("°C · ")}{condition ? t(WEATHER_CONDITIONS[condition]) : t("Condition unavailable")}</span>
        <span className="fixture-weather-chevron" aria-hidden="true">⌄</span>
      </summary>
      <div className="fixture-forecast-content" role="region" aria-label={t("Forecast for {{0}} vs {{1}}", { 0: match.home.name, 1: match.away.name })}>
        <p className="fixture-weather-meta">{t("Rain ")}{rain == null ? "—" : `${rain}%`} {t(" · Wind ")}{wind == null ? "—" : t("{{0}} km/h", { 0: numberFormatter({ maximumFractionDigits: 20 }).format(wind) })}</p>
        {past ? <p className="fixture-weather-meta">{t("Saved kickoff forecast")}</p> : null}
        {row?.fetchedAt ? <p className="fixture-weather-meta">
          {updateFailed ? t("Update unavailable · ") : t("Retrieved ")}
          <time dateTime={row.fetchedAt}>{updatedFormat.format(new Date(row.fetchedAt))}</time>
        </p> : null}
      </div>
    </details>
  );
}

type FormResult = "W" | "D" | "L";
const FORM_LABELS: Record<FormResult, string> = { W: "Win", D: "Draw", L: "Loss" };
const formLetter = (result: FormResult) => currentLanguage() === "es"
  ? ({ W: "G", D: "E", L: "P" } as const)[result] : result;

/** Visible countdown, ticking every second on its own so the panel does not re-render. */
function NextCountdown({ kickoffMs }: { kickoffMs: number }) {
  const now = useNow(1_000);
  return <span className="fixture-next-countdown">{compactCountdown(kickoffMs, now)}</span>;
}

/** Last five LaLiga results, oldest to newest, as letter chips (colour repeats the letter). */
function RecentForm({ results }: { results: readonly FormResult[] | undefined }) {
  useTranslation();
  if (!results?.length) return <span className="fixture-match-form" />;
  return (
    <span className="fixture-match-form">
      <span className="visually-hidden">
        {t("Last 5 LaLiga matches")}: {results.map((result) => t(FORM_LABELS[result])).join(", ")}
      </span>
      {results.map((result, index) => (
        <span key={index} className={`fixture-form-chip fixture-form-chip--${result}`} aria-hidden="true">
          {formLetter(result)}
        </span>
      ))}
    </span>
  );
}

function FixtureMatch({ match, forecast, weatherLoading, weatherFailed, now, isNext, sharedNote, form }: {
  match: PanelMatch; isNext: boolean; forecast: FixtureWeatherDto | undefined; weatherLoading: boolean; weatherFailed: boolean;
  now: number; sharedNote: boolean; form: ReadonlyMap<string, readonly FormResult[]>;
}) {
  useTranslation();
  const status = match.status === "finished" ? "Finished" : match.status === "unconfirmed"
    ? "Status unconfirmed" : match.kickoffMs != null ? timeFormat.format(match.kickoffMs) : "Time TBC";
  return (
    <li className={`fixture-match${match.status === "unconfirmed" ? " is-updating" : ""}${isNext ? " is-next" : ""}`}>
      <div className="fixture-match-date">
        {match.kickoff ? <span className="visually-hidden">{dayFormat.format(new Date(match.kickoff))}. </span> : <span className="visually-hidden">{t("Date TBC")}. </span>}
        <span className={`fixture-match-status fixture-match-status--${match.status}`}>{t(status)}</span>
        {isNext ? <span className="fixture-match-next">{t("Next up")}</span> : null}
      </div>
      {([match.home, match.away] as const).map((team, index) => (
        <div className="fixture-match-team" key={index}>
          <span className="fixture-match-crest" aria-hidden="true"><BadgeImage media={clubMediaFromFixture(team)} fallback="—" /></span>
          <ClubLink teamId={index === 0 ? match.homeId : match.awayId} badgeUrl={team.badge}>{team.name}</ClubLink>
          <RecentForm results={form.get(String(index === 0 ? match.homeId : match.awayId))} />
          <span className={`fixture-match-score${(index === 0 ? match.homeScore : match.awayScore) == null ? " is-pending" : ""}`} aria-label={t(index === 0 ? "Home goals: {{0}}" : "Away goals: {{0}}", { 0: (index === 0 ? match.homeScore : match.awayScore) ?? t("no result") })}>
            {((index === 0 ? match.homeScore : match.awayScore) ?? t("—"))}
          </span>
        </div>
      ))}
      <MatchForecast match={match} row={forecast} loading={weatherLoading} failed={weatherFailed} now={now}
        sharedNote={sharedNote} />
    </li>
  );
}

/** Reset panel-owned view state when the authenticated account changes. */
export function FixtureMatchesPanel() {
  const { user } = useAuth();
  return <FixtureMatchesPanelContent key={user?.userId ?? "signed-out"} />;
}

function FixtureMatchesPanelContent() {
  const language = useLanguage();
  const panel = useFixturePanel();
  // Same cached query as the standings table, so the form chips cost no extra request.
  const standings = useCompetitionStandingsQuery();
  const recentForm = useMemo(() => new Map(
    (standings.data?.rows ?? []).map((row) => [
      String(row.team.id), row.last5Matches.map((played) => played.result as FormResult),
    ]),
  ), [standings.data]);
  const heading = useId();
  const viewport = useRef<HTMLDivElement>(null);
  const [announcement, setAnnouncement] = useState("");
  const lastAnnounced = useRef<{ week: number | undefined; label: string; language: string; scores: Map<string, string> } | null>(null);
  const week = panel.selection?.week;
  // Direction of the last matchweek change, so the list can enter from the matching side.
  const [slide, setSlide] = useState<{ week: number | undefined; dir: "next" | "prev" | null }>(
    { week, dir: null },
  );
  if (slide.week !== week) {
    setSlide({ week, dir: week != null && slide.week != null && week < slide.week ? "prev" : "next" });
  }
  const matches = panel.round?.matches ?? [];
  const hasMatches = matches.length > 0;
  useEffect(() => {
    const node = viewport.current;
    if (!node || !hasMatches) return;
    node.scrollLeft = 0;
    const updating = node.querySelector<HTMLElement>(".is-updating");
    if (updating) node.scrollLeft = updating.getBoundingClientRect().left - node.getBoundingClientRect().left - 12;
  }, [week, hasMatches]);
  const mode = panel.selection?.mode;
  const label = mode === "active" ? "In progress" : mode === "season-complete" ? "Season complete"
    : mode === "finished" ? "Finished" : mode === "upcoming" ? "Up next" : "Awaiting updates";
  const weatherRows = panel.weather.data?.matches ?? [];
  const forecastOf = new Map(matches.map((match) => [
    match.key, weatherRows.find((row) => weatherMatchesFixture(row, match)),
  ]));
  const upcoming = nextKickoff(matches, panel.now);
  const nextKickoffText = upcoming == null ? null
    : upcoming.pairing ? t("Next: {{0}} in {{1}}", { 0: upcoming.pairing, 1: durationLabel(Math.floor((upcoming.kickoffMs - panel.now) / 60_000), true) })
      : t("Next kickoff in {{0}}", { 0: durationLabel(Math.floor((upcoming.kickoffMs - panel.now) / 60_000), true) });
  const nextMatch = upcoming?.matchKeys.length === 1
    ? matches.find((match) => match.key === upcoming.matchKeys[0]) ?? null : null;
  // When every open match would print the same forecast placeholder ("Weather forecast
  // disabled"), say it once in the footer instead of on each card.
  const placeholders = matches.filter((match) => match.status !== "finished").map((match) => forecastPlaceholder({
    match, row: forecastOf.get(match.key),
    loading: panel.weather.isFetching, failed: panel.weather.isError, now: panel.now,
  }));
  const sharedForecastNote = placeholders.length > 1 && placeholders.every((note) => note != null && note === placeholders[0])
    ? placeholders[0] : null;
  const reportedScores = JSON.stringify(matches.map((match) => ({
    key: match.key, text: `${match.home.name} ${match.homeScore ?? "—"}, ${match.away.name} ${match.awayScore ?? "—"}`,
  })));
  useEffect(() => {
    const scores = new Map<string, string>((JSON.parse(reportedScores) as { key: string; text: string }[]).map((row) => [row.key, row.text]));
    const old = lastAnnounced.current;
    if (week != null && (!old || old.week !== week || old.label !== label || old.language !== language)) {
      setAnnouncement(t("Fixture {{0}}. {{1}}.", { 0: week, 1: t(label) }));
    } else if (old) {
      const changed = [...scores].filter(([key, text]) => old.scores.has(key) && old.scores.get(key) !== text);
      if (changed.length > 0) setAnnouncement(changed.length > 3 ? t("{{0}} match results updated.", { 0: changed.length }) : changed.map(([, text]) => text).join(". "));
    }
    lastAnnounced.current = { week, label, language, scores };
  }, [week, label, language, reportedScores]);
  return (
    <Card id="lineup-fixtures" className="fixture-matches-panel" role="region" aria-labelledby={heading}>
      <CardHeader>
        <div className="fixture-panel-heading">
          <div>
            <div className="fixture-panel-title"><CardTitle id={heading}>{t("LALIGA")}{week ? t(" · Fixture {{0}}", { 0: week }) : t(" matches")}</CardTitle>
              <Badge className={mode === "active" ? "fixture-panel-active" : ""}>{t(label)}</Badge>
            </div>
            <p className="fixture-panel-meta">
              {mode === "active" ? t("{{0}} of 10 matches finished", { 0: matches.filter((match) => match.status === "finished").length }) : t("{{0}} matches", { 0: matches.length })} · {FIXTURE_TIME_ZONE}
            </p>
            {upcoming && nextKickoffText ? (
              <p className="fixture-next-kickoff">
                <span className="visually-hidden">{nextKickoffText}</span>
                <span className="fixture-next-card" aria-hidden="true">
                  <span className="fixture-next-label">{t(nextMatch ? "Next match" : "Next kickoff")}</span>
                  <span className="fixture-next-pairing">
                    {nextMatch ? (["home", "away"] as const).map((side, index) => (
                      <Fragment key={side}>
                        {index === 1 ? <span className="fixture-next-vs">{t("vs")}</span> : null}
                        <span className="fixture-next-club">
                          <span className="fixture-next-crest"><BadgeImage media={clubMediaFromFixture(nextMatch[side])} fallback="—" /></span>
                          <span className="fixture-next-club-name">{nextMatch[side].name}</span>
                        </span>
                      </Fragment>
                    )) : t("{{0}} matches", { 0: upcoming.matchKeys.length })}
                  </span>
                  <NextCountdown kickoffMs={upcoming.kickoffMs} />
                </span>
              </p>
            ) : null}
          </div>
          <nav className="fixture-week-pagination" aria-label={t("Fixture navigation")}>
            <Button variant="outline" shape="square" size="icon" aria-label={t("Previous matchweek")}
              disabled={week == null || week <= 1} onClick={() => panel.navigate(-1)}>‹</Button>
            <span className="fixture-week-label">{t("Fixture ")}{(week ?? t("—"))}</span>
            <Button variant="outline" shape="square" size="icon" aria-label={t("Next matchweek")}
              disabled={week == null || week >= 38} onClick={() => panel.navigate(1)}>›</Button>
          </nav>
        </div>
        {panel.error ? <p className="fixture-panel-error" role="alert">
          {panel.stale ? t("Update unavailable. Showing previously retrieved matches.") : t("Fixture matches unavailable.")}
          {!hasMatches ? <Button variant="ghost" size="sm" shape="square" onClick={() => void panel.refresh()}>{t("Retry fixture matches")}</Button> : null}
        </p> : null}
        {panel.pendingNext ? <p className="fixture-panel-meta" role="status">
          {panel.nextUnavailable ? <>{t("Next fixture unavailable. Retrying automatically. ")}<Button variant="ghost" size="sm" shape="square" onClick={() => void panel.refresh()}>{t("Retry fixture matches")}</Button></> : t("Loading next fixture…")}
        </p> : null}
        {hasMatches && matches.some((match) => forecastOf.get(match.key)?.weather.reason === "beyond_forecast_horizon")
          ? <p className="fixture-panel-meta">{t("Forecast closer to kickoff")}</p> : null}
        {hasMatches && !panel.round?.consistent ? <p className="fixture-panel-meta">{t("Round data incomplete. Awaiting verified final results.")}</p> : null}
      </CardHeader>
      <CardContent>
        {hasMatches ? <ScrollArea horizontal className="fixture-matches-scroll" viewportProps={{
          ref: viewport, role: "region", "aria-label": t("Fixture matches"),
          onKeyDown: (event) => {
            if (event.target !== event.currentTarget || !["Home", "End"].includes(event.key)) return;
            event.preventDefault();
            event.currentTarget.scrollTo({ left: event.key === "Home" ? 0 : event.currentTarget.scrollWidth });
          },
        }}>
          <ol key={week} className={"fixture-matches-list" + (slide.dir ? ` fixture-slide--${slide.dir}` : "")}>
            {matches.reduce<{ day: string; items: ReactElement[] }[]>((days, match) => {
              const day = match.kickoffMs == null ? t("Date TBC") : dayHeadingFormat.format(match.kickoffMs);
              const item = <FixtureMatch key={match.key} match={match} now={panel.now}
                isNext={upcoming?.matchKeys.includes(match.key) ?? false}
                forecast={forecastOf.get(match.key)}
                weatherLoading={panel.weather.isFetching} weatherFailed={panel.weather.isError}
                sharedNote={sharedForecastNote != null} form={recentForm} />;
              const last = days[days.length - 1];
              if (last?.day === day) last.items.push(item);
              else days.push({ day, items: [item] });
              return days;
            }, []).map(({ day, items }, index) => (
              <li key={`${day}-${index}`} className="fixture-day">
                <h3 className="fixture-day-heading">{day}</h3>
                <ol className="fixture-day-matches">{items}</ol>
              </li>
            ))}
          </ol>
        </ScrollArea> : panel.loading ? <PulseRing label={t("Loading fixture matches…")} /> : !panel.error ?
          <p className="fixture-panel-empty">{mode === "unavailable" ? t("Fixture status unavailable.") : t("No matches available for this fixture.")}</p> : null}
      </CardContent>
      <div className="fixture-panel-footer">
        {panel.updatedAt > 0
          ? <UpdatedStamp value={panel.updatedAt} label={t("Matches retrieved ")} timeZone={FIXTURE_TIME_ZONE} />
          : <span>{t("Results refresh every 30 seconds")}</span>}
        <span className="fixture-footer-forecast">
          <span className="fixture-weather-icon" aria-hidden="true"
            style={{ "--weather-icon": `url("${weatherIcon("few_clouds")}")` } as CSSProperties} />
          {sharedForecastNote ? t(sharedForecastNote) : <>
            <span className="visually-hidden">{t("Forecasts: ")}</span>
            <Help content={t("Kickoff forecast")} trigger={<a href="https://openweathermap.org/" target="_blank" rel="noreferrer" />}>
              {t("OpenWeather")}
            </Help>
          </>}
        </span>
      </div>
      <p className="fixture-panel-sr-only" aria-live="polite" aria-atomic="true">{announcement}</p>
    </Card>
  );
}
