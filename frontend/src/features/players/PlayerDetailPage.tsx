import { playersFilterPath } from "./playersSearchParams";
import { ClubLink } from "../../components/links/EntityLinks";
import { t, useTranslation } from "../../i18n";
import { dateFormatter } from "../../i18n/format";
import { PulseRing } from "../../components/ui/PulseRing";
import { Button, buttonVariants } from "../../components/ui/Button";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { Link, useLocation, useParams } from "react-router-dom";

import { formatEuro } from "../../api/format";
import { ApiError } from "../../api/errors";
import { getJson, paths, type PlayerStatsDetailQuery } from "../../api/client";
import {
  asFiniteNumber,
  asRecord,
  callerTeamId,
  catalogMediaByMasterId,
  captainIdOf,
  idText,
  leagueId,
  mediaFromPlayerMaster,
  playersOf,
  squadCards,
  teamNameFromPlayerMaster,
  text,
} from "../../api/mappers";
import { usePlayerStatsDetailQuery, usePlayersCatalogQuery } from "../../api/queries";
import { useNow } from "../../hooks/useNow";
import { parseMasterPlayerId, type MasterPlayerId } from "../../api/ids";
import { useAuth } from "../../auth/AuthProvider";
import { GatePanel } from "../gates/GatePanel";
import { PlayerTile } from "../lineup/PlayerTile";
import { teamsClubId } from "../../api/clubMedia";
import { positionLabel } from "../market/positions";
import { AvailabilityCell } from "../market/cells/AvailabilityCell";
import { availabilityOf } from "../market/model/availability";
import { catalogById } from "../market/model/listing";
import { MarketActionDialogs } from "../market/actions/MarketActionDialogs";
import { MarketActionMenu } from "../market/actions/MarketActionMenu";
import { useMarketActions } from "../market/actions/useMarketActions";
import { useLeague } from "../lineup/LeagueProvider";
import { SquadPlayerActions } from "../lineup/SquadPlayerActions";
import { useSquadSales } from "../lineup/useSquadSales";
import {
  CartesianGrid,
  Line,
  LineChart,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  formatChartAxisDate,
  formatMarketChartTick,
  marketChangeTone,
  marketChartDomain,
  withMarketTrend,
  MISSING_STAT,
  playerAge,
  deltaRelPercent,
  futbolFantasySourceHref,
} from "./playerDetailFormat";
import { PlayerBookmarkButton } from "./PlayerBookmarkButton";
import { usePlayerMarketListing } from "./usePlayerMarketListing";
import { useScouting } from "../scouting/ScoutingProvider";
import { rosterPhotoByMasterId, teamIdsFromLeagueTeams } from "./model/playerRow";
import { PlayerMatchesSection } from "./PlayerMatchesSection";
import { PlayerFantasySection, PlayerFantasySummary } from "./PlayerFantasySection";
import { materialIconPaths } from "../../assets/material-icons/paths";
import { PlayerAveragesPanel } from "./PlayerAveragesPanel";
import { PlayerRadarSection } from "./radar/PlayerRadarSection";
import { PlayerSectionNavigation } from "./PlayerSectionNavigation";
import { PlayerInjuryAlert } from "./PlayerInjuryAlert";
import { detailReturnTo, returnPlace } from "./playerReturn";
import { PlayerFormHistory } from "./PlayerFormHistory";
import { playerAverages, positionBaselines } from "./playerAverages";
import { PlayerDetailScreenLoading } from "./PlayerScreenLoading";
import "./PlayerDetailPage.css";
import "./PlayerProfileHeader.css";

const DateRangeDialog = lazy(() => import("./DateRangeDialog").then((module) => ({ default: module.DateRangeDialog })));

// A LaLiga season has 38 matchweeks: 19 is half a season, 38 the whole one.
const FIXTURE_LAST_STEPS = [5, 10, 19, 38] as const;
const MARKET_PRESETS = ["season", "30d", "14d", "10d", "5d"] as const;
const dayFormat = dateFormatter({ day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
/** Calendar day in the reader's locale; an unparsable value is shown as received. */
const readableDay = (value: string) => {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? dayFormat.format(parsed) : value;
};
const SEGMENT_LABELS: Record<string, string> = {
  fixtures: "Fixture statistics", market: "Market value", recent: "Recent matches",
  upcoming: "Upcoming matches", profile: "Fantasy outlook, news and injuries",
};

type PlayerDetailBodyProps = {
  masterId: MasterPlayerId;
};

function PlayerDetailUnavailable({ notFound = false, invalidLink = false, pending = false, onRetry }: {
  notFound?: boolean;
  invalidLink?: boolean;
  pending?: boolean;
  onRetry?: () => void;
}) {
  useTranslation();
  const location = useLocation();
  const returnTo = detailReturnTo(location.state?.returnTo);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  return (
    <section className="player-detail-page">
      <nav className="player-detail-back fb-breadcrumb" aria-label={t("Breadcrumb")}>
        <Link to={returnTo}>{t(returnPlace(returnTo))}</Link><span aria-hidden="true">/</span>
        <span aria-current="page">{notFound ? t("Player not found") : t("Details unavailable")}</span>
      </nav>
      <section className="player-detail-panel player-detail-unavailable" aria-labelledby="player-unavailable-title">
        <h1 id="player-unavailable-title" tabIndex={-1} ref={heading}>
          {notFound ? t("Player not found") : t("Player details unavailable")}
        </h1>
        <p role="alert">{notFound ? invalidLink ? t("This player link is invalid. Browse the catalog to find a player.") : t("We couldn’t find a player with this ID. The link may be incorrect or the player may no longer be in the catalog.") : t("Player details could not be loaded. Try again to load the statistics.")}</p>
        <div className="player-detail-unavailable-actions">
          {onRetry ? <Button loading={pending} loadingLabel={t("Retrying…")} onClick={onRetry}>
            {t("Retry player data")}</Button> : null}
          <Link to="/players" className={buttonVariants({ variant: notFound ? "default" : "outline" })}>
            {t("Browse players")}</Link>
          {returnTo.startsWith("/market") ? (
            <Link to={returnTo} className={buttonVariants({ variant: "outline" })}>{t("Back to market")}</Link>
          ) : returnPlace(returnTo) === "Teams" ? (
            <Link to={returnTo} className={buttonVariants({ variant: "outline" })}>
              {t("Back to the club")}
            </Link>
          ) : null}
        </div>
      </section>
    </section>
  );
}

function PlayerDetailBody({ masterId }: PlayerDetailBodyProps) {
  useTranslation();
  const location = useLocation();
  const returnTo = detailReturnTo(location.state?.returnTo);
  const { accessToken } = useAuth();

  const [last, setLast] = useState(5);
  const [radarShown, setRadarShown] = useState(false);
  const [marketPreset, setMarketPreset] = useState<(typeof MARKET_PRESETS)[number]>("season");
  const [marketCustomFrom, setMarketCustomFrom] = useState("");
  const [marketCustomTo, setMarketCustomTo] = useState("");
  const [dateEditorOpen, setDateEditorOpen] = useState(false);
  const [marketUseCustomRange, setMarketUseCustomRange] = useState(false);
  const scouting = useScouting();
  const favorites = scouting.favorites;
  const [lastLoadedDetail, setLastLoadedDetail] = useState<Record<string, unknown> | null>(null);
  // The section whose control triggered the current refetch owns its progress and failure
  // notice, so one change shows one message and one retry where the user is looking.
  const [changedSection, setChangedSection] = useState<"form" | "market" | null>(null);

  const detailQueryInput = useMemo((): PlayerStatsDetailQuery => {
    const base: PlayerStatsDetailQuery = {
      last,
      competition: ["laliga"],
      limit: 5,
      includeWeather: true,
      includeStats: true,
    };
    if (
      marketUseCustomRange &&
      marketCustomFrom &&
      marketCustomTo &&
      marketCustomFrom <= marketCustomTo
    ) {
      return { ...base, from: marketCustomFrom, to: marketCustomTo };
    }
    return { ...base, preset: marketPreset };
  }, [
    last,
    marketCustomFrom,
    marketCustomTo,
    marketPreset,
    marketUseCustomRange,
  ]);

  const signedIn = accessToken != null;
  const catalogQuery = usePlayersCatalogQuery(signedIn);
  const detailQuery = usePlayerStatsDetailQuery(masterId, detailQueryInput, signedIn);

  const league = useLeague();
  const leagueKey = league.selected ? leagueId(league.selected) : "";
  const teamId = league.selected ? callerTeamId(league.selected) : null;
  const leaguePlayerQuery = useQuery({
    queryKey: ["player-league", leagueKey, masterId],
    enabled: signedIn && leagueKey !== "" && masterId != null,
    staleTime: 5 * 60_000,
    queryFn: ({ signal }) =>
      getJson(paths.playerLeague(masterId ?? "", leagueKey), accessToken ?? "", { signal }),
  });
  const leagueTeamsForMedia = useQuery({
    queryKey: ["league-teams", leagueKey],
    enabled: signedIn && leagueKey !== "",
    staleTime: 5 * 60_000,
    queryFn: ({ signal }) => getJson(paths.leagueTeams(leagueKey), accessToken ?? "", { signal }),
  });
  const mediaTeamIds = useMemo(
    () => teamIdsFromLeagueTeams(leagueTeamsForMedia.data),
    [leagueTeamsForMedia.data],
  );
  const mediaRosterQueries = useQueries({
    queries: mediaTeamIds.map((rosterTeamId) => ({
      queryKey: ["team", leagueKey, rosterTeamId],
      enabled: signedIn && leagueKey !== "" && rosterTeamId !== "",
      staleTime: 5 * 60_000,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        getJson(paths.team(leagueKey, rosterTeamId), accessToken ?? "", { signal }),
    })),
  });
  const rosterPhotoUrl = rosterPhotoByMasterId(mediaRosterQueries.map((query) => query.data)).get(
    masterId,
  );
  const now = useNow();
  const marketListing = usePlayerMarketListing(masterId);
  const marketActions = useMarketActions();
  const squadSales = useSquadSales();
  const teamQuery = useQuery({
    queryKey: ["team", leagueKey, teamId],
    enabled: signedIn && leagueKey !== "" && teamId != null,
    staleTime: 5 * 60_000,
    queryFn: ({ signal }) =>
      getJson(paths.team(leagueKey, teamId ?? ""), accessToken ?? "", { signal }),
  });
  const ownSquadCard = useMemo(() => {
    if (!masterId || !teamQuery.data) return null;
    const captainId = captainIdOf(teamQuery.data);
    const cards = squadCards(playersOf(teamQuery.data), captainId);
    return cards.find((card) => card.masterPlayerId === masterId) ?? null;
  }, [masterId, teamQuery.data]);
  const catalog = useMemo(() => catalogById(catalogQuery.data), [catalogQuery.data]);
  const catalogMaster = masterId ? catalog.get(masterId) : null;
  const media = masterId ? catalogMediaByMasterId(catalogQuery.data).get(masterId) : null;
  const leaguePlayer = asRecord(leaguePlayerQuery.data);
  const leagueMaster = asRecord(leaguePlayer?.playerMaster);
  const leagueMedia = mediaFromPlayerMaster(leagueMaster ?? leaguePlayerQuery.data);
  const catalogWeekCount = Array.isArray(catalogMaster?.lastStats)
    ? catalogMaster.lastStats.length
    : 0;
  const leagueWeekCount = Array.isArray(leagueMaster?.lastStats)
    ? leagueMaster.lastStats.length
    : 0;
  const fantasyAveragesPlayer = leagueWeekCount > catalogWeekCount
    ? leagueMaster
    : catalogMaster ?? leagueMaster;

  const queryDetail = asRecord(detailQuery.data);
  // Keep an explicitly labeled previous result if a different period fails to load.
  if (queryDetail && !detailQuery.isPlaceholderData && queryDetail !== lastLoadedDetail) {
    setLastLoadedDetail(queryDetail);
    setChangedSection(null);
  }
  const detail = queryDetail ?? lastLoadedDetail;
  const detailReady = detail != null;
  const updatingPreviousDetail = detailQuery.isFetching &&
    (detailQuery.isPlaceholderData || queryDetail == null && detailReady);
  const updateFailed = detailQuery.isError && detailReady;
  const pageNotices = changedSection == null;
  const segmentErrors = Array.isArray(detail?.segmentErrors) ? detail.segmentErrors : [];
  const fixturesBlock = asRecord(detail?.fixtures);
  const marketBlock = asRecord(detail?.market);
  const recentBlock = asRecord(detail?.recent);
  const upcomingBlock = asRecord(detail?.upcoming);
  const profileBlock = asRecord(detail?.profile);
  const age = playerAge(profileBlock?.birthDate, now);
  const sourceHref = futbolFantasySourceHref(profileBlock?.sourceUrl);

  const name =
    text(catalogMaster?.nickname) ??
    text(catalogMaster?.name) ??
    text(asRecord(detail?.player)?.nickname) ??
    text(asRecord(detail?.player)?.name) ??
    t("Player");
  const points = asFiniteNumber(catalogMaster?.points);
  const positionId =
    asFiniteNumber(catalogMaster?.positionId) ??
    asFiniteNumber(asRecord(detail?.player)?.positionId);
  const teamName =
    text(asRecord(detail?.player)?.teamName) ??
    teamNameFromPlayerMaster(catalogMaster);
  const availability = availabilityOf(catalogMaster?.playerStatus);
  const shownBadgeUrl = leagueMedia.teamBadgeUrl ?? marketListing.row?.teamBadgeUrl ??
    media?.teamBadgeUrl ?? ownSquadCard?.teamBadgeUrl ?? null;
  const clubTeamId = idText(asRecord(catalogMaster?.team)?.id) ?? idText(catalogMaster?.teamId) ??
    idText(asRecord(leagueMaster?.team)?.id) ?? idText(leagueMaster?.teamId);
  const clubId = teamsClubId(clubTeamId, shownBadgeUrl);
  const position = positionLabel(positionId);

  const marketRow = marketListing.row;

  const fixtureRows = useMemo(() => {
    const rows = fixturesBlock?.fixtures;
    if (!Array.isArray(rows)) return [];
    return [...rows].reverse();
  }, [fixturesBlock]);

  const marketSeries = useMemo(() => {
    const window = asRecord(marketBlock?.window);
    const series = window?.series;
    if (!Array.isArray(series)) return [];
    const points = series.flatMap((point) => {
      const row = asRecord(point);
      const date = text(row?.date);
      const value = asFiniteNumber(row?.value);
      return date && value != null ? [{ date, value }] : [];
    });
    return withMarketTrend(points);
  }, [marketBlock]);

  const marketChartYDomain = useMemo(
    () => marketChartDomain(marketSeries.map((point) => point.value)),
    [marketSeries],
  );

  const deltaAbs = asFiniteNumber(asRecord(marketBlock?.window)?.deltaAbs);
  const deltaRel = asFiniteNumber(asRecord(marketBlock?.window)?.deltaRel);
  const currentValue = asFiniteNumber(marketBlock?.currentValue);
  const changeTone = marketChangeTone(deltaRel);
  const averages = playerAverages(profileBlock?.averages, fantasyAveragesPlayer);
  const averageBaselines = useMemo(() => positionBaselines(catalogQuery.data, positionId), [catalogQuery.data, positionId]);
  const marketWindow = asRecord(marketBlock?.window);
  const marketFrom = text(marketWindow?.from);
  const marketTo = text(marketWindow?.to);

  const actionContext = {
    money: marketListing.money,
    now,
    callerTeamId: marketListing.callerTeamId,
    squadPlayerCount: marketListing.squadPlayerCount,
    activeBidCount: marketListing.activeBidCount,
    squadMarketValue: marketListing.squadMarketValue,
  };
  const showMarketMenu = marketRow != null && ownSquadCard == null;

  const radarSection = positionId !== 5 && (catalogMaster || detailReady)
    ? <PlayerRadarSection key={`radar-${masterId}`} playerId={masterId} embedded={detailReady}
      onShownChange={setRadarShown} /> : null;
  if (detailQuery.error instanceof ApiError && detailQuery.error.status === 404) {
    return <PlayerDetailUnavailable notFound />;
  }
  if (!detailReady && detailQuery.isError) {
    return <section className="player-detail-page player-detail-independent-radar">
      <PlayerDetailUnavailable pending={detailQuery.isFetching}
        onRetry={() => void detailQuery.refetch()} />{radarSection}
    </section>;
  }
  if (!detailReady && !detailQuery.isError) return <section className="player-detail-page player-detail-independent-radar">
    <PlayerDetailScreenLoading />{radarSection}
  </section>;

  return (
    <section className="player-detail-page">
      <nav className="player-detail-back fb-breadcrumb" aria-label={t("Breadcrumb")}>
        <Link to={returnTo}>{t(returnPlace(returnTo))}</Link>
        <span aria-hidden="true">/</span><span aria-current="page">{name}</span>
      </nav>
      <PlayerSectionNavigation detailReady={detailReady} radar={radarSection != null && radarShown} />
      {detailQuery.isError && pageNotices ? (
        <div className="player-detail-panel player-detail-recovery">
          <p role="alert">{t("Player data could not be updated. Previous results are still shown.")}</p>
          <Button variant="outline" loading={detailQuery.isFetching} loadingLabel={t("Retrying…")}
            onClick={() => void detailQuery.refetch()}>{t("Retry player data")}</Button>
        </div>
      ) : null}
      {updatingPreviousDetail && pageNotices ? (
        <p className="status-copy" role="status">
          {t("Updating player data… Previous results remain visible until the update completes.")}</p>
      ) : null}
      {detailReady && !detailQuery.isError && segmentErrors.length > 0 ? (
        <div className="player-detail-panel player-detail-segment-errors player-detail-recovery">
          <div role="status">
            <p>{t("Some player data is unavailable. You can still use the available sections.")}</p>
            <ul>
              {segmentErrors.map((entry, index) => {
                const row = asRecord(entry);
                const segment = text(row?.segment) ?? "";
                return (
                  <li key={`${segment}-${index}`}>
                    {t(SEGMENT_LABELS[segment] ?? "Player data")}: {row?.code === "disabled" ? t("Segment disabled") : t("Temporarily unavailable")}
                  </li>
                );
              })}
            </ul>
          </div>
          <Button variant="outline" loading={detailQuery.isFetching} loadingLabel={t("Retrying…")}
            onClick={() => void detailQuery.refetch()}>{t("Retry player data")}</Button>
        </div>
      ) : null}

      <section className="player-detail-panel player-detail-header player-profile-header" aria-labelledby="player-overview">
        <div className="player-detail-header-identity">
          <PlayerTile
            name={name}
            captain={false}
            variant="squad"
            showName={false}
            photoUrl={
              leagueMedia.photoUrl ??
              marketListing.row?.photoUrl ??
              media?.photoUrl ??
              rosterPhotoUrl ??
              ownSquadCard?.photoUrl ??
              null
            }
            photoFallbackUrls={[
              marketListing.row?.photoUrl,
              media?.photoUrl,
              rosterPhotoUrl,
              ownSquadCard?.photoUrl,
            ]}
            teamBadgeUrl={shownBadgeUrl}
            linkClub
            clubTeamId={clubTeamId}
          />
          <div className="player-detail-header-text">
            <div className="player-detail-header-facts">
              <span>{teamName ? <ClubLink teamId={clubTeamId} badgeUrl={shownBadgeUrl} name={teamName}>{teamName}</ClubLink> : MISSING_STAT}</span>
              <span className="player-profile-position">{positionId != null && position ? <Link className="entity-link" to={playersFilterPath({ positionId })} title={t("See all {{0}} players", { 0: position })}>{position}</Link> : MISSING_STAT}</span>
              {age != null ? <span>{age} {t(" years old")}</span> : null}
            </div>
            <div className="player-detail-title-row"><h1 id="player-overview" tabIndex={-1}>{name}</h1>
              {text(catalogMaster?.playerStatus) ? <AvailabilityCell availability={availability} />
                : <span className="player-detail-context">{t("Availability unknown")}</span>}</div>
            <dl className="player-profile-points">
              <div><dt>{t("Fantasy points")}</dt><dd>{(points ?? MISSING_STAT)}</dd></div>
            </dl>
            <PlayerInjuryAlert playerStatus={text(catalogMaster?.playerStatus)} profile={asRecord(profileBlock)}
              now={now} sectionHref={detailReady ? "#player-fantasy-title" : null} />
          </div>
        </div>
        {detailReady || catalogMaster || leagueMaster ? (
          <PlayerAveragesPanel rows={averages} positionId={positionId} playerName={name} baselines={averageBaselines} />
        ) : null}
        <div className="player-detail-header-actions">
          {ownSquadCard ? (
            <SquadPlayerActions player={ownSquadCard} sales={squadSales} triggerText={t("Player options")}>
              <span className="player-detail-squad-hit">{name}</span>
            </SquadPlayerActions>
          ) : null}
          {showMarketMenu && marketRow ? (
            <MarketActionMenu row={marketRow} context={actionContext} actions={marketActions} />
          ) : null}
          <PlayerBookmarkButton
            showLabel
            pressed={favorites.has(masterId)}
            playerName={name}
            disabled={scouting.pending}
            onToggle={() => scouting.toggle(masterId)}
          />
        </div>
        <section className="player-detail-fantasy-overview" aria-labelledby="player-summary-fantasy-title">
          <div className="player-outlook-heading">
            <div>
              <h2 className="player-section-title" id="player-summary-fantasy-title">{t("Fantasy outlook")}</h2>
              <p className="player-detail-context">{t("Team role, starting estimates and recent form.")}</p>
            </div>
            {sourceHref ? (
              <a className="player-outlook-source" href={sourceHref} target="_blank" rel="noopener noreferrer">
                {t("FutbolFantasy")}<span className="player-outlook-source-arrow" aria-hidden="true">↗</span>
                <span className="visually-hidden"> {t("Opens in a new tab.")}</span>
              </a>
            ) : (
              <span className="player-outlook-source">{t("FutbolFantasy")}</span>
            )}
          </div>
          <PlayerFantasySummary profile={profileBlock} clubId={clubId} />
        </section>
      </section>
      {radarSection}

      <section className="player-detail-panel player-detail-section player-form-section" aria-labelledby="player-form-title"
        aria-busy={updatingPreviousDetail || undefined}>
        <div className="player-form-heading">
          <div>
            <h2 className="player-section-title" id="player-form-title" tabIndex={-1}>{t("Form — fixture stats")}</h2>
            <p>{t("A closer look at recent performances.")}</p>
          </div>
          <div className="player-detail-fixture-actions" role="group" aria-label={t("Fixture history length")}>
            {FIXTURE_LAST_STEPS.map((step) => (
              <button key={step} type="button" aria-pressed={last === step} onClick={() => { setChangedSection("form"); setLast(step); }}>
                {t("Last ")}{step}
              </button>
            ))}
          </div>
        </div>
        {changedSection !== "form" ? null : updatingPreviousDetail ? (
          <p className="player-detail-context" role="status">{t("Updating fixture statistics… Previous results shown below.")}</p>
        ) : updateFailed ? (
          <p className="player-detail-context" role="alert">{t("Update failed. Previous fixture results shown below.")}</p>
        ) : null}
        {detailReady && ((updateFailed && changedSection === "form") || (!detailQuery.isError && fixturesBlock == null)) ? (
          <Button variant="outline" loading={detailQuery.isFetching} loadingLabel={t("Retrying…")}
            onClick={() => void detailQuery.refetch()}>{t("Retry fixture statistics")}</Button>
        ) : null}
        {!detailReady ? null : fixturesBlock == null ? (
          <p className="status-copy">{t("Fixture statistics are unavailable.")}</p>
        ) : fixtureRows.length === 0 ? (
          <p className="status-copy">{t("No LaLiga fixture stats available.")}</p>
        ) : (
          <PlayerFormHistory rows={fixtureRows} />
        )}
      </section>

      <section className="player-detail-panel player-detail-section player-market-value-section" aria-labelledby="player-market-title"
        aria-busy={updatingPreviousDetail || undefined}>
        <h2 className="player-section-title" id="player-market-title" tabIndex={-1}>{t("Market value")}</h2>
        <div className="player-detail-market-presets" role="group" aria-label={t("Market value period")}>
          {MARKET_PRESETS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={!marketUseCustomRange && marketPreset === value}
              onClick={() => {
                setChangedSection("market");
                setMarketUseCustomRange(false);
                setMarketPreset(value);
              }}
            >
              {value === "season" ? t("Season") : t(value)}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={marketUseCustomRange}
            onClick={() => {
              setDateEditorOpen(true);
            }}
          >
            {t("Custom")}</button>
        </div>
        {dateEditorOpen ? <Suspense fallback={<PulseRing label={t("Loading calendar…")} />}><DateRangeDialog from={marketCustomFrom} to={marketCustomTo}
          onClose={() => setDateEditorOpen(false)} onApply={(from, to) => {
            setChangedSection("market"); setMarketCustomFrom(from); setMarketCustomTo(to);
            setMarketUseCustomRange(true); setDateEditorOpen(false);
          }} /></Suspense> : null}
        {changedSection !== "market" ? null : updatingPreviousDetail ? (
          <p className="player-detail-context" role="status">{t("Updating market history… Previous period shown below.")}</p>
        ) : updateFailed ? (
          <p className="player-detail-context" role="alert">{t("Update failed. Previous market period shown below.")}</p>
        ) : null}
        {detailReady && ((updateFailed && changedSection === "market") || (!detailQuery.isError && marketBlock == null)) ? (
          <Button variant="outline" loading={detailQuery.isFetching} loadingLabel={t("Retrying…")}
            onClick={() => void detailQuery.refetch()}>{t("Retry market history")}</Button>
        ) : null}
        {!detailReady ? null : marketBlock == null ? (
          <p className="status-copy">{t("Market data is unavailable.")}</p>
        ) : (
          <>
            <p className="player-detail-context player-detail-market-period">
              {t("Shown period: ")}{marketFrom && marketTo ? <>
                <time dateTime={marketFrom}>{readableDay(marketFrom)}</time> – <time dateTime={marketTo}>{readableDay(marketTo)}</time>
              </> : t("Unavailable")}
            </p>
            <dl className="player-detail-deltas">
              <div><dt>{t("Current market value")}</dt>
                <dd><strong>{currentValue != null ? formatEuro(currentValue) : t("Unavailable")}</strong></dd>
              </div>
              <div><dt>{t("Change in shown period")}</dt><dd>
              <span className={`player-detail-market-delta ${changeTone}`}>
                {deltaAbs != null && deltaAbs !== 0 ? (
                  <svg className={`player-detail-market-trend is-${deltaAbs > 0 ? "up" : "down"}`} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                    <path d={deltaAbs > 0 ? materialIconPaths.trending_up : materialIconPaths.trending_down} />
                  </svg>
                ) : null}
                {deltaAbs != null ? `${deltaAbs > 0 ? "+" : ""}${formatEuro(deltaAbs)}` : MISSING_STAT}
              </span>
              {" · "}
              <span className={`player-detail-market-delta ${changeTone}`}>
                {deltaRel != null && deltaRel !== 0 ? (
                  <svg className={`player-detail-market-trend is-${deltaRel > 0 ? "up" : "down"}`} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                    <path d={deltaRel > 0 ? materialIconPaths.trending_up : materialIconPaths.trending_down} />
                  </svg>
                ) : null}
                {(deltaRelPercent(deltaRel) ?? MISSING_STAT)}
              </span>
              </dd></div>
            </dl>
            {marketSeries.length === 0 ? <p className="status-copy">{t("No market history in this period. Choose a different period.")}</p> : <>
            <div className="player-detail-chart" role="group" aria-label={t("Market value history chart")}>
              <ResponsiveContainer width="100%" height={260}>
                <LineChart
                  data={marketSeries}
                  margin={{ top: 12, right: 16, left: 8, bottom: 20 }}
                >
                  <CartesianGrid
                    stroke="var(--fb-line)"
                    strokeDasharray="3 3"
                    vertical={false}
                    horizontal
                  />
                  <XAxis
                    dataKey="date"
                    tickFormatter={formatChartAxisDate}
                    minTickGap={28}
                    stroke="var(--fb-muted)"
                    tick={{ fill: "var(--fb-secondary)", fontSize: 12 }}
                  />
                  <YAxis
                    width={64}
                    domain={marketChartYDomain}
                    tickCount={5}
                    allowDecimals={false}
                    tickFormatter={(value) => formatMarketChartTick(value, marketChartYDomain[1] - marketChartYDomain[0])}
                    stroke="var(--fb-muted)"
                    tick={{ fill: "var(--fb-secondary)", fontSize: 12 }}
                  />
                  <Legend />
                  <Tooltip
                    contentStyle={{ background: "var(--fb-surface)", color: "var(--fb-secondary)", border: "1px solid var(--fb-line)", borderRadius: 0 }}
                    labelStyle={{ color: "var(--fb-secondary)" }}
                    labelFormatter={(label) => formatChartAxisDate(String(label ?? ""))}
                    formatter={(value, name) => [
                      formatEuro(Number(value)),
                      String(name),
                    ]}
                  />
                  <Line
                    type="monotone"
                    dataKey="trend"
                    name={t("Trend")}
                    stroke="var(--fb-muted)"
                    strokeDasharray="5 4"
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="value"
                    name={t("Value")}
                    stroke="#FF4B44"
                    strokeWidth={2.5}
                    dot={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <details className="player-market-history">
              <summary>{t("View daily market values")}</summary>
              <div className="player-detail-table-wrap" tabIndex={0} role="region" aria-label={t("Daily market values")}>
                <table className="player-detail-table">
                  <caption className="visually-hidden">{t("Market values for the shown period")}</caption>
                  <thead><tr><th scope="col">{t("Date")}</th><th scope="col">{t("Market value")}</th></tr></thead>
                  <tbody>{marketSeries.map((point, index) => <tr key={`${point.date}-${index}`}>
                    <th scope="row"><time dateTime={point.date}>{readableDay(point.date)}</time></th>
                    <td>{formatEuro(point.value)}</td>
                  </tr>)}</tbody>
                </table>
              </div>
            </details>
            </>}
          </>
        )}
      </section>

      {detailReady ? (
        <PlayerMatchesSection
          recent={recentBlock}
          upcoming={upcomingBlock}
          playerTeamName={teamName}
        />
      ) : null}


      {detailReady ? <PlayerFantasySection profile={profileBlock} /> : null}

      <MarketActionDialogs
        actions={marketActions}
        money={marketListing.money}
        squadMarketValue={marketListing.squadMarketValue}
      />
    </section>
  );
}

export function PlayerDetailPage() {
  const { playerId: rawId } = useParams<{ playerId: string }>();
  const masterId = parseMasterPlayerId(rawId ?? "");
  const { status, user } = useAuth();
  if (status !== "ready") return <GatePanel status={status} />;
  if (!masterId) {
    return <PlayerDetailUnavailable notFound invalidLink />;
  }
  return <PlayerDetailBody key={`${user?.userId ?? ""}:${masterId}`} masterId={masterId} />;
}
