import { t, useTranslation } from "../../i18n";
import { BadgeImage } from "../../components/BadgeImage";
import { clubMediaFromBadge, teamsClubId } from "../../api/clubMedia";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { clubTeamPath } from "../teams/teamRoutes";
import { Help } from "../../components/ui/Help";
import "./PlayerTile.css";

import { scoreTone, scoreWeekLabel } from "../../api/mappers";
import { PersonIcon, WarningIcon } from "../shell/icons";
import { fixtureHighlightLabel, type FixtureHighlight } from "./fixtureHighlight";
import {
  fixtureScoreLineLabel,
  signedFixturePoints,
  type FixtureScoreLine,
} from "./fixtureScoreLines";
import { LINEUP_POSITION_NEEDED_LABEL, NOT_SELECTED_PLAYER_LABEL } from "./playerTileCopy";
import { playerFormPresentation } from "../players/playerForm";
import { materialIconPaths } from "../../assets/material-icons/paths";
import { starterProbabilityTone } from "../players/starterProbability";
import type { SquadPlayerStats } from "./useSquadStats";

type PlayerTileProps = {
  name: string;
  captain: boolean;
  /** The captain armband is a premium feature: draw its "C" marker in the premium colour. */
  captainPremium?: boolean;
  variant: "pitch" | "squad";
  /** When false, the name bar is omitted and the photo is centered on the whole card. */
  showName?: boolean;
  empty?: boolean;
  photoUrl?: string | null;
  photoFallbackUrls?: readonly (string | null | undefined)[];
  teamBadgeUrl?: string | null;
  /** Links the club crest to that club on the Teams screen; the crest URL is used when no id is given. */
  linkClub?: boolean;
  /** Fantasy team id of the player's club, when known. */
  clubTeamId?: string | number | null;
  fixturePoints?: number | null;
  fixtureWeek?: number;
  /** Goal or clean sheet for the fixture shown on the lineup pitch. */
  fixtureHighlight?: FixtureHighlight | null;
  /** Matchweek events that make up the fixture score. */
  fixtureScoreLines?: readonly FixtureScoreLine[] | null;
  squadStats?: SquadPlayerStats;
  unplayedFixture?: boolean;
  /** Squad or empty pitch card for a position the lineup still needs. */
  positionNeeded?: boolean;
  /** Squad card of one of the user's own players that is currently listed for sale. */
  listedOnMarket?: boolean;
  isMvp?: boolean;
  selected?: boolean;
  interactive?: boolean;
  onSelect?: () => void;
};

function FixtureScoreBreakdown({ lines }: { lines: readonly FixtureScoreLine[] }) {
  useTranslation();
  return (
    <table className="player-score-breakdown">
      <caption>{t("Fixture points")}</caption>
      <thead>
        <tr>
          <th scope="col">{t("Event")}</th>
          <th scope="col">{t("Count")}</th>
          <th scope="col">{t("Points")}</th>
        </tr>
      </thead>
      <tbody>
        {lines.map((line) => (
          <tr key={line.key}>
            <th scope="row">{t(line.label)}</th>
            <td className="player-score-count">{(line.count ?? t("—"))}</td>
            <td className="player-score-points">
              <span className="player-score-figure">{signedFixturePoints(line.points)}</span>
              <span className="player-score-unit">{t("p")}</span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function PlayerScoreBadge({
  points,
  isMvp = false,
}: {
  points: number;
  isMvp?: boolean;
}) {
  const tone = scoreTone(points, isMvp);
  return (
    <span className={`player-score-badge is-${tone}`} aria-hidden="true">
      <span className="player-score-badge-value">{points}</span>
    </span>
  );
}

function TeamBadge({ url, link, teamId }: {
  url: string | null | undefined; link: boolean; teamId: string | number | null;
}) {
  useTranslation();
  const media = clubMediaFromBadge(url);
  if (!media) return null;
  const clubId = link ? teamsClubId(teamId, url) : null;
  if (clubId) {
    const name = media.name === "Club" ? t("this club") : media.name;
    return <Link className="player-badge player-badge-link" to={clubTeamPath(clubId)}
      aria-label={t("Open {{0}} on Teams", { 0: name })} title={t("Open {{0}} on Teams", { 0: name })}>
      <BadgeImage className="player-team-badge" media={media} fallback="" />
    </Link>;
  }
  return <span className="player-badge" aria-hidden="true">
    <BadgeImage className="player-team-badge" media={media} fallback="" />
  </span>;
}

function PlayerPhoto({ candidates }: { candidates: readonly string[] }) {
  const [candidateIndex, setCandidateIndex] = useState(0);
  const url = candidates[candidateIndex];
  return (
    <div className="player-photo-frame" aria-hidden="true">
      {url ? (
        <img
          className="player-photo"
          src={url}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() =>
            setCandidateIndex((index) =>
              index < candidates.length - 1 ? index + 1 : candidates.length,
            )
          }
        />
      ) : (
        <span className="player-empty-icon">
          <PersonIcon />
        </span>
      )}
    </div>
  );
}

export function PlayerTile({
  name,
  captain,
  captainPremium = false,
  variant,
  showName = true,
  empty = false,
  photoUrl = null,
  photoFallbackUrls = [],
  teamBadgeUrl = null,
  linkClub = false,
  clubTeamId = null,
  fixturePoints = null,
  fixtureWeek,
  fixtureHighlight = null,
  fixtureScoreLines = null,
  squadStats,
  unplayedFixture = false,
  positionNeeded = false,
  listedOnMarket = false,
  isMvp = false,
  selected = false,
  interactive = false,
  onSelect,
}: PlayerTileProps) {
  useTranslation();
  const shownHighlight = empty ? null : fixtureHighlight;
  const highlightText = fixtureHighlightLabel(shownHighlight);
  const scoreLineTexts = (empty ? [] : fixtureScoreLines ?? []).map(fixtureScoreLineLabel);
  const positionNeededText = positionNeeded && !shownHighlight
    ? t(LINEUP_POSITION_NEEDED_LABEL) : null;
  const className = [
    "player-tile",
    variant === "squad" ? "squad-tile" : "pitch-tile",
    showName ? "" : "is-nameless",
    empty ? "is-empty" : "",
    captain ? "is-captain" : "",
    captain && captainPremium ? "is-captain-premium" : "",
    selected ? "is-selected" : "",
    interactive ? "is-interactive" : "",
    unplayedFixture ? "is-unplayed-fixture" : "",
    shownHighlight ? "is-fixture-highlight" : "",
    positionNeededText ? "is-position-needed" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const scoreLabel =
    fixturePoints == null
      ? ""
      : isMvp
        ? `, ${fixturePoints} ${t("points")}, MVP`
        : `, ${fixturePoints} ${t("points")}`;
  const form = squadStats?.outlook;
  const formRating = playerFormPresentation(form?.rating);
  const formLabel = form ? t("Current form: {{0}}", { 0: t(formRating?.label ?? "Unavailable") }) : null;
  const totalLabel = squadStats
    ? t("Season total: {{0}} Fantasy points", { 0: squadStats.totalPoints ?? t("Unavailable") }) : null;
  const starterLabel = form ? t("Starter probability: {{0}}{{1}}", {
    0: form.starterProbability == null ? t("Unavailable") : `${form.starterProbability}%`,
    1: form.matchweek == null ? "" : t(" for matchday {{0}}", { 0: form.matchweek }),
  }) : null;
  const playerLabel = empty
    ? t(NOT_SELECTED_PLAYER_LABEL)
    : captain
      ? `${name}, ${t("Captain")}${scoreLabel}`
      : `${name}${scoreLabel}`;
  const marketText = listedOnMarket && !empty ? t("On the market") : null;
  const label = [
    playerLabel, marketText, highlightText, positionNeededText, ...scoreLineTexts,
    totalLabel, starterLabel, formLabel,
  ]
    .filter(Boolean)
    .join(", ");
  const photoCandidates = [
    ...new Set(
      [photoUrl, ...photoFallbackUrls].filter(
        (url): url is string => typeof url === "string" && url.length > 0,
      ),
    ),
  ];

  const body = empty ? (
    <>
      <div className="player-card-spacer" aria-hidden="true" />
      <div className="player-photo-frame player-photo-frame-empty">
        <span className="player-empty-icon">
          <WarningIcon />
        </span>
      </div>
      <div className="player-card-gap" aria-hidden="true" />
      <span className="player-name player-name-empty">
        <span className="player-name-label">{t(NOT_SELECTED_PLAYER_LABEL)}</span>
      </span>
    </>
  ) : (
    <>
      <div className="player-card-spacer" aria-hidden="true" />
      <PlayerPhoto key={`${name}|${photoCandidates.join("|")}`} candidates={photoCandidates} />
      {squadStats ? <span className="player-total-points" aria-hidden="true">
        {(squadStats.totalPoints ?? t("—"))}<span>{t("p")}</span>
      </span> : fixturePoints != null ? (
        <PlayerScoreBadge points={fixturePoints} isMvp={isMvp} />
      ) : null}
      {marketText ? <span className="player-market-badge" aria-hidden="true">
        <svg viewBox="0 0 24 24" focusable="false"><path d={materialIconPaths.euro_symbol} /></svg>
      </span> : null}
      <TeamBadge key={teamBadgeUrl ?? "no-badge"} url={teamBadgeUrl} link={linkClub}
        teamId={clubTeamId} />
      {form ? <span className="player-starter-probability"
        data-tone={starterProbabilityTone(form.starterProbability) ?? undefined} aria-hidden="true">
        {form.starterProbability == null ? "—" : `${form.starterProbability}%`}
      </span> : null}
      {form ? <span className="player-form-badge" aria-hidden="true">
        {formRating ? <>
          <img className="is-light" src={formRating.icons.light} alt="" />
          <img className="is-dark" src={formRating.icons.dark} alt="" />
        </> : <span>—</span>}
      </span> : null}
      {showName ? (
        <>
          <div className="player-card-gap" aria-hidden="true" />
          <span className="player-name">
            <span className="player-name-label">{name}</span>
            {captain ? <span className="player-captain-mark" aria-hidden="true">C</span> : null}
          </span>
        </>
      ) : null}
    </>
  );

  const fixtureHelp = unplayedFixture
    ? t("Fixture {{0}} has not been played yet.", { 0: fixtureWeek == null ? "" : scoreWeekLabel(fixtureWeek) })
    : null;
  const statusLines = [marketText, highlightText, positionNeededText]
    .filter((line): line is string => Boolean(line));
  const unavailable = t("Unavailable");
  const statRows: { key: string; term: string; value: ReactNode }[] = [];
  if (squadStats) {
    statRows.push({
      key: "total",
      term: t("Season total"),
      value: squadStats.totalPoints == null ? unavailable : `${squadStats.totalPoints} ${t("p")}`,
    });
  }
  if (form) {
    statRows.push({
      key: "starter",
      term: t("Starter"),
      value: <>
        {form.starterProbability == null ? unavailable : `${form.starterProbability}%`}
        {form.matchweek == null ? null : (
          <span className="player-tile-help-note">{t("Matchday {{0}}", { 0: form.matchweek })}</span>
        )}
      </>,
    });
    statRows.push({ key: "form", term: t("Form"), value: t(formRating?.label ?? "Unavailable") });
  }
  const help = statusLines.length === 0 && !fixtureHelp && statRows.length === 0
    && scoreLineTexts.length === 0 ? null : (
    <div className="player-tile-help">
      {statusLines.length > 0 ? (
        <span className="player-tile-help-status">{statusLines.join(" · ")}</span>
      ) : null}
      {fixtureHelp ? <span className="player-tile-help-line">{fixtureHelp}</span> : null}
      {statRows.length > 0 ? (
        <dl className="player-tile-help-stats">
          {statRows.map((row) => (
            <div key={row.key} className="player-tile-help-row">
              <dt>{row.term}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {scoreLineTexts.length > 0 ? (
        <FixtureScoreBreakdown lines={empty ? [] : fixtureScoreLines ?? []} />
      ) : null}
      {formLabel ? (
        <span className="player-tile-help-source">
          {t("Data obtained from ")}
          <a href="https://www.futbolfantasy.com/" target="_blank" rel="noreferrer">
            {t("FutbolFantasy")}</a>
        </span>
      ) : null}
    </div>
  );
  const statusText = [marketText, highlightText, positionNeededText].filter(Boolean).map(fragment => fragment).join(", ");
  const visibleLabel = statusText
    ? [captain ? `${name}, ${t("Captain")}` : name, statusText].join(", ")
    : captain ? `${name}, ${t("Captain")}` : undefined;
  if (interactive && onSelect) {
    // On touch the tap that selects the tile also shows its help (score, starter, form).
    return <Help content={help} tapToOpen trigger={<button type="button" className={className}
      aria-label={label} aria-pressed={selected} onClick={onSelect} />}>{body}</Help>;
  }
  return <Help content={help} tapToOpen trigger={<div className={className}
    aria-label={empty || !showName ? label : visibleLabel} />}>
    {body}
  </Help>;
}
