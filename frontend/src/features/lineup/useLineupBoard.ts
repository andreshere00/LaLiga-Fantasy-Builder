import { useTranslation } from "../../i18n";
import { durationLabel } from "../../i18n/format";
import { builderDraft } from "./builderDraft";
import type { BuilderCandidate } from "../../api/schemas";
import { notify } from "../../components/ui/Notifications";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  keepPreviousData,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { getJson, paths, putJson } from "../../api/client";
import { ApiContractError, ApiError, NeedsReauthError } from "../../api/errors";
import {
  CATALOG_STALE_MS,
  useCurrentWeekQuery,
  usePlayersCatalogQuery,
  useReauthOnError,
  useWeekFixturesQuery,
} from "../../api/queries";
import {
  asCurrentWeek,
  asStanding,
  masterPlayerIdsFromTeam,
  nextFixtureKickoffMs,
  parseIsoTimestampMs,
  avatarsByTeamId,
  callerTeamId,
  teamIdsMissingAvatars,
  catalogMediaByMasterId,
  captainFromLineup,
  clampWeek,
  defaultWeek,
  enrichSquadMapFromLineup,
  fixtureScoresVisibleForWeek,
  fixtureHasStarted,
  formationLabel,
  freeFormationCodesFromLineup,
  groupsFromLineup,
  hasPlayers,
  lastPlayedWeek,
  rankingFixtureInPlay,
  rankingFixtureWeek,
  lineupFixtureTotal,
  leagueId,
  mapRanking,
  maxWeek,
  playersOf,
  teamIdOf,
  withCallerAvatar,
  selectedTeamValue,
  squadCards,
  tacticalOf,
  weekMvpMasterIds,
  weekPointsByMasterId,
  weekPointsByTeamId,
  weekPointsForTeam,
  type LineupGroup,
  type RankingEntry,
  type SquadCard,
} from "../../api/mappers";
import { useAuth } from "../../auth/AuthProvider";
import {
  DEFAULT_FREE_FORMATION_CODES,
  DEFAULT_LINEUPS_AVAILABLE,
  codeFromTactical,
  formationSelectOptions,
} from "./formations";
import {
  fixtureHighlightsByMasterId,
  fixturesStillInPlay,
  lineupFixtureHighlightsVisible,
  type FixtureHighlight,
} from "./fixtureHighlight";
import { fixtureScoreLinesByMasterId, type FixtureScoreLine } from "./fixtureScoreLines";
import {
  allDraftPlayerIds,
  applyFormationCode,
  applyPitchPick,
  draftFromGroups,
  groupsForPitchDisplay,
  groupsFromDraft,
  isDraftComplete,
  lineupWriteBody,
  missingDraftPositions,
  squadPickerPool,
  type LineupDraft,
  type PitchSelection,
} from "./lineupDraft";
import {
  lineupLoadMessage,
  SAVE_NO_CHANGES_MESSAGE,
  opponentLineupUnavailableMessage,
  opponentLineupUnavailableMessageFallback,
  unplayedFixtureScoreTooltip,
  unplayedFixtureScoreTooltipFallback,
} from "./lineupMessages";
import { usePremium } from "../premium/usePremium";
import { valueSeries } from "../market/model/valueSeries";
import { useLeague } from "./LeagueProvider";
import { squadPageSlice, useSquadPageSize } from "./squadPanel";
import {
  teamValueEvolutionSnapshot,
  type TeamValueEvolutionSnapshot,
} from "./teamValueEvolution";

const PREMIUM_FORMATION_CODES: ReadonlySet<string> = new Set(DEFAULT_LINEUPS_AVAILABLE.premium);
const FORMATION_UNAVAILABLE_REASON = "This formation is no longer available in your league. Pick another to save.";

/** Why the captain cannot change: Fantasy locks the lineup at the first kick-off of the matchday. */
/** Shown when an edit takes the captain out of the starting XI. */
const CAPTAIN_CLEARED_NOTICE = "The captain left the starting XI, so the armband was cleared. Pick a new captain.";

const CAPTAIN_PRUNED_NOTICE = "Your league no longer offers the captain, so the captain you picked was removed.";

const CAPTAIN_LOCKED_REASON = "The matchday has started, so the captain is locked";

/** The captain stays only while still in the starting XI; picking them out of it clears the armband. */
function captainKept(draft: LineupDraft, captainId: string | null): string | null {
  return captainId && allDraftPlayerIds(draft).has(captainId) ? captainId : null;
}

export type LineupBoard = {
  titleName: string | null;
  ranking: RankingEntry[];
  fixtureWeek: number;
  lastFixturePoints: ReadonlyMap<string, number> | null;
  lastFixtureUnavailable: boolean;
  selectedTeamId: string | null;
  selectTeam: (teamId: string) => void;
  week: number;
  maxWeek: number;
  goToWeek: (week: number) => void;
  scorePoints: number | null;
  weekLoading: boolean;
  formation: string;
  teamValueEvolution: TeamValueEvolutionSnapshot | null;
  teamValueHistoryLoading: boolean;
  requestTeamValueHistory: () => void;
  groups: LineupGroup[];
  captainId: string | null;
  /** Why the armband was cleared by the last edit; null once a captain is picked again. */
  captainNotice: string | null;
  /** Set when a draft captain was dropped because the league no longer offers the captain module. */
  captainPrunedNotice: string | null;
  /** Time left until the matchday lock, when the lineup is still open. */
  lockCountdown: string | null;
  /** Captain controls: null unless the league has the captain module and the lineup is yours. */
  captainControl: { blockedReason: string | null; makeCaptain: (playerId: string) => void } | null;
  squad: SquadCard[];
  squadPicker: SquadCard[];
  squadPanelPlayers: SquadCard[];
  squadPage: number;
  squadPageCount: number;
  squadPagePrev: () => void;
  squadPageNext: () => void;
  squadSearch: string;
  setSquadSearch: (value: string) => void;
  pitchEmpty: boolean;
  isLoading: boolean;
  squadLoading: boolean;
  lineupLoading: boolean;
  errorMessage: string | null;
  squadMessage: string | null;
  lineupMessage: string | null;
  emptyLeague: boolean;
  editable: boolean;
  draftDirty: boolean;
  canApplyBuilder: (candidate: BuilderCandidate, targetWeek: number) => boolean;
  builderDraftDirty: (targetWeek: number) => boolean;
  applyBuilder: (candidate: BuilderCandidate, targetWeek: number) => boolean;
  ownSquad: boolean;
  formationCode: string | null;
  formationOptions: { value: string; label: string; premium: boolean }[];
  /** Fantasy locks the formation at the first kick-off of the matchday. */
  formationLocked: boolean;
  /** Set when the lineup uses a premium formation the league no longer offers: pick another to save. */
  formationBlockedReason: string | null;
  setFormationCode: (code: string) => void;
  pitchSelection: PitchSelection | null;
  selectPitchPlayer: (role: PitchSelection["role"], playerId: string) => void;
  pickSquadPlayer: (playerId: string) => void;
  swapSquadPlayer: (selection: PitchSelection, playerId: string) => void;
  saveLineup: () => void;
  originalLineupAvailable: boolean;
  restoreOriginalLineup: () => void;
  originalLineupMessage: string | null;
  lastSavedLineupAvailable: boolean;
  restoreLastSavedLineup: () => void;
  saveDisabled: boolean;
  saveNoChangesTooltip: string | null;
  /** Empty positions blocking save, or null when the draft is complete or not editable. */
  saveMissingPositions: number | null;
  savePending: boolean;
  isPastFixture: boolean;
  fixtureScoresVisible: boolean;
  fixtureHighlightsVisible: boolean;
  fixtureHighlightByMasterId: ReadonlyMap<string, FixtureHighlight>;
  fixtureScoreLinesByMasterId: ReadonlyMap<string, readonly FixtureScoreLine[]>;
  unplayedFixtureScoreTooltip: string | null;
  opponentLineupLocked: boolean;
  opponentLineupUnavailableMessage: string | null;
  opponentLineupNoticeOpen: boolean;
  openOpponentLineupNotice: () => void;
  dismissOpponentLineupNotice: () => void;
  pastFixtureNoticeOpen: boolean;
  dismissPastFixtureNotice: () => void;
};

function failureMessage(error: unknown): string | null {
  if (!error || error instanceof NeedsReauthError) return null;
  if (error instanceof ApiError && error.status === 401) {
    return "Your session expired. Log in again.";
  }
  return "League data could not be loaded.";
}

function displayName(
  row: RankingEntry | undefined,
  isCaller: boolean,
  managerName: string | null,
): string | null {
  if (row && row.name !== "Opponent") return row.name;
  if (isCaller && managerName) return managerName;
  return row?.name ?? managerName;
}

type StoredDraft = {
  draft: LineupDraft;
  dirty: boolean;
  captainId?: string | null;
};

type SaveLineupVariables = {
  leagueKey: string;
  teamId: string;
  week: number;
  body: Record<string, unknown>;
};

/** Identity of the lineup a draft belongs to. */
export function lineupSourceKey(leagueKey: string, teamId: string, week: number): string {
  return `${leagueKey}:${teamId}:${week}`;
}

export type UseLineupBoardOptions = {
  initialTeamId?: string | null;
};

export function useLineupBoard(options: UseLineupBoardOptions = {}): LineupBoard {
  useTranslation();
  const initialTeamId = options.initialTeamId?.trim() || null;
  const queryClient = useQueryClient();
  const { accessToken, managerName, managerAvatar, markNeedsReauth } = useAuth();
  const { selected, isLoading: leaguesLoading, error: leaguesError } = useLeague();
  const premium = usePremium();
  const leagueKey = selected ? leagueId(selected) : "";
  const callerId = selected ? callerTeamId(selected) : null;
  const [pickedTeamId, setPickedTeamId] = useState<string | null>(null);
  const [requestedWeek, setRequestedWeek] = useState<number | null>(null);
  const draftsRef = useRef(new Map<string, StoredDraft>());
  const activeKeyRef = useRef("");
  const weekBeforePeekRef = useRef<number | null>(null);
  const [activeDraft, setActiveDraft] = useState<StoredDraft | null>(null);
  const [pitchSelection, setPitchSelection] = useState<PitchSelection | null>(null);
  const [captainNotice, setCaptainNotice] = useState<string | null>(null);
  const [pastFixtureNoticeOpen, setPastFixtureNoticeOpen] = useState(false);
  const [opponentLineupNoticeOpen, setOpponentLineupNoticeOpen] = useState(false);
  const [squadSearch, setSquadSearch] = useState("");
  const [squadPage, setSquadPage] = useState(0);
  const [teamValueRequested, setTeamValueRequested] = useState(false);
  const previousLeagueKeyRef = useRef(leagueKey);
  const leagueChanged = previousLeagueKeyRef.current !== leagueKey;
  if (leagueChanged) {
    previousLeagueKeyRef.current = leagueKey;
    weekBeforePeekRef.current = null;
    setPickedTeamId(null);
    setRequestedWeek(null);
    setPitchSelection(null);
    setPastFixtureNoticeOpen(false);
    setOpponentLineupNoticeOpen(false);
    setSquadSearch("");
    setTeamValueRequested(false);
  }

  const enabled = leagueKey.length > 0 && accessToken != null;
  const token = accessToken ?? "";

  const currentQuery = useCurrentWeekQuery(accessToken != null);
  const catalogQuery = usePlayersCatalogQuery(accessToken != null, CATALOG_STALE_MS);

  const standingQuery = useQuery({
    queryKey: ["standing", leagueKey],
    enabled,
    queryFn: ({ signal }) => getJson(paths.standing(leagueKey), token, { signal }),
  });

  const teamsQuery = useQuery({
    queryKey: ["league-teams", leagueKey],
    enabled,
    staleTime: 5 * 60 * 1000,
    queryFn: ({ signal }) => getJson(paths.leagueTeams(leagueKey), token, { signal }),
  });

  const current = asCurrentWeek(currentQuery.data);
  const currentWeek = maxWeek(current);
  const playedWeek = lastPlayedWeek(current);
  const weekReady = currentQuery.isSuccess || currentQuery.isError;
  const [nowMs, setNowMs] = useState(() => Date.now());
  const currentFixturesQuery = useWeekFixturesQuery(currentWeek, enabled && weekReady);
  const openingMs = parseIsoTimestampMs(current.openingWeekDate);
  const currentRoundStarted = current.isLive === true ||
    (openingMs != null && openingMs <= nowMs) ||
    (Array.isArray(currentFixturesQuery.data) && currentFixturesQuery.data.some(fixtureHasStarted));
  const builderWeek = currentRoundStarted && currentWeek === 38
    ? null : currentWeek + (currentRoundStarted ? 1 : 0);
  const upper = builderWeek ?? 38;
  const nextWeek = upper;
  const week = clampWeek(
    leagueChanged ? defaultWeek(current) : (requestedWeek ?? defaultWeek(current)),
    upper,
  );
  // The saved-lineup endpoint remains editable while the current scoring round is live.
  const lineupUsesCurrent = week === currentWeek || week === nextWeek;

  const weekQuery = useQuery({
    queryKey: ["standing", leagueKey, week],
    enabled: enabled && weekReady,
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => getJson(paths.weekStanding(leagueKey, week), token, { signal }),
  });
  const openFixtures = currentFixturesQuery.isSuccess && Array.isArray(currentFixturesQuery.data)
    ? currentFixturesQuery.data
    : null;
  const rankingWeek = rankingFixtureWeek(current, openFixtures);
  const rankingStandingQuery = useQuery({
    queryKey: ["standing", leagueKey, rankingWeek],
    enabled: enabled && weekReady && rankingWeek >= 1,
    refetchInterval: rankingFixtureInPlay(current, openFixtures) ? 30_000 : false,
    queryFn: ({ signal }) =>
      getJson(paths.weekStanding(leagueKey, rankingWeek), token, { signal }),
  });

  const fixturesQuery = useWeekFixturesQuery(
    week, enabled && weekReady && lineupUsesCurrent && week !== currentWeek,
  );

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const standingTeamIds = useMemo(
    () => [
      ...new Set(
        asStanding(standingQuery.data)
          .map((row) => teamIdOf(row))
          .filter((id) => id.length > 0),
      ),
    ],
    [standingQuery.data],
  );

  const validInitialTeamId = useMemo(() => {
    if (!initialTeamId) return null;
    return standingTeamIds.includes(initialTeamId) ? initialTeamId : null;
  }, [initialTeamId, standingTeamIds]);

  const awaitingInitialTeam =
    initialTeamId != null && !standingQuery.isSuccess && !standingQuery.isError;
  const activeTeamId =
    pickedTeamId ?? validInitialTeamId ?? (awaitingInitialTeam ? null : callerId);
  const activeKey =
    leagueKey.length > 0 && activeTeamId != null
      ? lineupSourceKey(leagueKey, activeTeamId, week)
      : "";
  if (activeKeyRef.current !== activeKey) {
    activeKeyRef.current = activeKey;
    setActiveDraft(draftsRef.current.get(activeKey) ?? null);
    setPitchSelection(null);
    setPastFixtureNoticeOpen(false);
    setOpponentLineupNoticeOpen(false);
    setSquadSearch("");
    setTeamValueRequested(false);
  }

  const liveSquadRefresh =
    week === currentWeek &&
    fixturesStillInPlay(
      Array.isArray(currentFixturesQuery.data) ? currentFixturesQuery.data : [],
    );
  const teamQuery = useQuery({
    queryKey: ["team", leagueKey, activeTeamId],
    enabled: enabled && activeTeamId != null,
    staleTime: liveSquadRefresh ? 30_000 : undefined,
    refetchInterval: liveSquadRefresh ? 30_000 : false,
    queryFn: ({ signal }) =>
      getJson(paths.team(leagueKey, activeTeamId ?? ""), token, { signal }),
  });

  const knownAvatars = useMemo(() => {
    const map = avatarsByTeamId(teamsQuery.data);
    for (const [key, url] of avatarsByTeamId(teamQuery.data)) {
      if (!map.has(key)) map.set(key, url);
    }
    return map;
  }, [teamQuery.data, teamsQuery.data]);
  const teamsMissingAvatars = useMemo(() => {
    if (!teamsQuery.isSuccess && !teamsQuery.isError) return [];
    return teamIdsMissingAvatars(standingTeamIds, knownAvatars).filter(
      (teamId) => teamId !== activeTeamId,
    );
  }, [
    activeTeamId,
    knownAvatars,
    standingTeamIds,
    teamsQuery.isError,
    teamsQuery.isSuccess,
  ]);
  const peerTeamQueries = useQueries({
    queries: teamsMissingAvatars.map((teamId) => ({
      queryKey: ["team", leagueKey, teamId],
      enabled: enabled && teamId.length > 0,
      staleTime: 5 * 60 * 1000,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        getJson(paths.team(leagueKey, teamId), token, { signal }),
    })),
  });

  const weekStatsQuery = useQuery({
    queryKey: ["calendar", "stats", week],
    enabled: accessToken != null && weekReady,
    staleTime: lineupUsesCurrent ? 30_000 : 5 * 60 * 1000,
    refetchInterval: lineupUsesCurrent ? 30_000 : false,
    queryFn: ({ signal }) => getJson(paths.weekStats(week), token, { signal }),
  });

  const currentFixtureStarted = [weekStatsQuery.data, fixturesQuery.data].some(
    (fixtures) => Array.isArray(fixtures) && fixtures.some(fixtureHasStarted),
  );
  const scoreFixtures = Array.isArray(fixturesQuery.data) && fixturesQuery.data.length > 0
    ? fixturesQuery.data
    : Array.isArray(weekStatsQuery.data) ? weekStatsQuery.data : [];
  const fixtureScoresVisible = fixtureScoresVisibleForWeek(week, current, scoreFixtures);
  const fixtureHighlightsVisible = lineupFixtureHighlightsVisible(
    week,
    currentWeek,
    scoreFixtures,
  );

  const lineupQuery = useQuery({
    queryKey: [
      "lineup",
      leagueKey,
      activeTeamId,
      week,
      lineupUsesCurrent && activeTeamId === callerId ? "current" : "week",
    ],
    enabled: enabled && activeTeamId != null && weekReady,
    queryFn: ({ signal }) => {
      const teamId = activeTeamId ?? "";
      if (lineupUsesCurrent && teamId === callerId) {
        return getJson(paths.lineup(teamId), token, { signal });
      }
      return getJson(paths.lineupWeek(teamId, week), token, { signal });
    },
  });

  const lineupPending = lineupQuery.isPending;
  const scoringLineupQuery = useQuery({
    queryKey: ["lineup", leagueKey, activeTeamId, week, "week"],
    enabled: enabled && weekReady && lineupUsesCurrent && currentFixtureStarted &&
      activeTeamId != null && activeTeamId === callerId,
    queryFn: ({ signal }) =>
      getJson(paths.lineupWeek(activeTeamId ?? "", week), token, { signal }),
    retry: false,
  });
  const catalogByMasterId = useMemo(
    () => catalogMediaByMasterId(catalogQuery.data),
    [catalogQuery.data],
  );
  const squadMasterIds = useMemo(
    () => masterPlayerIdsFromTeam(teamQuery.data),
    [teamQuery.data],
  );
  const squadMarketValueHistory = useQueries({
    queries: squadMasterIds.map((playerId) => ({
      queryKey: ["players", "market-value", playerId],
      enabled: enabled && teamValueRequested && playerId.length > 0,
      staleTime: CATALOG_STALE_MS,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        getJson(paths.playerMarketValue(playerId), token, { signal }),
    })),
  });
  const pointsByMasterId = useMemo(
    () => weekPointsByMasterId(weekStatsQuery.data),
    [weekStatsQuery.data],
  );
  const mvpByMasterId = useMemo(
    () => weekMvpMasterIds(weekStatsQuery.data),
    [weekStatsQuery.data],
  );
  const scoreLookup = useMemo(
    () => ({
      week,
      pointsByMasterId,
      mvpByMasterId,
      defaultPoints: lineupUsesCurrent && fixtureScoresVisible && weekStatsQuery.isSuccess
        ? 0 : undefined,
    }),
    [lineupUsesCurrent, fixtureScoresVisible, week, pointsByMasterId, mvpByMasterId, weekStatsQuery.isSuccess],
  );

  const lineupPayload =
    !lineupPending && lineupQuery.isSuccess ? lineupQuery.data : null;
  const fixtureHighlightByMasterId = useMemo(
    () =>
      fixtureHighlightsVisible
        ? fixtureHighlightsByMasterId(week, [
          teamQuery.data,
          lineupPayload,
          scoringLineupQuery.data,
        ])
        : new Map<string, FixtureHighlight>(),
    [
      fixtureHighlightsVisible,
      week,
      teamQuery.data,
      lineupPayload,
      scoringLineupQuery.data,
    ],
  );
  const fixtureScoreLines = useMemo(
    () =>
      fixtureScoresVisible
        ? fixtureScoreLinesByMasterId(week, [
          teamQuery.data,
          lineupPayload,
          scoringLineupQuery.data,
          weekStatsQuery.data,
        ])
        : new Map<string, readonly FixtureScoreLine[]>(),
    [
      fixtureScoresVisible,
      week,
      teamQuery.data,
      lineupPayload,
      scoringLineupQuery.data,
      weekStatsQuery.data,
    ],
  );
  const serverGroups = useMemo(
    () =>
      lineupPayload == null
        ? []
        : groupsFromLineup(lineupPayload, catalogByMasterId, scoreLookup),
    [lineupPayload, catalogByMasterId, scoreLookup],
  );
  const serverTactical = lineupPayload == null ? null : tacticalOf(lineupPayload);
  const serverCaptainId = lineupPayload == null ? null : captainFromLineup(lineupPayload);
  const scoringGroups = useMemo(
    () => groupsFromLineup(scoringLineupQuery.data, catalogByMasterId, scoreLookup),
    [scoringLineupQuery.data, catalogByMasterId, scoreLookup],
  );
  const scoringDraft = draftFromGroups(scoringGroups, tacticalOf(scoringLineupQuery.data));
  const scoringCaptainId = captainFromLineup(scoringLineupQuery.data);
  // A captain the user picked in an edited draft is premium state: once the entitlements settle with
  // the captain module off, the pick is dropped (the server's armband, and read-back snapshots, still show).
  // Only a loaded answer counts: a failed or pending request keeps the pick, and the write still strips it.
  const captainModuleOff = premium.config != null && !premium.has("captain");
  const draftCaptainId = activeDraft?.captainId;
  const draftPickPruned = captainModuleOff && activeDraft?.dirty === true
    && draftCaptainId !== scoringCaptainId;
  const captainPruned = draftPickPruned && draftCaptainId != null && draftCaptainId !== serverCaptainId;
  // The server's armband only shows while that player is still in the draft XI.
  const fallbackCaptainId = activeDraft ? captainKept(activeDraft.draft, serverCaptainId) : serverCaptainId;
  const captainId = draftCaptainId !== undefined && !draftPickPruned
    ? draftCaptainId : fallbackCaptainId;
  useEffect(() => {
    if (lineupPending || activeTeamId == null || lineupQuery.data == null) return;
    if (leagueKey.length === 0) return;
    const sourceKey = lineupSourceKey(leagueKey, activeTeamId, week);
    if (draftsRef.current.get(sourceKey)?.dirty) return;
    const nextDraft = draftFromGroups(
      groupsFromLineup(lineupQuery.data, catalogByMasterId, scoreLookup),
      tacticalOf(lineupQuery.data),
    );
    if (!nextDraft) return;
    const stored: StoredDraft = {
      draft: nextDraft, dirty: false, captainId: captainFromLineup(lineupQuery.data),
    };
    draftsRef.current.set(sourceKey, stored);
    if (activeKeyRef.current === sourceKey) setActiveDraft(stored);
  }, [
    lineupPending,
    lineupQuery.data,
    activeTeamId,
    week,
    leagueKey,
    catalogByMasterId,
    scoreLookup,
  ]);

  useReauthOnError([
    leaguesError,
    currentQuery.error,
    currentFixturesQuery.error,
    standingQuery.error,
    teamsQuery.error,
    weekQuery.error,
    rankingStandingQuery.error,
    teamQuery.error,
    ...peerTeamQueries.map((query) => query.error),
    lineupQuery.error,
    scoringLineupQuery.error,
    weekStatsQuery.error,
  ]);

  const avatarByTeamId = useMemo(() => {
    const map = new Map(knownAvatars);
    for (const query of peerTeamQueries) {
      for (const [key, url] of avatarsByTeamId(query.data)) {
        if (!map.has(key)) map.set(key, url);
      }
    }
    const fallback =
      managerAvatar?.trim() ||
      selected?.team?.manager?.avatar?.trim() ||
      selected?.team?.manager?.profileImage?.trim() ||
      null;
    if (fallback && callerId) map.set(callerId, fallback);
    return map;
  }, [
    callerId,
    managerAvatar,
    knownAvatars,
    peerTeamQueries,
    selected,
  ]);
  const ranking = withCallerAvatar(
    mapRanking(asStanding(standingQuery.data), avatarByTeamId),
    {
      teamId: callerId,
      name: managerName,
      avatar:
        managerAvatar?.trim() ||
        selected?.team?.manager?.avatar?.trim() ||
        selected?.team?.manager?.profileImage?.trim() ||
        null,
    },
  );
  const weekRows = asStanding(weekQuery.data);
  const row = ranking.find((item) => item.teamId === activeTeamId);
  const isCaller = activeTeamId != null && activeTeamId === callerId;
  const editable = isCaller && lineupUsesCurrent;
  const draft = activeDraft?.draft ?? null;
  const draftDirty = activeDraft?.dirty ?? false;

  const squad = squadCards(
    playersOf(teamQuery.data),
    captainId,
    catalogByMasterId,
    scoreLookup,
  );
  const squadById = useMemo(
    () => new Map(squad.map((player) => [player.id, player])),
    [squad],
  );

  const pitchSquadById = useMemo(() => {
    const withScoringPlayers = enrichSquadMapFromLineup(
      squadById, scoringLineupQuery.data, catalogByMasterId, scoreLookup,
    );
    if (lineupPayload == null) return withScoringPlayers;
    return enrichSquadMapFromLineup(
      withScoringPlayers,
      lineupPayload,
      catalogByMasterId,
      scoreLookup,
    );
  }, [lineupPayload, scoringLineupQuery.data, squadById, catalogByMasterId, scoreLookup]);

  const tacticalForDisplay =
    draft && editable ? draft.tactical : serverTactical;
  const groups = useMemo(() => {
    const rawGroups =
      draft && editable ? groupsFromDraft(draft, pitchSquadById) : serverGroups;
    return groupsForPitchDisplay(rawGroups, tacticalForDisplay, pitchSquadById);
  }, [draft, editable, pitchSquadById, serverGroups, tacticalForDisplay]);

  const formationCode =
    draft && editable
      ? codeFromTactical(draft.tactical)
      : codeFromTactical(serverTactical);

  const freeFormationCodes = useMemo(() => {
    if (lineupPayload == null) return DEFAULT_FREE_FORMATION_CODES;
    return freeFormationCodesFromLineup(lineupPayload) ?? DEFAULT_FREE_FORMATION_CODES;
  }, [lineupPayload]);

  const formationOptions = useMemo(
    () => formationSelectOptions(premium.has("formations")
      ? [...freeFormationCodes, ...DEFAULT_LINEUPS_AVAILABLE.premium] : freeFormationCodes, formationCode)
      .map((option) => ({ ...option, premium: PREMIUM_FORMATION_CODES.has(option.value) })),
    [formationCode, freeFormationCodes, premium],
  );
  const formationBlockedReason = !premium.isLoading && !premium.has("formations")
    && formationCode != null && PREMIUM_FORMATION_CODES.has(formationCode) ? FORMATION_UNAVAILABLE_REASON : null;

  const saveMutation = useMutation({
    retry: false,
    onError: async (error, variables) => {
      if (!(error instanceof NeedsReauthError)) notify("LINEUP COULD NOT BE SAVEDBu.", "error");
      if (error instanceof ApiContractError) {
        await queryClient.refetchQueries({ queryKey: ["lineup", variables.leagueKey] });
        await queryClient.refetchQueries({ queryKey: ["team", variables.leagueKey] });
      }
    },
    mutationFn: async (variables: SaveLineupVariables) =>
      putJson(paths.lineup(variables.teamId), token, variables.body),
    onSuccess: async (_data, variables) => {
      notify("Lineup saved");
      await queryClient.invalidateQueries({
        queryKey: ["lineup", variables.leagueKey, variables.teamId],
      });
      const sourceKey = lineupSourceKey(
        variables.leagueKey,
        variables.teamId,
        variables.week,
      );
      const current = draftsRef.current.get(sourceKey);
      if (current) {
        const clean: StoredDraft = { ...current, dirty: false };
        draftsRef.current.set(sourceKey, clean);
        if (activeKeyRef.current === sourceKey) setActiveDraft(clean);
      }
      setPitchSelection(null);
      setSquadSearch("");
    },
  });

  useEffect(() => {
    if (saveMutation.error instanceof NeedsReauthError) markNeedsReauth();
  }, [saveMutation.error, markNeedsReauth]);

  const weekLoadError =
    weekQuery.error && weekQuery.data === undefined ? weekQuery.error : null;

  const pickerRole = pitchSelection?.role ?? null;
  const squadPicker =
    editable && draft && pickerRole != null
      ? squadPickerPool(squad, draft, pickerRole, squadSearch)
      : [];

  const squadListForPanel = pitchSelection != null ? squadPicker : squad;
  const squadPageSize = useSquadPageSize();
  const squadPageData = squadPageSlice(squadListForPanel, squadPage, squadPageSize);

  useEffect(() => {
    setSquadPage(0);
  }, [activeTeamId, pickerRole, squadSearch, pitchSelection]);

  useEffect(() => {
    if (squadPage > squadPageData.pageCount - 1) {
      setSquadPage(Math.max(0, squadPageData.pageCount - 1));
    }
  }, [squadPage, squadPageData.pageCount]);

  const dismissPastFixtureNotice = useCallback(() => {
    setPastFixtureNoticeOpen(false);
  }, []);

  const currentTeamValue = selectedTeamValue(
    ranking,
    activeTeamId,
    callerId,
    selected?.team?.teamValue,
  );
  const emptyEvolution = useCallback(
    (today: number | null): TeamValueEvolutionSnapshot | null => {
      if (today == null) return null;
      return {
        today,
        yesterday: null,
        fiveDaysAgo: null,
        fourteenDaysAgo: null,
        thirtyDaysAgo: null,
      };
    },
    [],
  );

  const teamValueHistoryLoading =
    teamValueRequested &&
    squadMasterIds.length > 0 &&
    squadMarketValueHistory.some((query) => query.isPending);

  const teamValueEvolution = useMemo((): TeamValueEvolutionSnapshot | null => {
    if (currentTeamValue == null) return null;
    if (!teamValueRequested || squadMasterIds.length === 0) {
      return emptyEvolution(currentTeamValue);
    }
    const histories = squadMasterIds.map((_, index) =>
      valueSeries(squadMarketValueHistory[index]?.data),
    );
    return teamValueEvolutionSnapshot(histories, currentTeamValue);
  }, [
    currentTeamValue,
    emptyEvolution,
    squadMarketValueHistory,
    squadMasterIds,
    teamValueRequested,
  ]);

  const requestTeamValueHistory = useCallback(() => {
    setTeamValueRequested(true);
  }, []);

  /** Keeps the captain while in the XI; otherwise clears the armband and says so. */
  const keepCaptain = (next: LineupDraft): string | null => {
    const kept = captainKept(next, captainId);
    if (captainId && kept == null) setCaptainNotice(CAPTAIN_CLEARED_NOTICE);
    return kept;
  };

  const currentFixtureCountdown = ((): string | null => {
    if (!lineupUsesCurrent) return null;
    const kickoffMs =
      nextFixtureKickoffMs(fixturesQuery.data, nowMs) ??
      parseIsoTimestampMs(current.openingWeekDate);
    if (kickoffMs == null || kickoffMs <= nowMs) return null;
    return durationLabel(Math.floor((kickoffMs - nowMs) / 60_000));
  })();

  const unplayedFixtureScoreTooltipLabel = ((): string | null => {
    if (!lineupUsesCurrent || currentFixtureStarted) return null;
    if (currentFixtureCountdown != null) {
      return unplayedFixtureScoreTooltip(currentFixtureCountdown);
    }
    return unplayedFixtureScoreTooltipFallback();
  })();

  const opponentLineupLocked = lineupUsesCurrent && !editable && !currentFixtureStarted;
  const opponentLineupUnavailableMessageLabel = ((): string | null => {
    if (!opponentLineupLocked) return null;
    if (currentFixtureCountdown != null) {
      return opponentLineupUnavailableMessage(currentFixtureCountdown);
    }
    return opponentLineupUnavailableMessageFallback();
  })();

  const openOpponentLineupNotice = useCallback(() => {
    if (!opponentLineupLocked) return;
    setOpponentLineupNoticeOpen(true);
  }, [opponentLineupLocked]);

  const dismissOpponentLineupNotice = useCallback(() => {
    setOpponentLineupNoticeOpen(false);
  }, []);

  const lastFixturePoints = rankingWeek >= 1 && rankingStandingQuery.data !== undefined
    ? weekPointsByTeamId(asStanding(rankingStandingQuery.data))
    : null;
  const lastFixtureUnavailable = rankingWeek >= 1
    && rankingStandingQuery.isError
    && !(rankingStandingQuery.error instanceof NeedsReauthError);

  return {
    titleName: displayName(row, isCaller, managerName),
    ranking,
    fixtureWeek: rankingWeek,
    lastFixturePoints,
    lastFixtureUnavailable,
    selectedTeamId: activeTeamId,
    selectTeam: (teamId: string) => {
      if (ranking.some((item) => item.teamId === teamId && item.selectable)) {
        if (teamId === callerId) {
          if (weekBeforePeekRef.current != null) {
            setRequestedWeek(weekBeforePeekRef.current);
            weekBeforePeekRef.current = null;
          }
        } else if (lineupUsesCurrent && playedWeek >= 1 && !currentFixtureStarted) {
          weekBeforePeekRef.current = week;
          setRequestedWeek(playedWeek);
        } else if (lineupUsesCurrent && currentFixtureStarted) {
          weekBeforePeekRef.current = week;
        }
        setPickedTeamId(teamId);
        setPitchSelection(null);
        setPastFixtureNoticeOpen(false);
        setOpponentLineupNoticeOpen(false);
        setSquadSearch("");
      }
    },
    week,
    maxWeek: upper,
    goToWeek: (next) => {
      setRequestedWeek(clampWeek(next, upper));
      setPitchSelection(null);
      setPastFixtureNoticeOpen(false);
      setOpponentLineupNoticeOpen(false);
      setSquadSearch("");
    },
    scorePoints: activeTeamId && fixtureScoresVisible
      ? (weekPointsForTeam(weekRows, activeTeamId) ?? lineupFixtureTotal(groups))
      : null,
    weekLoading: weekQuery.isLoading,
    formation:
      draft && editable
        ? formationLabel(draft.tactical)
        : formationLabel(serverTactical),
    teamValueEvolution,
    teamValueHistoryLoading,
    requestTeamValueHistory,
    groups,
    captainId,
    captainPrunedNotice: captainPruned ? CAPTAIN_PRUNED_NOTICE : null,
    captainNotice: premium.has("captain") && editable ? captainNotice : null,
    lockCountdown: editable && !currentFixtureStarted ? currentFixtureCountdown : null,
    captainControl: premium.has("captain") && editable
      ? {
        blockedReason: currentFixtureStarted ? CAPTAIN_LOCKED_REASON : null,
        makeCaptain: (playerId: string) => {
          if (!draft || currentFixtureStarted || activeTeamId == null || leagueKey.length === 0) return;
          const sourceKey = lineupSourceKey(leagueKey, activeTeamId, week);
          if (activeKeyRef.current !== sourceKey || !allDraftPlayerIds(draft).has(playerId)) return;
          const stored: StoredDraft = { draft, dirty: true, captainId: playerId };
          setCaptainNotice(null);
          draftsRef.current.set(sourceKey, stored);
          setActiveDraft(stored);
        },
      }
      : null,
    squad,
    squadPicker,
    squadPanelPlayers: squadPageData.pageItems,
    squadPage: squadPageData.page + 1,
    squadPageCount: squadPageData.pageCount,
    squadPagePrev: () => setSquadPage((current) => Math.max(0, current - 1)),
    squadPageNext: () =>
      setSquadPage((current) => {
        const { pageCount } = squadPageSlice(squadListForPanel, current, squadPageSize);
        return Math.min(pageCount - 1, current + 1);
      }),
    squadSearch,
    setSquadSearch,
    pitchEmpty: lineupPayload != null && !hasPlayers(groups),
    isLoading: leaguesLoading || standingQuery.isLoading || currentQuery.isLoading,
    squadLoading: teamQuery.isPending,
    lineupLoading: lineupPending,
    errorMessage: failureMessage(
      leaguesError ?? standingQuery.error ?? currentQuery.error ?? weekLoadError,
    ),
    squadMessage:
      teamQuery.error && !(teamQuery.error instanceof NeedsReauthError)
        ? "This squad could not be loaded."
        : null,
    lineupMessage:
      !lineupPending && lineupQuery.error
        ? lineupLoadMessage(lineupQuery.error, !isCaller && !fixtureScoresVisible)
        : null,
    emptyLeague: !leaguesLoading && !leaguesError && selected == null,
    editable,
    draftDirty,
    builderDraftDirty: (targetWeek) => callerId != null &&
      draftsRef.current.get(lineupSourceKey(leagueKey, callerId, targetWeek))?.dirty === true,
    canApplyBuilder: (candidate, targetWeek) => isCaller && targetWeek === builderWeek &&
      !teamQuery.isPending && !saveMutation.isPending &&
      builderDraft(candidate, squad, formationOptions.map((f) => f.value)) !== null,
    applyBuilder: (candidate, targetWeek) => {
      if (!isCaller || targetWeek !== builderWeek || !activeTeamId || teamQuery.isPending || saveMutation.isPending) return false;
      if (activeKeyRef.current !== lineupSourceKey(leagueKey, activeTeamId, week)) return false;
      const sourceKey = lineupSourceKey(leagueKey, activeTeamId, targetWeek);
      const next = builderDraft(candidate, squad, formationOptions.map((f) => f.value));
      if (!next) return false;
      const stored: StoredDraft = { draft: next, dirty: true, captainId: keepCaptain(next) };
      draftsRef.current.set(sourceKey, stored);
      setRequestedWeek(targetWeek);
      setActiveDraft(stored);
      setPitchSelection(null);
      return true;
    },
    ownSquad: isCaller,
    formationCode,
    formationOptions,
    formationLocked: currentFixtureStarted,
    formationBlockedReason,
    setFormationCode: (code: string) => {
      if (!draft || !editable || currentFixtureStarted || activeTeamId == null || leagueKey.length === 0) return;
      const sourceKey = lineupSourceKey(leagueKey, activeTeamId, week);
      if (activeKeyRef.current !== sourceKey) return;
      if (PREMIUM_FORMATION_CODES.has(code) && !premium.has("formations")) return;
      const next = applyFormationCode(draft, squad, code);
      const stored: StoredDraft = { draft: next, dirty: true, captainId: keepCaptain(next) };
      draftsRef.current.set(sourceKey, stored);
      setActiveDraft(stored);
    },
    pitchSelection,
    selectPitchPlayer: (role, playerId) => {
      if (!lineupUsesCurrent) {
        setPastFixtureNoticeOpen(true);
        return;
      }
      if (!editable) return;
      if (
        pitchSelection?.role === role &&
        pitchSelection.playerId === playerId
      ) {
        setPitchSelection(null);
        return;
      }
      setPitchSelection({ role, playerId });
      setSquadSearch("");
    },
    pickSquadPlayer: (playerId: string) => {
      if (!draft || !editable || !pitchSelection) return;
      if (activeTeamId == null || leagueKey.length === 0) return;
      const sourceKey = lineupSourceKey(leagueKey, activeTeamId, week);
      if (activeKeyRef.current !== sourceKey) return;
      const next = applyPitchPick(draft, pitchSelection, playerId, squad);
      const stored: StoredDraft = { draft: next, dirty: true, captainId: keepCaptain(next) };
      draftsRef.current.set(sourceKey, stored);
      setActiveDraft(stored);
      setPitchSelection(null);
    },
    swapSquadPlayer: (selection, playerId) => {
      if (!draft || !editable || activeTeamId == null || leagueKey.length === 0) return;
      const sourceKey = lineupSourceKey(leagueKey, activeTeamId, week);
      if (activeKeyRef.current !== sourceKey) return;
      const next = applyPitchPick(draft, selection, playerId, squad);
      if (next === draft) return;
      const stored: StoredDraft = { draft: next, dirty: true, captainId: keepCaptain(next) };
      draftsRef.current.set(sourceKey, stored);
      setActiveDraft(stored);
      setPitchSelection(null);
    },
    originalLineupAvailable: editable && currentFixtureStarted &&
      scoringDraft != null && hasPlayers(scoringGroups),
    originalLineupMessage: !currentFixtureStarted
      ? "The scoring lineup becomes available when this fixture starts."
      : scoringLineupQuery.isPending
        ? "Loading the scoring lineup…"
        : scoringLineupQuery.isError && scoringLineupQuery.data === undefined &&
            !(scoringLineupQuery.error instanceof ApiError && scoringLineupQuery.error.status === 404)
          ? "The scoring lineup could not be loaded."
          : scoringDraft == null || !hasPlayers(scoringGroups)
            ? "The scoring lineup for this fixture is not available yet."
            : null,
    restoreOriginalLineup: () => {
      if (!editable || !currentFixtureStarted || !activeTeamId ||
          saveMutation.isPending || !scoringDraft) return;
      const sourceKey = lineupSourceKey(leagueKey, activeTeamId, week);
      if (activeKeyRef.current !== sourceKey || !hasPlayers(scoringGroups)) return;
      const saved = draftFromGroups(serverGroups, serverTactical);
      const stored: StoredDraft = {
        draft: scoringDraft,
        dirty: JSON.stringify(scoringDraft) !== JSON.stringify(saved) ||
          scoringCaptainId !== serverCaptainId,
        captainId: scoringCaptainId,
      };
      draftsRef.current.set(sourceKey, stored);
      setActiveDraft(stored);
      setPitchSelection(null);
      setSquadSearch("");
      saveMutation.reset();
    },
    lastSavedLineupAvailable: editable && draftDirty && lineupPayload != null,
    restoreLastSavedLineup: () => {
      if (!editable || !draftDirty || !activeTeamId || saveMutation.isPending) return;
      const sourceKey = lineupSourceKey(leagueKey, activeTeamId, week);
      if (activeKeyRef.current !== sourceKey || lineupPayload == null) return;
      const original = draftFromGroups(serverGroups, serverTactical);
      if (!original) return;
      const stored: StoredDraft = { draft: original, dirty: false, captainId: serverCaptainId };
      setCaptainNotice(null);
      draftsRef.current.set(sourceKey, stored);
      setActiveDraft(stored);
      setPitchSelection(null);
      setSquadSearch("");
      saveMutation.reset();
    },
    saveLineup: () => {
      if (!draft || !draftDirty || !activeTeamId || leagueKey.length === 0) return;
      if (!isDraftComplete(draft)) return;
      const sourceKey = lineupSourceKey(leagueKey, activeTeamId, week);
      if (activeKeyRef.current !== sourceKey) return;
      saveMutation.mutate({
        leagueKey,
        teamId: activeTeamId,
        week,
        body: lineupWriteBody(draft, captainId, {
          isCaptainAvailable: premium.has("captain"),
        }),
      });
    },
    saveDisabled:
      !editable ||
      !draft ||
      !draftDirty ||
      !isDraftComplete(draft) ||
      formationBlockedReason != null ||
      saveMutation.isPending,
    saveNoChangesTooltip:
      editable &&
      draft != null &&
      isDraftComplete(draft) &&
      !draftDirty &&
      !saveMutation.isPending
        ? SAVE_NO_CHANGES_MESSAGE
        : null,
    saveMissingPositions:
      editable && draft != null && !isDraftComplete(draft) && !saveMutation.isPending
        ? missingDraftPositions(draft)
        : null,
    savePending: saveMutation.isPending,
    isPastFixture: !lineupUsesCurrent,
    fixtureScoresVisible,
    fixtureHighlightsVisible,
    fixtureHighlightByMasterId,
    fixtureScoreLinesByMasterId: fixtureScoreLines,
    unplayedFixtureScoreTooltip: unplayedFixtureScoreTooltipLabel,
    opponentLineupLocked,
    opponentLineupUnavailableMessage: opponentLineupUnavailableMessageLabel,
    opponentLineupNoticeOpen,
    openOpponentLineupNotice,
    dismissOpponentLineupNotice,
    pastFixtureNoticeOpen,
    dismissPastFixtureNotice,
  };
}
