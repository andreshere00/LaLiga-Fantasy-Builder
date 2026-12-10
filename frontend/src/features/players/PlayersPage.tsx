import { AutoMarketPanel } from "../autoMarket/AutoMarketPanel";
import { AutoMarketProvider } from "../autoMarket/AutoMarketProvider";
import { ScoutingPanel } from "../scouting/ScoutingPanel";
import { useScouting } from "../scouting/ScoutingProvider";
import { t, useTranslation } from "../../i18n";
import { ManagerIdentity } from "../shell/ManagerIdentity";
import { Menu } from "@base-ui/react/menu";
import { formatEuro } from "../../api/format";
import { leagueId } from "../../api/mappers";
import { Help } from "../../components/ui/Help";
import shieldRedIcon from "../../assets/button_shield_red.svg";
import { useQueries } from "@tanstack/react-query";
import { NumberPagination } from "../../components/ui/NumberPagination";
import { useCallback, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ClubLink, ManagerLink, PlayerLink } from "../../components/links/EntityLinks";

import { getJson, paths } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { useNow } from "../../hooks/useNow";
import { GatePanel } from "../gates/GatePanel";
import { SquadPlayerActions } from "../lineup/SquadPlayerActions";
import { useSquadSales } from "../lineup/useSquadSales";
import { useLeague } from "../lineup/LeagueProvider";
import { AvailabilityCell } from "../market/cells/AvailabilityCell";
import { BidCount } from "../market/cells/SellerCell";
import { FormCell } from "../market/cells/FormCell";
import { FsypCell } from "../market/cells/FsypCell";
import { PositionCell } from "../market/cells/PositionCell";
import { PositionFilterContext } from "../market/cells/positionFilter";
import { ValueCell } from "../market/cells/ValueCell";
import { ReleaseClauseDetail } from "../market/cells/ReleaseClauseDetail";
import { protectionDescription } from "../market/model/protection";
import { PlayerTile } from "../lineup/PlayerTile";
import { MarketActionDialogs } from "../market/actions/MarketActionDialogs";
import { MarketActionMenu } from "../market/actions/MarketActionMenu";
import { useMarketActions } from "../market/actions/useMarketActions";
import type { MarketActionContext } from "../market/actions/marketActions";
import type { MarketRow } from "../market/model/row";
import {
  valueSeries,
  valueVariation,
  valueVariationPercent,
  type ValuePoint,
} from "../market/model/valueSeries";
import { RichRow } from "../../components/ui/RichRow";
import { useMarketBoard } from "../market/useMarketBoard";
import type { SquadCard } from "../../api/mappers";
import { MarketPlayerSearch } from "../market/MarketPlayerSearch";
import availableIcon from "../../assets/button_available.svg";
import { PlayerOutlookStrip } from "./PlayerOutlookStrip";
import { PlayerBookmarkButton } from "./PlayerBookmarkButton";
import { PlayerPortraitLink } from "./PlayerDetailsLink";
import { PlayersScreenLoading } from "./PlayerScreenLoading";
import {
  activePlayersFilterCount,
  applyPlayersFilters,
  ownerLabel,
  ownerOptions,
  PLAYERS_LEADERBOARD_SIZE,
  PLAYERS_PAGE_SIZE,
} from "./playersFilters";
import { playersColumnHeadings } from "./playersColumnHeadings";
import { PlayersAllFilters, PlayersListHead } from "./PlayersListHead";
import { MarketOffers } from "../market/offers/MarketOffers";
import { MarketOffersProvider } from "../market/offers/MarketOffersContext";

import type { PlayerRow } from "./model/playerRow";
import { matchingPlayerListing, playerClauseDetails } from "./model/playerMarketDetails";
import {
  createEmptyPlayersFilters,
  isPlayersLeaderboardView,
  clampPlayersPage,
  parsePlayersSearchParams,
  serializePlayersSearchParams,
  withPlayersFilters,
  withPlayersPage,
  type PlayersFilters,
} from "./playersSearchParams";
import { usePlayersBoard } from "./usePlayersBoard";
import "../../components/ui/RichList.css";
import "./PlayersPage.css";
import "../../components/ui/ComparisonList.css";


function PlayersListRow({
  row,
  favorite,
  favoritePending,
  marketRow,
  valueHistory,
  ownSquadCard,
  actionContext,
  actions,
  sales,
  onToggleFavorite,
}: {
  row: PlayerRow;
  favorite: boolean;
  favoritePending: boolean;
  marketRow: MarketRow | null;
  valueHistory: readonly ValuePoint[];
  ownSquadCard: SquadCard | null;
  actionContext: MarketActionContext;
  actions: ReturnType<typeof useMarketActions>;
  sales: ReturnType<typeof useSquadSales>;
  onToggleFavorite: () => void;
}) {
  useTranslation();
  const clause = playerClauseDetails(row, marketRow);
  const listingForActions = marketRow ? { ...marketRow, ...clause, isShielded: clause.isShielded === true } : null;
  const protection = protectionDescription(clause, actionContext.now);
  const nameClass = "market-name" + (protection ? " is-protected" : "");
  const formRow = {
    id: row.playerId,
    formRecent: row.formRecent,
    formRecentWeeks: row.formRecentWeeks,
    pendingFormWeek: row.pendingFormWeek,
  };
  const rowClass = favorite
    ? "players-row is-favorite"
    : "players-row";
  const ownerCell = row.ownedBy === "Free Agent" ? (
    <span className="players-free-agent">
      <img src={availableIcon} alt="" aria-hidden="true" />
      {t("Free Agent")}</span>
  ) : row.ownerTeamId ? (
    <ManagerLink className="players-owner-link" teamId={row.ownerTeamId}>
      <ManagerIdentity name={row.ownedBy} avatarUrl={row.ownerAvatarUrl} />
    </ManagerLink>
  ) : (
    ownerLabel(row.ownedBy)
  );
  const detailsOptions = row.positionId === 5 ? null : (
    <Menu.Root>
      <Menu.Trigger className="market-actions-trigger">{t("Options")}</Menu.Trigger>
      <Menu.Portal><Menu.Positioner align="end" sideOffset={4} className="fb-menu-positioner">
        <Menu.Popup className="fb-menu-popup">
          <Menu.Item className="market-actions-item" render={<Link
            to={"/players/" + encodeURIComponent(row.playerId)} state={{ returnTo: "/players" }} />}>
            {t("Player details")}</Menu.Item>
        </Menu.Popup>
      </Menu.Positioner></Menu.Portal>
    </Menu.Root>
  );
  return (
    <RichRow
      className={rowClass}
      role="row"
    >
      <div className="market-card" role="cell">
        {row.positionId === 5 ? null : <PlayerPortraitLink playerId={row.playerId} returnTo="/players" />}
        <PlayerTile
          name={row.name}
          captain={false}
          variant="squad"
          showName={false}
          photoUrl={row.photoUrl}
          photoFallbackUrls={row.photoFallbackUrl ? [row.photoFallbackUrl] : []}
          teamBadgeUrl={row.teamBadgeUrl}
          linkClub
        />
      </div>
      <span className="market-name-wrap" role="rowheader" data-column="player" data-label={t("Player")}>
        <span className="player-identity-layout">
          <PlayerBookmarkButton
            variant="quiet"
            disabled={favoritePending}
            pressed={favorite}
            playerName={row.name}
            onToggle={onToggleFavorite}
          />
          {row.positionId === 5 ? <span className={nameClass}>{row.name}</span> : (
            <PlayerLink className={nameClass + " players-name-link"} playerId={row.playerId} returnTo="/players">{row.name}</PlayerLink>
          )}
          <span className="player-status-indicators">
            {protection ? <Help content={protection} className="market-clause-flag">
              <img className="market-clause-flag-icon" src={shieldRedIcon} alt={protection} />
            </Help> : null}
          </span>
        </span>
        {row.positionId !== 5 ? <PlayerOutlookStrip playerId={row.playerId} /> : null}
      </span>
      <span className="market-cell players-team-cell" role="cell" data-column="team" data-label={t("Team")}>{row.teamName ? <ClubLink badgeUrl={row.teamBadgeUrl} name={row.teamName}>{row.teamName}</ClubLink> : "—"}</span>
      <span className="market-cell" role="cell" data-column="position" data-label={t("Position")}>
        <PositionCell positionId={row.positionId} />
      </span>
      <span className="market-cell market-fsyp-cell" role="cell" data-column="fsyp" data-label={t("FSYP")}>
        <FsypCell
          labelAverage
          points={row.points}
          averagePoints={row.averagePoints}
          formRecent={row.formRecent}
        />
      </span>
      <span className="market-cell market-form" role="cell" data-column="form" data-label={t("Form")}>
        <FormCell row={formRow} windowSize={5} />
      </span>
      <span className="market-cell market-value players-value-cell" role="cell" data-column="marketValue" data-label={t("Market value")}>
        <ValueCell
          marketValue={row.marketValue}
          variation={valueVariation(valueHistory)}
          variationPercent={valueVariationPercent(valueHistory)}
          valueHistory={valueHistory}
        />
        <span className="players-value-details">
          {marketRow?.myBid ? <span className="market-bid-value">
            {t("Your bid: ")}{formatEuro(marketRow.myBid.money)}
          </span> : null}
          <ReleaseClauseDetail row={clause} now={actionContext.now} />
        </span>
      </span>
      <span className="market-cell market-cell-availability" role="cell" data-column="availability" data-label={t("Availability")}>
        <AvailabilityCell availability={row.availability} />
      </span>
      <span className="market-cell players-owner-cell" role="cell" data-column="owner" data-label={t("Owned by")} title={ownerLabel(row.ownedBy)}>
        {ownerCell}
      </span>
      <span className="market-cell players-actions-cell" role="cell" data-column="actions" data-label={t("Actions")}>
        <span className="players-action-controls">
          {ownSquadCard ? (
            <SquadPlayerActions
              player={ownSquadCard}
              sales={sales}
              triggerText={t("Options")}
              detailsReturnTo="/players"
            >
              <span className="players-squad-actions-target" aria-hidden="true" />
            </SquadPlayerActions>
          ) : listingForActions ? (
            <MarketActionMenu
              row={listingForActions}
              context={actionContext}
              actions={actions}
              detailsPlayer={row.positionId === 5 ? undefined : { id: row.playerId, name: row.name }}
              detailsReturnTo="/players"
            />
          ) : (
            detailsOptions
          )}
        </span>
        {marketRow ? <BidCount count={marketRow.numberOfBids} /> : null}
      </span>
    </RichRow>
  );
}

function PlayersList() {
  const { selected } = useLeague();
  return <MarketOffersProvider key={selected ? leagueId(selected) : ""}>
    <PlayersListContent />
  </MarketOffersProvider>;
}

function PlayersListContent() {
  useTranslation();
  const board = usePlayersBoard();
  const marketBoard = useMarketBoard();
  const actions = useMarketActions();
  const sales = useSquadSales();
  const now = useNow();
  const { accessToken } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlState = useMemo(
    () => parsePlayersSearchParams(searchParams),
    [searchParams],
  );
  const scouting = useScouting();
  const favorites = scouting.favorites;

  const filtered = useMemo(
    () => applyPlayersFilters(board.rows, urlState.filters),
    [board.rows, urlState.filters],
  );

  const leaderboard = isPlayersLeaderboardView(urlState.filters);
  const totalPages = leaderboard
    ? 1
    : Math.max(1, Math.ceil(filtered.length / PLAYERS_PAGE_SIZE));
  const currentPage = leaderboard ? 1 : clampPlayersPage(urlState.page, totalPages);
  const visibleRows = useMemo(() => {
    if (leaderboard) return filtered.slice(0, PLAYERS_LEADERBOARD_SIZE);
    const start = (currentPage - 1) * PLAYERS_PAGE_SIZE;
    return filtered.slice(start, start + PLAYERS_PAGE_SIZE);
  }, [currentPage, filtered, leaderboard]);
  const valueHistories = useQueries({
    queries: visibleRows.map((row) => ({
      queryKey: ["players", "market-value", row.playerId],
      enabled: accessToken != null,
      staleTime: 5 * 60_000,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        getJson(paths.playerMarketValue(row.playerId), accessToken ?? "", { signal }),
    })),
  });
  const valueHistoryByPlayer = new Map(
    visibleRows.map((row, index) => [
      row.playerId,
      valueSeries(valueHistories[index]?.data),
    ]),
  );
  const filterCount = activePlayersFilterCount(urlState.filters);
  const columnHeadings = playersColumnHeadings(urlState.filters);
  const owners = useMemo(() => ownerOptions(board.rows), [board.rows]);
  const teams = useMemo(
    () => [...new Set(board.rows.map((row) => row.teamName).filter((name): name is string => name != null))]
      .sort((left, right) => left.localeCompare(right, "es")),
    [board.rows],
  );
  const marketRowsByPlayer = useMemo(() => {
    const rows = new Map<string, MarketRow>();
    for (const marketRow of marketBoard.rows) {
      if (marketRow.playerId && !rows.has(marketRow.playerId)) {
        rows.set(marketRow.playerId, marketRow);
      }
    }
    return rows;
  }, [marketBoard.rows]);
  const ownSquadByPlayer = useMemo(
    () =>
      new Map(
        marketBoard.ownSquadCards
          .filter((player) => player.masterPlayerId != null)
          .map((player) => [player.masterPlayerId as string, player]),
      ),
    [marketBoard.ownSquadCards],
  );
  const actionContext: MarketActionContext = {
    money: marketBoard.money,
    now,
    callerTeamId: marketBoard.callerTeamId,
    squadPlayerCount: marketBoard.squadPlayerCount,
    activeBidCount: marketBoard.activeBidCount,
    squadMarketValue: marketBoard.squadMarketValue,
  };
  const dialogOpen = actions.confirmationOpen;

  const setFilters = useCallback(
    (patch: Partial<PlayersFilters>) => {
      setSearchParams(withPlayersFilters(searchParams, patch), { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const positionFilter = useMemo(() => ({
    selected: urlState.filters.positions,
    onFilter: (positions: ReadonlySet<number>) => setFilters({ positions }),
  }), [urlState.filters.positions, setFilters]);

  const clearFilters = () => {
    setSearchParams(serializePlayersSearchParams({ filters: createEmptyPlayersFilters(), page: null }), {
      replace: true,
    });
  };

  const toggleFavorite = (playerId: string) => {
    scouting.toggle(playerId);
  };

  if (board.isLoading) return <PlayersScreenLoading />;
  if (board.noLeague) return <p className="status-copy">{t("No leagues found for this account.")}</p>;
  if (board.hasError) {
    return (
      <p className="status-copy" role="alert">
        {t("The player catalog could not be loaded.")}</p>
    );
  }

  return (
    <AutoMarketProvider money={marketBoard.money} squadMarketValue={marketBoard.squadMarketValue}>
      <div className="market-toolbar scouting-toolbar players-toolbar">
        <h1>{t("Players")}</h1>
        <ScoutingPanel />
        <AutoMarketPanel squad={marketBoard.ownSquadCards} />
      </div>
      <MarketOffers showTrigger={false} cards={marketBoard.ownSquadCards}
        squadAvailable={marketBoard.ownSquadAvailable} />
      <div className="market-filter-row">
        <MarketPlayerSearch
          value={urlState.filters.query}
          onChange={(query) => setFilters({ query })}
          activeFilterCount={filterCount}
          onClearFilters={clearFilters}
          label={t("Search players")}
          placeholder={t("Name, team or owner")}
          inputId="players-search"
          suggestions={board.rows.map((row) => row.name)}
          filters={<PlayersAllFilters headings={columnHeadings} filters={urlState.filters} owners={owners}
            teams={teams} names={board.rows.map((row) => row.name)} onFiltersChange={(patch) => setFilters(patch)} />}
        />
      </div>
      <div className="market-results-summary">
        <p role="status">{t("{{0}} of {{1}} players", { 0: visibleRows.length, 1: filtered.length })}{leaderboard ? t(" · Top by points") : ""}{filterCount > 0 ? t(" · Filters active") : ""}</p>
      </div>
      {board.isDegraded ? (
        <p className="market-notice status-copy" role="status">
          {t("Some league data could not be loaded. Ownership and form may be incomplete.")}</p>
      ) : null}
      {actions.message && !dialogOpen ? (
        <p className="status-copy" role="alert">
          {t(actions.message)}
        </p>
      ) : null}
      {visibleRows.length === 0 ? (
        <p className="status-copy">{t("No players match your filters.")}</p>
      ) : (
        <>
          <PositionFilterContext.Provider value={positionFilter}>
          <ul className="market-list players-list" role="table" aria-label={t("Players")}>
            <PlayersListHead
              headings={columnHeadings}
              filters={urlState.filters}
              owners={owners}
              teams={teams}
              names={board.rows.map((row) => row.name)}
              onFiltersChange={(patch) => setFilters(patch)}
            />
            {visibleRows.map((row) => (
              <PlayersListRow
                key={row.playerId}
                row={row}
                favorite={favorites.has(row.playerId)}
                favoritePending={scouting.pending}
                marketRow={matchingPlayerListing(row, marketRowsByPlayer.get(row.playerId) ?? null)}
                valueHistory={valueHistoryByPlayer.get(row.playerId) ?? []}
                ownSquadCard={ownSquadByPlayer.get(row.playerId) ?? null}
                actionContext={actionContext}
                actions={actions}
                sales={sales}
                onToggleFavorite={() => toggleFavorite(row.playerId)}
              />
            ))}
          </ul>
          </PositionFilterContext.Provider>
        </>
      )}
      {!leaderboard && filtered.length > PLAYERS_PAGE_SIZE ? (
        <NumberPagination page={currentPage} totalPages={totalPages}
          label={t("Players pages")} showArrows onPageChange={(page) =>
            setSearchParams(withPlayersPage(searchParams, page), { replace: true })} />
      ) : null}
      <MarketActionDialogs
        actions={actions}
        money={marketBoard.money}
        squadMarketValue={marketBoard.squadMarketValue}
      />
    </AutoMarketProvider>
  );
}

export function PlayersPage() {
  const { status } = useAuth();
  if (status !== "ready") return <GatePanel status={status} />;
  return (
    <section className="market-page players-page comparison-page">
      <PlayersList />
    </section>
  );
}
