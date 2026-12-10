import { locale } from "../../i18n";
import { ClubLink } from "../../components/links/EntityLinks";
import { t, useTranslation, language } from "../../i18n";
import { Popover } from "@base-ui/react/popover";
import { useId } from "react";
import { ApiContractError, ApiError } from "../../api/errors";
import { useCompetitionStandingsQuery } from "../../api/queries";
import type { CompetitionStandingsDto } from "../../api/schemas";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/Card";
import { Help } from "../../components/ui/Help";
import { ScrollArea } from "../../components/ui/ScrollArea";
import {
  Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow,
} from "../../components/ui/Table";
import { ProfilePhoto } from "../shell/ProfilePhoto";
import { UpdatedStamp } from "./UpdatedStamp";
import "./StandingsPanels.css";

type StandingMatch = CompetitionStandingsDto["rows"][number]["last5Matches"][number];
const outcomes = {
  W: { label: "Win", variant: "success" },
  D: { label: "Draw", variant: "warning" },
  L: { label: "Loss", variant: "failure" },
} as const;
const shortLabel = (value: string) => language() === "es"
  ? ({ W: "G", D: "E", L: "P", GA: "GC", GD: "DG" } as Record<string, string>)[value] ?? value : value;
const columns = [
  ["#", "Ranking"], ["Team", "Team"], ["Pts", "Score (league points)"],
  ["W", "Matches won"], ["D", "Matches tied"], ["L", "Matches lost"],
  ["GF", "Goals scored"], ["GA", "Goals against"], ["GD", "Goals difference"],
  ["Last 5", "Last 5 matches"],
] as const;

function dateLabel(value: string): string {
  return new Date(value).toLocaleString(locale(), {
    day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

const seasonLabel = (season: number) => `${season}/${String(season + 1).slice(-2)}`;

/** "Last 5" header whose tooltip is the result legend: the chips themselves, oldest to newest. */
function FormLegend() {
  useTranslation();
  return (
    <Help className="standings-form-legend" content={<span className="standings-legend">
      {(Object.keys(outcomes) as (keyof typeof outcomes)[]).map((key) => (
        <span className="standings-legend-item" key={key}>
          <Badge variant={outcomes[key].variant}>{shortLabel(key)}</Badge>{t(outcomes[key].label)}
        </span>
      ))}
      <span className="standings-legend-item">
        <span aria-hidden="true">→</span>{t("Latest on the right")}
      </span>
    </span>}>
      {t("Last 5")}<span className="standings-form-arrow" aria-hidden="true">→</span>
    </Help>
  );
}

function MatchResult({ match, teamName }: { match: StandingMatch; teamName: string }) {
  useTranslation();
  const outcome = outcomes[match.result];
  const description = t("{{0}} against {{1}}, {{2}}, {{3}}, {{4}}", {
    0: t(outcome.label), 1: match.opponent.name,
    2: match.venue === "home" ? t("Home") : t("Away"),
    3: `${match.goalsFor}–${match.goalsAgainst}`, 4: dateLabel(match.kickoffAt),
  });
  return (
    <Popover.Root>
      <Popover.Trigger className="standing-form-trigger" aria-label={description}>
        <Badge variant={outcome.variant}>{shortLabel(match.result)}</Badge>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={8} className="standing-match-positioner">
          <Popover.Popup className="standing-match-popup">
            <Popover.Title>{t(outcome.label)} · {match.venue === "home" ? t("Home") : t("Away")}</Popover.Title>
            <Popover.Description>
              {teamName} {match.goalsFor}–{match.goalsAgainst} {match.opponent.name}
              <time dateTime={match.kickoffAt}>{dateLabel(match.kickoffAt)}</time>
            </Popover.Description>
            <Popover.Close render={<Button variant="ghost" size="sm" />}>{t("Close")}</Popover.Close>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function errorCopy(error: unknown): string {
  if (error instanceof ApiError && error.code === "standings_plan_unavailable") {
    return "The standings data provider does not cover this season.";
  }
  if (error instanceof ApiContractError || (error instanceof ApiError && error.status === 502)) {
    return "LALIGA standings are temporarily inconsistent. Try again later.";
  }
  if (error instanceof ApiError && error.status === 404) {
    return "LALIGA standings are not available for this competition or season.";
  }
  return "LALIGA standings are unavailable. Try again later.";
}

type LaligaStandingsPanelProps = {
  /** Club whose row is marked as the current one. */
  highlightTeamId?: string | null;
  /** Inside a dialog: no card frame, and the dialog's own heading names the table. */
  embedded?: boolean;
};

export function LaligaStandingsPanel({ highlightTeamId = null, embedded = false }: LaligaStandingsPanelProps = {}) {
  useTranslation();
  const headingId = useId();
  const query = useCompetitionStandingsQuery();
  const data = query.data;
  const updatedAt = data?.sourceUpdatedAt ?? data?.fetchedAt;
  return (
    <Card id={embedded ? undefined : "lineup-standings"}
      className={`standings-panel${embedded ? " standings-panel--embedded" : ""}`} role="region" aria-labelledby={headingId}>
      <CardHeader>
        <div className="standings-heading">
          <div className="standings-title">
            <CardTitle id={headingId} className={embedded ? "visually-hidden" : undefined}>{t("LALIGA standings")}</CardTitle>
            {data ? (
              <Help className="standings-season" content={t("Completed matches")}>
                <Badge>{seasonLabel(data.season)}</Badge>
              </Help>
            ) : null}
          </div>
          <div className="standings-actions">
            {updatedAt ? (
              <UpdatedStamp value={updatedAt}
                label={data?.sourceUpdatedAt ? t("Source updated ") : t("Retrieved ")} />
            ) : null}
            <Button variant="ghost" size="sm" shape="square" aria-label={t("Refresh LALIGA standings")}
              aria-disabled={query.isFetching} aria-busy={query.isFetching || undefined}
              onClick={() => { if (!query.isFetching) void query.refetch(); }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                <path d="M21 3v6h-6" />
              </svg>
            </Button>
          </div>
        </div>
        {query.isError ? <p className="standings-error" role="alert">
          {data ? t("Refresh failed. Showing previously retrieved standings. ") : ""}
          {t(errorCopy(query.error))}
        </p> : null}
      </CardHeader>
      <CardContent>
        {!data && query.isError ? (
          <div className="standings-placeholder">
            <Button variant="outline" size="sm" loading={query.isFetching} loadingLabel={t("Retrying…")}
              onClick={() => { void query.refetch(); }}>{t("Retry standings")}</Button>
          </div>
        ) : <ScrollArea horizontal viewportProps={{ role: "region", "aria-label": t("LALIGA standings table") }}>
          {data ? (
            <Table className="standings-table">
              <TableCaption className="standings-sr-only">
                {t("LALIGA ")}{seasonLabel(data.season)} {t(" standings from completed matches. Last five results run from oldest to newest.")}</TableCaption>
              <TableHeader><TableRow>
                {columns.map(([short, label]) => (
                  <TableHead key={label} aria-label={t(label)}>
                    {short === "Last 5" ? <FormLegend /> : short === "Team" ? t(short) : (
                      // Abbreviated headers explain themselves on hover, focus or tap.
                      <Help className="standings-head-help" content={t(label)}>{shortLabel(short)}</Help>
                    )}
                  </TableHead>
                ))}
              </TableRow></TableHeader>
              <TableBody>
                {data.rows.map((row) => (
                  <TableRow key={row.team.id}
                    className={String(row.team.id) === highlightTeamId ? "standing-row--current" : undefined}
                    aria-current={String(row.team.id) === highlightTeamId ? "true" : undefined}>
                    <TableCell>{row.position}</TableCell>
                    <TableHead scope="row" className="standing-club">
                      <span className="standing-club-content">
                        <span className="standing-club-badge" aria-hidden="true">
                          <ProfilePhoto url={row.team.badgeUrl} fallback={row.team.name.slice(0, 2)} />
                        </span>
                        <ClubLink className="standing-club-name" teamId={row.team.id} badgeUrl={row.team.badgeUrl} name={row.team.name}>{row.team.name}</ClubLink>
                      </span>
                    </TableHead>
                    <TableCell className="standing-points">{row.points}</TableCell>
                    <TableCell>{row.won}</TableCell><TableCell>{row.drawn}</TableCell>
                    <TableCell>{row.lost}</TableCell><TableCell>{row.goalsFor}</TableCell>
                    <TableCell>{row.goalsAgainst}</TableCell>
                    <TableCell>{row.goalDifference > 0 ? "+" : ""}{row.goalDifference}</TableCell>
                    <TableCell><div className="standing-form">
                      {row.last5Matches.length ? row.last5Matches.map((match) => (
                        <MatchResult key={match.matchId} match={match} teamName={row.team.name} />
                      )) : <span className="standings-meta">{t("No completed matches")}</span>}
                    </div></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : <div className="standings-loading" role="status" aria-label={t("Loading LALIGA standings")}>
            <span className="standings-loading-label">{t("Loading standings…")}</span>
            <div className="standings-skeleton" aria-hidden="true">
              {Array.from({ length: 8 }, (_, index) => (
                <div className="standings-skeleton-row" key={index}>
                  <span className="standings-skeleton-cell" />
                  <span className="standings-skeleton-cell standings-skeleton-team" />
                  {Array.from({ length: 7 }, (_, cellIndex) => (
                    <span className="standings-skeleton-cell standings-skeleton-stat" key={cellIndex} />
                  ))}
                  <span className="standings-skeleton-cell standings-skeleton-form" />
                </div>
              ))}
            </div>
          </div>}
        </ScrollArea>}
      </CardContent>
    </Card>
  );
}
