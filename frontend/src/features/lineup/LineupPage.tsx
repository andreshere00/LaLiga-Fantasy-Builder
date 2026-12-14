import { t, useTranslation } from "../../i18n";
import { Help } from "../../components/ui/Help";
import { Select } from "@base-ui/react/select";
import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useSearchParams } from "react-router-dom";

import { scoreWeekLabel } from "../../api/mappers";
import { SearchIcon, WarningIcon } from "../shell/icons";
import builderIconUrl from "../../assets/icon_ai_sparkles_white.svg";
import saveCartridgeIconUrl from "../../assets/save_cartridge.svg";
import { PlayersRankingPanel } from "./PlayersRankingPanel";
import { LaligaStandingsPanel } from "./LaligaStandingsPanel";
import { FixtureMatchesPanel } from "./FixtureMatchesPanel";
import { PitchMarkings } from "./PitchMarkings";
import { PulseRing } from "../../components/ui/PulseRing";
import { Skeleton } from "../../components/ui/Skeleton";
import originalFixtureBlackUrl from "../../assets/button_original_fixture_black.svg";
import originalFixtureWhiteUrl from "../../assets/button_original_fixture_white.svg";
import originalFixtureGrayUrl from "../../assets/button_original_fixture_gray.svg";
import { pitchRowGapFraction, pitchRows } from "./pitchLayout";
import { SQUAD_PICKER_EMPTY_MESSAGE } from "./playerTileCopy";
import { squadCountLabel, squadPageForPlayer, squadPageSlice, useSquadPageSize } from "./squadPanel";
import { SquadFilterDialog } from "./SquadFilterDialog";
import { activeSquadFilterChips } from "./squadFilterSummary";
import { playerFormPresentation } from "../players/playerForm";
import type { SquadPlayerStats } from "./useSquadStats";
import {
  activeSquadFilterCount,
  applySquadFilters,
  clearSquadFilter,
  cloneSquadFilters,
  createEmptySquadFilters,
  type SquadFilterPlayer,
  type SquadFilters,
} from "./squadFilters";
import { CurrentFixtureTooltip } from "./CurrentFixtureTooltip";
import { OpponentLineupNotice } from "./OpponentLineupNotice";
import { PlayedFixtureNotice } from "./PlayedFixtureNotice";
import { PlayerTile } from "./PlayerTile";
import {
  daznPointsForMatchweek,
  withDaznScoreLine,
  type FixtureScoreLine,
} from "./fixtureScoreLines";
import { usePitchFixtureStats } from "./usePitchFixtureStats";
import { roleFromPositionId, unfilledLineupRoles } from "./lineupDraft";
import { SquadPlayerActions } from "./SquadPlayerActions";
import { PremiumBadge } from "../../components/ui/PremiumBadge";
import { PremiumMark } from "../../components/ui/PremiumMark";
import { LineupMarketOptions } from "./LineupMarketOptions";
import { TeamValueBox } from "./TeamValueBox";
import { useLineupBoard } from "./useLineupBoard";
import { useSquadSales } from "./useSquadSales";
import { useSquadStats } from "./useSquadStats";
import { LineupBuilderDialog } from "./LineupBuilderDialog";
import { DiscardDraftDialog, type DraftRestoreSource } from "./DiscardDraftDialog";
import { MarketOffers } from "../market/offers/MarketOffers";
import { MarketOffersProvider } from "../market/offers/MarketOffersContext";
import { useOwnSquadOffers } from "../market/offers/useOwnSquadOffers";
import "./LineupPage.css";
import { SectionMenu, type SectionMenuItem } from "../../components/ui/SectionMenu";
import { materialIconPaths } from "../../assets/material-icons/paths";

const sectionIcon = (path: string) => <svg viewBox="0 0 24 24" focusable="false"><path d={path} /></svg>;

/** Page sections in phone reading order; the menu jumps to each one. */
const LINEUP_SECTIONS: readonly SectionMenuItem[] = [
  { id: "lineup-board", label: "Lineup", icon: sectionIcon(materialIconPaths.account_circle) },
  { id: "lineup-squad", label: "Squad", icon: sectionIcon(materialIconPaths.groups) },
  { id: "lineup-ranking", label: "Players Ranking", icon: sectionIcon(materialIconPaths.bar_chart) },
  { id: "lineup-fixtures", label: "Fixtures", icon: sectionIcon(materialIconPaths.event) },
  { id: "lineup-standings", label: "Standings", icon: sectionIcon(materialIconPaths.assignment) },
];

const RECOMMEND_COPY = "Lineup builder";

/** Swap layout tokens via data-layout-profile; see lineup-layout.css. */
const LINEUP_LAYOUT_PROFILE = "desktop-16-9";

function scorePointsLabel(weekLoading: boolean, points: number | null): string {
  if (weekLoading) return "…";
  if (points == null) return "—";
  return String(points);
}

function squadFilterPlayer(
  card: { id: string; positionId: number | null; totalPoints?: number | null },
  stats: SquadPlayerStats | undefined,
): SquadFilterPlayer {
  return {
    id: card.id,
    positionId: card.positionId,
    points: stats?.totalPoints ?? card.totalPoints ?? null,
    club: stats?.club ?? null,
    starterProbability: stats?.outlook?.starterProbability ?? null,
    form: playerFormPresentation(stats?.outlook?.rating)?.label ?? null,
    availability: stats?.availability ?? null,
  };
}

export function LineupPage() {
  return <MarketOffersProvider><LineupPageContent /></MarketOffersProvider>;
}

function LineupPageContent() {
  useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const focusPlayer = searchParams.get("focusPlayer");
  const board = useLineupBoard({ initialTeamId: searchParams.get("team") });
  const squadOffers = useOwnSquadOffers();
  const squadSales = useSquadSales();
  const squadStats = useSquadStats(board.squad);
  const pitchMasterIds = useMemo(() => {
    if (!board.fixtureScoresVisible) return [];
    const ids: string[] = [];
    for (const group of board.groups) {
      for (const player of group.players) {
        if (player.isEmpty || !player.masterPlayerId) continue;
        ids.push(player.masterPlayerId);
      }
    }
    return ids;
  }, [board.fixtureScoresVisible, board.groups]);
  const pitchFixtures = usePitchFixtureStats(pitchMasterIds, board.fixtureScoresVisible);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<DraftRestoreSource | null>(null);
  const [swapCandidate, setSwapCandidate] = useState<{
    playerId: string;
    positionId: number | null;
    name: string;
    teamId: string | null;
    week: number;
  } | null>(null);
  const activeSwap = board.editable && swapCandidate?.teamId === board.selectedTeamId &&
    swapCandidate.week === board.week ? swapCandidate : null;
  const restoreDraft = (source: DraftRestoreSource) => {
    setSwapCandidate(null);
    if (source === "original") board.restoreOriginalLineup();
    else board.restoreLastSavedLineup();
  };
  // Loading another lineup replaces unsaved edits, so ask first when there are any.
  const requestRestore = (source: DraftRestoreSource) => {
    if (board.draftDirty) setPendingRestore(source);
    else restoreDraft(source);
  };

  const [squadFilters, setSquadFilters] = useState<SquadFilters>(createEmptySquadFilters);
  const [filterOpen, setFilterOpen] = useState(false);
  const [filteredPage, setFilteredPage] = useState(0);
  const filterButton = useRef<HTMLButtonElement>(null);
  const picking = board.pitchSelection != null;
  const squadSource = picking ? board.squadPicker : board.squad;
  const filterRows = useMemo(() => squadSource.map((card) => squadFilterPlayer(
    card, squadStats.stats.get(card.masterPlayerId ?? ""),
  )), [squadSource, squadStats.stats]);
  const visibleSquad = useMemo(() => {
    const allowed = new Set(applySquadFilters(filterRows, squadFilters, squadStats.isLoading)
      .map((row) => row.id));
    return squadSource.filter((card) => allowed.has(card.id));
  }, [filterRows, squadFilters, squadSource, squadStats.isLoading]);
  const squadPageSize = useSquadPageSize();
  const squadPageData = squadPageSlice(visibleSquad, filteredPage, squadPageSize);
  const filterCount = activeSquadFilterCount(squadFilters);
  useEffect(() => { setFilteredPage(0); }, [board.selectedTeamId, picking, squadFilters]);
  // A focus link pages to the player once and focuses the card once, then drops the param so
  // later renders and manual paging are left alone.
  const pagedFocus = useRef<string | null>(null);
  const focusedPlayer = useRef<string | null>(null);
  useEffect(() => {
    if (!focusPlayer || pagedFocus.current === focusPlayer) return;
    const page = squadPageForPlayer(
      visibleSquad.map((card) => card.masterPlayerId),
      focusPlayer,
      squadPageSize,
    );
    if (page == null) return;
    pagedFocus.current = focusPlayer;
    setFilteredPage(page);
  }, [focusPlayer, visibleSquad, squadPageSize]);
  useEffect(() => {
    if (!focusPlayer || pagedFocus.current !== focusPlayer) return;
    if (focusedPlayer.current === focusPlayer) return;
    const node = document.getElementById(`squad-player-${focusPlayer}`);
    if (!(node instanceof HTMLElement)) return;
    focusedPlayer.current = focusPlayer;
    if (typeof node.scrollIntoView === "function") node.scrollIntoView({ block: "nearest" });
    const button = node.querySelector("button");
    if (button instanceof HTMLButtonElement) button.focus();
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.delete("focusPlayer");
      return next;
    }, { replace: true });
  }, [focusPlayer, squadPageData.pageItems, setSearchParams]);
  useEffect(() => {
    setSquadFilters((current) => (
      activeSquadFilterCount(current) === 0 ? current : createEmptySquadFilters()
    ));
    setFilterOpen(false);
  }, [board.selectedTeamId]);
  useEffect(() => {
    if (filteredPage > squadPageData.pageCount - 1) {
      setFilteredPage(Math.max(0, squadPageData.pageCount - 1));
    }
  }, [filteredPage, squadPageData.pageCount]);
  const unfilledRoles = unfilledLineupRoles(board.editable ? board.groups : []);
  const startingIds = new Set(board.groups.flatMap((group) => group.players
    .filter((player) => player.isEmpty !== true).map((player) => player.id)));
  const currentFixtureTooltip = board.unplayedFixtureScoreTooltip;

  const { pitchSelection, selectPitchPlayer } = board;
  useEffect(() => {
    if (!pitchSelection) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        selectPitchPlayer(pitchSelection.role, pitchSelection.playerId);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pitchSelection, selectPitchPlayer]);

  if (board.isLoading) {
    return (
      <section className="lineup-page" data-layout-profile={LINEUP_LAYOUT_PROFILE}>
        {/* Holds the controls, pitch and squad areas so content lands without a jump. */}
        <div className="lineup-loading" role="status" aria-busy="true">
          <span className="visually-hidden">{t("Loading lineup…")}</span>
          <Skeleton className="lineup-loading-controls" />
          <Skeleton className="lineup-loading-pitch" />
          <Skeleton className="lineup-loading-squad" />
        </div>
      </section>
    );
  }

  if (board.emptyLeague) {
    return (
      <section className="lineup-page" data-layout-profile={LINEUP_LAYOUT_PROFILE}>
        <p className="status-copy">{t("No leagues found for this account.")}</p>
      </section>
    );
  }

  // Keep an explained disabled Save focusable so its reason is reachable by keyboard and touch.
  const saveReason = board.saveMissingPositions != null
    ? t(board.saveMissingPositions === 1
      ? "Fill 1 more position to save" : "Fill {{0}} more positions to save",
    { 0: board.saveMissingPositions })
    : board.saveNoChangesTooltip ? t(board.saveNoChangesTooltip) : null;
  const saveExplained = saveReason != null && board.saveDisabled && !board.savePending;

  return (
    <section className="lineup-page" data-layout-profile={LINEUP_LAYOUT_PROFILE}>
      <MarketOffers showTrigger={false} cards={squadOffers.cards}
        squadAvailable={squadOffers.squadAvailable} />
      <SectionMenu label="Lineup sections" sections={LINEUP_SECTIONS} />
      {board.errorMessage ? (
        <p className="status-copy" role="alert">
          {t(board.errorMessage)}
        </p>
      ) : null}
      <div className="board">
        <div id="lineup-board" className="board-controls-bar side-panel">
          <h1 className="board-controls-title">
            {board.titleName ? t("{{0}}’s lineup", { 0: board.titleName }) : t("Your lineup")}
          </h1>
          <div className="board-controls">
            <div className="controls-zone controls-zone-start">
            <div className="control-block">
              <span className="field-label">{t("Fixture")}</span>
              <CurrentFixtureTooltip message={currentFixtureTooltip}>
                <div className="pager current-fixture-pager">
                  <button
                    type="button"
                    aria-label={t("Previous fixture")}
                    disabled={board.week <= 1}
                    onClick={() => board.goToWeek(board.week - 1)}
                  >
                    ‹
                  </button>
                  <span>{board.week}</span>
                  <button
                    type="button"
                    aria-label={t("Next fixture")}
                    disabled={board.week >= board.maxWeek}
                    onClick={() => board.goToWeek(board.week + 1)}
                  >
                    ›
                  </button>
                </div>
              </CurrentFixtureTooltip>
            </div>
            <div className="control-block" aria-live="polite">
              <span className="field-label">{t("Score")}</span>
              <CurrentFixtureTooltip message={currentFixtureTooltip}>
                <div className="score-pill">
                  <span className="score-week">{scoreWeekLabel(board.week)}</span>
                  <span className="score-points">
                    {scorePointsLabel(board.weekLoading, board.scorePoints)}
                  </span>
                </div>
              </CurrentFixtureTooltip>
            </div>
            </div>
            <div className="controls-zone controls-zone-center">
            <div className="control-block formation-field">
              <span className="field-label">{t("Formation")}</span>
              {board.editable ? (
                <Select.Root items={board.formationOptions} value={board.formationCode}
                  disabled={board.formationLocked}
                  onValueChange={(value) => { if (value) board.setFormationCode(value); }}>
                  <Select.Trigger className="fb-select-trigger lineup-formation-trigger" aria-label={t("Formation")}>
                    <Select.Value />
                    <Select.Icon className="lineup-formation-icon" aria-hidden="true">
                      <svg viewBox="0 0 18 18">
                        <path d="m4 7 5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.5" />
                      </svg>
                    </Select.Icon>
                  </Select.Trigger>
                  <Select.Portal>
                    <Select.Positioner sideOffset={4} className="fb-select-positioner">
                      <Select.Popup className="fb-selection-popup">
                        <Select.List>
                          {board.formationOptions.filter((option) => !option.premium).map((option) => (
                            <Select.Item key={option.value} value={option.value} className="fb-item">
                              <Select.ItemText>{t(option.label)}</Select.ItemText>
                              <Select.ItemIndicator aria-hidden="true">←</Select.ItemIndicator>
                            </Select.Item>
                          ))}
                          {board.formationOptions.some((option) => option.premium) ? (
                            <Select.Group>
                              <Select.GroupLabel className="fb-premium-group-label">
                                <PremiumMark decorative /> {t("Premium formations")}
                              </Select.GroupLabel>
                              {board.formationOptions.filter((option) => option.premium).map((option) => (
                                <Select.Item key={option.value} value={option.value} className="fb-item fb-premium-item">
                                  <Select.ItemText>{t(option.label)}</Select.ItemText>
                                  <PremiumBadge />
                                  <Select.ItemIndicator aria-hidden="true">←</Select.ItemIndicator>
                                </Select.Item>
                              ))}
                            </Select.Group>
                          ) : null}
                        </Select.List>
                      </Select.Popup>
                    </Select.Positioner>
                  </Select.Portal>
                </Select.Root>
              ) : (
                <p className="formation-value">{board.formation}</p>
              )}
              {board.editable && board.formationLocked ? (
                <p className="fb-helper">{t("The matchday has started, so the formation is locked")}</p>
              ) : null}
              {board.lockCountdown ? (
                <p className="fb-helper">{t("Formation and captain lock in {{0}}", { 0: board.lockCountdown })}</p>
              ) : null}
              {board.editable && board.formationBlockedReason ? (
                <p className="fb-helper fb-premium" role="status">
                  <PremiumMark decorative /> {t(board.formationBlockedReason)}
                </p>
              ) : null}
            </div>
            <div className="control-block recommend">
              <span className="field-label">{t("Assistant")}</span>
              <div className="quiet-control-shell">
                <button type="button" className="recommend-button" onClick={() => setBuilderOpen(true)}>
                  <span className="recommend-button-text">{t(RECOMMEND_COPY)}</span>
                  <img
                    className="recommend-button-icon"
                    src={builderIconUrl}
                    alt=""
                    aria-hidden="true"
                  />
                </button>
              </div>
            </div>
            <div className="control-block save-lineup">
              <Help content={saveReason}
                trigger={<div className="accent-control-shell save-lineup-shell" />}>
                <button
                  type="button"
                  className="save-lineup-button"
                  aria-busy={board.savePending || undefined}
                  disabled={board.saveDisabled && !saveExplained}
                  aria-disabled={saveExplained ? true : undefined}
                  onClick={() => {
                    if (saveExplained) return;
                    board.saveLineup();
                  }}
                >
                  <span className="save-lineup-button-text">
                    {board.savePending ? t("Saving…") : t("Save")}
                  </span>
                  <img
                    className="save-lineup-button-icon"
                    src={saveCartridgeIconUrl}
                    alt=""
                    aria-hidden="true"
                  />
                </button>
              </Help>
            </div>
            </div>
            <div className="controls-zone controls-zone-end">
            <div className="control-block team-value">
              <TeamValueBox
                evolution={board.teamValueEvolution}
                historyLoading={board.teamValueHistoryLoading}
                onRequestHistory={board.requestTeamValueHistory}
              />
            </div>
            </div>
          </div>
        </div>

        <div id="lineup-ranking" className="column column-players">
          <PlayersRankingPanel
            ranking={board.ranking}
            selectedTeamId={board.selectedTeamId}
            onSelectTeam={board.selectTeam}
            fixtureWeek={board.fixtureWeek}
            lastFixturePoints={board.lastFixturePoints}
            lastFixtureUnavailable={board.lastFixtureUnavailable}
          />
        </div>

        <div className="column column-pitch">
          <div className="pitch">
            <PitchMarkings />
            {board.ownSquad && !board.isPastFixture ? (
              <div className="pitch-lineup-load-controls">
                <details className="pitch-lineup-load-menu">
                  <summary
                    className="pitch-original-lineup-button pitch-lineup-load-trigger"
                    aria-label={t("Load previous lineups")}
                  >
                    <span className="pitch-original-lineup-icons" aria-hidden="true">
                      <img className="pitch-original-lineup-icon is-default" src={originalFixtureBlackUrl} alt="" />
                      <img className="pitch-original-lineup-icon is-hover" src={originalFixtureWhiteUrl} alt="" />
                    </span>
                  </summary>
                  <div className="pitch-lineup-load-options">
                    <Help content={board.originalLineupMessage ? t(board.originalLineupMessage) : null}
                      trigger={<span className="pitch-scoring-lineup-control" />}>
                      <button
                        type="button"
                        className="pitch-original-lineup-button is-primary"
                        disabled={!board.originalLineupAvailable || board.savePending}
                        onClick={(event) => {
                          event.currentTarget.closest("details")?.removeAttribute("open");
                          requestRestore("original");
                        }}
                      >
                        <span className="pitch-original-lineup-icons" aria-hidden="true">
                          <img className="pitch-original-lineup-icon is-default" src={originalFixtureBlackUrl} alt="" />
                          <img className="pitch-original-lineup-icon is-hover" src={originalFixtureWhiteUrl} alt="" />
                          <img className="pitch-original-lineup-icon is-disabled" src={originalFixtureGrayUrl} alt="" />
                        </span>
                        <span>{t("Load original lineup for {{0}}", { 0: scoreWeekLabel(board.week) })}</span>
                      </button>
                    </Help>
                    <button
                      type="button"
                      className="pitch-original-lineup-button"
                      disabled={!board.lastSavedLineupAvailable || board.savePending}
                      onClick={(event) => {
                        event.currentTarget.closest("details")?.removeAttribute("open");
                        requestRestore("saved");
                      }}
                    >
                      <span className="pitch-original-lineup-icons" aria-hidden="true">
                        <img className="pitch-original-lineup-icon is-default" src={originalFixtureBlackUrl} alt="" />
                        <img className="pitch-original-lineup-icon is-hover" src={originalFixtureWhiteUrl} alt="" />
                        <img className="pitch-original-lineup-icon is-disabled" src={originalFixtureGrayUrl} alt="" />
                      </span>
                      <span>{t("Load last saved lineup")}</span>
                    </button>
                  </div>
                </details>
              </div>
            ) : null}
            {board.opponentLineupLocked ? (
              <button
                type="button"
                className="pitch-opponent-lock"
                aria-label={(board.opponentLineupUnavailableMessage ?? t("Lineup unavailable"))}
                onClick={() => board.openOpponentLineupNotice()}
              >
                <span className="pitch-opponent-lock-label">{t("Lineup unavailable")}</span>
              </button>
            ) : null}
            {board.captainControl ? (
              <p className="pitch-note fb-premium" role="note">
                <PremiumMark decorative /> {t("C marks your captain, who scores double when they play minutes.")}
              </p>
            ) : null}
            {board.captainPrunedNotice ? (
              <p className="pitch-note" role="status">{t(board.captainPrunedNotice)}</p>
            ) : null}
            {board.captainNotice ? (
              <p className="pitch-note fb-premium" role="status">
                <PremiumMark decorative /> {t(board.captainNotice)}
              </p>
            ) : null}
            {board.lineupLoading ? <p className="pitch-note">{t("Loading lineup…")}</p> : null}
            {board.lineupMessage ? (
              <p className="pitch-note" role="alert">
                {t(board.lineupMessage)}
              </p>
            ) : null}
            {board.pitchEmpty ? <p className="pitch-note">{t("Lineup unavailable")}</p> : null}
            {activeSwap ? (
              <div className="lineup-swap-notice" role="status">
                {t("Select a player on the pitch in the same position to swap with ")}{activeSwap.name}.
                <button type="button" className="squad-sale-secondary" onClick={() => setSwapCandidate(null)}>{t("Cancel")}</button>
              </div>
            ) : null}
            <Fragment key={`${board.selectedTeamId}-${board.week}`}>
            <div className="pitch-rows">
              {board.groups.map((group) => {
                const rows = pitchRows(group.players, group.role);
                if (rows.length === 0) return null;
                return (
                  <div key={group.role} className={`pitch-line pitch-line-${group.role}`}>
                    {rows.map((row, rowIndex) => {
                      const gapFraction = pitchRowGapFraction(row.length);
                      return (
                        <div
                          key={`${group.role}-${rowIndex}`}
                          className="pitch-row"
                          style={
                            {
                              "--pitch-row-gap": `${gapFraction * 100}cqw`,
                            } as CSSProperties
                          }
                        >
                          {row.map((player) => {
                            const selected =
                              board.pitchSelection?.playerId === player.id &&
                              board.pitchSelection.role === group.role;
                            const empty = player.isEmpty === true;
                            const squadPlayer = board.squad.find((card) => card.id === player.id) ?? {
                              id: player.id,
                              masterPlayerId: player.masterPlayerId,
                              name: player.name,
                              captain: player.id === board.captainId,
                              positionId: { goalkeeper: 1, defender: 2, midfield: 3, striker: 4 }[group.role],
                              photoUrl: player.photoUrl ?? null,
                              teamBadgeUrl: player.teamBadgeUrl ?? null,
                              marketValue: null,
                              onMarket: false,
                              listingId: null,
                              salePrice: null,
                            };
                            const fixtureHighlight = board.fixtureHighlightsVisible && !empty
                              ? board.fixtureHighlightByMasterId.get(player.masterPlayerId ?? "")
                              : null;
                            const rosterLines = board.fixtureScoresVisible && !empty
                              ? board.fixtureScoreLinesByMasterId.get(
                                player.masterPlayerId ?? "",
                              ) ?? []
                              : null;
                            const fixturePayload = player.masterPlayerId
                              ? pitchFixtures.get(player.masterPlayerId)
                              : undefined;
                            const fixtureScoreLines: readonly FixtureScoreLine[] | null =
                              rosterLines == null
                                ? null
                                : withDaznScoreLine(
                                  rosterLines,
                                  fixturePayload
                                    ? daznPointsForMatchweek(fixturePayload, board.week)
                                    : null,
                                );
                            const tile = (onSelect: () => void) => (
                              <PlayerTile
                                name={player.name}
                                captain={!empty && player.id === board.captainId}
                                captainPremium={board.captainControl != null}
                                variant="pitch"
                                empty={empty}
                                photoUrl={player.photoUrl}
                                teamBadgeUrl={player.teamBadgeUrl}
                                fixturePoints={board.fixtureScoresVisible && !empty ? player.fixturePoints : null}
                                fixtureWeek={board.week}
                                fixtureHighlight={fixtureHighlight}
                                fixtureScoreLines={fixtureScoreLines}
                                unplayedFixture={
                                  board.week === board.maxWeek
                                  && player.fixturePoints === 0
                                  && (fixtureScoreLines == null || fixtureScoreLines.length === 0)
                                }
                                positionNeeded={empty && unfilledRoles.has(group.role)}
                                isMvp={board.fixtureScoresVisible && player.isMvp === true}
                                interactive={!empty || board.editable}
                                selected={selected}
                                onSelect={onSelect}
                              />
                            );
                            return (
                              <div className="pitch-tile-motion" key={player.id}>
                                {empty || picking || activeSwap ? tile(() => {
                                  if (activeSwap) {
                                    if (roleFromPositionId(activeSwap.positionId) !== group.role) return;
                                    board.swapSquadPlayer({ role: group.role, playerId: player.id }, activeSwap.playerId);
                                    setSwapCandidate(null);
                                  } else {
                                    board.selectPitchPlayer(group.role, player.id);
                                  }
                                }) : (
                                  <SquadPlayerActions
                                    key={`${board.selectedTeamId}-${board.week}-${player.id}`}
                                    player={squadPlayer}
                                    sales={squadSales}
                                    cardMenu
                                    ownPlayer={board.ownSquad}
                                    onSwap={board.editable ? () => board.selectPitchPlayer(group.role, player.id) : undefined}
                                    captain={board.captainControl ? {
                                      isCaptain: player.id === board.captainId,
                                      blockedReason: board.captainControl.blockedReason,
                                      onMake: () => board.captainControl?.makeCaptain(player.id),
                                    } : undefined}
                                    opponentMarketOptions={(open, onClose) => (
                                      <LineupMarketOptions player={squadPlayer} open={open} onClose={onClose} />
                                    )}
                                  >
                                    {tile}
                                  </SquadPlayerActions>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
            </Fragment>
          </div>
        </div>

        <div id="lineup-squad" className="column column-team">
          <div
            className={
              picking
                ? "side-panel side-panel-modal squad-panel is-picking"
                : "side-panel side-panel-modal squad-panel"
            }
          >
            <h2 className="column-title">
              {board.titleName ? t("{{0}}’s squad", { 0: board.titleName }) : t("Your squad")}
            </h2>
            {/* Count and filter share one row instead of stacking under the title. */}
            <div className="squad-filter-bar">
              <span className="squad-count">{squadCountLabel(board.squad.length)}</span>
              <button ref={filterButton} type="button"
                className={filterCount > 0 ? "squad-filter-open is-active" : "squad-filter-open"}
                aria-haspopup="dialog" aria-expanded={filterOpen}
                onClick={() => setFilterOpen(true)}>
                <svg className="squad-filter-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                  <path d="M3 5h18l-7 8.5V19l-4 2v-7.5L3 5z" />
                </svg>
                {filterCount > 0 ? t("Filter squad, {{0}} active", { 0: filterCount }) : t("Filter squad")}
              </button>
              {filterCount > 0 ? (
                <button type="button" className="squad-filter-clear"
                  onClick={() => setSquadFilters(createEmptySquadFilters())}>
                  {t("Clear filters")}</button>
              ) : null}
            </div>
            {filterCount > 0 ? (
              <ul className="squad-filter-chips" aria-label={t("Applied filters")}>
                {activeSquadFilterChips(squadFilters).map((chip) => (
                  <li key={chip.key} className="squad-filter-chip">
                    <span className="squad-filter-chip-label">{chip.label}</span>
                    <span className="squad-filter-chip-value">{chip.value}</span>
                    <button type="button" className="squad-filter-chip-remove"
                      aria-label={t("Remove filter: {{0}}", { 0: chip.label })}
                      onClick={() => setSquadFilters((current) => clearSquadFilter(current, chip.key))}>
                      <span aria-hidden="true">×</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            {filterCount > 0 ? (
              <p className="squad-filter-status" role="status">
                {t("Showing {{0}} of {{1}} players", { 0: visibleSquad.length, 1: squadSource.length })}</p>
            ) : null}
            {board.squadLoading ? <p className="status-copy">{t("Loading squad…")}</p> : null}
            {board.squadMessage ? (
              <p className="status-copy" role="alert">
                {t(board.squadMessage)}
              </p>
            ) : null}
            {picking ? (
              <div className="squad-picker">
                <label className="squad-picker-label" htmlFor="squad-picker-search">
                  {t("Replace player")}</label>
                <div className="squad-picker-search">
                  <span className="squad-picker-search-icon" aria-hidden="true">
                    <SearchIcon />
                  </span>
                  <input
                    id="squad-picker-search"
                    className="squad-picker-input"
                    type="search"
                    value={board.squadSearch}
                    onChange={(event) => board.setSquadSearch(event.target.value)}
                    placeholder={t("Search by name")}
                  />
                </div>
              </div>
            ) : null}
            <div className="side-panel-body">
              <div className="side-panel-scroll squad-panel-scroll" aria-busy={squadStats.isLoading}>
                {filterCount > 0 && visibleSquad.length === 0 && !squadStats.isLoading ? (
                  <div className="squad-filter-empty" role="status">
                    <p>{t("No squad players match these filters.")}</p>
                    <button type="button" className="squad-filter-clear"
                      onClick={() => setSquadFilters(createEmptySquadFilters())}>
                      {t("Clear filters")}</button>
                  </div>
                ) : picking && board.squadPicker.length === 0 ? (
                  <div className="squad-picker-empty" role="status">
                    <span className="squad-picker-empty-icon" aria-hidden="true">
                      <WarningIcon />
                    </span>
                    <p className="squad-picker-empty-text">{t(SQUAD_PICKER_EMPTY_MESSAGE)}</p>
                  </div>
                ) : squadStats.isLoading ? (
                  <div className="squad-loading">
                    <PulseRing size="sm" label={t("Loading squad stats…")} />
                    <div className="squad-grid squad-grid--loading" aria-hidden="true">
                      {board.squadPanelPlayers.map((player) => (
                        <div className="squad-tile-slot" key={player.id}>
                          <div className="player-tile squad-tile squad-card-placeholder" />
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div
                    className="squad-grid squad-grid--ready"
                    key={board.selectedTeamId ?? "squad"}
                  >
                    {squadPageData.pageItems.map((player) => {
                      const squadRole = roleFromPositionId(player.positionId);
                      const positionNeeded = squadRole != null && unfilledRoles.has(squadRole)
                        && !startingIds.has(player.id);
                      const tile = (onSelect: () => void) => (
                        <PlayerTile
                          name={player.name}
                          captain={player.captain}
                          variant="squad"
                          squadStats={player.masterPlayerId ? squadStats.stats.get(player.masterPlayerId)
                            : {
                              totalPoints: player.totalPoints ?? null,
                              outlook: null, club: null, availability: null,
                            }}
                          photoUrl={player.photoUrl}
                          teamBadgeUrl={player.teamBadgeUrl}
                          positionNeeded={positionNeeded}
                          listedOnMarket={board.ownSquad && player.onMarket}
                          interactive
                          onSelect={onSelect}
                        />
                      );
                      if (picking) {
                        return (
                          <div
                            className="squad-tile-slot"
                            id={player.masterPlayerId
                              ? `squad-player-${player.masterPlayerId}`
                              : undefined}
                            key={player.id}
                          >
                            {tile(() => board.pickSquadPlayer(player.id))}
                          </div>
                        );
                      }
                      const pitchSlot = board.groups.flatMap((group) =>
                        group.players.map((slot) => ({ slot, role: group.role })),
                      ).find(({ slot }) => slot.id === player.id);
                      return (
                        <div
                          className="squad-tile-slot"
                          id={player.masterPlayerId
                            ? `squad-player-${player.masterPlayerId}`
                            : undefined}
                          key={`${board.selectedTeamId}-${board.week}-${player.id}`}
                        >
                        <SquadPlayerActions
                          player={player}
                          sales={squadSales}
                          cardMenu
                          ownPlayer={board.ownSquad}
                          onSwap={board.editable && roleFromPositionId(player.positionId) != null ? () => {
                            setSwapCandidate(null);
                            if (pitchSlot) {
                              board.selectPitchPlayer(pitchSlot.role, player.id);
                            } else {
                              setSwapCandidate({ playerId: player.id, positionId: player.positionId,
                                name: player.name, teamId: board.selectedTeamId, week: board.week });
                            }
                          } : undefined}
                          opponentMarketOptions={(open, onClose) => (
                            <LineupMarketOptions player={player} open={open} onClose={onClose} />
                          )}
                        >
                          {tile}
                        </SquadPlayerActions>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
              {squadPageData.pageCount > 1 && visibleSquad.length > 0 &&
              !(picking && board.squadPicker.length === 0) ? (
              <div className="squad-pager">
                <div className="pager">
                  <button
                    type="button"
                    aria-label={t("Previous squad page")}
                    disabled={squadPageData.page <= 0}
                    onClick={() => setFilteredPage((current) => Math.max(0, current - 1))}
                  >
                    ‹
                  </button>
                  <span>{squadPageData.page + 1}</span>
                  <button
                    type="button"
                    aria-label={t("Next squad page")}
                    disabled={squadPageData.page >= squadPageData.pageCount - 1}
                    onClick={() => setFilteredPage((current) => current + 1)}
                  >
                    ›
                  </button>
                </div>
              </div>
              ) : null}
            </div>
          </div>
        </div>
        <FixtureMatchesPanel />
      </div>
      <LaligaStandingsPanel />
      <PlayedFixtureNotice
        open={board.pastFixtureNoticeOpen}
        onClose={board.dismissPastFixtureNotice}
      />
      <OpponentLineupNotice
        open={board.opponentLineupNoticeOpen}
        message={
          board.opponentLineupUnavailableMessage ??
          "The lineup is not available because this match has not been played yet."
        }
        onClose={board.dismissOpponentLineupNotice}
      />
      <DiscardDraftDialog source={pendingRestore} weekLabel={scoreWeekLabel(board.week)}
        onKeep={() => setPendingRestore(null)}
        onDiscard={() => {
          if (pendingRestore) restoreDraft(pendingRestore);
          setPendingRestore(null);
        }}
        finalFocus={() => document.querySelector<HTMLElement>(".pitch-lineup-load-trigger") ?? false} />
      <SquadFilterDialog open={filterOpen} filters={squadFilters}
        players={filterRows} pending={squadStats.isLoading}
        onClose={() => setFilterOpen(false)}
        onApply={(next) => { setSquadFilters(cloneSquadFilters(next)); setFilterOpen(false); }}
        finalFocus={() => filterButton.current ?? false} />
      <LineupBuilderDialog open={builderOpen} onClose={() => setBuilderOpen(false)}
        ranking={board.ranking} squad={board.squad} selectedTeamId={board.selectedTeamId}
        formations={board.formationOptions} isDraftDirty={board.builderDraftDirty} canApply={board.canApplyBuilder}
        onApply={(candidate, week) => { if (board.applyBuilder(candidate, week)) setBuilderOpen(false); }} />
    </section>
  );
}
